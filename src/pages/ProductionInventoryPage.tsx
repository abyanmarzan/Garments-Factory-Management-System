import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowDownUp, Boxes, Factory, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { deleteJson, fetchJson, patchJson, postJson } from '../api';
import { Badge, ModuleHeader, StatCard, statusTone } from '../components/SharedUI';
import { Material, ProductionPlan, StockMovement, Supplier } from '../types';

export function ProductionInventoryPage({
  activeUser,
  onDataChanged,
}: {
  activeUser: string;
  onDataChanged: () => void;
}) {
  const [plans, setPlans] = useState<ProductionPlan[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [tab, setTab] = useState<'production' | 'inventory' | 'movements'>('production');

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [showPlanForm, setShowPlanForm] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState<number | null>(null);
  const [planForm, setPlanForm] = useState({
    line_name: 'Line A',
    department: 'Sewing',
    style_code: 'ST-DNM-501',
    target_qty: 600,
    actual_qty: 520,
    rejected_qty: 12,
    shift: 'Day',
    notes: '',
  });

  const [showMovForm, setShowMovForm] = useState(false);
  const [movForm, setMovForm] = useState({
    material_id: 1,
    movement_type: 'RECEIPT' as 'RECEIPT' | 'ISSUE',
    quantity: 200,
    reference_note: '',
  });

  const [showMatForm, setShowMatForm] = useState(false);
  const [matForm, setMatForm] = useState({
    sku: '',
    name: '',
    category: 'Fabric',
    unit: 'Meters',
    current_stock: 500,
    min_stock_level: 200,
    reorder_qty: 800,
    unit_cost: 4.5,
    supplier_id: 1,
  });

  const [editingMatId, setEditingMatId] = useState<number | null>(null);
  const [editMinStock, setEditMinStock] = useState<number>(100);

  const loadAll = async () => {
    const [p, m, mv, sups] = await Promise.all([
      fetchJson<ProductionPlan[]>('/production/plans'),
      fetchJson<Material[]>('/inventory/materials'),
      fetchJson<StockMovement[]>('/inventory/movements'),
      fetchJson<Supplier[]>('/suppliers'),
    ]);
    setPlans(p);
    setMaterials(m);
    setMovements(mv);
    setSuppliers(sups);
    if (m.length > 0 && !m.find((item) => item.id === movForm.material_id)) {
      setMovForm((prev) => ({ ...prev, material_id: m[0].id }));
    }
    if (sups.length > 0 && !sups.find((s) => s.id === matForm.supplier_id)) {
      setMatForm((prev) => ({ ...prev, supplier_id: sups[0].id }));
    }
  };

  useEffect(() => {
    loadAll().catch((err) => setErrorMsg(err instanceof Error ? err.message : 'Failed to load data.'));
  }, []);

  const totalTarget = plans.reduce((acc, p) => acc + p.target_qty, 0);
  const totalActual = plans.reduce((acc, p) => acc + p.actual_qty, 0);
  const totalRejected = plans.reduce((acc, p) => acc + p.rejected_qty, 0);
  const attainmentPct = totalTarget > 0 ? ((totalActual / totalTarget) * 100).toFixed(1) : '0';
  const lowStockItems = materials.filter((m) => m.current_stock <= m.min_stock_level);
  const lowProdLines = plans.filter((p) => p.target_qty > 0 && (p.actual_qty / p.target_qty) * 100 < 85);

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      if (editingPlanId !== null) {
        await patchJson(`/production/plans/${editingPlanId}`, {
          actual_qty: planForm.actual_qty,
          rejected_qty: planForm.rejected_qty,
          status: planForm.actual_qty >= planForm.target_qty ? 'Completed' : 'In Progress',
          notes: planForm.notes,
        });
      } else {
        await postJson('/production/plans', {
          ...planForm,
          supervisor_name: activeUser,
          status: planForm.actual_qty >= planForm.target_qty ? 'Completed' : 'In Progress',
        });
      }
      setShowPlanForm(false);
      setEditingPlanId(null);
      await loadAll();
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save production plan.');
    } finally {
      setSaving(false);
    }
  };

  const handleStartEditPlan = (p: ProductionPlan) => {
    setEditingPlanId(p.id);
    setPlanForm({
      line_name: p.line_name,
      department: p.department,
      style_code: p.style_code,
      target_qty: p.target_qty,
      actual_qty: p.actual_qty,
      rejected_qty: p.rejected_qty,
      shift: p.shift,
      notes: p.notes || '',
    });
    setShowPlanForm(true);
  };

  const handleDeletePlan = async (id: number) => {
    setSaving(true);
    setErrorMsg(null);
    try {
      await deleteJson(`/production/plans/${id}`);
      await loadAll();
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete production plan.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickLogOutput = async (plan: ProductionPlan, delta: number) => {
    setErrorMsg(null);
    try {
      const nextActual = Math.max(0, plan.actual_qty + delta);
      await patchJson(`/production/plans/${plan.id}`, {
        actual_qty: nextActual,
        status: nextActual >= plan.target_qty ? 'Completed' : 'In Progress',
      });
      await loadAll();
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update output.');
    }
  };

  const handleAddMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      await postJson('/inventory/movements', {
        ...movForm,
        performed_by: activeUser,
      });
      setShowMovForm(false);
      setMovForm((prev) => ({ ...prev, reference_note: '' }));
      await loadAll();
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to record stock movement.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      await postJson('/inventory/materials', matForm);
      setShowMatForm(false);
      setMatForm((prev) => ({ ...prev, sku: '', name: '' }));
      await loadAll();
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create material.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMinStock = async (matId: number) => {
    setSaving(true);
    setErrorMsg(null);
    try {
      await patchJson(`/inventory/materials/${matId}`, { min_stock_level: editMinStock });
      setEditingMatId(null);
      await loadAll();
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update min stock level.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Production & Inventory Management"
        subtitle="Record daily production plans and stock movements, monitor target attainment, and detect material shortages or low productivity."
        owner="Siful Islam Marzan (2120675)"
        stakeholders={['Production Supervisor', 'Factory Manager', 'Storekeeper', 'Inventory Manager']}
        actions={
          <>
            <button
              onClick={() => {
                setEditingPlanId(null);
                setShowPlanForm((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Log Production
            </button>
            <button
              onClick={() => setShowMovForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <ArrowDownUp className="w-4 h-4" /> Stock Receipt / Issue
            </button>
            <button
              onClick={() => setShowMatForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Add Material
            </button>
          </>
        }
      />

      {errorMsg && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 flex items-center justify-between">
          <span>{errorMsg}</span>
          <button onClick={() => setErrorMsg(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {(lowStockItems.length > 0 || lowProdLines.length > 0) && (
        <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="text-xs text-rose-900 space-y-1">
              <p className="font-bold">Automated Production & Inventory Alerts</p>
              <p>
                • <span className="font-semibold">{lowStockItems.length} material(s)</span> at or below minimum reorder level:{' '}
                {lowStockItems.map((i) => `${i.name} (${i.current_stock}/${i.min_stock_level} ${i.unit})`).join(', ')}
              </p>
              {lowProdLines.length > 0 && (
                <p>
                  • <span className="font-semibold">{lowProdLines.length} production run(s)</span> below 85% target efficiency.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          title="Total Actual Output"
          value={totalActual.toLocaleString()}
          subtitle={`Planned target: ${totalTarget.toLocaleString()} pcs (${attainmentPct}%)`}
          accent={Number(attainmentPct) >= 88 ? 'emerald' : 'amber'}
          icon={<Factory className="w-5 h-5" />}
        />
        <StatCard
          title="Production Rejects"
          value={totalRejected.toLocaleString()}
          subtitle={`${totalActual > 0 ? ((totalRejected / totalActual) * 100).toFixed(2) : 0}% rejection ratio`}
          accent="rose"
        />
        <StatCard
          title="Tracked Materials"
          value={materials.length}
          subtitle={`${lowStockItems.length} below minimum reorder threshold`}
          accent={lowStockItems.length > 0 ? 'rose' : 'emerald'}
          icon={<Boxes className="w-5 h-5" />}
        />
        <StatCard
          title="Stock Movements"
          value={movements.length}
          subtitle="Recent receipts & floor issues"
          accent="indigo"
          icon={<RefreshCw className="w-5 h-5" />}
        />
      </div>

      {/* Add / Edit Production Form */}
      {showPlanForm && (
        <form onSubmit={handleSavePlan} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <h3 className="text-sm font-bold text-slate-900">
            {editingPlanId !== null ? `Edit Production Plan #${editingPlanId}` : 'Record New Production Plan & Output'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Line</label>
              <select
                disabled={editingPlanId !== null}
                value={planForm.line_name}
                onChange={(e) => setPlanForm({ ...planForm, line_name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs disabled:bg-slate-100"
              >
                <option>Line A</option>
                <option>Line B</option>
                <option>Line C</option>
                <option>Line D</option>
                <option>Cutting Floor 1</option>
                <option>Packing Unit 1</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Department</label>
              <select
                disabled={editingPlanId !== null}
                value={planForm.department}
                onChange={(e) => setPlanForm({ ...planForm, department: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs disabled:bg-slate-100"
              >
                <option>Sewing</option>
                <option>Cutting</option>
                <option>Finishing</option>
                <option>Packing</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Style Code</label>
              <input
                required
                disabled={editingPlanId !== null}
                value={planForm.style_code}
                onChange={(e) => setPlanForm({ ...planForm, style_code: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Target Qty</label>
              <input
                type="number"
                required
                disabled={editingPlanId !== null}
                value={planForm.target_qty}
                onChange={(e) => setPlanForm({ ...planForm, target_qty: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Actual Output</label>
              <input
                type="number"
                required
                value={planForm.actual_qty}
                onChange={(e) => setPlanForm({ ...planForm, actual_qty: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Rejected Qty</label>
              <input
                type="number"
                required
                value={planForm.rejected_qty}
                onChange={(e) => setPlanForm({ ...planForm, rejected_qty: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <input
              placeholder="Shift notes or bottleneck remarks..."
              value={planForm.notes}
              onChange={(e) => setPlanForm({ ...planForm, notes: e.target.value })}
              className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowPlanForm(false);
                  setEditingPlanId(null);
                }}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-slate-900 hover:bg-slate-800 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving...' : editingPlanId !== null ? 'Update Record' : 'Save Record'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Stock Movement Form */}
      {showMovForm && (
        <form onSubmit={handleAddMovement} className="rounded-xl border border-indigo-200 bg-white p-5 shadow-xs space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Record Stock Receipt / Material Issue</h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Material</label>
              <select
                value={movForm.material_id}
                onChange={(e) => setMovForm({ ...movForm, material_id: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.current_stock} {m.unit})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Movement Type</label>
              <select
                value={movForm.movement_type}
                onChange={(e) => setMovForm({ ...movForm, movement_type: e.target.value as 'RECEIPT' | 'ISSUE' })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option value="RECEIPT">RECEIPT (Stock In)</option>
                <option value="ISSUE">ISSUE (To Floor)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Quantity</label>
              <input
                type="number"
                min={1}
                required
                value={movForm.quantity}
                onChange={(e) => setMovForm({ ...movForm, quantity: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Reference / Note</label>
              <input
                placeholder="PO# or Sewing Line..."
                value={movForm.reference_note}
                onChange={(e) => setMovForm({ ...movForm, reference_note: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowMovForm(false)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 hover:bg-indigo-700 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Updating...' : 'Update Stock Balance'}
            </button>
          </div>
        </form>
      )}

      {/* Add Material Form */}
      {showMatForm && (
        <form onSubmit={handleAddMaterial} className="rounded-xl border border-emerald-200 bg-white p-5 shadow-xs space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Register New Material SKU</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">SKU</label>
              <input
                required
                placeholder="e.g. FAB-LIN-10"
                value={matForm.sku}
                onChange={(e) => setMatForm({ ...matForm, sku: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Material Name</label>
              <input
                required
                placeholder="Material name"
                value={matForm.name}
                onChange={(e) => setMatForm({ ...matForm, name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
              <select
                value={matForm.category}
                onChange={(e) => setMatForm({ ...matForm, category: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option>Fabric</option>
                <option>Trims</option>
                <option>Thread</option>
                <option>Packaging</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Unit</label>
              <input
                required
                value={matForm.unit}
                onChange={(e) => setMatForm({ ...matForm, unit: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Opening Stock</label>
              <input
                type="number"
                required
                value={matForm.current_stock}
                onChange={(e) => setMatForm({ ...matForm, current_stock: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Min Reorder Level</label>
              <input
                type="number"
                required
                value={matForm.min_stock_level}
                onChange={(e) => setMatForm({ ...matForm, min_stock_level: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowMatForm(false)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-emerald-600 hover:bg-emerald-700 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Material'}
            </button>
          </div>
        </form>
      )}

      {/* Sub-Tabs */}
      <div className="flex gap-2 border-b border-slate-200 pb-2">
        {[
          { id: 'production', label: `Production Plans (${plans.length})` },
          { id: 'inventory', label: `Material Stock Status (${materials.length})` },
          { id: 'movements', label: `Stock Movement Ledger (${movements.length})` },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              tab === t.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'production' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto shadow-xs">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[11px] border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Line / Dept</th>
                <th className="py-3 px-4">Style</th>
                <th className="py-3 px-4 text-right">Target</th>
                <th className="py-3 px-4 text-right">Actual</th>
                <th className="py-3 px-4 text-right">Rejected</th>
                <th className="py-3 px-4">Efficiency</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {plans.map((p) => {
                const eff = p.target_qty > 0 ? (p.actual_qty / p.target_qty) * 100 : 0;
                return (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-slate-600">{p.date}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{p.line_name}</div>
                      <div className="text-[11px] text-slate-500">{p.department} • {p.shift}</div>
                    </td>
                    <td className="py-3 px-4 font-mono font-medium text-slate-800">{p.style_code}</td>
                    <td className="py-3 px-4 text-right font-mono">{p.target_qty}</td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900">{p.actual_qty}</td>
                    <td className="py-3 px-4 text-right font-mono text-rose-600">{p.rejected_qty}</td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <div className="w-20 h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              eff >= 90 ? 'bg-emerald-500' : eff >= 85 ? 'bg-amber-500' : 'bg-rose-500'
                            }`}
                            style={{ width: `${Math.min(100, eff)}%` }}
                          />
                        </div>
                        <span className={`font-mono font-semibold ${eff < 85 ? 'text-rose-600' : 'text-slate-700'}`}>
                          {eff.toFixed(1)}%
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <Badge label={p.status} tone={statusTone(p.status)} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                      <button
                        onClick={() => handleQuickLogOutput(p, 25)}
                        className="rounded border border-slate-200 hover:bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 cursor-pointer"
                      >
                        +25 pcs
                      </button>
                      <button
                        onClick={() => handleStartEditPlan(p)}
                        title="Edit plan"
                        className="inline-flex items-center rounded border border-slate-200 hover:bg-slate-100 p-1 text-slate-600 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeletePlan(p.id)}
                        title="Delete plan"
                        className="inline-flex items-center rounded border border-rose-200 hover:bg-rose-50 p-1 text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'inventory' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto shadow-xs">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[11px] border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">SKU</th>
                <th className="py-3 px-4">Material</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4 text-right">Current Stock</th>
                <th className="py-3 px-4 text-right">Min Level</th>
                <th className="py-3 px-4 text-right">Unit Cost</th>
                <th className="py-3 px-4">Supplier</th>
                <th className="py-3 px-4">Stock Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {materials.map((m) => {
                const isLow = m.current_stock <= m.min_stock_level;
                const isCrit = m.current_stock <= m.min_stock_level * 0.6;
                return (
                  <tr key={m.id} className={isLow ? 'bg-rose-50/40' : 'hover:bg-slate-50/70'}>
                    <td className="py-3 px-4 font-mono font-semibold text-slate-800">{m.sku}</td>
                    <td className="py-3 px-4 font-semibold text-slate-900">{m.name}</td>
                    <td className="py-3 px-4 text-slate-600">{m.category}</td>
                    <td className={`py-3 px-4 text-right font-mono font-bold ${isLow ? 'text-rose-600' : 'text-slate-900'}`}>
                      {m.current_stock.toLocaleString()} {m.unit}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-600">
                      {editingMatId === m.id ? (
                        <span className="inline-flex items-center gap-1">
                          <input
                            type="number"
                            value={editMinStock}
                            onChange={(e) => setEditMinStock(Number(e.target.value))}
                            className="w-16 rounded border border-slate-300 px-1.5 py-0.5 text-right text-xs"
                          />
                          <button
                            onClick={() => handleSaveMinStock(m.id)}
                            className="rounded bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white cursor-pointer"
                          >
                            Save
                          </button>
                        </span>
                      ) : (
                        <button
                          onClick={() => {
                            setEditingMatId(m.id);
                            setEditMinStock(m.min_stock_level);
                          }}
                          className="hover:underline cursor-pointer"
                          title="Click to edit min reorder level"
                        >
                          {m.min_stock_level.toLocaleString()} {m.unit}
                        </button>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono">${m.unit_cost.toFixed(2)}</td>
                    <td className="py-3 px-4 text-slate-600">{m.supplier_name || '—'}</td>
                    <td className="py-3 px-4">
                      {isCrit ? (
                        <Badge label="Critical Shortage" tone="danger" />
                      ) : isLow ? (
                        <Badge label="Low Stock (Reorder)" tone="warning" />
                      ) : (
                        <Badge label="Healthy" tone="success" />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'movements' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto shadow-xs">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[11px] border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Material</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4 text-right">Quantity</th>
                <th className="py-3 px-4">Reference Note</th>
                <th className="py-3 px-4">Performed By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {movements.map((mv) => (
                <tr key={mv.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-mono text-slate-500">{mv.created_at.slice(0, 16)}</td>
                  <td className="py-3 px-4 font-semibold text-slate-900">
                    {mv.material_name} <span className="font-mono text-slate-400">({mv.sku})</span>
                  </td>
                  <td className="py-3 px-4">
                    <Badge label={mv.movement_type} tone={mv.movement_type === 'RECEIPT' ? 'success' : 'warning'} />
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-semibold">
                    {mv.movement_type === 'RECEIPT' ? '+' : '-'}
                    {mv.quantity} {mv.unit}
                  </td>
                  <td className="py-3 px-4 text-slate-600">{mv.reference_note || '—'}</td>
                  <td className="py-3 px-4 text-slate-700">{mv.performed_by}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
