import { Navigation, Plus, RefreshCw, Trash2 } from 'lucide-react';
import React, { useState } from 'react';
import {
  advanceSimulatedDelivery,
  deleteVehicle,
  registerVehicle,
  updateVehicleLocationAndStatus,
} from '../lib/dataService';
import type {
  Delivery,
  Emergency,
  Profile,
  ReliefOrder,
  Vehicle,
  VehicleStatus,
  VehicleType,
} from '../types/domain';
import { LeafletMap } from './LeafletMap';
import {
  formatShortTime,
  SemanticStatus,
  severityToTone,
  SimulatedBanner,
} from './StatusText';

interface VehiclesPageProps {
  vehicles: Vehicle[];
  deliveries: Delivery[];
  orders: ReliefOrder[];
  emergencies: Emergency[];
  currentUser: Profile;
  onRefresh: () => Promise<void>;
  onActionMessage: (msg: string) => void;
}

export function VehiclesPage({
  vehicles,
  deliveries,
  orders,
  emergencies,
  currentUser,
  onRefresh,
  onActionMessage,
}: VehiclesPageProps) {
  const [regNo, setRegNo] = useState('');
  const [vName, setVName] = useState('');
  const [vType, setVType] = useState<VehicleType>('Heavy Truck');
  const [capacity, setCapacity] = useState(1800);
  const [locName, setLocName] = useState('Bhubaneswar Central Relief Hub');
  const [lat, setLat] = useState(20.2961);
  const [lng, setLng] = useState(85.8245);

  // Manual location update draft state
  const [selectedVehicleId, setSelectedVehicleId] = useState(
    vehicles[0]?.id ?? ''
  );
  const [manualLoc, setManualLoc] = useState('');
  const [manualLat, setManualLat] = useState(20.18);
  const [manualLng, setManualLng] = useState(85.95);
  const [manualStatus, setManualStatus] = useState<VehicleStatus>('Available');

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    if (!regNo.trim() || !vName.trim()) return;
    await registerVehicle({
      registration_number: regNo,
      name: vName,
      type: vType,
      capacity_units: Number(capacity),
      current_location_name: locName,
      latitude: Number(lat),
      longitude: Number(lng),
    });
    setRegNo('');
    setVName('');
    await onRefresh();
    onActionMessage('Vehicle registered to fleet.');
  }

  async function handleManualUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedVehicleId) return;
    const v = vehicles.find((item) => item.id === selectedVehicleId);
    await updateVehicleLocationAndStatus({
      vehicleId: selectedVehicleId,
      current_location_name:
        manualLoc.trim() || v?.current_location_name || 'Field Checkpoint',
      latitude: Number(manualLat),
      longitude: Number(manualLng),
      status: manualStatus,
    });
    setManualLoc('');
    await onRefresh();
    onActionMessage('Vehicle location & status updated.');
  }

  async function handleSimulateStep(deliveryId: string) {
    await advanceSimulatedDelivery(deliveryId, currentUser.id);
    await onRefresh();
    onActionMessage('Simulated vehicle movement progressed toward destination.');
  }

  async function handleDeleteVehicle(vehicle: Vehicle) {
    const res = await deleteVehicle(vehicle.id);
    if (!res.ok) {
      onActionMessage(res.error || 'Failed to delete vehicle.');
      return;
    }
    await onRefresh();
    onActionMessage(`Removed vehicle "${vehicle.name}".`);
  }

  return (
    <div className="space-y-6">
      <SimulatedBanner text="Simulated Fleet Telemetry · GPS positions and transit steps run locally" />

      {/* Active Deliveries Tracking */}
      <section className="bg-white border border-slate-200 rounded p-5">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Active &amp; Completed Deliveries
          </h2>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {deliveries.length} active
          </span>
        </div>

        {deliveries.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            No dispatched deliveries yet.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-slate-100">
            {deliveries.map((del) => {
              const order = orders.find((o) => o.id === del.order_id);
              const vehicle = vehicles.find((v) => v.id === del.vehicle_id);
              const isDone = del.progress_pct >= 100 || order?.status === 'Delivered';

              return (
                <div
                  key={del.id}
                  className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-slate-900">
                        {order?.order_code ?? 'Order'}
                      </span>
                      <SemanticStatus
                        label={isDone ? 'Delivered' : 'In Transit'}
                        tone={isDone ? 'success' : 'info'}
                      />
                      <span className="text-xs text-slate-500 font-mono">
                        {del.estimated_distance_km} km
                      </span>
                    </div>
                    <p className="text-sm text-slate-800 mt-1">{del.route_label}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {vehicle?.name ?? 'Unassigned'} ·{' '}
                      {vehicle?.current_location_name ?? 'N/A'}
                    </p>
                    {del.route_warning && (
                      <p className="text-xs text-orange-700 mt-1">
                        {del.route_warning}
                      </p>
                    )}

                    <div className="mt-2.5 max-w-md">
                      <div className="flex justify-between text-xs font-mono text-slate-600 mb-1">
                        <span>Progress</span>
                        <span className="tabular-nums">{del.progress_pct}%</span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 rounded overflow-hidden">
                        <div
                          className={`h-full ${
                            isDone ? 'bg-green-600' : 'bg-[#0F172A]'
                          }`}
                          style={{ width: `${del.progress_pct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {!isDone && (
                    <button
                      type="button"
                      onClick={() => handleSimulateStep(del.id)}
                      className="px-3.5 py-2 bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-medium rounded flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Simulate Move (+25%)</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Map + Manual Location Update */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2 bg-white border border-slate-200 rounded p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Fleet Map
            </h2>
            <span className="text-xs text-slate-500">Click map to set GPS</span>
          </div>
          <LeafletMap
            emergencies={emergencies}
            vehicles={vehicles}
            orders={orders}
            heightClass="h-80"
            onMapClick={(clickedLat, clickedLng) => {
              setManualLat(clickedLat);
              setManualLng(clickedLng);
            }}
          />
        </section>

        <section className="bg-white border border-slate-200 rounded p-5">
          <h2 className="font-display text-base font-semibold text-slate-900 pb-3 border-b border-slate-100">
            Update Vehicle Location
          </h2>
          <form onSubmit={handleManualUpdate} className="mt-4 space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Select Vehicle
              </label>
              <select
                value={selectedVehicleId}
                onChange={(e) => setSelectedVehicleId(e.target.value)}
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded bg-white"
              >
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.registration_number})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Current Location Name
              </label>
              <input
                type="text"
                value={manualLoc}
                onChange={(e) => setManualLoc(e.target.value)}
                placeholder="e.g., Khordha Highway Checkpost"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Latitude
                </label>
                <input
                  type="number"
                  step="0.0001"
                  value={manualLat}
                  onChange={(e) => setManualLat(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Longitude
                </label>
                <input
                  type="number"
                  step="0.0001"
                  value={manualLng}
                  onChange={(e) => setManualLng(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Vehicle Status
              </label>
              <select
                value={manualStatus}
                onChange={(e) => setManualStatus(e.target.value as VehicleStatus)}
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded bg-white"
              >
                <option value="Available">Available</option>
                <option value="Assigned">Assigned</option>
                <option value="In Transit">In Transit</option>
                <option value="Maintenance">Maintenance</option>
              </select>
            </div>

            <button
              type="submit"
              className="w-full py-2 px-4 bg-[#0F172A] hover:bg-slate-800 text-white text-sm font-medium rounded flex items-center justify-center gap-1.5"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>Update Position</span>
            </button>
          </form>
        </section>
      </div>

      {/* Register Vehicle + Fleet Table */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="bg-white border border-slate-200 rounded p-5">
          <h3 className="font-display text-base font-semibold text-slate-900 pb-3 border-b border-slate-100">
            Register New Vehicle
          </h3>
          <form onSubmit={handleRegister} className="mt-4 space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Registration #
                </label>
                <input
                  type="text"
                  required
                  value={regNo}
                  onChange={(e) => setRegNo(e.target.value)}
                  placeholder="OD-02-RF-512"
                  className="w-full px-2.5 py-2 text-sm font-mono border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Capacity (units)
                </label>
                <input
                  type="number"
                  min={50}
                  required
                  value={capacity}
                  onChange={(e) => setCapacity(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-sm font-mono border border-slate-300 rounded"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Vehicle Call Sign / Name
              </label>
              <input
                type="text"
                required
                value={vName}
                onChange={(e) => setVName(e.target.value)}
                placeholder="Bravo Medical Carrier"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Vehicle Type
              </label>
              <select
                value={vType}
                onChange={(e) => setVType(e.target.value as VehicleType)}
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded bg-white"
              >
                <option value="Heavy Truck">Heavy Truck</option>
                <option value="4x4 Relief Van">4x4 Relief Van</option>
                <option value="Refrigerated Truck">Refrigerated Truck</option>
                <option value="Boat / Amphibious">Boat / Amphibious</option>
                <option value="Rescue Helicopter">Rescue Helicopter</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Base Location
              </label>
              <input
                type="text"
                required
                value={locName}
                onChange={(e) => setLocName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                step="0.0001"
                value={lat}
                onChange={(e) => setLat(Number(e.target.value))}
                aria-label="Base Latitude"
                className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded"
              />
              <input
                type="number"
                step="0.0001"
                value={lng}
                onChange={(e) => setLng(Number(e.target.value))}
                aria-label="Base Longitude"
                className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2 px-4 bg-[#0F172A] hover:bg-slate-800 text-white text-sm font-medium rounded flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Register Vehicle</span>
            </button>
          </form>
        </section>

        <section className="xl:col-span-2 bg-white border border-slate-200 rounded overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Fleet Roster ({vehicles.length})
            </h3>
          </div>
          <div className="overflow-x-auto w-full">
            <table className="w-full min-w-[680px] text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Vehicle</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4 text-right">Capacity</th>
                  <th className="py-3 px-4">Current Location</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Updated</th>
                  {currentUser.role === 'administrator' && (
                    <th className="py-3 px-4 text-right">Admin</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {vehicles.map((v) => (
                  <tr key={v.id}>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{v.name}</p>
                      <p className="text-xs font-mono text-slate-500">
                        {v.registration_number}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-slate-700 text-xs">{v.type}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800">
                      {v.capacity_units.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {v.current_location_name}
                      <br />
                      <span className="font-mono text-slate-400">
                        {v.latitude.toFixed(3)}, {v.longitude.toFixed(3)}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <SemanticStatus
                        label={v.status}
                        tone={severityToTone(v.status)}
                      />
                    </td>
                    <td className="py-3 px-4 text-xs font-mono text-slate-500 whitespace-nowrap">
                      {formatShortTime(v.updated_at)}
                    </td>
                    {currentUser.role === 'administrator' && (
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleDeleteVehicle(v)}
                          aria-label={`Delete ${v.name}`}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium border border-red-200 text-red-700 hover:bg-red-50 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
