import { ArrowRight, Bot, Play } from 'lucide-react';
import React, { useState } from 'react';
import { triggerAgentWorkflowForEmergency } from '../lib/dataService';
import type {
  AgentLog,
  Emergency,
  Profile,
  Resource,
  RoadReport,
  Supplier,
  Vehicle,
  WorkflowResult,
} from '../types/domain';
import { AiForecastPanel } from './AiForecastPanel';
import {
  formatShortTime,
  SemanticStatus,
  severityToTone,
  SimulatedBanner,
} from './StatusText';

interface AgentsPageProps {
  emergencies: Emergency[];
  resources: Resource[];
  suppliers: Supplier[];
  vehicles: Vehicle[];
  roadReports: RoadReport[];
  agentLogs: AgentLog[];
  currentUser: Profile;
  onRefresh: () => Promise<void>;
  onWorkflowExecuted: (message: string) => void;
}

const AGENT_ORDER: Array<{
  name: AgentLog['agent_name'];
  code: string;
  role: string;
}> = [
  {
    name: 'Weather Monitoring Agent',
    code: '01',
    role: 'Simulated weather risk & demand factor',
  },
  {
    name: 'Resource Allocation Agent',
    code: '02',
    role: 'Stock audit, shortages & supplier match',
  },
  {
    name: 'Route Optimisation Agent',
    code: '03',
    role: 'Corridor comparison & road block check',
  },
  {
    name: 'Logistics Coordination Agent',
    code: '04',
    role: 'Vehicle assignment & relief plan synthesis',
  },
];

