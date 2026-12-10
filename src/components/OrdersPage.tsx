import { CheckCircle2, Plus, ShieldCheck } from 'lucide-react';
import React, { useState } from 'react';
import {
  createManualReliefOrder,
  updateReliefOrderAssignmentAndStatus,
} from '../lib/dataService';
import type {
  Emergency,
  OrderItem,
  OrderStatus,
  Profile,
  ReliefOrder,
  Resource,
  SeverityLevel,
  Supplier,
  Vehicle,
} from '../types/domain';
import { formatShortTime, SemanticStatus, severityToTone } from './StatusText';

interface OrdersPageProps {
  orders: ReliefOrder[];
  orderItems: OrderItem[];
  emergencies: Emergency[];
  suppliers: Supplier[];
  resources: Resource[];
  vehicles: Vehicle[];
  currentUser: Profile;
  onRefresh: () => Promise<void>;
  onActionMessage: (msg: string) => void;
}

const ORDER_STAGES: OrderStatus[] = [
  'Pending',
  'Approved',
  'Preparing',
  'Dispatched',
  'In Transit',
  'Delivered',
];

const NEXT_STATUS_MAP: Record<OrderStatus, OrderStatus | null> = {
  Pending: 'Approved',
  Approved: 'Preparing',
  Preparing: 'Dispatched',
  Dispatched: 'In Transit',
  'In Transit': 'Delivered',
  Delivered: null,
};

