import {
  AlertTriangle,
  Bell,
  Bot,
  ClipboardList,
  Database,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  Menu,
  Package,
  RotateCcw,
  ShieldAlert,
  Truck,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { AgentsPage } from './components/AgentsPage';
import { AuthPage } from './components/AuthPage';
import { DashboardPage, type NavPageId } from './components/DashboardPage';
import { EmergenciesPage } from './components/EmergenciesPage';
import { EmergencyMapPage } from './components/EmergencyMapPage';
import { OrdersPage } from './components/OrdersPage';
import { ResourcesPage } from './components/ResourcesPage';
import { formatShortTime, SemanticStatus } from './components/StatusText';
import { VehiclesPage } from './components/VehiclesPage';
import {
  getCurrentSession,
  loadAllData,
  markAllNotificationsRead,
  markNotificationRead,
  resetDemonstrationData,
  signOutUser,
  subscribeToAuthChanges,
  subscribeToLiveUpdates,
} from './lib/dataService';
import { isSupabaseConfigured } from './lib/supabase';
import type { AppDatabaseState, Profile } from './types/domain';

const NAV_ITEMS: Array<{
  id: NavPageId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'emergencies', label: 'Emergencies', icon: AlertTriangle },
  { id: 'resources', label: 'Resources & Suppliers', icon: Package },
  { id: 'orders', label: 'Relief Orders', icon: ClipboardList },
  { id: 'vehicles', label: 'Vehicles & Deliveries', icon: Truck },
  { id: 'map', label: 'Emergency Map', icon: MapIcon },
  { id: 'agents', label: 'AI Agent Monitoring', icon: Bot },
];

