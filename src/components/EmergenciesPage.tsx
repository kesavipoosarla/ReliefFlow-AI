import { Plus, Play, Trash2 } from 'lucide-react';
import React, { useState } from 'react';
import {
  createEmergencyWithWorkflow,
  deleteEmergency,
  updateEmergencyStatus,
} from '../lib/dataService';
import type {
  Emergency,
  EmergencyStatus,
  EmergencyType,
  Profile,
  SeverityLevel,
} from '../types/domain';
import { LeafletMap } from './LeafletMap';
import { formatShortTime, SemanticStatus, severityToTone } from './StatusText';

interface EmergenciesPageProps {
  emergencies: Emergency[];
  currentUser: Profile;
  onRefresh: () => Promise<void>;
  onWorkflowExecuted: (message: string) => void;
}

const LOCATION_PRESETS = [
  { label: 'Puri Coastal Sector, Odisha', lat: 19.8135, lng: 85.8312 },
  { label: 'Kendrapara Delta, Odisha', lat: 20.5015, lng: 86.4188 },
  { label: 'Balasore Coastal Belt, Odisha', lat: 21.4934, lng: 86.9135 },
  { label: 'Gopalpur Port Zone, Odisha', lat: 19.2647, lng: 84.9061 },
];

export function EmergenciesPage({
  emergencies,
  currentUser,
  onRefresh,
  onWorkflowExecuted,
}: EmergenciesPageProps) {
  const [title, setTitle] = useState('');
  const [type, setType] = useState<EmergencyType>('Flood');
  const [locationName, setLocationName] = useState('Balasore Coastal Belt, Odisha');
  const [latitude, setLatitude] = useState(21.4934);
  const [longitude, setLongitude] = useState(86.9135);
  const [severity, setSeverity] = useState<SeverityLevel>('High');
  const [affectedPopulation, setAffectedPopulation] = useState(6500);
  const [autoRunAgents, setAutoRunAgents] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      const res = await createEmergencyWithWorkflow({
        title,
        type,
        location_name: locationName,
        latitude: Number(latitude),
        longitude: Number(longitude),
        severity,
        affected_population: Number(affectedPopulation),
        actorId: currentUser.id,
        autoRunAgents,
      });
      setTitle('');
      await onRefresh();
      if (res.workflow) {
        onWorkflowExecuted(
          `Emergency logged & 4-agent workflow generated Relief Order ${res.workflow.logisticsOutput.generatedOrder.order_code} (Pending Approval).`
        );
      } else {
        onWorkflowExecuted(`Emergency "${res.emergency.title}" logged.`);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatusChange(id: string, status: EmergencyStatus) {
    await updateEmergencyStatus(id, status);
    await onRefresh();
  }

  async function handleDeleteEmergency(em: Emergency) {
    const res = await deleteEmergency(em.id);
    if (!res.ok) {
      onWorkflowExecuted(res.error || 'Failed to delete emergency.');
      return;
    }
    await onRefresh();
    onWorkflowExecuted(`Removed emergency "${em.title}".`);
  }

  function applyPreset(label: string) {
    const found = LOCATION_PRESETS.find((p) => p.label === label);
    if (found) {
      setLocationName(found.label);
      setLatitude(found.lat);
      setLongitude(found.lng);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Create Emergency Form */}
        <section className="bg-white border border-slate-200 rounded p-5">
          <h2 className="font-display text-base font-semibold text-slate-900 pb-3 border-b border-slate-100">
            Report New Emergency
          </h2>

          <form onSubmit={handleCreate} className="mt-4 space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Incident Title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Balasore Flash Flood"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-[#0F172A]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Disaster Type
                </label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as EmergencyType)}
                  className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded bg-white"
                >
                  <option value="Flood">Flood</option>
                  <option value="Cyclone">Cyclone</option>
                  <option value="Earthquake">Earthquake</option>
                  <option value="Landslide">Landslide</option>
                  <option value="Heatwave">Heatwave</option>
                  <option value="Wildfire">Wildfire</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Severity
                </label>
                <select
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value as SeverityLevel)}
                  className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded bg-white"
                >
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                  <option value="Critical">Critical</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Quick Location Preset
              </label>
              <select
                value={locationName}
                onChange={(e) => applyPreset(e.target.value)}
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded bg-white"
              >
                {LOCATION_PRESETS.map((p) => (
                  <option key={p.label} value={p.label}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Affected Location Name
              </label>
              <input
                type="text"
                required
                value={locationName}
                onChange={(e) => setLocationName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Latitude
                </label>
                <input
                  type="number"
                  step="0.0001"
                  required
                  value={latitude}
                  onChange={(e) => setLatitude(Number(e.target.value))}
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
                  required
                  value={longitude}
                  onChange={(e) => setLongitude(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Population
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={affectedPopulation}
                  onChange={(e) => setAffectedPopulation(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 pt-1">
              <input
                type="checkbox"
                checked={autoRunAgents}
                onChange={(e) => setAutoRunAgents(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Auto-run 4 AI agents &amp; draft order</span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 bg-[#0F172A] hover:bg-slate-800 text-white text-sm font-medium rounded flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
            >
              {autoRunAgents ? (
                <Play className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Plus className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {submitting
                  ? 'Logging...'
                  : autoRunAgents
                  ? 'Create & Run Agents'
                  : 'Log Emergency'}
              </span>
            </button>
          </form>
        </section>

        {/* Map View of Emergencies */}
        <section className="xl:col-span-2 bg-white border border-slate-200 rounded p-5 flex flex-col">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Active Incident Map
              </h2>
              <p className="text-xs text-slate-500">
                Click map to pick coordinates
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {emergencies.length} active
            </span>
          </div>
          <LeafletMap
            emergencies={emergencies}
            heightClass="h-80 xl:h-full min-h-[340px]"
            onMapClick={(lat, lng) => {
              setLatitude(lat);
              setLongitude(lng);
            }}
          />
        </section>
      </div>

      {/* Emergencies Table */}
      <section className="bg-white border border-slate-200 rounded overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Emergency Registry
          </h2>
          <span className="text-xs text-slate-500 font-mono">
            {emergencies.length} total
          </span>
        </div>

        <div className="overflow-x-auto w-full">
          <table className="w-full min-w-[720px] text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Incident &amp; Location</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Severity</th>
                <th className="py-3 px-4 text-right">Affected Pop.</th>
                <th className="py-3 px-4">Simulated Weather</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Updated</th>
                {currentUser.role === 'administrator' && (
                  <th className="py-3 px-4 text-right">Admin</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {emergencies.map((em) => (
                <tr key={em.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4">
                    <p className="font-medium text-slate-900">{em.title}</p>
                    <p className="text-xs text-slate-500">
                      {em.location_name} ·{' '}
                      <span className="font-mono">
                        {em.latitude.toFixed(3)}, {em.longitude.toFixed(3)}
                      </span>
                    </p>
                  </td>
                  <td className="py-3 px-4 text-slate-700">{em.type}</td>
                  <td className="py-3 px-4">
                    <SemanticStatus
                      label={em.severity}
                      tone={severityToTone(em.severity)}
                    />
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                    {em.affected_population.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 max-w-xs">
                    {em.weather_summary}
                  </td>
                  <td className="py-3 px-4">
                    <select
                      aria-label={`Status for ${em.title}`}
                      value={em.status}
                      onChange={(e) =>
                        handleStatusChange(em.id, e.target.value as EmergencyStatus)
                      }
                      className="px-2.5 py-1 text-xs border border-slate-300 rounded bg-white text-slate-800"
                    >
                      <option value="Active">Active</option>
                      <option value="Monitoring">Monitoring</option>
                      <option value="Contained">Contained</option>
                      <option value="Resolved">Resolved</option>
                    </select>
                  </td>
                  <td className="py-3 px-4 text-xs font-mono text-slate-500 whitespace-nowrap">
                    {formatShortTime(em.updated_at)}
                  </td>
                  {currentUser.role === 'administrator' && (
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleDeleteEmergency(em)}
                        aria-label={`Delete ${em.title}`}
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
  );
}
