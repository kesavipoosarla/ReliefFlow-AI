import { AlertTriangle, Plus } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { runRouteAgent, runWeatherAgent } from '../agents/engine';
import { createRoadReport, toggleRoadReportStatus } from '../lib/dataService';
import type {
  Emergency,
  Profile,
  ReliefOrder,
  RoadReport,
  Supplier,
  Vehicle,
} from '../types/domain';
import { LeafletMap } from './LeafletMap';
import { SemanticStatus, severityToTone, SimulatedBanner } from './StatusText';

interface EmergencyMapPageProps {
  emergencies: Emergency[];
  suppliers: Supplier[];
  vehicles: Vehicle[];
  orders: ReliefOrder[];
  roadReports: RoadReport[];
  currentUser: Profile;
  onRefresh: () => Promise<void>;
  onActionMessage: (msg: string) => void;
}

export function EmergencyMapPage({
  emergencies,
  suppliers,
  vehicles,
  orders,
  roadReports,
  currentUser,
  onRefresh,
  onActionMessage,
}: EmergencyMapPageProps) {
  const [selectedEmergencyId, setSelectedEmergencyId] = useState(
    emergencies[0]?.id ?? ''
  );
  const [selectedSupplierId, setSelectedSupplierId] = useState(
    suppliers[0]?.id ?? ''
  );

  // Road block reporting form
  const [roadName, setRoadName] = useState('');
  const [roadDesc, setRoadDesc] = useState('');
  const [roadSeverity, setRoadSeverity] = useState<'Blocked' | 'Hazardous' | 'Slow'>(
    'Blocked'
  );
  const [roadLat, setRoadLat] = useState(20.12);
  const [roadLng, setRoadLng] = useState(85.83);
  const [radiusKm, setRadiusKm] = useState(5);

  const [showEmergencies, setShowEmergencies] = useState(true);
  const [showSuppliers, setShowSuppliers] = useState(true);
  const [showVehicles, setShowVehicles] = useState(true);
  const [showRoadBlocks, setShowRoadBlocks] = useState(true);

  const visibleLayers = useMemo(
    () => ({
      emergencies: showEmergencies,
      suppliers: showSuppliers,
      vehicles: showVehicles,
      roadReports: showRoadBlocks,
    }),
    [showEmergencies, showSuppliers, showVehicles, showRoadBlocks]
  );

  const selectedEmergency =
    emergencies.find((e) => e.id === selectedEmergencyId) ?? emergencies[0] ?? null;
  const selectedSupplier =
    suppliers.find((s) => s.id === selectedSupplierId) ?? suppliers[0] ?? null;

  const routeAnalysis = useMemo(() => {
    if (!selectedEmergency) return null;
    const weatherOut = runWeatherAgent(selectedEmergency);
    return runRouteAgent(selectedEmergency, selectedSupplier, weatherOut, roadReports);
  }, [selectedEmergency, selectedSupplier, roadReports]);

  async function handleReportRoad(e: React.FormEvent) {
    e.preventDefault();
    if (!roadName.trim()) return;
    await createRoadReport({
      road_name: roadName,
      description: roadDesc || 'Reported obstruction along relief corridor.',
      severity: roadSeverity,
      latitude: Number(roadLat),
      longitude: Number(roadLng),
      radius_km: Number(radiusKm),
      actorId: currentUser.id,
    });
    setRoadName('');
    setRoadDesc('');
    await onRefresh();
    onActionMessage('Road report added and route recommendations recalculated.');
  }

  async function handleToggleReport(id: string) {
    await toggleRoadReportStatus(id);
    await onRefresh();
  }

  return (
    <div className="space-y-6">
      <SimulatedBanner text="Estimated routes are algorithmic recommendations only — not verified safe routes." />

      {/* Route Pair Selector & Legend */}
      <div className="bg-white border border-slate-200 rounded p-4 flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Origin Supplier
            </label>
            <select
              value={selectedSupplier?.id ?? ''}
              onChange={(e) => setSelectedSupplierId(e.target.value)}
              className="px-3 py-1.5 text-sm border border-slate-300 rounded bg-white"
            >
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Target Emergency
            </label>
            <select
              value={selectedEmergency?.id ?? ''}
              onChange={(e) => setSelectedEmergencyId(e.target.value)}
              className="px-3 py-1.5 text-sm border border-slate-300 rounded bg-white"
            >
              {emergencies.map((em) => (
                <option key={em.id} value={em.id}>
                  {em.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
          <span className="font-medium text-slate-500">Layers:</span>
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showEmergencies}
              onChange={(e) => setShowEmergencies(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Emergencies</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showSuppliers}
              onChange={(e) => setShowSuppliers(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Suppliers</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showVehicles}
              onChange={(e) => setShowVehicles(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Vehicles</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showRoadBlocks}
              onChange={(e) => setShowRoadBlocks(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Road Blocks</span>
          </label>
        </div>
      </div>

      {/* Main Map + Candidate Routes Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded p-4">
          <LeafletMap
            emergencies={emergencies}
            suppliers={suppliers}
            vehicles={vehicles}
            orders={orders}
            roadReports={roadReports}
            routes={routeAnalysis?.candidates ?? []}
            visibleLayers={visibleLayers}
            heightClass="h-[460px]"
            onMapClick={(lat, lng) => {
              setRoadLat(lat);
              setRoadLng(lng);
            }}
          />
          <p className="mt-2 text-xs text-slate-500">
            Click map to populate road hazard coordinates
          </p>
        </div>

        <div className="space-y-6">
          {/* Route Candidates */}
          <section className="bg-white border border-slate-200 rounded p-5">
            <h2 className="font-display text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
              Route Recommendations
            </h2>

            <div className="mt-3 space-y-2.5">
              {(routeAnalysis?.candidates ?? []).map((route) => (
                <div
                  key={route.id}
                  className="p-3 rounded border border-slate-200 bg-slate-50/70"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-900">
                      {route.label}
                    </p>
                    <SemanticStatus
                      label={route.status}
                      tone={severityToTone(route.status)}
                    />
                  </div>
                  <p className="text-xs font-mono text-slate-600 mt-1 tabular-nums">
                    {route.distance_km} km · ~{route.estimated_hours} hrs
                  </p>
                  {route.warnings.length > 0 && (
                    <p className="mt-1 text-[11px] text-red-700">
                      {route.warnings.join(' · ')}
                    </p>
                  )}
                </div>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-slate-500 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-orange-600 shrink-0" />
              <span>Estimated only — not verified safe routes.</span>
            </p>
          </section>

          {/* Report Blocked Road Form */}
          <section className="bg-white border border-slate-200 rounded p-5">
            <h3 className="font-display text-base font-semibold text-slate-900 pb-3 border-b border-slate-100">
              Report Blocked / Affected Road
            </h3>
            <form onSubmit={handleReportRoad} className="mt-3 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Road / Bridge Name
                </label>
                <input
                  type="text"
                  required
                  value={roadName}
                  onChange={(e) => setRoadName(e.target.value)}
                  placeholder="e.g., NH-16 Bhubaneswar Bypass"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Hazard Description
                </label>
                <input
                  type="text"
                  value={roadDesc}
                  onChange={(e) => setRoadDesc(e.target.value)}
                  placeholder="Bridge submerged / fallen trees"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Condition
                  </label>
                  <select
                    value={roadSeverity}
                    onChange={(e) =>
                      setRoadSeverity(
                        e.target.value as 'Blocked' | 'Hazardous' | 'Slow'
                      )
                    }
                    className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded bg-white"
                  >
                    <option value="Blocked">Blocked</option>
                    <option value="Hazardous">Hazardous</option>
                    <option value="Slow">Slow</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Radius (km)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={25}
                    value={radiusKm}
                    onChange={(e) => setRadiusKm(Number(e.target.value))}
                    className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  step="0.0001"
                  value={roadLat}
                  onChange={(e) => setRoadLat(Number(e.target.value))}
                  aria-label="Road Latitude"
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded"
                />
                <input
                  type="number"
                  step="0.0001"
                  value={roadLng}
                  onChange={(e) => setRoadLng(Number(e.target.value))}
                  aria-label="Road Longitude"
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2 px-4 bg-red-700 hover:bg-red-800 text-white text-sm font-medium rounded flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Report Road Hazard</span>
              </button>
            </form>
          </section>
        </div>
      </div>

      {/* Road Reports Table */}
      <section className="bg-white border border-slate-200 rounded overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Road Block &amp; Hazard Reports ({roadReports.length})
          </h3>
        </div>
        <div className="overflow-x-auto w-full">
          <table className="w-full min-w-[640px] text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4">Road Segment</th>
                <th className="py-2.5 px-4">Severity</th>
                <th className="py-2.5 px-4">Coordinates &amp; Radius</th>
                <th className="py-2.5 px-4">Description</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {roadReports.map((r) => (
                <tr key={r.id}>
                  <td className="py-2.5 px-4 font-medium text-slate-900">
                    {r.road_name}
                  </td>
                  <td className="py-2.5 px-4">
                    <SemanticStatus
                      label={r.is_active ? r.severity : 'Cleared'}
                      tone={r.is_active ? severityToTone(r.severity) : 'success'}
                    />
                  </td>
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-600">
                    {r.latitude.toFixed(3)}, {r.longitude.toFixed(3)} ({r.radius_km} km)
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">
                    {r.description}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => handleToggleReport(r.id)}
                      className="px-2.5 py-1 text-xs font-medium border border-slate-300 rounded hover:bg-slate-100"
                    >
                      {r.is_active ? 'Mark Cleared' : 'Re-activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
