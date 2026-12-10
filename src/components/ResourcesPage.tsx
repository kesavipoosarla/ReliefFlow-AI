import { Plus, Send, Trash2 } from 'lucide-react';
import React, { useState } from 'react';
import {
  addOrUpdateResource,
  createManualReliefOrder,
  createSupplier,
  deleteSupplier,
} from '../lib/dataService';
import type {
  Emergency,
  Profile,
  Resource,
  ResourceCategory,
  Supplier,
} from '../types/domain';
import { SemanticStatus } from './StatusText';

interface ResourcesPageProps {
  suppliers: Supplier[];
  resources: Resource[];
  emergencies: Emergency[];
  currentUser: Profile;
  onRefresh: () => Promise<void>;
  onActionMessage: (msg: string) => void;
}

const CATEGORIES: ResourceCategory[] = [
  'Food',
  'Drinking water',
  'Medicines',
  'First-aid kits',
  'Blankets',
  'Emergency equipment',
];

export function ResourcesPage({
  suppliers,
  resources,
  emergencies,
  currentUser,
  onRefresh,
  onActionMessage,
}: ResourcesPageProps) {
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [editingQty, setEditingQty] = useState<Record<string, number>>({});

  // New Supplier form
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supLoc, setSupLoc] = useState('');
  const [supLat, setSupLat] = useState(20.15);
  const [supLng, setSupLng] = useState(85.62);
  const [supWarehouse, setSupWarehouse] = useState(true);

  // New Resource form
  const [resSupplierId, setResSupplierId] = useState(suppliers[0]?.id ?? '');
  const [resCategory, setResCategory] = useState<ResourceCategory>('Food');
  const [resName, setResName] = useState('');
  const [resQty, setResQty] = useState(500);
  const [resUnit, setResUnit] = useState('packs');
  const [resThreshold, setResThreshold] = useState(150);

  // Associate resource with emergency request
  const [selectedEmergencyId, setSelectedEmergencyId] = useState(
    emergencies[0]?.id ?? ''
  );

  async function handleAddSupplier(e: React.FormEvent) {
    e.preventDefault();
    if (!supName.trim()) return;
    await createSupplier({
      name: supName,
      contact_person: supContact || 'Logistics Desk',
      phone: supPhone || '+91-674-555-0100',
      location_name: supLoc || 'Regional Depot',
      latitude: Number(supLat),
      longitude: Number(supLng),
      is_warehouse: supWarehouse,
    });
    setSupName('');
    setSupContact('');
    setSupPhone('');
    setSupLoc('');
    await onRefresh();
    onActionMessage('Supplier registered successfully.');
  }

  async function handleAddResource(e: React.FormEvent) {
    e.preventDefault();
    if (!resName.trim() || !resSupplierId) return;
    await addOrUpdateResource({
      supplier_id: resSupplierId,
      category: resCategory,
      name: resName,
      quantity: Number(resQty),
      unit: resUnit,
      reorder_threshold: Number(resThreshold),
    });
    setResName('');
    await onRefresh();
    onActionMessage('Inventory item added.');
  }

  async function handleUpdateQuantity(res: Resource) {
    const nextQty = editingQty[res.id] ?? res.quantity;
    await addOrUpdateResource({
      id: res.id,
      supplier_id: res.supplier_id,
      category: res.category,
      name: res.name,
      quantity: Math.max(0, Number(nextQty)),
      unit: res.unit,
      reorder_threshold: res.reorder_threshold,
    });
    await onRefresh();
    onActionMessage(`Updated ${res.name} stock to ${nextQty} ${res.unit}.`);
  }

  async function handleRequestForEmergency(res: Resource) {
    const emId = selectedEmergencyId || emergencies[0]?.id;
    if (!emId) return;
    const reqQty = Math.max(10, Math.min(200, res.quantity));
    await createManualReliefOrder({
      emergency_id: emId,
      supplier_id: res.supplier_id,
      vehicle_id: null,
      priority: 'High',
      resource_id: res.id,
      quantity: reqQty,
      actorId: currentUser.id,
    });
    await onRefresh();
    onActionMessage(
      `Created Pending Relief Order requesting ${reqQty} ${res.unit} of ${res.name}.`
    );
  }

  async function handleDeleteSupplier(sup: Supplier) {
    const res = await deleteSupplier(sup.id);
    if (!res.ok) {
      onActionMessage(res.error || 'Failed to delete supplier.');
      return;
    }
    await onRefresh();
    onActionMessage(`Removed supplier "${sup.name}".`);
  }

  const filteredResources =
    categoryFilter === 'All'
      ? resources
      : resources.filter((r) => r.category === categoryFilter);

  const shortages = resources.filter((r) => r.quantity <= r.reorder_threshold);

  return (
    <div className="space-y-6">
      {/* Shortage Summary */}
      {shortages.length > 0 && (
        <div className="bg-orange-50 border border-orange-200 rounded p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-orange-950">
              {shortages.length} Resource Shortage(s) Identified
            </p>
            <p className="text-xs text-orange-900 mt-0.5">
              {shortages
                .map((s) => `${s.name} (${s.quantity}/${s.reorder_threshold} ${s.unit})`)
                .join(' · ')}
            </p>
          </div>
          <SemanticStatus label="Replenishment Needed" tone="warning" />
        </div>
      )}

      {/* Inventory Table */}
      <section className="bg-white border border-slate-200 rounded overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Essential Relief Inventory
            </h2>
            <p className="text-xs text-slate-500">
              Edit quantities inline or allocate to an emergency
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {emergencies.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500">Target Emergency:</span>
                <select
                  aria-label="Target emergency for quick request"
                  value={selectedEmergencyId}
                  onChange={(e) => setSelectedEmergencyId(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                >
                  {emergencies.map((em) => (
                    <option key={em.id} value={em.id}>
                      {em.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <select
              aria-label="Filter by resource category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
            >
              <option value="All">All Categories</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto w-full">
          <table className="w-full min-w-[720px] text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Resource Name</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Supplier / Hub</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Quantity</th>
                <th className="py-3 px-4 text-right">Threshold</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredResources.map((res) => {
                const sup = suppliers.find((s) => s.id === res.supplier_id);
                const isLow = res.quantity <= res.reorder_threshold;
                const currentInput = editingQty[res.id] ?? res.quantity;

                return (
                  <tr key={res.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-medium text-slate-900">
                      {res.name}
                    </td>
                    <td className="py-3 px-4 text-slate-600">{res.category}</td>
                    <td className="py-3 px-4 text-slate-600 text-xs">
                      {sup?.name ?? 'Unassigned'}
                    </td>
                    <td className="py-3 px-4">
                      <SemanticStatus
                        label={isLow ? 'Shortage' : 'Sufficient'}
                        tone={isLow ? 'warning' : 'success'}
                      />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          aria-label={`Quantity for ${res.name}`}
                          value={currentInput}
                          onChange={(e) =>
                            setEditingQty((prev) => ({
                              ...prev,
                              [res.id]: Number(e.target.value),
                            }))
                          }
                          className="w-20 px-2 py-1 text-xs font-mono text-right border border-slate-300 rounded"
                        />
                        <span className="text-xs text-slate-500">{res.unit}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-slate-500 tabular-nums">
                      {res.reorder_threshold}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => handleUpdateQuantity(res)}
                        className="px-2.5 py-1 text-xs font-medium border border-slate-300 rounded hover:bg-slate-100 text-slate-800"
                      >
                        Save Qty
                      </button>
                      {emergencies.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleRequestForEmergency(res)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#0F172A] text-white rounded hover:bg-slate-800"
                        >
                          <Send className="w-3 h-3" aria-hidden="true" />
                          <span>Allocate</span>
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add Resource & Register Supplier Forms + Supplier List */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded p-5">
          <h3 className="font-display text-base font-semibold text-slate-900 pb-3 border-b border-slate-100">
            Add Inventory Stock
          </h3>
          <form onSubmit={handleAddResource} className="mt-4 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Supplier / Warehouse
                </label>
                <select
                  value={resSupplierId}
                  onChange={(e) => setResSupplierId(e.target.value)}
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
                  Category
                </label>
                <select
                  value={resCategory}
                  onChange={(e) => setResCategory(e.target.value as ResourceCategory)}
                  className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded bg-white"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Item Name
              </label>
              <input
                type="text"
                required
                value={resName}
                onChange={(e) => setResName(e.target.value)}
                placeholder="e.g., Water Purification Tablets"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Quantity
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={resQty}
                  onChange={(e) => setResQty(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-sm font-mono border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Unit
                </label>
                <input
                  type="text"
                  required
                  value={resUnit}
                  onChange={(e) => setResUnit(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Min Threshold
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={resThreshold}
                  onChange={(e) => setResThreshold(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-sm font-mono border border-slate-300 rounded"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2 px-4 bg-[#0F172A] hover:bg-slate-800 text-white text-sm font-medium rounded flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Add Resource Item</span>
            </button>
          </form>
        </section>

        <section className="bg-white border border-slate-200 rounded p-5">
          <h3 className="font-display text-base font-semibold text-slate-900 pb-3 border-b border-slate-100">
            Register Supplier / Warehouse
          </h3>
          <form onSubmit={handleAddSupplier} className="mt-4 space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Organization / Hub Name
              </label>
              <input
                type="text"
                required
                value={supName}
                onChange={(e) => setSupName(e.target.value)}
                placeholder="e.g., Khordha Regional Relief Depot"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Contact Person
                </label>
                <input
                  type="text"
                  value={supContact}
                  onChange={(e) => setSupContact(e.target.value)}
                  placeholder="Coordinator Name"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Phone
                </label>
                <input
                  type="text"
                  value={supPhone}
                  onChange={(e) => setSupPhone(e.target.value)}
                  placeholder="+91-674-555-0122"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Location
                </label>
                <input
                  type="text"
                  value={supLoc}
                  onChange={(e) => setSupLoc(e.target.value)}
                  placeholder="Khordha"
                  className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Latitude
                </label>
                <input
                  type="number"
                  step="0.0001"
                  value={supLat}
                  onChange={(e) => setSupLat(Number(e.target.value))}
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
                  value={supLng}
                  onChange={(e) => setSupLng(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={supWarehouse}
                onChange={(e) => setSupWarehouse(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Designate as Central Warehouse</span>
            </label>

            <button
              type="submit"
              className="w-full py-2 px-4 bg-[#0F172A] hover:bg-slate-800 text-white text-sm font-medium rounded flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Register Supplier</span>
            </button>
          </form>
        </section>
      </div>

      {/* Suppliers Directory */}
      <section className="bg-white border border-slate-200 rounded overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Registered Suppliers &amp; Warehouses ({suppliers.length})
          </h3>
        </div>
        <div className="overflow-x-auto w-full">
          <table className="w-full min-w-[680px] text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4">Supplier</th>
                <th className="py-2.5 px-4">Type</th>
                <th className="py-2.5 px-4">Contact</th>
                <th className="py-2.5 px-4">Location &amp; Coordinates</th>
                <th className="py-2.5 px-4">Status</th>
                {currentUser.role === 'administrator' && (
                  <th className="py-2.5 px-4 text-right">Admin</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {suppliers.map((s) => (
                <tr key={s.id}>
                  <td className="py-2.5 px-4 font-medium text-slate-900">{s.name}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">
                    {s.is_warehouse ? 'Warehouse' : 'External Supplier'}
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">
                    {s.contact_person} · {s.phone}
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">
                    {s.location_name} ·{' '}
                    <span className="font-mono">
                      {s.latitude.toFixed(3)}, {s.longitude.toFixed(3)}
                    </span>
                  </td>
                  <td className="py-2.5 px-4">
                    <SemanticStatus label={s.status} tone="success" />
                  </td>
                  {currentUser.role === 'administrator' && (
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleDeleteSupplier(s)}
                        aria-label={`Delete ${s.name}`}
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
