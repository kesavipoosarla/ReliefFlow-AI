import { History, Sparkles } from 'lucide-react';
import React, { useState } from 'react';
import { HISTORICAL_DISASTERS } from '../lib/seedData';
import type { EmergencyType } from '../types/domain';
import { SemanticStatus, severityToTone } from './StatusText';

interface HistoricalBenchmarkSectionProps {
  onOpenAiForecast?: () => void;
}

const TYPE_FILTERS: Array<'All' | EmergencyType> = [
  'All',
  'Cyclone',
  'Flood',
  'Heatwave',
  'Landslide',
];

export function HistoricalBenchmarkSection({
  onOpenAiForecast,
}: HistoricalBenchmarkSectionProps) {
  const [typeFilter, setTypeFilter] = useState<'All' | EmergencyType>('All');
  const [expandedId, setExpandedId] = useState<string | null>(
    HISTORICAL_DISASTERS[0]?.id ?? null
  );

  const records =
    typeFilter === 'All'
      ? HISTORICAL_DISASTERS
      : HISTORICAL_DISASTERS.filter((r) => r.type === typeFilter);

  const totalRationKits = records.reduce(
    (sum, r) => sum + r.ration_kits_distributed,
    0
  );
  const totalWaterMliters = (
    records.reduce((sum, r) => sum + r.water_liters_supplied, 0) / 1_000_000
  ).toFixed(1);
  const totalShelters = records.reduce(
    (sum, r) => sum + r.shelters_activated,
    0
  );

  return (
    <section className="bg-white border border-slate-200 rounded overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-[#0F172A]" aria-hidden="true" />
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Historical Disaster Benchmarks (2019–2024)
            </h2>
            <p className="text-xs text-slate-500">
              Multi-year Odisha &amp; Bay of Bengal operational records used to calibrate relief demand
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter historical disasters by hazard type"
            value={typeFilter}
            onChange={(e) =>
              setTypeFilter(e.target.value as 'All' | EmergencyType)
            }
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-800"
          >
            {TYPE_FILTERS.map((t) => (
              <option key={t} value={t}>
                {t === 'All' ? 'All Hazards' : t}
              </option>
            ))}
          </select>

          {onOpenAiForecast && (
            <button
              type="button"
              onClick={onOpenAiForecast}
              className="px-3 py-1.5 bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-medium rounded inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>AI Search &amp; Predict</span>
            </button>
          )}
        </div>
      </div>

      {/* Summary Bar */}
      <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div>
          <span className="text-slate-500 block">Historical Events</span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums">
            {records.length} recorded
          </span>
        </div>
        <div>
          <span className="text-slate-500 block">Shelters Activated</span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums">
            {totalShelters.toLocaleString()}
          </span>
        </div>
        <div>
          <span className="text-slate-500 block">Ration Kits Issued</span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums">
            {totalRationKits.toLocaleString()}
          </span>
        </div>
        <div>
          <span className="text-slate-500 block">Drinking Water Supplied</span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums">
            {totalWaterMliters}M liters
          </span>
        </div>
      </div>

      <div className="overflow-x-auto w-full">
        <table className="w-full min-w-[820px] text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <th className="py-2.5 px-4">Year &amp; Event</th>
              <th className="py-2.5 px-4">Type</th>
              <th className="py-2.5 px-4 text-right">Affected / Evacuated</th>
              <th className="py-2.5 px-4 text-right">Wind / 24h Rain</th>
              <th className="py-2.5 px-4 text-right">Shelters / Teams</th>
              <th className="py-2.5 px-4 text-right">Rations / Water</th>
              <th className="py-2.5 px-4 text-right">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {records.map((rec) => {
              const isExpanded = expandedId === rec.id;
              return (
                <React.Fragment key={rec.id}>
                  <tr className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">
                        {rec.year} · {rec.event_name}
                      </p>
                      <p className="text-slate-500 mt-0.5">{rec.region}</p>
                    </td>
                    <td className="py-3 px-4">
                      <SemanticStatus
                        label={rec.type}
                        tone={severityToTone(
                          rec.type === 'Cyclone'
                            ? 'Critical'
                            : rec.type === 'Flood' || rec.type === 'Landslide'
                            ? 'High'
                            : 'Warning'
                        )}
                      />
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                      <div>{rec.affected_population.toLocaleString()} aff.</div>
                      <div className="text-slate-500">
                        {rec.evacuated_count.toLocaleString()} evac.
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                      <div>
                        {rec.peak_wind_kmh ? `${rec.peak_wind_kmh} km/h` : '—'}
                      </div>
                      <div className="text-slate-500">
                        {rec.rainfall_mm_24h !== null
                          ? `${rec.rainfall_mm_24h} mm/24h`
                          : '—'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                      <div>{rec.shelters_activated.toLocaleString()} shelters</div>
                      <div className="text-slate-500">
                        {rec.relief_teams_deployed} teams · {rec.medical_camps} med
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                      <div>{rec.ration_kits_distributed.toLocaleString()} kits</div>
                      <div className="text-slate-500">
                        {(rec.water_liters_supplied / 1_000_000).toFixed(2)}M L
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedId(isExpanded ? null : rec.id)
                        }
                        className="px-2.5 py-1 text-xs font-medium border border-slate-300 rounded hover:bg-slate-100 text-slate-800"
                      >
                        {isExpanded ? 'Hide' : 'Inspect'}
                      </button>
                    </td>
                  </tr>
                  {isExpanded && (
                    <tr className="bg-slate-50/80">
                      <td colSpan={7} className="px-4 py-3 text-xs text-slate-700">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div>
                            <span className="font-semibold text-slate-900">
                              Disrupted Corridors:
                            </span>{' '}
                            {rec.corridors_disrupted}
                          </div>
                          <div>
                            <span className="font-semibold text-slate-900">
                              Operational Lesson:
                            </span>{' '}
                            {rec.operational_lesson}
                          </div>
                        </div>
                        <p className="mt-1.5 text-[11px] font-mono text-slate-500">
                          Reference: {rec.source_note}
                        </p>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