export function OrdersPage({
  orders,
  orderItems,
  emergencies,
  suppliers,
  resources,
  vehicles,
  currentUser,
  onRefresh,
  onActionMessage,
}: OrdersPageProps) {
  const [emergencyId, setEmergencyId] = useState(emergencies[0]?.id ?? '');
  const [resourceId, setResourceId] = useState(resources[0]?.id ?? '');
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id ?? '');
  const [vehicleId, setVehicleId] = useState('');
  const [priority, setPriority] = useState<SeverityLevel>('High');
  const [quantity, setQuantity] = useState(150);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (!emergencyId || !resourceId) return;
    await createManualReliefOrder({
      emergency_id: emergencyId,
      supplier_id: supplierId || null,
      vehicle_id: vehicleId || null,
      priority,
      resource_id: resourceId,
      quantity: Number(quantity),
      actorId: currentUser.id,
    });
    await onRefresh();
    onActionMessage('Order created (Pending approval)');
  }

  async function handleAdvanceStatus(order: ReliefOrder) {
    setErrorMsg(null);
    const next = NEXT_STATUS_MAP[order.status];
    if (!next) return;

    const res = await updateReliefOrderAssignmentAndStatus({
      orderId: order.id,
      nextStatus: next,
      supplier_id: order.supplier_id,
      vehicle_id: order.vehicle_id,
      actorId: currentUser.id,
    });

    if (!res.ok) {
      setErrorMsg(res.error || 'Status update failed.');
      return;
    }

    await onRefresh();
    onActionMessage(`${order.order_code} → ${next}`);
  }

  async function handleAssignChange(
    order: ReliefOrder,
    fields: { supplier_id?: string | null; vehicle_id?: string | null }
  ) {
    setErrorMsg(null);
    const res = await updateReliefOrderAssignmentAndStatus({
      orderId: order.id,
      nextStatus: order.status,
      supplier_id: fields.supplier_id ?? order.supplier_id,
      vehicle_id: fields.vehicle_id ?? order.vehicle_id,
      actorId: currentUser.id,
    });
    if (!res.ok) {
      setErrorMsg(res.error || 'Assignment update failed.');
      return;
    }
    await onRefresh();
  }

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div
          role="alert"
          className="p-3 rounded border border-red-200 bg-red-50 text-sm text-red-800"
        >
          {errorMsg}
        </div>
      )}

      {/* Create Relief Order */}
      <section className="bg-white border border-slate-200 rounded p-5">
        <h2 className="font-display text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
          New Relief Order
        </h2>

        <form
          onSubmit={handleCreateOrder}
          className="mt-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
        >
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Emergency
            </label>
            <select
              value={emergencyId}
              onChange={(e) => setEmergencyId(e.target.value)}
              className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded bg-white"
            >
              {emergencies.map((em) => (
                <option key={em.id} value={em.id}>
                  {em.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Resource
            </label>
            <select
              value={resourceId}
              onChange={(e) => setResourceId(e.target.value)}
              className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded bg-white"
            >
              {resources.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.category}: {r.name} ({r.quantity})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Quantity
            </label>
            <input
              type="number"
              min={1}
              required
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
              className="w-full px-2.5 py-2 text-sm font-mono border border-slate-300 rounded"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Supplier
            </label>
            <select
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded bg-white"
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
              Priority / Vehicle
            </label>
            <div className="flex gap-2">
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as SeverityLevel)}
                className="w-1/2 px-2 py-2 text-xs border border-slate-300 rounded bg-white"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>
              <select
                value={vehicleId}
                onChange={(e) => setVehicleId(e.target.value)}
                className="w-1/2 px-2 py-2 text-xs border border-slate-300 rounded bg-white"
              >
                <option value="">Auto/None</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="submit"
            className="py-2 px-4 bg-[#0F172A] hover:bg-slate-800 text-white text-sm font-medium rounded flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Create Order</span>
          </button>
        </form>
      </section>

      {/* Relief Orders with 6-Stage Stepper */}
      <section className="bg-white border border-slate-200 rounded overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Relief Orders &amp; Human Approval Gate ({orders.length})
          </h2>
          <span className="text-xs text-slate-500">
            Approval required prior to dispatch
          </span>
        </div>

        <div className="divide-y divide-slate-200">
          {orders.map((order) => {
            const emergency = emergencies.find((e) => e.id === order.emergency_id);
            const items = orderItems.filter((i) => i.order_id === order.id);
            const nextStatus = NEXT_STATUS_MAP[order.status];
            const currentStageIdx = ORDER_STAGES.indexOf(order.status);

            return (
              <div key={order.id} className="p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-sm font-semibold text-slate-900">
                        {order.order_code}
                      </span>
                      <SemanticStatus
                        label={order.status}
                        tone={severityToTone(order.status)}
                      />
                      <SemanticStatus
                        label={order.priority}
                        tone={severityToTone(order.priority)}
                      />
                      <span className="text-xs text-slate-500 font-mono">
                        {formatShortTime(order.created_at)}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-slate-900 mt-1">
                      {emergency?.title ?? 'Emergency'} → {order.destination_name}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {order.status === 'Pending' ? (
                      <button
                        type="button"
                        onClick={() => handleAdvanceStatus(order)}
                        className="px-3.5 py-2 bg-green-700 hover:bg-green-800 text-white text-xs font-medium rounded flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                        <span>Approve Plan</span>
                      </button>
                    ) : nextStatus ? (
                      <button
                        type="button"
                        onClick={() => handleAdvanceStatus(order)}
                        className="px-3.5 py-2 bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-medium rounded flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                        <span>Move to {nextStatus}</span>
                      </button>
                    ) : (
                      <SemanticStatus label="Delivered" tone="success" />
                    )}
                  </div>
                </div>

                {/* 6-Stage Order Lifecycle Stepper */}
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {ORDER_STAGES.map((stage, idx) => {
                    const reached = idx <= currentStageIdx;
                    const isCurrent = idx === currentStageIdx;
                    return (
                      <div
                        key={stage}
                        className={`px-2 py-1.5 rounded border text-center text-[11px] font-medium ${
                          isCurrent
                            ? 'bg-[#0F172A] text-white border-[#0F172A]'
                            : reached
                            ? 'bg-green-50 text-green-800 border-green-200'
                            : 'bg-slate-50 text-slate-400 border-slate-200'
                        }`}
                      >
                        {stage}
                      </div>
                    );
                  })}
                </div>

                {/* Single Operational Plan Summary Sentence */}
                <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded px-3 py-2">
                  {order.ai_plan_summary}
                </p>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      Supplier
                    </label>
                    <select
                      disabled={order.status === 'Delivered'}
                      value={order.supplier_id ?? ''}
                      onChange={(e) =>
                        handleAssignChange(order, {
                          supplier_id: e.target.value || null,
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white disabled:bg-slate-100"
                    >
                      <option value="">Select Supplier...</option>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      Vehicle
                    </label>
                    <select
                      disabled={order.status === 'Delivered'}
                      value={order.vehicle_id ?? ''}
                      onChange={(e) =>
                        handleAssignChange(order, {
                          vehicle_id: e.target.value || null,
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white disabled:bg-slate-100"
                    >
                      <option value="">Select Vehicle...</option>
                      {vehicles.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} ({v.status})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <span className="block text-xs font-medium text-slate-500 mb-1">
                      Cargo Manifest
                    </span>
                    <div className="text-xs text-slate-700 font-mono">
                      {items.length > 0
                        ? items
                            .map((i) => `${i.quantity} ${i.unit} ${i.resource_category}`)
                            .join(' · ')
                        : 'None'}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