export function AgentsPage({
  emergencies,
  resources,
  suppliers,
  vehicles,
  roadReports,
  agentLogs,
  currentUser,
  onRefresh,
  onWorkflowExecuted,
}: AgentsPageProps) {
  const [selectedEmergencyId, setSelectedEmergencyId] = useState(
    emergencies[0]?.id ?? ''
  );
  const [running, setRunning] = useState(false);
  const [lastResult, setLastResult] = useState<WorkflowResult | null>(null);

  async function handleRunWorkflow(escalateFactor?: number) {
    if (!selectedEmergencyId) return;
    setRunning(true);
    try {
      const result = await triggerAgentWorkflowForEmergency(
        selectedEmergencyId,
        currentUser.id,
        escalateFactor
      );
      setLastResult(result);
      await onRefresh();
      if (result) {
        onWorkflowExecuted(
          escalateFactor
            ? `Escalation Re-Plan complete · Order ${result.logisticsOutput.generatedOrder.order_code}`
            : `Workflow complete · Pending Order ${result.logisticsOutput.generatedOrder.order_code}`
        );
      }
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-6">
      <SimulatedBanner text="Hybrid Intelligence: Server-side Gemini + Google Search predictive forecasting paired with our deterministic 4-Agent dispatch pipeline." />

      {/* Google-Grounded AI Forecast & Prompt Studio */}
      <AiForecastPanel
        emergencies={emergencies}
        resources={resources}
        suppliers={suppliers}
        vehicles={vehicles}
        roadReports={roadReports}
      />

      {/* Trigger Pipeline Control */}
      <section className="bg-white border border-slate-200 rounded p-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Collaborative Multi-Agent Workflow
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 font-mono">
              Weather → Resources → Routing → Logistics → Pending Order
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-2.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Emergency
              </label>
              <select
                value={selectedEmergencyId}
                onChange={(e) => setSelectedEmergencyId(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded bg-white"
              >
                {emergencies.map((em) => (
                  <option key={em.id} value={em.id}>
                    {em.title} ({em.severity} · {em.affected_population.toLocaleString()})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              disabled={running || !selectedEmergencyId}
              onClick={() => handleRunWorkflow()}
              className="px-4 py-2 bg-[#0F172A] hover:bg-slate-800 text-white text-sm font-medium rounded flex items-center gap-2 whitespace-nowrap disabled:opacity-60"
            >
              <Play className="w-4 h-4" aria-hidden="true" />
              <span>{running ? 'Running...' : 'Trigger Workflow'}</span>
            </button>

            <button
              type="button"
              disabled={running || !selectedEmergencyId}
              onClick={() => handleRunWorkflow(1.5)}
              className="px-3.5 py-2 border border-orange-300 bg-orange-50 hover:bg-orange-100 text-orange-900 text-sm font-medium rounded whitespace-nowrap disabled:opacity-60"
            >
              Escalate Crisis (+50% Pop)
            </button>
          </div>
        </div>

        {/* Live Glass-Box Handoff Trace */}
        {lastResult && (
          <div className="mt-5 pt-4 border-t border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-mono font-semibold text-slate-900">
                Coordinated Plan: {lastResult.logisticsOutput.generatedOrder.order_code}
              </span>
              <SemanticStatus label="Pending Approval" tone="warning" />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
              <div className="p-3 border border-slate-200 rounded bg-slate-50">
                <p className="font-semibold text-slate-900">01 · Weather Input</p>
                <p className="font-mono text-slate-700 mt-1">
                  {lastResult.weatherOutput.weather.wind_kmh} km/h ·{' '}
                  {lastResult.weatherOutput.weather.rainfall_mm_hr} mm/hr
                </p>
                <p className="text-slate-500 mt-1">
                  Handoff: {lastResult.weatherOutput.demandMultiplier.toFixed(2)}x demand
                </p>
              </div>
              <div className="p-3 border border-slate-200 rounded bg-slate-50">
                <p className="font-semibold text-slate-900">02 · Resource Match</p>
                <p className="font-mono text-slate-700 mt-1">
                  {lastResult.resourceOutput.selectedSupplier?.name ?? 'N/A'}
                </p>
                <p className="text-slate-500 mt-1">
                  {lastResult.resourceOutput.shortages.length} shortage(s) flagged
                </p>
              </div>
              <div className="p-3 border border-slate-200 rounded bg-slate-50">
                <p className="font-semibold text-slate-900">03 · Corridor Eval</p>
                <p className="font-mono text-slate-700 mt-1">
                  {lastResult.routeOutput.recommendedRoute?.label ?? 'None'}
                </p>
                <p className="text-slate-500 mt-1">
                  {lastResult.routeOutput.recommendedRoute?.distance_km ?? 0} km ·{' '}
                  {lastResult.routeOutput.affectedRoutesCount} hazard(s) avoided
                </p>
              </div>
              <div className="p-3 border border-slate-200 rounded bg-slate-50">
                <p className="font-semibold text-slate-900">04 · Fleet Dispatch</p>
                <p className="font-mono text-slate-700 mt-1">
                  {lastResult.logisticsOutput.selectedVehicle?.name ?? 'Unassigned'}
                </p>
                <p className="text-slate-500 mt-1">
                  {lastResult.logisticsOutput.orderItems.length} cargo line items
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded px-3 py-2">
              {lastResult.logisticsOutput.operationalSummary}
            </p>
          </div>
        )}
      </section>

      {/* Four Agent Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {AGENT_ORDER.map((agent, idx) => {
          const latest =
            agentLogs.find((l) => l.agent_name === agent.name) ?? null;
          return (
            <section
              key={agent.name}
              className="bg-white border border-slate-200 rounded p-4 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded bg-[#0F172A] text-white flex items-center justify-center text-xs font-mono font-semibold">
                      {agent.code}
                    </div>
                    <div>
                      <h3 className="font-display text-sm font-semibold text-slate-900">
                        {agent.name}
                      </h3>
                      <p className="text-xs text-slate-500">{agent.role}</p>
                    </div>
                  </div>
                  <SemanticStatus
                    label={latest?.execution_status ?? 'Idle'}
                    tone={severityToTone(latest?.execution_status ?? 'Idle')}
                  />
                </div>

                <div className="mt-3 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded px-3 py-2 font-mono">
                  {latest?.recommendation ?? 'Idle — trigger workflow above'}
                </div>
              </div>

              <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <span className="font-mono">
                  {latest ? formatShortTime(latest.executed_at) : 'Never'}
                </span>
                {idx < 3 && (
                  <span className="inline-flex items-center gap-1 text-slate-400">
                    <span>→ Agent 0{idx + 2}</span>
                    <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </span>
                )}
              </div>
            </section>
          );
        })}
      </div>

      {/* Execution Audit Table */}
      <section className="bg-white border border-slate-200 rounded overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
          <Bot className="w-4 h-4 text-[#0F172A]" aria-hidden="true" />
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Execution Log ({agentLogs.length})
          </h3>
        </div>
        <div className="overflow-x-auto w-full">
          <table className="w-full min-w-[640px] text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4">Agent</th>
                <th className="py-2.5 px-4">Task</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Output</th>
                <th className="py-2.5 px-4">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {agentLogs.slice(0, 20).map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                    {log.agent_name}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                    {log.current_task}
                  </td>
                  <td className="py-2.5 px-4">
                    <SemanticStatus
                      label={log.execution_status}
                      tone={severityToTone(log.execution_status)}
                    />
                  </td>
                  <td className="py-2.5 px-4 text-slate-700 font-mono max-w-md truncate">
                    {log.recommendation}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">
                    {formatShortTime(log.executed_at)}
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
