import { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Edit3,
  RefreshCw,
  Sparkles,
  X,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { PrepRecommendation } from '../types';

interface PrepHistoryItem {
  id: number;
  menuItemName: string;
  targetDate: string;
  predictedDemand: number;
  recommendedQty: number;
  actualPreparedQty: number | null;
  actualSoldQty: number | null;
  leftoverQty: number | null;
  forecastErrorRate: number | null;
}

function getDefaultTomorrow() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

export function PrepRecommendationsView() {
  const { apiFetch, appUser } = useAuth();
  const [targetDate, setTargetDate] = useState(getDefaultTomorrow);
  const [dayOfWeek, setDayOfWeek] = useState('');
  const [recommendations, setRecommendations] = useState<PrepRecommendation[]>([]);
  const [history, setHistory] = useState<PrepHistoryItem[]>([]);
  const [geminiActive, setGeminiActive] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editValue, setEditValue] = useState<string>('');

  const [completingRec, setCompletingRec] = useState<PrepRecommendation | null>(null);
  const [actualPreparedInput, setActualPreparedInput] = useState('');
  const [actualSoldInput, setActualSoldInput] = useState('');
  const [submittingAction, setSubmittingAction] = useState(false);

  const canApprove = appUser?.role === 'admin' || appUser?.role === 'manager';

  const loadRecommendations = async (dateStr = targetDate) => {
    try {
      setLoading(true);
      setError(null);
      const data = await apiFetch<{
        targetDate: string;
        dayOfWeek: string;
        geminiConfigured: boolean;
        recommendations: PrepRecommendation[];
        learningHistory: PrepHistoryItem[];
      }>(`/api/prep-recommendations?date=${encodeURIComponent(dateStr)}`);
      setRecommendations(data.recommendations);
      setHistory(data.learningHistory);
      setDayOfWeek(data.dayOfWeek);
      setGeminiActive(data.geminiConfigured);
    } catch (err: any) {
      setError(err?.message || 'Failed to load AI prep recommendations');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRecommendations(targetDate);
  }, [targetDate]);

  const handleRegenerate = async () => {
    try {
      setGenerating(true);
      setError(null);
      const res = await apiFetch<{
        aiMode: string;
        aiNotice: string | null;
        recommendations: PrepRecommendation[];
      }>('/api/prep-recommendations/generate', {
        method: 'POST',
        body: JSON.stringify({ targetDate }),
      });
      setAiNotice(res.aiNotice);
      await loadRecommendations(targetDate);
    } catch (err: any) {
      setError(err?.message || 'Failed to run AI prep workflow');
    } finally {
      setGenerating(false);
    }
  };

  const handleDecision = async (
    id: number,
    status: 'accepted' | 'edited' | 'rejected',
    approvedQty?: number,
  ) => {
    try {
      setSubmittingAction(true);
      await apiFetch(`/api/prep-recommendations/${id}/decision`, {
        method: 'PATCH',
        body: JSON.stringify({ status, approvedQty }),
      });
      setEditingId(null);
      await loadRecommendations(targetDate);
    } catch (err: any) {
      setError(err?.message || 'Failed to save decision');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleCompleteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completingRec) return;
    try {
      setSubmittingAction(true);
      await apiFetch(`/api/prep-recommendations/${completingRec.id}/complete`, {
        method: 'POST',
        body: JSON.stringify({
          actualPreparedQty: Number(actualPreparedInput),
          actualSoldQty: Number(actualSoldInput),
        }),
      });
      setCompletingRec(null);
      await loadRecommendations(targetDate);
    } catch (err: any) {
      setError(err?.message || 'Failed to log actual preparation');
    } finally {
      setSubmittingAction(false);
    }
  };

  const totalPredicted = recommendations.reduce((s, r) => s + r.predictedDemand, 0);
  const totalRecommended = recommendations.reduce(
    (s, r) => s + (r.approvedQty ?? r.recommendedQty),
    0,
  );
  const avoidedOverPrep = Math.max(0, totalPredicted - totalRecommended);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            AI Smart Prep Recommendations
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            7/30/90-day demand analysis, stock feasibility check, waste adjustment, and error feedback loop.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            type="date"
            value={targetDate}
            onChange={(e) => setTargetDate(e.target.value)}
            className="px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg bg-white text-slate-800"
          />
          {canApprove && (
            <button
              onClick={handleRegenerate}
              disabled={generating}
              className="px-4 py-2 rounded-lg bg-[#14532D] hover:bg-[#166534] text-white text-xs font-medium flex items-center gap-2 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {generating ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{generating ? 'Running AI Workflow...' : 'Run AI Prep Analysis'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Mode & Summary Strip */}
      <div className="border border-slate-200 rounded-xl bg-[#F8FAF9] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
          <div>
            <span className="text-slate-500">Service Day: </span>
            <span className="font-semibold text-slate-900">
              {targetDate} ({dayOfWeek})
            </span>
          </div>
          <div>
            <span className="text-slate-500">Predicted Total Demand: </span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {totalPredicted} portions
            </span>
          </div>
          <div>
            <span className="text-slate-500">Recommended Total Prep: </span>
            <span className="font-mono font-semibold text-[#14532D] tabular-nums">
              {totalRecommended} portions
            </span>
          </div>
          <div>
            <span className="text-slate-500">Over-Prep Buffer Trimmed: </span>
            <span className="font-mono font-semibold text-[#EA580C] tabular-nums">
              {avoidedOverPrep} portions
            </span>
          </div>
        </div>
        <div className="text-xs font-mono text-slate-600 shrink-0">
          {geminiActive ? 'Live Gemini AI + Deterministic Core' : 'Deterministic Baseline Mode'}
        </div>
      </div>

      {(error || aiNotice) && (
        <div className="border border-amber-200 bg-amber-50 rounded-xl p-3.5 text-xs text-amber-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-[#EA580C] shrink-0" />
          <span>{error || aiNotice}</span>
        </div>
      )}

      {/* Recommendations List */}
      {loading ? (
        <div className="space-y-3 animate-pulse">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-24 border border-slate-200 rounded-xl bg-slate-50" />
          ))}
        </div>
      ) : recommendations.length === 0 ? (
        <div className="border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-slate-800">
            No prep recommendations generated for {targetDate}.
          </p>
          {canApprove && (
            <button
              onClick={handleRegenerate}
              className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-medium cursor-pointer"
            >
              Generate Prep Plan
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {recommendations.map((rec) => {
            const isExpanded = expandedId === rec.id;
            const isEditing = editingId === rec.id;
            const effectiveQty = rec.approvedQty ?? rec.recommendedQty;
            const hasShortage = rec.surplusOrShortage < 0;

            return (
              <div
                key={rec.id}
                className="border border-slate-200 rounded-xl bg-white overflow-hidden"
              >
                <div className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  {/* Left: Item & Reason */}
                  <div className="space-y-1.5 max-w-2xl">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="text-base font-semibold text-slate-900">
                        {rec.menuItemName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{rec.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {rec.confidenceLevel}% confidence
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-medium capitalize ${
                          rec.status === 'accepted' || rec.status === 'completed'
                            ? 'text-[#14532D]'
                            : rec.status === 'rejected'
                              ? 'text-red-600'
                              : rec.status === 'edited'
                                ? 'text-[#EA580C]'
                                : 'text-slate-600'
                        }`}
                      >
                        Status: {rec.status}
                      </span>
                    </div>

                    <p className="text-sm text-slate-600 leading-relaxed">
                      {rec.reason}
                    </p>

                    <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
                      <span
                        className={
                          hasShortage ? 'text-[#EA580C] font-medium' : 'text-[#14532D]'
                        }
                      >
                        {hasShortage
                          ? `Stock constraint: ${rec.surplusOrShortage} portions below target`
                          : `Ingredient buffer: +${rec.surplusOrShortage} portions available`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : rec.id)}
                        className="text-slate-600 hover:text-slate-900 font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>
                          Ingredients ({rec.requiredIngredients.length})
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Right: Quantities & Actions */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-5 shrink-0">
                    <div className="flex items-center gap-6 border-t sm:border-t-0 pt-3 sm:pt-0 border-slate-100">
                      <div>
                        <div className="text-[11px] text-slate-500">Predicted Demand</div>
                        <div className="text-xl font-bold font-mono tabular-nums text-slate-700">
                          {rec.predictedDemand}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">Recommended Prep</div>
                        <div className="text-xl font-bold font-mono tabular-nums text-[#14532D]">
                          {effectiveQty}
                        </div>
                      </div>
                    </div>

                    {isEditing ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={0}
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          className="w-20 px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
                        />
                        <button
                          onClick={() => handleDecision(rec.id, 'edited', Number(editValue))}
                          disabled={submittingAction}
                          className="px-3 py-1.5 rounded-lg bg-[#14532D] text-white text-xs font-medium cursor-pointer"
                        >
                          Save
                        </button>
                        <button
                          onClick={() => setEditingId(null)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        {canApprove && rec.status !== 'completed' && (
                          <>
                            <button
                              onClick={() => handleDecision(rec.id, 'accepted')}
                              disabled={submittingAction}
                              className="px-3 py-2 rounded-lg bg-[#14532D] hover:bg-[#166534] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Accept</span>
                            </button>
                            <button
                              onClick={() => {
                                setEditingId(rec.id);
                                setEditValue(String(effectiveQty));
                              }}
                              className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Edit Qty</span>
                            </button>
                            <button
                              onClick={() => handleDecision(rec.id, 'rejected')}
                              disabled={submittingAction}
                              className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-red-50 text-red-700 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>Reject</span>
                            </button>
                          </>
                        )}

                        {rec.status !== 'completed' && rec.status !== 'rejected' && (
                          <button
                            onClick={() => {
                              setCompletingRec(rec);
                              setActualPreparedInput(String(effectiveQty));
                              setActualSoldInput(String(rec.predictedDemand));
                            }}
                            className="px-3 py-2 rounded-lg border border-[#14532D]/30 bg-[#F8FAF9] hover:bg-emerald-50 text-[#14532D] text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <ClipboardCheck className="w-3.5 h-3.5" />
                            <span>Log Actuals</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Expanded Ingredient Requirements Table */}
                {isExpanded && (
                  <div className="border-t border-slate-200 bg-[#F8FAF9] px-5 py-4">
                    <div className="text-xs font-semibold text-slate-700 mb-2">
                      Required vs Available Ingredients (for {rec.recommendedQty} portions)
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-2 pr-4 font-medium">Ingredient</th>
                            <th className="py-2 pr-4 font-medium text-right">Per Portion</th>
                            <th className="py-2 pr-4 font-medium text-right">Total Required</th>
                            <th className="py-2 pr-4 font-medium text-right">Available Stock</th>
                            <th className="py-2 pr-4 font-medium">Expiry</th>
                            <th className="py-2 font-medium">Stock Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/70">
                          {rec.requiredIngredients.map((ing) => (
                            <tr key={ing.ingredientId}>
                              <td className="py-2 pr-4 font-medium text-slate-800">
                                {ing.name}
                              </td>
                              <td className="py-2 pr-4 text-right font-mono tabular-nums text-slate-600">
                                {ing.requiredPerPortion} {ing.unit}
                              </td>
                              <td className="py-2 pr-4 text-right font-mono tabular-nums text-slate-900 font-medium">
                                {ing.totalRequired} {ing.unit}
                              </td>
                              <td className="py-2 pr-4 text-right font-mono tabular-nums text-slate-900">
                                {ing.availableQuantity} {ing.unit}
                              </td>
                              <td className="py-2 pr-4 font-mono tabular-nums text-slate-600">
                                {ing.expiryDate}
                              </td>
                              <td className="py-2">
                                <span
                                  className={
                                    ing.status === 'shortage'
                                      ? 'text-red-700 font-medium'
                                      : ing.status === 'expiring_soon' || ing.status === 'low'
                                        ? 'text-[#EA580C] font-medium'
                                        : 'text-[#14532D]'
                                  }
                                >
                                  {ing.status === 'shortage'
                                    ? 'Shortage'
                                    : ing.status === 'expiring_soon'
                                      ? 'Use First (Expiring)'
                                      : ing.status === 'low'
                                        ? 'Low Stock'
                                        : 'Sufficient'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Feedback & Learning History Table */}
      <div className="border border-slate-200 rounded-xl bg-white p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Forecast Calibration &amp; Learning Loop
          </h2>
          <p className="text-xs text-slate-500">
            Completed prep cycles track actual prepared, sold, and leftover quantities so the agent adjusts future predictions.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 pr-4 font-medium">Date</th>
                <th className="py-2.5 pr-4 font-medium">Menu Item</th>
                <th className="py-2.5 pr-4 font-medium text-right">Predicted</th>
                <th className="py-2.5 pr-4 font-medium text-right">Prepared</th>
                <th className="py-2.5 pr-4 font-medium text-right">Actual Sold</th>
                <th className="py-2.5 pr-4 font-medium text-right">Leftover</th>
                <th className="py-2.5 font-medium text-right">Forecast Error</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.map((h) => (
                <tr key={h.id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-600">
                    {h.targetDate}
                  </td>
                  <td className="py-2.5 pr-4 font-medium text-slate-900">
                    {h.menuItemName}
                  </td>
                  <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-slate-600">
                    {h.predictedDemand}
                  </td>
                  <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-slate-900">
                    {h.actualPreparedQty ?? '-'}
                  </td>
                  <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-[#14532D] font-medium">
                    {h.actualSoldQty ?? '-'}
                  </td>
                  <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-[#EA580C]">
                    {h.leftoverQty ?? 0}
                  </td>
                  <td className="py-2.5 text-right font-mono tabular-nums text-slate-700">
                    {h.forecastErrorRate !== null
                      ? `${(h.forecastErrorRate * 100).toFixed(1)}%`
                      : '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Log Actual Prepared & Sold Quantities */}
      {completingRec && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  Log Service Actuals
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {completingRec.menuItemName} · {completingRec.targetDate}
                </p>
              </div>
              <button
                onClick={() => setCompletingRec(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Recording actual preparation automatically deducts recipe ingredients from
              inventory, logs any leftovers as waste, and calibrates future forecasts.
            </p>

            <form onSubmit={handleCompleteSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Actual Prepared Quantity (portions)
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={actualPreparedInput}
                  onChange={(e) => setActualPreparedInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Actual Sold Quantity (portions)
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={actualSoldInput}
                  onChange={(e) => setActualSoldInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCompletingRec(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingAction}
                  className="px-4 py-2 rounded-lg bg-[#14532D] hover:bg-[#166534] text-white text-xs font-medium cursor-pointer disabled:opacity-60"
                >
                  {submittingAction ? 'Saving...' : 'Save & Update Inventory'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
