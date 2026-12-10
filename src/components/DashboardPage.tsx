import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  ClipboardList,
  MapPin,
  Package,
  Truck,
} from 'lucide-react';
import React from 'react';
import type { AppDatabaseState, ResourceCategory } from '../types/domain';
import { HistoricalBenchmarkSection } from './HistoricalBenchmarkSection';
import { formatShortTime, SemanticStatus, severityToTone } from './StatusText';

export type NavPageId =
  | 'dashboard'
  | 'emergencies'
  | 'resources'
  | 'orders'
  | 'vehicles'
  | 'map'
  | 'agents';

interface DashboardPageProps {
  db: AppDatabaseState;
  onNavigate: (page: NavPageId) => void;
}

const CATEGORIES: ResourceCategory[] = [
  'Food',
  'Drinking water',
  'Medicines',
  'First-aid kits',
  'Blankets',
  'Emergency equipment',
];

const AGENT_PIPELINE = [
  { key: 'Weather Monitoring Agent', short: '01 · Weather' },
  { key: 'Resource Allocation Agent', short: '02 · Resources' },
  { key: 'Route Optimisation Agent', short: '03 · Routing' },
  { key: 'Logistics Coordination Agent', short: '04 · Logistics' },
] as const;

export function DashboardPage({ db, onNavigate }: DashboardPageProps) {
  const activeEmergencies = db.emergencies.filter(
    (e) => e.status === 'Active' || e.status === 'Monitoring'
  );
  const totalAvailableUnits = db.resources.reduce((sum, r) => sum + r.quantity, 0);
  const pendingOrders = db.relief_orders.filter((o) => o.status === 'Pending');
  const activeVehicles = db.vehicles.filter(
    (v) => v.status === 'Assigned' || v.status === 'In Transit'
  );
  const completedDeliveries = db.relief_orders.filter(
    (o) => o.status === 'Delivered'
  );

  const criticalEmergencies = db.emergencies.filter(
    (e) => e.severity === 'Critical' && e.status !== 'Resolved'
  );
  const lowStockItems = db.resources.filter(
    (r) => r.quantity <= r.reorder_threshold
  );
  const blockedRoads = db.road_reports.filter(
    (r) => r.is_active && r.severity === 'Blocked'
  );

  const categoryTotals = CATEGORIES.map((cat) => {
    const qty = db.resources
      .filter((r) => r.category === cat)
      .reduce((acc, r) => acc + r.quantity, 0);
    const hasShortage = db.resources.some(
      (r) => r.category === cat && r.quantity <= r.reorder_threshold
    );
    return { category: cat, qty, hasShortage };
  });
  const maxCategoryQty = Math.max(1, ...categoryTotals.map((c) => c.qty));

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('emergencies')}
          className="text-left bg-white border border-slate-200 rounded p-4 hover:border-slate-400 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Active Emergencies
            </span>
            <AlertTriangle className="w-4 h-4 text-red-600" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {activeEmergencies.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {criticalEmergencies.length} critical
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('resources')}
          className="text-left bg-white border border-slate-200 rounded p-4 hover:border-slate-400 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Available Resources
            </span>
            <Package className="w-4 h-4 text-slate-700" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {totalAvailableUnits.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {lowStockItems.length} shortage(s)
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className="text-left bg-white border border-slate-200 rounded p-4 hover:border-slate-400 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Pending Requests
            </span>
            <ClipboardList className="w-4 h-4 text-orange-600" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {pendingOrders.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">Approval queue</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('vehicles')}
          className="text-left bg-white border border-slate-200 rounded p-4 hover:border-slate-400 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Active Vehicles
            </span>
            <Truck className="w-4 h-4 text-slate-700" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {activeVehicles.length}
            <span className="text-sm font-normal text-slate-400">
              {' '}
              / {db.vehicles.length}
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500">Dispatched / Transit</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className="text-left bg-white border border-slate-200 rounded p-4 hover:border-slate-400 transition-colors col-span-2 md:col-span-1"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Completed Deliveries
            </span>
            <CheckCircle2 className="w-4 h-4 text-green-600" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-green-700 tabular-nums">
            {completedDeliveries.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {db.relief_orders.length} total orders
          </p>
        </button>
      </div>

      {/* Connected 4-Agent Decision Pipeline Strip */}
      <section className="bg-white border border-slate-200 rounded p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Bot className="w-4 h-4 text-[#0F172A]" aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Multi-Agent Coordination Chain
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span className="font-mono text-slate-600 tabular-nums">
              Affected Pop.:{' '}
              <strong className="text-slate-900">
                {activeEmergencies
                  .reduce((sum, e) => sum + e.affected_population, 0)
                  .toLocaleString()}
              </strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="font-mono text-slate-600 tabular-nums">
              Active Hazards:{' '}
              <strong className="text-slate-900">
                {db.road_reports.filter((r) => r.is_active).length}
              </strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <button
              type="button"
              onClick={() => onNavigate('agents')}
              className="font-medium text-[#0F172A] hover:underline whitespace-nowrap shrink-0"
            >
              Open Agent Console
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 md:grid-cols-4 gap-3">
          {AGENT_PIPELINE.map((step, idx) => {
            const latest =
              db.agent_logs.find((l) => l.agent_name === step.key) ?? null;
            return (
              <div
                key={step.key}
                className="relative p-3.5 rounded border border-slate-200 bg-slate-50/70 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[#0F172A]">
                      {step.short}
                    </span>
                    <SemanticStatus
                      label={latest?.execution_status ?? 'Idle'}
                      tone={severityToTone(latest?.execution_status ?? 'Idle')}
                    />
                  </div>
                  <p className="mt-2 text-xs text-slate-700 line-clamp-2">
                    {latest?.recommendation ?? 'Awaiting execution'}
                  </p>
                </div>

                <div className="mt-3 pt-2 border-t border-slate-200/70 flex items-center justify-between text-[11px] font-mono text-slate-500">
                  <span>
                    {latest ? formatShortTime(latest.executed_at) : 'Idle'}
                  </span>
                  {idx < 3 && (
                    <ArrowRight
                      className="w-3.5 h-3.5 text-slate-400 hidden md:block"
                      aria-hidden="true"
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Main 2-column Grid: Critical Alerts + Essential Stock Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Critical Alerts &amp; Shortages
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('map')}
              className="text-xs font-medium text-[#0F172A] hover:underline whitespace-nowrap shrink-0 flex items-center gap-1"
            >
              <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Live Map</span>
            </button>
          </div>

          <div className="mt-3 divide-y divide-slate-100">
            {criticalEmergencies.map((em) => (
              <div
                key={em.id}
                className="py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-red-900 truncate">
                    {em.title}
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    {em.location_name} ·{' '}
                    <span className="font-mono">
                      {em.affected_population.toLocaleString()}
                    </span>{' '}
                    affected
                  </p>
                </div>
                <SemanticStatus label="Critical" tone="critical" />
              </div>
            ))}

            {lowStockItems.map((res) => (
              <div
                key={res.id}
                className="py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">
                    {res.name}
                  </p>
                  <p className="text-xs font-mono text-orange-800 tabular-nums">
                    {res.quantity} / {res.reorder_threshold} {res.unit}
                  </p>
                </div>
                <SemanticStatus label="Shortage" tone="warning" />
              </div>
            ))}

            {blockedRoads.map((road) => (
              <div
                key={road.id}
                className="py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">
                    {road.road_name}
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    {road.description}
                  </p>
                </div>
                <SemanticStatus label="Blocked" tone="critical" />
              </div>
            ))}

            {criticalEmergencies.length === 0 &&
              lowStockItems.length === 0 &&
              blockedRoads.length === 0 && (
                <p className="text-xs text-slate-500 py-6 text-center">
                  No active critical alerts.
                </p>
              )}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Stock Levels by Category
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('resources')}
              className="text-xs font-medium text-[#0F172A] hover:underline whitespace-nowrap shrink-0"
            >
              Inventory
            </button>
          </div>

          <div className="mt-4 space-y-3">
            {categoryTotals.map((item) => {
              const pct = Math.max(
                4,
                Math.round((item.qty / maxCategoryQty) * 100)
              );
              return (
                <div key={item.category}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-slate-700">
                      {item.category}
                    </span>
                    <span className="font-mono tabular-nums text-slate-900">
                      {item.qty.toLocaleString()}
                      {item.hasShortage ? ' · Low' : ''}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded overflow-hidden">
                    <div
                      className={`h-full ${
                        item.hasShortage ? 'bg-orange-500' : 'bg-[#0F172A]'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Recent Activities */}
      <section className="bg-white border border-slate-200 rounded p-5">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Recent Operational Feed
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="text-xs font-medium text-[#0F172A] hover:underline whitespace-nowrap shrink-0"
          >
            All Orders
          </button>
        </div>

        <div className="mt-2 divide-y divide-slate-100">
          {db.notifications.slice(0, 5).map((notif) => (
            <div
              key={notif.id}
              className="py-2.5 flex items-center justify-between gap-4"
            >
              <div className="min-w-0 flex items-center gap-3">
                <SemanticStatus
                  label={notif.category}
                  tone={
                    notif.severity === 'critical'
                      ? 'critical'
                      : notif.severity === 'warning'
                      ? 'warning'
                      : notif.severity === 'success'
                      ? 'success'
                      : 'info'
                  }
                />
                <span className="text-sm font-medium text-slate-900 truncate">
                  {notif.title}
                </span>
                <span className="hidden md:inline text-xs text-slate-500 truncate">
                  {notif.message}
                </span>
              </div>
              <span className="text-xs text-slate-400 font-mono whitespace-nowrap shrink-0">
                {formatShortTime(notif.created_at)}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Multi-Year Historical Disaster Benchmarks */}
      <HistoricalBenchmarkSection
        onOpenAiForecast={() => onNavigate('agents')}
      />
    </div>
  );
}
