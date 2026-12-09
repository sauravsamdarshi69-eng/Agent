import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Plus, Trash2, Upload, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { MenuItem, SalesResponse } from '../types';

export function SalesAnalyticsView() {
  const { apiFetch, appUser } = useAuth();
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [salesData, setSalesData] = useState<SalesResponse | null>(null);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showAddModal, setShowAddModal] = useState(false);
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [csvText, setCsvText] = useState(
    'saleDate,menuItemName,quantitySold,eventTag\n2026-12-08,Margherita Artisan Pizza,44,Lunch Rush\n2026-12-08,Wagyu Smash Burger,50,Lunch Rush',
  );
  const [csvStatus, setCsvStatus] = useState<string | null>(null);

  const [saleForm, setSaleForm] = useState({
    menuItemId: '',
    saleDate: new Date().toISOString().slice(0, 10),
    quantitySold: '12',
    weatherNote: 'Clear',
    eventTag: '',
  });

  const canManage = appUser?.role === 'admin' || appUser?.role === 'manager';

  const loadSales = async (range = days) => {
    try {
      setLoading(true);
      setError(null);
      const [sRes, mRes] = await Promise.all([
        apiFetch<SalesResponse>(`/api/sales?days=${range}`),
        apiFetch<MenuItem[]>('/api/menu-items'),
      ]);
      setSalesData(sRes);
      setMenuItems(mRes);
      if (!saleForm.menuItemId && mRes.length > 0) {
        setSaleForm((f) => ({ ...f, menuItemId: String(mRes[0].id) }));
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load sales analytics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSales(days);
  }, [days]);

  const handleAddSale = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/sales', {
        method: 'POST',
        body: JSON.stringify({
          menuItemId: Number(saleForm.menuItemId),
          saleDate: saleForm.saleDate,
          quantitySold: Number(saleForm.quantitySold),
          weatherNote: saleForm.weatherNote,
          eventTag: saleForm.eventTag || null,
        }),
      });
      setShowAddModal(false);
      await loadSales(days);
    } catch (err: any) {
      setError(err?.message || 'Failed to add sale');
    }
  };

  const handleCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvText(reader.result);
      }
    };
    reader.readAsText(file);
  };

  const handleImportCsv = async () => {
    try {
      setCsvStatus(null);
      const lines = csvText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length < 2) {
        setCsvStatus('Provide a header row and at least one data row.');
        return;
      }
      const headers = lines[0].split(',').map((h) => h.trim());
      const rows = lines.slice(1).map((line) => {
        const cols = line.split(',').map((c) => c.trim());
        const obj: Record<string, string> = {};
        headers.forEach((h, idx) => {
          obj[h] = cols[idx] ?? '';
        });
        return obj;
      });
      const res = await apiFetch<{ imported: number; skipped: number }>(
        '/api/sales/import-csv',
        {
          method: 'POST',
          body: JSON.stringify({ rows }),
        },
      );
      setCsvStatus(`Imported ${res.imported} sales rows (${res.skipped} skipped).`);
      await loadSales(days);
    } catch (err: any) {
      setCsvStatus(err?.message || 'CSV import failed');
    }
  };

  const handleDeleteSale = async (id: number) => {
    try {
      await apiFetch(`/api/sales/${id}`, { method: 'DELETE' });
      await loadSales(days);
    } catch (err: any) {
      setError(err?.message || 'Failed to delete sale entry');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Sales Analytics
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Track menu-item sales, daily/weekly/monthly trends, CSV imports, and predicted vs actual performance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {([7, 30, 90] as const).map((d) => (
              <button
                key={d}
                onClick={() => setDays(d)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  days === d
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {d === 7 ? 'Weekly (7d)' : d === 30 ? 'Monthly (30d)' : 'Quarterly (90d)'}
              </button>
            ))}
          </div>

          {canManage && (
            <>
              <button
                onClick={() => setShowCsvModal(true)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center gap-2 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import CSV</span>
              </button>
              <button
                onClick={() => setShowAddModal(true)}
                className="px-4 py-2 rounded-lg bg-[#14532D] hover:bg-[#166534] text-white text-xs font-medium inline-flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Daily Sale</span>
              </button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="border border-red-200 bg-red-50 rounded-xl p-3 text-xs text-red-800">
          {error}
        </div>
      )}

      {salesData && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="border border-slate-200 rounded-xl bg-white p-4">
              <div className="text-xs text-slate-500">Total Revenue ({days}d)</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                ${salesData.summary.totalRevenue.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </div>
            </div>
            <div className="border border-slate-200 rounded-xl bg-white p-4">
              <div className="text-xs text-slate-500">Total Portions Sold ({days}d)</div>
              <div className="text-xl font-bold font-mono tabular-nums text-[#14532D] mt-1">
                {salesData.summary.totalUnits.toLocaleString()}
              </div>
            </div>
            <div className="border border-slate-200 rounded-xl bg-white p-4">
              <div className="text-xs text-slate-500">Average Daily Revenue</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                ${salesData.summary.avgDailyRevenue.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="border border-slate-200 rounded-xl bg-white p-5">
              <h2 className="text-base font-semibold text-slate-900 mb-1">
                Predicted vs Actual Sales Volume
              </h2>
              <p className="text-xs text-slate-500 mb-4">
                Daily portions sold compared against model demand forecasts
              </p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={salesData.dailySeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 10, fill: '#64748B' }}
                      tickFormatter={(v) => String(v).slice(5)}
                    />
                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                    <Tooltip
                      contentStyle={{ borderRadius: '8px', borderColor: '#E2E8F0', fontSize: '12px' }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Line
                      type="monotone"
                      dataKey="actualUnits"
                      name="Actual Units"
                      stroke="#14532D"
                      strokeWidth={2}
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="predictedUnits"
                      name="Predicted Units"
                      stroke="#EA580C"
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl bg-white p-5">
              <h2 className="text-base font-semibold text-slate-900 mb-1">
                Menu-Item Revenue Breakdown
              </h2>
              <p className="text-xs text-slate-500 mb-4">
                Total revenue generated per menu item in selected period
              </p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={salesData.byItem.map((i) => ({
                      ...i,
                      shortName: i.name.length > 16 ? `${i.name.slice(0, 14)}..` : i.name,
                    }))}
                    layout="vertical"
                    margin={{ left: 10 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 10, fill: '#64748B' }} tickFormatter={(v) => `$${v}`} />
                    <YAxis type="category" dataKey="shortName" width={115} tick={{ fontSize: 10, fill: '#475569' }} />
                    <Tooltip
                      formatter={(v: any) => [`$${Number(v).toFixed(2)}`, 'Revenue']}
                      contentStyle={{ borderRadius: '8px', borderColor: '#E2E8F0', fontSize: '12px' }}
                    />
                    <Bar dataKey="revenue" fill="#14532D" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Recent Sales Ledger */}
          <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Recent Sales Transactions
              </h2>
              <span className="text-xs text-slate-500">
                Showing latest {salesData.records.length} entries
              </span>
            </div>
            <div className="overflow-x-auto max-h-96">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F8FAF9] border-b border-slate-200 text-slate-600 sticky top-0">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Date</th>
                    <th className="py-2.5 px-4 font-medium">Menu Item</th>
                    <th className="py-2.5 px-4 font-medium">Day</th>
                    <th className="py-2.5 px-4 font-medium text-right">Qty Sold</th>
                    <th className="py-2.5 px-4 font-medium text-right">Revenue</th>
                    <th className="py-2.5 px-4 font-medium">Context</th>
                    {canManage && <th className="py-2.5 px-4 font-medium text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-400">
                        Loading sales...
                      </td>
                    </tr>
                  ) : (
                    salesData.records.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600">
                          {r.saleDate}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-900">
                          {r.menuItemName}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">{r.dayOfWeek}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                          {r.quantitySold}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#14532D] font-medium">
                          ${r.totalRevenue.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-4 text-slate-500">
                          {[r.weatherNote, r.eventTag].filter(Boolean).join(' · ') || '—'}
                        </td>
                        {canManage && (
                          <td className="py-2.5 px-4 text-right">
                            <button
                              onClick={() => handleDeleteSale(r.id)}
                              className="text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Add Sale Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Record Daily Sale</h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddSale} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Menu Item
                </label>
                <select
                  value={saleForm.menuItemId}
                  onChange={(e) => setSaleForm({ ...saleForm, menuItemId: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {menuItems.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} (${m.sellingPrice.toFixed(2)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Sale Date
                  </label>
                  <input
                    type="date"
                    required
                    value={saleForm.saleDate}
                    onChange={(e) => setSaleForm({ ...saleForm, saleDate: e.target.value })}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Quantity Sold
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={saleForm.quantitySold}
                    onChange={(e) =>
                      setSaleForm({ ...saleForm, quantitySold: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Event / Context Tag (optional)
                </label>
                <input
                  value={saleForm.eventTag}
                  onChange={(e) => setSaleForm({ ...saleForm, eventTag: e.target.value })}
                  placeholder="e.g., Patio Dinner Rush"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-medium cursor-pointer"
                >
                  Save Sale
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CSV Import Modal */}
      {showCsvModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Import Sales via CSV
              </h3>
              <button
                onClick={() => setShowCsvModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Upload a CSV file or paste rows with columns:{' '}
              <code className="font-mono text-slate-800">
                saleDate,menuItemName,quantitySold,eventTag
              </code>
            </p>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvFile}
              className="text-xs text-slate-600"
            />
            <textarea
              rows={6}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              className="w-full p-3 text-xs font-mono border border-slate-300 rounded-lg"
            />
            {csvStatus && (
              <div className="text-xs font-medium text-[#14532D]">{csvStatus}</div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCsvModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleImportCsv}
                className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-medium cursor-pointer"
              >
                Import Rows
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
