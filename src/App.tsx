/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import {
  BarChart3,
  Bot,
  ChefHat,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Settings,
  Sparkles,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SignInScreen } from './components/SignInScreen';
import { DashboardView } from './components/DashboardView';
import { PrepRecommendationsView } from './components/PrepRecommendationsView';
import { SalesAnalyticsView } from './components/SalesAnalyticsView';
import { InventoryManagementView } from './components/InventoryManagementView';
import { WasteTrackingView } from './components/WasteTrackingView';
import { DemandForecastingView } from './components/DemandForecastingView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { PrepWiseChatDrawer } from './components/PrepWiseChatDrawer';
import type { NavSection } from './types';

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'prep', label: 'AI Prep Recommendations', icon: Sparkles },
  { id: 'sales', label: 'Sales Analytics', icon: BarChart3 },
  { id: 'inventory', label: 'Inventory Management', icon: Package },
  { id: 'waste', label: 'Waste Tracking', icon: Trash2 },
  { id: 'forecasting', label: 'Demand Forecasting', icon: TrendingUp },
  { id: 'reports', label: 'Reports', icon: FileSpreadsheet },
  { id: 'settings', label: 'Settings', icon: Settings },
];

function WorkspaceShell() {
  const { firebaseUser, appUser, loading, logout } = useAuth();
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center text-sm text-slate-500">
        Initializing PrepWise kitchen workspace...
      </div>
    );
  }

  if (!firebaseUser || !appUser) {
    return <SignInScreen />;
  }

  const activeNavLabel =
    NAV_ITEMS.find((n) => n.id === activeSection)?.label || 'Dashboard';

  const roleLabel =
    appUser.role === 'admin'
      ? 'Admin'
      : appUser.role === 'kitchen_staff'
        ? 'Kitchen Staff'
        : 'Manager';

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-[#F8FAF9] border-r border-slate-200">
      {/* Brand */}
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#14532D] text-white flex items-center justify-center shrink-0">
            <ChefHat className="w-4 h-4" />
          </div>
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            PrepWise
          </span>
        </div>
        <button
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden text-slate-500 hover:text-slate-900 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                setActiveSection(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors text-left cursor-pointer ${
                active
                  ? 'bg-[#14532D] text-white'
                  : 'text-slate-700 hover:bg-slate-200/60 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* User & Sign Out */}
      <div className="p-4 border-t border-slate-200 space-y-3">
        <div className="text-xs">
          <div className="font-semibold text-slate-900 truncate">
            {appUser.displayName || appUser.email}
          </div>
          <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
            <span className="text-[#14532D] font-medium">{roleLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{appUser.email}</span>
          </div>
        </div>
        <button
          onClick={logout}
          className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-medium text-slate-700 flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-white text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-64 max-w-[80vw] h-full z-10">
            {renderSidebarContent()}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-8 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-xs text-slate-500 flex items-center gap-2 truncate">
              <span className="hidden sm:inline">Restaurant Prep Waste Reducer</span>
              <span className="hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 truncate">
                {activeNavLabel}
              </span>
            </div>
          </div>

          <button
            onClick={() => setChatOpen(true)}
            className="px-4 py-2 rounded-lg bg-[#14532D] hover:bg-[#166534] text-white text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Bot className="w-4 h-4" />
            <span>Ask PrepWise AI</span>
          </button>
        </header>

        {/* Active View */}
        <main className="flex-1 px-4 sm:px-8 py-6 sm:py-8 max-w-[1400px] w-full mx-auto">
          {activeSection === 'dashboard' && (
            <DashboardView onNavigate={setActiveSection} />
          )}
          {activeSection === 'prep' && <PrepRecommendationsView />}
          {activeSection === 'sales' && <SalesAnalyticsView />}
          {activeSection === 'inventory' && <InventoryManagementView />}
          {activeSection === 'waste' && <WasteTrackingView />}
          {activeSection === 'forecasting' && <DemandForecastingView />}
          {activeSection === 'reports' && <ReportsView />}
          {activeSection === 'settings' && <SettingsView />}
        </main>
      </div>

      {/* PrepWise AI Assistant Drawer */}
      <PrepWiseChatDrawer open={chatOpen} onClose={() => setChatOpen(false)} />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <WorkspaceShell />
    </AuthProvider>
  );
}
