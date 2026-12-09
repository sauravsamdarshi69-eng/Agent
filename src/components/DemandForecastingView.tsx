import { useEffect, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { ForecastResponse } from '../types';

export function DemandForecastingView() {
  const { apiFetch, appUser } = useAuth();
  const [horizon, setHorizon] = useState<'tomorrow' | 'weekly' | 'weekend'>('tomorrow');
  const [data, setData] = useState<ForecastResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [recalculating, setRecalculating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canManage = appUser?.role === 'admin' || appUser?.role === 'manager';

  const loadForecasts = async (h = horizon) => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiFetch<ForecastResponse>(`/api/forecasts?horizon=${h}`);
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Failed to load demand forecasts');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadForecasts(horizon);
  }, [horizon]);

  const handleRecalculate = async () => {
    try {
      setRecalculating(true);
      await apiFetch('/api/forecasts/generate', {
        method: 'POST',
        body: JSON.stringify({ horizon }),
      });
      await loadForecasts(horizon);
    } catch (err: any) {
      setError(err?.message || 'Failed to recalculate forecasts');
    } finally {
      setRecalculating(false);
    }
  };

  const totalPredicted =
    data?.forecasts.reduce((s, f) => s + f.predictedQty, 0) ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Demand Forecasting
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Historical actuals compared with horizon-specific demand forecasts and confidence bounds.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                ['tomorrow', 'Tomorrow'],
                ['weekly', 'Weekly (7d)'],
                ['weekend', 'Weekend'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setHorizon(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  horizon === key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {canManage && (
            <button
              onClick={handleRecalculate}
              disabled={recalculating}
              className="px-4 py-2 rounded-lg bg-[#14532D] hover:bg-[#166534] text-white text-xs font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${recalculating ? 'animate-spin' : ''}`}
              />
              <span>Recalculate</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="border border-red-200 bg-red-50 rounded-xl p-3 text-xs text-red-800">
          {error}
        </div>
      )}

      {data && (
        <>
          <div className="border border-slate-200 rounded-xl bg-white p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Actual History vs Estimated Forecast
                </h2>
                <p className="text-xs text-slate-500">
                  Solid dark green line = Recorded Actual Sales · Dashed orange line = Estimated Forecast
                </p>
              </div>
              <div className="text-xs font-mono text-[#14532D] font-semibold tabular-nums">
                Horizon Total Forecast: {totalPredicted.toLocaleString()} portions
              </div>
            </div>

            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.timeline}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="shortDate" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip
                    contentStyle={{ borderRadius: '8px', borderColor: '#E2E8F0', fontSize: '12px' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Line
                    type="monotone"
                    dataKey="actualQty"
                    name="Actual Demand (Recorded)"
                    stroke="#14532D"
                    strokeWidth={2.5}
                    connectNulls={false}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="forecastQty"
                    name="Estimated Forecast"
                    stroke="#EA580C"
                    strokeWidth={2.2}
                    strokeDasharray="6 4"
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Menu-Item-Wise Forecast Breakdown
              </h2>
              <span className="text-xs text-slate-500">
                {data.forecasts.length} forecast rows
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F8FAF9] border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Forecast Date</th>
                    <th className="py-2.5 px-4 font-medium">Menu Item</th>
                    <th className="py-2.5 px-4 font-medium text-right">Baseline Avg</th>
                    <th className="py-2.5 px-4 font-medium text-right">Est. Demand</th>
                    <th className="py-2.5 px-4 font-medium text-right">Range (Low–High)</th>
                    <th className="py-2.5 px-4 font-medium text-right">Confidence</th>
                    <th className="py-2.5 px-4 font-medium">Forecast Basis</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-400">
                        Calculating demand curves...
                      </td>
                    </tr>
                  ) : (
                    data.forecasts.map((f) => (
                      <tr key={f.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-mono tabular-nums text-slate-700">
                          {f.forecastDate} ({f.dayOfWeek.slice(0, 3)})
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-900">
                          {f.menuItemName}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                          {f.baselineQty}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#EA580C]">
                          {f.predictedQty}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                          {f.lowerBound} – {f.upperBound}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#14532D]">
                          {f.confidenceScore}%
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 max-w-xs truncate">
                          {f.explanation}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
