import { useEffect, useState } from 'react';
import { Check, RefreshCw, Shield, Sparkles, AlertTriangle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { AppUser, UserRole } from '../types';

interface RestaurantSettings {
  id: number;
  restaurantName: string;
  wasteTargetPct: number;
  safetyBufferPct: number;
  currency: string;
  openDaysPerWeek: number;
  eventCalendarNotes: string;
}

export function SettingsView() {
  const { apiFetch, appUser } = useAuth();
  const [settings, setSettings] = useState<RestaurantSettings | null>(null);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isAdmin = appUser?.role === 'admin';

  const loadSettings = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await apiFetch<{
        settings: RestaurantSettings;
        users: AppUser[];
        geminiConfigured: boolean;
      }>('/api/settings');
      setSettings(data.settings);
      setUsers(data.users || []);
      setGeminiConfigured(data.geminiConfigured);
    } catch (err: any) {
      setError(err?.message || 'Failed to load settings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    try {
      setSaving(true);
      setMessage(null);
      setError(null);
      const updated = await apiFetch<RestaurantSettings>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify(settings),
      });
      setSettings(updated);
      setMessage('Restaurant kitchen settings saved.');
    } catch (err: any) {
      setError(err?.message || 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const handleRoleChange = async (userId: number, role: UserRole) => {
    try {
      setError(null);
      await apiFetch(`/api/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      await loadSettings();
      setMessage('Team member role updated.');
    } catch (err: any) {
      setError(err?.message || 'Failed to update role');
    }
  };

  const handleResetDemo = async () => {
    try {
      setResetting(true);
      setMessage(null);
      await apiFetch('/api/admin/reset-demo', { method: 'POST' });
      setMessage('Demo restaurant dataset refreshed with current dates.');
    } catch (err: any) {
      setError(err?.message || 'Failed to reset demo data');
    } finally {
      setResetting(false);
    }
  };

  if (loading && !settings) {
    return (
      <div className="h-64 rounded-xl border border-slate-200 bg-slate-50 animate-pulse" />
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Settings &amp; Access Control
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Configure kitchen prep buffers, seasonal event context, AI configuration status, and staff roles.
        </p>
      </div>

      {message && (
        <div className="border border-emerald-200 bg-emerald-50 rounded-xl p-3 text-xs text-[#14532D] flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div className="border border-red-200 bg-red-50 rounded-xl p-3 text-xs text-red-800">
          {error}
        </div>
      )}

      {/* AI & Database Setup Status */}
      <div className="border border-slate-200 rounded-xl bg-white p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#14532D]" />
            <h2 className="text-base font-semibold text-slate-900">
              AI &amp; Database Integration Status
            </h2>
          </div>
          <span
            className={`text-xs font-mono font-medium ${
              geminiConfigured ? 'text-[#14532D]' : 'text-[#EA580C]'
            }`}
          >
            {geminiConfigured ? 'Live Gemini AI Active' : 'Deterministic Demo Mode'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="border border-slate-200 rounded-lg p-3.5 bg-[#F8FAF9]">
            <div className="font-medium text-slate-900">PostgreSQL Database</div>
            <p className="text-slate-600 mt-1">
              Connected to Cloud SQL PostgreSQL via Drizzle ORM with all 10 tables active.
            </p>
          </div>
          <div className="border border-slate-200 rounded-lg p-3.5 bg-[#F8FAF9]">
            <div className="font-medium text-slate-900">AI Reasoning Engine</div>
            {geminiConfigured ? (
              <p className="text-slate-600 mt-1">
                Server-side Gemini integration is active for contextual prep reasoning and PrepWise AI chat.
              </p>
            ) : (
              <div className="text-[#EA580C] mt-1 flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  GEMINI_API_KEY is missing in Secrets. Add GEMINI_API_KEY in AI Studio
                  Settings &gt; Secrets to enable live Gemini AI analysis.
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Restaurant Parameters Form */}
      {settings && (
        <form
          onSubmit={handleSaveSettings}
          className="border border-slate-200 rounded-xl bg-white p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Kitchen Forecasting Parameters
            </h2>
            {!isAdmin && (
              <span className="text-xs text-slate-500">
                Admin role required to edit
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Restaurant Name
              </label>
              <input
                disabled={!isAdmin}
                value={settings.restaurantName}
                onChange={(e) =>
                  setSettings({ ...settings, restaurantName: e.target.value })
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Currency
              </label>
              <input
                disabled={!isAdmin}
                value={settings.currency}
                onChange={(e) => setSettings({ ...settings, currency: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Max Waste Target (%)
              </label>
              <input
                type="number"
                step="0.5"
                disabled={!isAdmin}
                value={settings.wasteTargetPct}
                onChange={(e) =>
                  setSettings({ ...settings, wasteTargetPct: Number(e.target.value) })
                }
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Prep Safety Buffer (%)
              </label>
              <input
                type="number"
                step="0.5"
                disabled={!isAdmin}
                value={settings.safetyBufferPct}
                onChange={(e) =>
                  setSettings({ ...settings, safetyBufferPct: Number(e.target.value) })
                }
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Seasonal Events &amp; Local Calendar Context (used by AI Agent)
            </label>
            <textarea
              rows={3}
              disabled={!isAdmin}
              value={settings.eventCalendarNotes}
              onChange={(e) =>
                setSettings({ ...settings, eventCalendarNotes: e.target.value })
              }
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>

          {isAdmin && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={handleResetDemo}
                disabled={resetting}
                className="px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${resetting ? 'animate-spin' : ''}`} />
                <span>{resetting ? 'Resetting...' : 'Reset Demo Data'}</span>
              </button>

              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-[#14532D] hover:bg-[#166534] text-white text-xs font-medium cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          )}
        </form>
      )}

      {/* Team & Role Access Table (Admin Only) */}
      {isAdmin && (
        <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#14532D]" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Team &amp; Role-Based Access Control
              </h2>
              <p className="text-xs text-slate-500">
                Assign Admin, Manager, or Kitchen Staff permissions across authenticated users.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#F8FAF9] border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-4 font-medium">User</th>
                  <th className="py-2.5 px-4 font-medium">Email</th>
                  <th className="py-2.5 px-4 font-medium">Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      {u.displayName || 'Team Member'}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-600">{u.email}</td>
                    <td className="py-2.5 px-4">
                      <select
                        value={u.role}
                        onChange={(e) =>
                          handleRoleChange(u.id, e.target.value as UserRole)
                        }
                        className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                      >
                        <option value="admin">Admin</option>
                        <option value="manager">Manager</option>
                        <option value="kitchen_staff">Kitchen Staff</option>
                      </select>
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
}
