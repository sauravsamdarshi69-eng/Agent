import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Plus, Trash2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { MenuItem, WasteResponse } from '../types';

export function WasteTrackingView() {
  const { apiFetch, appUser } = useAuth();
  const [wasteData, setWasteData] = useState<WasteResponse | null>(null);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showLogModal, setShowLogModal] = useState(false);
  const [form, setForm] = useState({
    menuItemId: '',
    itemName: '',
    quantityWasted: '2',
    unit: 'portions',
    reason: 'Over-preparation',
    wasteCategory: 'Prep Surplus',
    estimatedLoss: '',
  });

  const canDelete = appUser?.role === 'admin' || appUser?.role === 'manager';

  const loadWaste = async () => {
    try {
      setLoading(true);
      setError(null);
      const [wRes, mRes] = await Promise.all([
        apiFetch<WasteResponse>('/api/waste'),
        apiFetch<MenuItem[]>('/api/menu-items'),
      ]);
      setWasteData(wRes);
      setMenuItems(mRes);
      if (!form.menuItemId && mRes.length > 0) {
        setForm((f) => ({
          ...f,
          menuItemId: String(mRes[0].id),
          itemName: mRes[0].name,
          estimatedLoss: String((mRes[0].prepCost * 2).toFixed(2)),
        }));
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load waste tracking');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWaste();
  }, []);

  const handleRecordWaste = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/waste', {
        method: 'POST',
        body: JSON.stringify({
          menuItemId: form.menuItemId ? Number(form.menuItemId) : null,
          itemName: form.itemName,
          quantityWasted: Number(form.quantityWasted),
          unit: form.unit,
          reason: form.reason,
          wasteCategory: form.wasteCategory,
          estimatedLoss: Number(form.estimatedLoss) || 0,
        }),
      });
      setShowLogModal(false);
      await loadWaste();
    } catch (err: any) {
      setError(err?.message || 'Failed to record waste');
    }
  };

  const handleDeleteWaste = async (id: number) => {
    try {
      await apiFetch(`/api/waste/${id}`, { method: 'DELETE' });
      await loadWaste();
    } catch (err: any) {
      setError(err?.message || 'Failed to delete waste entry');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Waste Tracking &amp; Analysis
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Monitor kitchen waste causes, monetary loss, monthly reduction velocity, and highest-waste menu items.
          </p>
        </div>
        <button
          onClick={() => setShowLogModal(true)}
          className="px-4 py-2 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Record Waste</span>
        </button>
      </div>

      {error && (
        <div className="border border-red-200 bg-red-50 rounded-xl p-3 text-xs text-red-800">
          {error}
        </div>
      )}

      {wasteData && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="border border-slate-200 rounded-xl bg-white p-4">
              <div className="text-xs text-slate-500">Total Food Waste</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {wasteData.summary.totalQuantity} portions
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                Across {wasteData.summary.recordCount} logged events
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl bg-white p-4">
              <div className="text-xs text-slate-500">Total Waste Cost</div>
              <div className="text-xl font-bold font-mono tabular-nums text-[#EA580C] mt-1">
                ${wasteData.summary.totalLoss.toFixed(2)}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Cumulative prep cost loss</div>
            </div>

            <div className="border border-slate-200 rounded-xl bg-white p-4">
              <div className="text-xs text-slate-500">Monthly Waste Reduction</div>
              <div className="text-xl font-bold font-mono tabular-nums text-[#14532D] mt-1">
                {wasteData.summary.monthlyWasteReductionPct >= 0
                  ? `-${wasteData.summary.monthlyWasteReductionPct}%`
                  : `+${Math.abs(wasteData.summary.monthlyWasteReductionPct)}%`}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Recent 14d vs prior 14d</div>
            </div>

            <div className="border border-slate-200 rounded-xl bg-white p-4">
              <div className="text-xs text-slate-500">Most Wasted Item</div>
              <div className="text-sm font-semibold text-slate-900 mt-1 truncate">
                {wasteData.mostWastedItems[0]?.itemName || 'None'}
              </div>
              <div className="text-xs font-mono text-[#EA580C] mt-0.5">
                {wasteData.mostWastedItems[0]
                  ? `$${wasteData.mostWastedItems[0].cost.toFixed(2)} (${wasteData.mostWastedItems[0].quantity} portions)`
                  : '—'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="border border-slate-200 rounded-xl bg-white p-5">
              <h2 className="text-base font-semibold text-slate-900 mb-1">
                Waste Category Analysis
              </h2>
              <p className="text-xs text-slate-500 mb-4">
                Monetary loss grouped by root waste category
              </p>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={wasteData.byCategory}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#64748B' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} tickFormatter={(v) => `$${v}`} />
                    <Tooltip
                      formatter={(v: any) => [`$${Number(v).toFixed(2)}`, 'Estimated Loss']}
                      contentStyle={{ borderRadius: '8px', borderColor: '#E2E8F0', fontSize: '12px' }}
                    />
                    <Bar dataKey="cost" fill="#EA580C" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl bg-white p-5">
              <h2 className="text-base font-semibold text-slate-900 mb-1">
                Most Wasted Menu Items
              </h2>
              <p className="text-xs text-slate-500 mb-4">
                Ranked by cumulative prep cost lost
              </p>
              <div className="space-y-3">
                {wasteData.mostWastedItems.slice(0, 6).map((item) => (
                  <div
                    key={item.itemName}
                    className="flex items-center justify-between py-2 border-b border-slate-100 last:border-0 text-xs"
                  >
                    <div>
                      <div className="font-medium text-slate-900">{item.itemName}</div>
                      <div className="text-slate-500">
                        {item.quantity} portions · {item.count} events
                      </div>
                    </div>
                    <div className="font-mono tabular-nums font-semibold text-[#EA580C]">
                      ${item.cost.toFixed(2)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">Waste Event Ledger</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F8FAF9] border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Date &amp; Time</th>
                    <th className="py-2.5 px-4 font-medium">Item</th>
                    <th className="py-2.5 px-4 font-medium">Category</th>
                    <th className="py-2.5 px-4 font-medium">Reason</th>
                    <th className="py-2.5 px-4 font-medium text-right">Quantity</th>
                    <th className="py-2.5 px-4 font-medium text-right">Est. Loss</th>
                    {canDelete && <th className="py-2.5 px-4 font-medium text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-400">
                        Loading waste ledger...
                      </td>
                    </tr>
                  ) : (
                    wasteData.records.map((w) => (
                      <tr key={w.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600">
                          {new Date(w.recordedAt).toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-900">
                          {w.itemName}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">{w.wasteCategory}</td>
                        <td className="py-2.5 px-4 text-slate-600">{w.reason}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                          {w.quantityWasted} {w.unit}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#EA580C] font-medium">
                          ${w.estimatedLoss.toFixed(2)}
                        </td>
                        {canDelete && (
                          <td className="py-2.5 px-4 text-right">
                            <button
                              onClick={() => handleDeleteWaste(w.id)}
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

      {showLogModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Record Food Waste Event
              </h3>
              <button
                onClick={() => setShowLogModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleRecordWaste} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Menu Item
                </label>
                <select
                  value={form.menuItemId}
                  onChange={(e) => {
                    const selected = menuItems.find(
                      (m) => String(m.id) === e.target.value,
                    );
                    setForm({
                      ...form,
                      menuItemId: e.target.value,
                      itemName: selected ? selected.name : form.itemName,
                      estimatedLoss: selected
                        ? String(
                            (selected.prepCost * (Number(form.quantityWasted) || 1)).toFixed(2),
                          )
                        : form.estimatedLoss,
                    });
                  }}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {menuItems.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} (prep cost ${m.prepCost.toFixed(2)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Quantity Wasted
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.1"
                    required
                    value={form.quantityWasted}
                    onChange={(e) => {
                      const selected = menuItems.find(
                        (m) => String(m.id) === form.menuItemId,
                      );
                      setForm({
                        ...form,
                        quantityWasted: e.target.value,
                        estimatedLoss: selected
                          ? String(
                              (selected.prepCost * (Number(e.target.value) || 0)).toFixed(2),
                            )
                          : form.estimatedLoss,
                      });
                    }}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Estimated Loss ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.estimatedLoss}
                    onChange={(e) => setForm({ ...form, estimatedLoss: e.target.value })}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Waste Category
                  </label>
                  <select
                    value={form.wasteCategory}
                    onChange={(e) => setForm({ ...form, wasteCategory: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Prep Surplus">Prep Surplus</option>
                    <option value="Spoilage">Spoilage</option>
                    <option value="Kitchen Error">Kitchen Error</option>
                    <option value="Quality Reject">Quality Reject</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Reason
                  </label>
                  <input
                    required
                    value={form.reason}
                    onChange={(e) => setForm({ ...form, reason: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowLogModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#EA580C] text-white text-xs font-medium cursor-pointer"
                >
                  Save Waste Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