export default function App() {
  const [user, setUser] = useState<Profile | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [activePage, setActivePage] = useState<NavPageId>('dashboard');
  const [db, setDb] = useState<AppDatabaseState | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  const refreshData = useCallback(async () => {
    try {
      const data = await loadAllData();
      setDb(data);
      setConnectionError(null);
    } catch (err) {
      setConnectionError(
        err instanceof Error
          ? err.message
          : 'Unable to reach Supabase server. Please check your configuration.'
      );
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const { profile, error } = await getCurrentSession();
      if (!mounted) return;
      setUser(profile);
      setConnectionError(error);
      setAuthChecked(true);
      if (profile) {
        await refreshData();
      }
    })();

    const unsubscribeAuth = subscribeToAuthChanges((nextProfile, authErr) => {
      if (!mounted) return;
      if (authErr) {
        setConnectionError(authErr);
      }
      setUser(nextProfile);
      if (nextProfile) {
        void refreshData();
      } else {
        setDb(null);
      }
    });

    return () => {
      mounted = false;
      unsubscribeAuth();
    };
  }, [refreshData]);

  useEffect(() => {
    if (!user) return;
    const unsubscribeLive = subscribeToLiveUpdates(() => {
      void refreshData();
    });
    return () => {
      unsubscribeLive();
    };
  }, [user, refreshData]);

  function showToast(msg: string) {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 4500);
  }

  async function handleAuthenticated(profile: Profile) {
    setConnectionError(null);
    setUser(profile);
    await refreshData();
  }

  async function handleLogout() {
    await signOutUser();
    setUser(null);
    setDb(null);
  }

  async function handleResetDemo() {
    const fresh = await resetDemonstrationData();
    setDb(fresh);
    showToast('Demonstration dataset restored to initial state.');
  }

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#0B1528] flex items-center justify-center text-white text-sm">
        Loading Relief Flow...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthPage
        onAuthenticated={handleAuthenticated}
        connectionError={connectionError}
      />
    );
  }

  const unreadNotifications =
    db?.notifications.filter((n) => !n.is_read) ?? [];
  const activeNavTitle =
    NAV_ITEMS.find((n) => n.id === activePage)?.label ?? 'Dashboard';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Dark Navy Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 w-64 bg-[#0B1528] text-slate-200 flex flex-col justify-between transition-transform duration-150 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div>
          <div className="h-16 px-5 border-b border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded bg-white text-[#0B1528] flex items-center justify-center shrink-0">
                <ShieldAlert className="w-4 h-4" aria-hidden="true" />
              </div>
              <span className="font-display text-base font-bold text-white whitespace-nowrap">
                Relief Flow
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="lg:hidden text-slate-400 hover:text-white p-1"
              aria-label="Close navigation"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="p-3 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActivePage(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-white text-[#0B1528]'
                      : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Footer: Persistence Mode + User + Logout */}
        <div className="p-4 border-t border-slate-800 space-y-3 text-xs">
          <div className="flex items-center gap-2 text-slate-400">
            <Database className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {isSupabaseConfigured
                ? 'Supabase Live Database'
                : 'Simulated Local Store'}
            </span>
          </div>

          {!isSupabaseConfigured && (
            <button
              type="button"
              onClick={handleResetDemo}
              className="w-full py-1.5 px-2.5 border border-slate-700 hover:bg-slate-800 text-slate-300 rounded flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset Demo Data</span>
            </button>
          )}

          <div className="pt-2 border-t border-slate-800 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="font-medium text-white truncate">{user.full_name}</p>
              <p className="text-slate-400">
                {user.role === 'administrator'
                  ? 'Administrator · Full Access'
                  : 'Relief Coordinator'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign Out"
              aria-label="Sign Out"
              className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 text-slate-700 hover:bg-slate-100 rounded"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-lg font-semibold text-slate-900 truncate">
              {activeNavTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <span
              title={
                user.role === 'administrator'
                  ? 'Administrator permissions: can delete emergencies, suppliers, and vehicles'
                  : 'Relief Coordinator permissions: operational planning and approvals'
              }
              className={`hidden md:inline-flex items-center px-2.5 py-1 rounded border text-[11px] font-medium whitespace-nowrap ${
                user.role === 'administrator'
                  ? 'border-slate-300 bg-slate-100 text-slate-900'
                  : 'border-slate-200 bg-slate-50 text-slate-600'
              }`}
            >
              {user.role === 'administrator'
                ? 'Administrator'
                : 'Relief Coordinator'}
            </span>

            <button
              type="button"
              onClick={() => setNotificationsOpen((prev) => !prev)}
              className="relative px-3 py-1.5 border border-slate-200 rounded hover:bg-slate-50 flex items-center gap-2 text-xs font-medium text-slate-700 whitespace-nowrap"
            >
              <Bell className="w-4 h-4 text-slate-700" aria-hidden="true" />
              <span>Alerts</span>
              {unreadNotifications.length > 0 && (
                <span className="px-1.5 py-0.5 bg-red-600 text-white text-[11px] font-mono rounded">
                  {unreadNotifications.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActivePage('agents')}
              className="hidden sm:inline-flex px-3.5 py-1.5 bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-medium rounded whitespace-nowrap"
            >
              Run AI Agents
            </button>
          </div>
        </header>

        {/* Supabase Unreachable / Error Alert */}
        {connectionError && (
          <div
            role="alert"
            className="mx-4 lg:mx-8 mt-4 p-3 rounded border border-red-200 bg-red-50 text-sm text-red-800 flex items-center justify-between gap-3"
          >
            <span>{connectionError}</span>
            <button
              type="button"
              onClick={() => void refreshData()}
              className="px-2.5 py-1 text-xs font-medium border border-red-300 bg-white hover:bg-red-100 text-red-900 rounded whitespace-nowrap"
            >
              Retry
            </button>
          </div>
        )}

        {/* Action Toast Banner */}
        {toastMessage && (
          <div className="mx-4 lg:mx-8 mt-4 p-3 rounded border border-green-200 bg-green-50 text-sm text-green-900 flex items-center justify-between">
            <span>{toastMessage}</span>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              className="text-green-700 hover:text-green-900 text-xs font-medium"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Notifications Drawer */}
        {notificationsOpen && db && (
          <div className="mx-4 lg:mx-8 mt-4 bg-white border border-slate-200 rounded p-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Operational Notifications ({unreadNotifications.length} unread)
              </h2>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={async () => {
                    await markAllNotificationsRead();
                    await refreshData();
                  }}
                  className="text-xs font-medium text-[#0F172A] hover:underline"
                >
                  Mark all read
                </button>
                <button
                  type="button"
                  onClick={() => setNotificationsOpen(false)}
                  className="text-xs text-slate-500 hover:text-slate-800"
                >
                  Close
                </button>
              </div>
            </div>
            <div className="mt-2 max-h-72 overflow-y-auto divide-y divide-slate-100">
              {db.notifications.map((n) => (
                <div
                  key={n.id}
                  className={`py-2.5 flex items-start justify-between gap-3 ${
                    n.is_read ? 'opacity-65' : ''
                  }`}
                >
                  <div>
                    <p className="text-xs font-semibold text-slate-900">
                      {n.title}
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                    <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                      {formatShortTime(n.created_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <SemanticStatus
                      label={n.severity}
                      tone={
                        n.severity === 'critical'
                          ? 'critical'
                          : n.severity === 'warning'
                          ? 'warning'
                          : n.severity === 'success'
                          ? 'success'
                          : 'info'
                      }
                    />
                    {!n.is_read && (
                      <button
                        type="button"
                        onClick={async () => {
                          await markNotificationRead(n.id);
                          await refreshData();
                        }}
                        className="text-xs text-slate-600 hover:text-slate-900 underline"
                      >
                        Read
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Active Page Viewport */}
        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">
          {!db ? (
            <div className="bg-white border border-slate-200 rounded p-8 text-center text-sm text-slate-500">
              Loading operational data...
            </div>
          ) : activePage === 'dashboard' ? (
            <DashboardPage db={db} onNavigate={setActivePage} />
          ) : activePage === 'emergencies' ? (
            <EmergenciesPage
              emergencies={db.emergencies}
              currentUser={user}
              onRefresh={refreshData}
              onWorkflowExecuted={showToast}
            />
          ) : activePage === 'resources' ? (
            <ResourcesPage
              suppliers={db.suppliers}
              resources={db.resources}
              emergencies={db.emergencies}
              currentUser={user}
              onRefresh={refreshData}
              onActionMessage={showToast}
            />
          ) : activePage === 'orders' ? (
            <OrdersPage
              orders={db.relief_orders}
              orderItems={db.order_items}
              emergencies={db.emergencies}
              suppliers={db.suppliers}
              resources={db.resources}
              vehicles={db.vehicles}
              currentUser={user}
              onRefresh={refreshData}
              onActionMessage={showToast}
            />
          ) : activePage === 'vehicles' ? (
            <VehiclesPage
              vehicles={db.vehicles}
              deliveries={db.deliveries}
              orders={db.relief_orders}
              emergencies={db.emergencies}
              currentUser={user}
              onRefresh={refreshData}
              onActionMessage={showToast}
            />
          ) : activePage === 'map' ? (
            <EmergencyMapPage
              emergencies={db.emergencies}
              suppliers={db.suppliers}
              vehicles={db.vehicles}
              orders={db.relief_orders}
              roadReports={db.road_reports}
              currentUser={user}
              onRefresh={refreshData}
              onActionMessage={showToast}
            />
          ) : (
            <AgentsPage
              emergencies={db.emergencies}
              resources={db.resources}
              suppliers={db.suppliers}
              vehicles={db.vehicles}
              roadReports={db.road_reports}
              agentLogs={db.agent_logs}
              currentUser={user}
              onRefresh={refreshData}
              onWorkflowExecuted={showToast}
            />
          )}
        </main>
      </div>
    </div>
  );
}
