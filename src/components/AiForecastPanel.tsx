import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  Search,
  Sparkles,
} from 'lucide-react';
import React, { useState } from 'react';
import { AI_PROMPT_TEMPLATES, HISTORICAL_DISASTERS } from '../lib/seedData';
import type {
  AiPredictResponse,
  Emergency,
  Resource,
  RoadReport,
  Supplier,
  Vehicle,
} from '../types/domain';
import { formatShortTime, SemanticStatus, severityToTone } from './StatusText';

interface AiForecastPanelProps {
  emergencies: Emergency[];
  resources: Resource[];
  suppliers: Supplier[];
  vehicles: Vehicle[];
  roadReports: RoadReport[];
}

export function AiForecastPanel({
  emergencies,
  resources,
  suppliers,
  vehicles,
  roadReports,
}: AiForecastPanelProps) {
  const [selectedTemplateId, setSelectedTemplateId] = useState(
    AI_PROMPT_TEMPLATES[0].id
  );
  const [prompt, setPrompt] = useState(AI_PROMPT_TEMPLATES[0].prompt);
  const [focusEmergencyId, setFocusEmergencyId] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [result, setResult] = useState<AiPredictResponse | null>(null);

  function handleSelectTemplate(id: string) {
    setSelectedTemplateId(id);
    const tpl = AI_PROMPT_TEMPLATES.find((t) => t.id === id);
    if (tpl) {
      setPrompt(tpl.prompt);
    }
  }

  async function handleCopyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked in restricted browser contexts
    }
  }

  async function handleRunPrediction(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim()) return;
    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/ai/predict', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt.trim(),
          focusEmergencyId: focusEmergencyId || null,
          emergencies,
          resources,
          suppliers,
          vehicles,
          road_reports: roadReports,
          historical_benchmarks: HISTORICAL_DISASTERS,
        }),
      });

      const payload = (await response.json()) as AiPredictResponse & {
        error?: string;
      };

      if (!response.ok) {
        throw new Error(
          payload.error || `Prediction request failed (HTTP ${response.status}).`
        );
      }

      setResult(payload);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to complete AI Google Search forecast.'
      );
    } finally {
      setLoading(false);
    }
  }

  const activeTemplate =
    AI_PROMPT_TEMPLATES.find((t) => t.id === selectedTemplateId) ??
    AI_PROMPT_TEMPLATES[0];

  return (
    <section className="bg-white border border-slate-200 rounded p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded bg-[#0F172A] text-white flex items-center justify-center shrink-0 mt-0.5">
            <Sparkles className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">
              AI Google-Search Grounded Forecast &amp; Prompt Studio
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Queries Google Search for past-years disaster records (2019–2025) and predicts 72-hour relief demand against live Relief Flow inventory.
            </p>
          </div>
        </div>
        <span className="text-[11px] font-mono text-slate-500 border border-slate-200 bg-slate-50 px-2.5 py-1 rounded whitespace-nowrap">
          Server Gemini + Google Search
        </span>
      </div>

      {/* Prompt Studio Form */}
      <form onSubmit={handleRunPrediction} className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Forecast Prompt Template
            </label>
            <select
              value={selectedTemplateId}
              onChange={(e) => handleSelectTemplate(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded bg-white text-slate-800"
            >
              {AI_PROMPT_TEMPLATES.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.title}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500 mt-1">
              {activeTemplate.purpose}
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Focus Incident (Optional Context)
            </label>
            <select
              value={focusEmergencyId}
              onChange={(e) => setFocusEmergencyId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded bg-white text-slate-800"
            >
              <option value="">All Active Emergencies ({emergencies.length})</option>
              {emergencies.map((em) => (
                <option key={em.id} value={em.id}>
                  {em.title} · {em.severity} ({em.affected_population.toLocaleString()} aff.)
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500 mt-1">
              Automatically includes {resources.length} inventory SKUs, {vehicles.length} vehicles, {roadReports.filter((r) => r.is_active).length} active road blocks, and {HISTORICAL_DISASTERS.length} past-year records.
            </p>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-medium text-slate-700">
              AI Research &amp; Prediction Prompt (Editable &amp; Copyable)
            </label>
            <button
              type="button"
              onClick={handleCopyPrompt}
              className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 font-medium"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-green-600" aria-hidden="true" />
                  <span className="text-green-700">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy Prompt</span>
                </>
              )}
            </button>
          </div>
          <textarea
            rows={6}
            required
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            className="w-full px-3 py-2.5 text-xs font-mono leading-relaxed border border-slate-300 rounded bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F172A] text-slate-800"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] text-slate-500">
            Executes live Google Search grounding via backend <span className="font-mono">/api/ai/predict</span> — API keys never leave the server.
          </p>
          <button
            type="submit"
            disabled={loading || !prompt.trim()}
            className="px-4 py-2 bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-medium rounded inline-flex items-center gap-2 whitespace-nowrap disabled:opacity-60"
          >
            <Search className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {loading
                ? 'Searching Google & Forecasting...'
                : 'Search Google & Predict with AI'}
            </span>
          </button>
        </div>
      </form>

      {/* Error State (Never silently masked) */}
      {error && (
        <div
          role="alert"
          className="p-3.5 rounded border border-red-200 bg-red-50 text-xs text-red-900 flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold">AI Prediction Request Failed</p>
            <p className="mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {/* AI Forecast Results */}
      {result && (
        <div className="pt-4 border-t border-slate-200 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                {result.prediction.headline}
              </h3>
              <p className="text-xs font-mono text-slate-500 mt-0.5">
                Horizon: {result.prediction.forecast_horizon} · Confidence:{' '}
                {result.prediction.confidence_level} · Generated{' '}
                {formatShortTime(result.generated_at)}
              </p>
            </div>
            <SemanticStatus
              label={`Outlook: ${result.prediction.risk_outlook}`}
              tone={severityToTone(result.prediction.risk_outlook)}
            />
          </div>

          {/* Forecast KPI Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded border border-slate-200 bg-slate-50">
              <span className="text-xs text-slate-500 block">
                Projected Affected Population
              </span>
              <span className="font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {result.prediction.projected_affected_population.toLocaleString()}
              </span>
            </div>
            <div className="p-3.5 rounded border border-slate-200 bg-slate-50">
              <span className="text-xs text-slate-500 block">
                Projected Shelter Demand
              </span>
              <span className="font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {result.prediction.projected_shelter_demand.toLocaleString()} people
              </span>
            </div>
            <div className="p-3.5 rounded border border-slate-200 bg-slate-50">
              <span className="text-xs text-slate-500 block">
                Priority Staging Hubs
              </span>
              <span className="text-xs font-medium text-slate-900 block mt-1">
                {result.prediction.recommended_staging_hubs.join(' · ') || 'Central Hubs'}
              </span>
            </div>
          </div>

          {/* Past-Year Analog Summary */}
          <div className="p-3.5 rounded border border-slate-200 bg-slate-50/60 text-xs text-slate-700 leading-relaxed">
            <span className="font-semibold text-slate-900 block mb-1">
              Historical Analog Comparison (Google-Grounded)
            </span>
            {result.prediction.historical_analog_summary}
          </div>

          {/* 72h Supply Demand Forecast Table */}
          {result.prediction.supply_demand_forecast.length > 0 && (
            <div className="border border-slate-200 rounded overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-800">
                Predicted 72-Hour Supply Demand vs Current Inventory
              </div>
              <div className="overflow-x-auto w-full">
                <table className="w-full min-w-[680px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                      <th className="py-2.5 px-4">Category</th>
                      <th className="py-2.5 px-4 text-right">Predicted 72h</th>
                      <th className="py-2.5 px-4 text-right">Current Stock</th>
                      <th className="py-2.5 px-4 text-right">Gap / Surplus</th>
                      <th className="py-2.5 px-4">Priority</th>
                      <th className="py-2.5 px-4">Forecast Basis</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {result.prediction.supply_demand_forecast.map((row) => {
                      const isDeficit = row.gap_or_surplus < 0;
                      return (
                        <tr key={row.category} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                            {row.category}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                            {row.predicted_72h_demand.toLocaleString()} {row.unit}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            {row.current_stock.toLocaleString()} {row.unit}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                              isDeficit ? 'text-red-700' : 'text-green-700'
                            }`}
                          >
                            {isDeficit ? '' : '+'}
                            {row.gap_or_surplus.toLocaleString()} {row.unit}
                          </td>
                          <td className="py-2.5 px-4">
                            <SemanticStatus
                              label={row.priority}
                              tone={severityToTone(row.priority)}
                            />
                          </td>
                          <td className="py-2.5 px-4 text-slate-600 max-w-xs">
                            {row.rationale}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Corridor & Fleet Recommendations */}
          {result.prediction.corridor_and_fleet_recommendations.length > 0 && (
            <div className="p-4 border border-slate-200 rounded bg-white space-y-2">
              <h4 className="text-xs font-semibold text-slate-900">
                Corridor &amp; Fleet Pre-Positioning Actions
              </h4>
              <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700">
                {result.prediction.corridor_and_fleet_recommendations.map(
                  (rec, idx) => (
                    <li key={idx}>{rec}</li>
                  )
                )}
              </ul>
            </div>
          )}

          {/* Detailed Narrative Analysis */}
          {result.prediction.raw_analysis_markdown && (
            <details className="border border-slate-200 rounded bg-slate-50/50">
              <summary className="px-4 py-2.5 text-xs font-semibold text-slate-800 cursor-pointer hover:bg-slate-100">
                Detailed Multi-Day Forecast Breakdown
              </summary>
              <div className="px-4 py-3 border-t border-slate-200 text-xs text-slate-700 whitespace-pre-wrap leading-relaxed font-sans">
                {result.prediction.raw_analysis_markdown}
              </div>
            </details>
          )}

          {/* Google Search Grounding Sources */}
          <div className="p-4 border border-slate-200 rounded bg-slate-50 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-slate-900">
                Google Search Grounding Sources ({result.sources.length})
              </h4>
              {result.search_queries.length > 0 && (
                <span className="text-[11px] font-mono text-slate-500">
                  Queries: {result.search_queries.join(' · ')}
                </span>
              )}
            </div>
            {result.sources.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {result.sources.map((src) => (
                  <a
                    key={src.uri}
                    href={src.uri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-2 px-3 py-2 bg-white border border-slate-200 rounded hover:border-slate-400 text-xs text-slate-800"
                  >
                    <span className="truncate font-medium">{src.title}</span>
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  </a>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                No external web source links returned for this query.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
