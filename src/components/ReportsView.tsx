import { useEffect, useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { ReportPayload } from '../types';

const REPORT_TYPES = [
  {
    id: 'daily-performance',
    title: 'Daily Restaurant Performance',
    desc: 'Menu-item sales volume, unit pricing, and today’s revenue breakdown.',
  },
  {
    id: 'weekly-inventory',
    title: 'Weekly Inventory Report',
    desc: 'Available stock, minimum par levels, expiry dates, suppliers, and valuation.',
  },
  {
    id: 'monthly-waste',
    title: 'Monthly Food Waste Report',
    desc: '30-day waste events, root categories, quantities, and estimated prep loss.',
  },
  {
    id: 'ai-prep',
    title: 'AI Preparation Recommendation Report',
    desc: 'Predicted demand, recommended prep quantities, confidence, and rationale.',
  },
  {
    id: 'cost-savings',
    title: 'Cost Savings Report',
    desc: 'Avoided over-preparation portions, cost savings, and 30-day waste impact.',
  },
] as const;

export function ReportsView() {
  const { apiFetch } = useAuth();
  const [selectedId, setSelectedId] = useState<string>('daily-performance');
  const [report, setReport] = useState<ReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReport = async (typeId: string) => {
    try {
      setLoading(true);
      setError(null);
      const data = await apiFetch<ReportPayload>(`/api/reports/${typeId}`);
      setReport(data);
    } catch (err: any) {
      setError(err?.message || 'Failed to generate report');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReport(selectedId);
  }, [selectedId]);

  const handleDownloadCsv = (payload: ReportPayload) => {
    const blob = new Blob([payload.csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', payload.filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Operational Reports
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Generate, preview, and download CSV reports across sales, inventory, waste, AI prep, and cost savings.
          </p>
        </div>
        {report && (
          <button
            onClick={() => handleDownloadCsv(report)}
            className="px-4 py-2 rounded-lg bg-[#14532D] hover:bg-[#166534] text-white text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Download CSV</span>
          </button>
        )}
      </div>

      {/* Report Selector Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-3">
        {REPORT_TYPES.map((r) => {
          const active = selectedId === r.id;
          return (
            <button
              key={r.id}
              onClick={() => setSelectedId(r.id)}
              className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                active
                  ? 'border-[#14532D] bg-[#F8FAF9]'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <FileSpreadsheet
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-[#14532D]' : 'text-slate-400'
                  }`}
                />
                <span className="truncate">{r.title}</span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1.5 line-clamp-2">
                {r.desc}
              </p>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="border border-red-200 bg-red-50 rounded-xl p-3 text-xs text-red-800">
          {error}
        </div>
      )}

      {/* Report Preview */}
      <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {report?.title || 'Loading Report...'}
            </h2>
            {report && (
              <p className="text-xs font-mono text-slate-500 mt-0.5">
                {report.filename} · {report.rows.length} rows
              </p>
            )}
          </div>
          {report && (
            <button
              onClick={() => handleDownloadCsv(report)}
              className="text-xs font-medium text-[#14532D] hover:underline cursor-pointer"
            >
              Export CSV
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            {report && (
              <thead className="bg-[#F8FAF9] border-b border-slate-200 text-slate-600">
                <tr>
                  {report.headers.map((h) => (
                    <th key={h} className="py-2.5 px-4 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    Generating report...
                  </td>
                </tr>
              ) : !report || report.rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    No records available for this report period.
                  </td>
                </tr>
              ) : (
                report.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70">
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className="py-2.5 px-4 font-mono tabular-nums text-slate-700"
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
