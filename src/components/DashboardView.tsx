import { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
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
import {
  ArrowRight,
  DollarSign,
  Package,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Trash2,
  TrendingDown,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { DashboardData, NavSection } from '../types';

export function DashboardView({
  onNavigate,
}: {
  onNavigate: (section: NavSection) => void;
}) {
  const { apiFetch } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiFetch<DashboardData>('/api/dashboard');
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Failed to load dashboard metrics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-28 rounded-xl border border-slate-200 bg-slate-50" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-80 rounded-xl border border-slate-200 bg-slate-50" />
          <div className="h-80 rounded-xl border border-slate-200 bg-slate-50" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="border border-red-200 bg-red-50 rounded-xl p-6 text-sm text-red-800 flex items-center justify-between gap-4">
        <div>
          <p className="font-semibold">Unable to load dashboard</p>
          <p className="text-xs mt-1">{error}</p>
        </div>
        <button
          onClick={loadDashboard}
          className="px-4 py-2 rounded-lg bg-white border border-red-200 text-red-800 text-xs font-medium hover:bg-red-100 transition-colors shrink-0 cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) return null;

  const { kpis, charts } = data;

  return (
    <div className="space-y-8">
      {/* Top Action Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Kitchen Operations Overview
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Real-time sales velocity, tomorrow&apos;s prep demand, inventory alerts, and waste savings.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={loadDashboard}
            className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            onClick={() => onNavigate('prep')}
            className="px-4 py-2 rounded-lg bg-[#14532D] hover:bg-[#166534] text-white text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Review AI Prep Plan</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Missing API Key Banner */}
      {!data.geminiConfigured && (
        <div className="border border-amber-200 bg-amber-50/70 rounded-xl px-4 py-3 flex items-start sm:items-center justify-between gap-4 text-xs text-amber-900">
          <div className="flex items-start sm:items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-[#EA580C] shrink-0 mt-0.5 sm:mt-0" />
            <span>
              <strong>Deterministic Demo Mode:</strong> GEMINI_API_KEY is not configured in
              Settings &gt; Secrets. Predictions use historical weighted baselines without live LLM reasoning.
            </span>
          </div>
          <button
            onClick={() => onNavigate('settings')}
            className="text-xs font-semibold text-[#EA580C] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Setup Guide
          </button>
        </div>
      )}

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        <div className="border border-slate-200 rounded-xl bg-white p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Today&apos;s Total Sales</span>
            <ShoppingBag className="w-4 h-4 text-[#14532D]" />
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              ${kpis.todaysTotalSales.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              {kpis.todaysPortionsSold} portions sold
            </span>
          </div>
        </div>

        <div className="border border-slate-200 rounded-xl bg-white p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Predicted Food Demand (Tomorrow)</span>
            <Sparkles className="w-4 h-4 text-[#14532D]" />
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {kpis.predictedFoodDemand.toLocaleString()} portions
            </span>
            <span className="text-xs text-[#14532D] font-medium tabular-nums">
              Prep target: {kpis.recommendedPrepTotal}
            </span>
          </div>
        </div>

        <div className="border border-slate-200 rounded-xl bg-white p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Current Inventory</span>
            <Package className="w-4 h-4 text-[#14532D]" />
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              ${kpis.currentInventoryValue.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </span>
            <span className="text-xs text-[#EA580C] font-medium tabular-nums">
              {kpis.lowStockCount} low · {kpis.expiringSoonCount} expiring
            </span>
          </div>
        </div>

        <div className="border border-slate-200 rounded-xl bg-white p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Estimated Food Waste (7d)</span>
            <Trash2 className="w-4 h-4 text-[#EA580C]" />
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              ${kpis.estimatedFoodWasteCost.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              {kpis.estimatedFoodWastePortions} portions logged
            </span>
          </div>
        </div>

        <div className="border border-slate-200 rounded-xl bg-white p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Waste Reduction Percentage (14d)</span>
            <TrendingDown className="w-4 h-4 text-[#14532D]" />
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-[#14532D]">
              {kpis.wasteReductionPct >= 0 ? `-${kpis.wasteReductionPct}%` : `+${Math.abs(kpis.wasteReductionPct)}%`}
            </span>
            <span className="text-xs text-slate-500">
              vs prior 14-day cycle
            </span>
          </div>
        </div>

        <div className="border border-slate-200 rounded-xl bg-[#F8FAF9] p-5">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>Estimated Cost Savings</span>
            <DollarSign className="w-4 h-4 text-[#14532D]" />
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-[#14532D]">
              ${kpis.estimatedCostSavings.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </span>
            <span className="text-xs text-slate-500">
              Avoided over-prep &amp; spoilage
            </span>
          </div>
        </div>
      </div>

      {/* Interactive Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Chart 1: Daily Sales Trends */}
        <div className="border border-slate-200 rounded-xl bg-white p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Daily Sales Trends</h2>
              <p className="text-xs text-slate-500">14-day revenue trajectory (USD)</p>
            </div>
            <button
              onClick={() => onNavigate('sales')}
              className="text-xs text-[#14532D] font-medium hover:underline cursor-pointer"
            >
              View Sales
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={charts.dailySalesTrends}>
                <defs>
                  <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#14532D" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#14532D" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} tickFormatter={(v) => `$${v}`} />
                <Tooltip
                  formatter={(value: any) => [`$${Number(value).toFixed(2)}`, 'Revenue']}
                  contentStyle={{ borderRadius: '8px', borderColor: '#E2E8F0', fontSize: '12px' }}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#14532D"
                  strokeWidth={2}
                  fill="url(#salesFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Food Waste Trends */}
        <div className="border border-slate-200 rounded-xl bg-white p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Food Waste Trends</h2>
              <p className="text-xs text-slate-500">28-day waste cost reduction trajectory (USD)</p>
            </div>
            <button
              onClick={() => onNavigate('waste')}
              className="text-xs text-[#EA580C] font-medium hover:underline cursor-pointer"
            >
              Waste Log
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.foodWasteTrends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} tickFormatter={(v) => `$${v}`} />
                <Tooltip
                  formatter={(value: any) => [`$${Number(value).toFixed(2)}`, 'Waste Loss']}
                  contentStyle={{ borderRadius: '8px', borderColor: '#E2E8F0', fontSize: '12px' }}
                />
                <Bar dataKey="wasteCost" name="Waste Cost ($)" fill="#EA580C" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 3: Ingredient Consumption */}
        <div className="border border-slate-200 rounded-xl bg-white p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Ingredient Consumption vs Stock
              </h2>
              <p className="text-xs text-slate-500">Available stock vs 3-day projected usage</p>
            </div>
            <button
              onClick={() => onNavigate('inventory')}
              className="text-xs text-[#14532D] font-medium hover:underline cursor-pointer"
            >
              Inventory
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.ingredientConsumption}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip
                  contentStyle={{ borderRadius: '8px', borderColor: '#E2E8F0', fontSize: '12px' }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="available" name="Available Stock" fill="#14532D" radius={[4, 4, 0, 0]} />
                <Bar
                  dataKey="projected3DayUse"
                  name="3-Day Projected Need"
                  fill="#F97316"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 4: Predicted vs Actual Demand */}
        <div className="border border-slate-200 rounded-xl bg-white p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Predicted vs Actual Demand
              </h2>
              <p className="text-xs text-slate-500">14-day forecast accuracy calibration (portions)</p>
            </div>
            <button
              onClick={() => onNavigate('forecasting')}
              className="text-xs text-[#14532D] font-medium hover:underline cursor-pointer"
            >
              Forecasts
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={charts.predictedVsActual}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip
                  contentStyle={{ borderRadius: '8px', borderColor: '#E2E8F0', fontSize: '12px' }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line
                  type="monotone"
                  dataKey="actual"
                  name="Actual Sold"
                  stroke="#14532D"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                />
                <Line
                  type="monotone"
                  dataKey="predicted"
                  name="Predicted Demand"
                  stroke="#EA580C"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={{ r: 2.5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
