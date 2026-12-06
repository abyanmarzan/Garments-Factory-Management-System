import React, { useEffect, useState } from 'react';
import { DollarSign, PackageCheck, Plus, ShieldAlert, TrendingUp } from 'lucide-react';
import { fetchJson, patchJson, postJson } from '../api';
import { Badge, ModuleHeader, StatCard, severityTone, statusTone } from '../components/SharedUI';
import { BudgetVariance, ExpenseRecord, Material, PurchaseOrder, SafetyRecord, Supplier } from '../types';

export function CostSupplierSafetyPage({
  activeUser,
  onDataChanged,
}: {
  activeUser: string;
  onDataChanged: () => void;
}) {
  const [variances, setVariances] = useState<BudgetVariance[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [pos, setPOs] = useState<PurchaseOrder[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [safety, setSafety] = useState<SafetyRecord[]>([]);
  const [tab, setTab] = useState<'cost' | 'suppliers' | 'safety'>('cost');

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [editingBudgetId, setEditingBudgetId] = useState<number | null>(null);
  const [editBudgetAmount, setEditBudgetAmount] = useState<number>(0);

  const [showExpForm, setShowExpForm] = useState(false);
  const [expForm, setExpForm] = useState({
    department: 'Sewing',
    category: 'Labor & Overtime',
    description: '',
    amount: 1200,
  });

  const [showPOForm, setShowPOForm] = useState(false);
  const [poForm, setPOForm] = useState({
    supplier_id: 1,
    material_id: 1,
    quantity: 500,
    total_cost: 2400,
    expected_date: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
    notes: '',
  });

  const [showSupplierForm, setShowSupplierForm] = useState(false);
  const [supForm, setSupForm] = useState({
    name: '',
    contact_person: '',
    material_specialty: 'Woven Fabrics',
    lead_time_days: 6,
    quality_pass_rate: 96,
  });

  const [showSafetyForm, setShowSafetyForm] = useState(false);
  const [safetyForm, setSafetyForm] = useState({
    record_type: 'Checklist' as 'Checklist' | 'Incident',
    area: 'Sewing Floor - Line B',
    department: 'Sewing',
    title: '',
    severity: 'Medium' as 'Low' | 'Medium' | 'High' | 'Critical',
    compliance_score: 90,
    notes: '',
  });

  const loadAll = async () => {
    const [cost, sups, poList, mats, sf] = await Promise.all([
      fetchJson<{ variances: BudgetVariance[]; expenses: ExpenseRecord[] }>('/cost/summary'),
      fetchJson<Supplier[]>('/suppliers'),
      fetchJson<PurchaseOrder[]>('/purchase-orders'),
      fetchJson<Material[]>('/inventory/materials'),
      fetchJson<SafetyRecord[]>('/safety'),
    ]);
    setVariances(cost.variances);
    setExpenses(cost.expenses);
    setSuppliers(sups);
    setPOs(poList);
    setMaterials(mats);
    setSafety(sf);
    if (sups.length > 0 && !sups.find((s) => s.id === poForm.supplier_id)) {
      setPOForm((prev) => ({ ...prev, supplier_id: sups[0].id }));
    }
    if (mats.length > 0 && !mats.find((m) => m.id === poForm.material_id)) {
      setPOForm((prev) => ({ ...prev, material_id: mats[0].id }));
    }
  };

  useEffect(() => {
    loadAll().catch((err) => setErrorMsg(err instanceof Error ? err.message : 'Failed to load data.'));
  }, []);

  const totalBudget = variances.reduce((a, b) => a + b.allocated_amount, 0);
  const totalSpent = variances.reduce((a, b) => a + b.spent_amount, 0);
  const overruns = variances.filter((v) => v.spent_amount > v.allocated_amount).length;
  const openSafety = safety.filter((s) => s.status === 'Action Required').length;

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      await postJson('/cost/expenses', { ...expForm, approved_by: activeUser });
      setShowExpForm(false);
      setExpForm((prev) => ({ ...prev, description: '' }));
      await loadAll();
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save expense.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveBudget = async (id: number) => {
    setSaving(true);
    setErrorMsg(null);
    try {
      await patchJson(`/cost/budgets/${id}`, { allocated_amount: editBudgetAmount });
      setEditingBudgetId(null);
      await loadAll();
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update budget.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddPO = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      await postJson('/purchase-orders', poForm);
      setShowPOForm(false);
      setPOForm((prev) => ({ ...prev, notes: '' }));
      await loadAll();
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create purchase order.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      await postJson('/suppliers', supForm);
      setShowSupplierForm(false);
      setSupForm((prev) => ({ ...prev, name: '', contact_person: '' }));
      await loadAll();
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add supplier.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdatePO = async (
    po: PurchaseOrder,
    updates: { delivery_status?: PurchaseOrder['delivery_status']; quality_status?: PurchaseOrder['quality_status'] }
  ) => {
    setErrorMsg(null);
    try {
      await patchJson(`/purchase-orders/${po.id}`, updates);
      await loadAll();
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update purchase order.');
    }
  };

  const handleAddSafety = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      await postJson('/safety', {
        ...safetyForm,
        reported_by: activeUser,
        status: safetyForm.compliance_score < 85 || safetyForm.record_type === 'Incident' ? 'Action Required' : 'Compliant',
      });
      setShowSafetyForm(false);
      setSafetyForm((prev) => ({ ...prev, title: '', notes: '' }));
      await loadAll();
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to record safety entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateSafety = async (id: number, status: SafetyRecord['status'], compliance_score: number) => {
    setErrorMsg(null);
    try {
      await patchJson(`/safety/${id}`, { status, compliance_score });
      await loadAll();
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update safety record.');
    }
  };

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Cost, Supplier & Safety Management"
        subtitle="Compare expenses against budgets, monitor supplier delivery and incoming material quality, and resolve workplace safety & compliance risks."
        owner="Md. Eftekhar Alam Khan Fardin (2220829)"
        stakeholders={['Finance Manager', 'Factory Owner', 'Procurement Manager', 'Storekeeper', 'Safety Officer']}
        actions={
          <>
            <button
              onClick={() => setShowExpForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 px-3 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Log Expense
            </button>
            <button
              onClick={() => setShowPOForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Create PO
            </button>
            <button
              onClick={() => setShowSupplierForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Add Supplier
            </button>
            <button
              onClick={() => setShowSafetyForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 px-3 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <ShieldAlert className="w-4 h-4" /> Log Safety Check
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

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          title="Budget Utilization"
          value={`${totalBudget > 0 ? ((totalSpent / totalBudget) * 100).toFixed(1) : 0}%`}
          subtitle={`$${totalSpent.toLocaleString()} of $${totalBudget.toLocaleString()} allocated`}
          accent={overruns > 0 ? 'amber' : 'emerald'}
          icon={<DollarSign className="w-5 h-5" />}
        />
        <StatCard
          title="Budget Overruns"
          value={overruns}
          subtitle="Cost categories exceeding monthly cap"
          accent={overruns > 0 ? 'rose' : 'emerald'}
          icon={<TrendingUp className="w-5 h-5" />}
        />
        <StatCard
          title="Delayed / Failed POs"
          value={pos.filter((p) => p.delivery_status === 'Delayed' || p.quality_status === 'Failed').length}
          subtitle={`${suppliers.length} active approved suppliers`}
          accent="amber"
          icon={<PackageCheck className="w-5 h-5" />}
        />
        <StatCard
          title="Safety Action Items"
          value={openSafety}
          subtitle="Unresolved hazards or low-compliance zones"
          accent={openSafety > 0 ? 'rose' : 'emerald'}
          icon={<ShieldAlert className="w-5 h-5" />}
        />
      </div>

      {/* Forms */}
      {showExpForm && (
        <form onSubmit={handleAddExpense} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Record Department Expense</h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Department</label>
              <select
                value={expForm.department}
                onChange={(e) => setExpForm({ ...expForm, department: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option>Sewing</option>
                <option>Cutting</option>
                <option>Finishing</option>
                <option>Packing</option>
                <option>Compliance & Safety</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Budget Category</label>
              <select
                value={expForm.category}
                onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option>Labor & Overtime</option>
                <option>Maintenance & Spares</option>
                <option>Raw Materials</option>
                <option>Utilities & Steam</option>
                <option>Packaging & Logistics</option>
                <option>PPE & Fire Safety</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Amount ($)</label>
              <input
                type="number"
                required
                min={1}
                value={expForm.amount}
                onChange={(e) => setExpForm({ ...expForm, amount: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Description</label>
              <input
                required
                placeholder="Expense reason..."
                value={expForm.description}
                onChange={(e) => setExpForm({ ...expForm, description: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowExpForm(false)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-slate-900 hover:bg-slate-800 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Expense'}
            </button>
          </div>
        </form>
      )}

      {showPOForm && (
        <form onSubmit={handleAddPO} className="rounded-xl border border-indigo-200 bg-white p-5 shadow-xs space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Create Material Purchase Order</h3>
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Supplier</label>
              <select
                value={poForm.supplier_id}
                onChange={(e) => setPOForm({ ...poForm, supplier_id: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Material</label>
              <select
                value={poForm.material_id}
                onChange={(e) => setPOForm({ ...poForm, material_id: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Quantity</label>
              <input
                type="number"
                required
                min={1}
                value={poForm.quantity}
                onChange={(e) => setPOForm({ ...poForm, quantity: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Total Cost ($)</label>
              <input
                type="number"
                required
                min={1}
                value={poForm.total_cost}
                onChange={(e) => setPOForm({ ...poForm, total_cost: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Expected Date</label>
              <input
                type="date"
                required
                value={poForm.expected_date}
                onChange={(e) => setPOForm({ ...poForm, expected_date: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowPOForm(false)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 hover:bg-indigo-700 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Issuing...' : 'Issue Purchase Order'}
            </button>
          </div>
        </form>
      )}

      {showSupplierForm && (
        <form onSubmit={handleAddSupplier} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Add Approved Supplier</h3>
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Company Name</label>
              <input
                required
                placeholder="Supplier name"
                value={supForm.name}
                onChange={(e) => setSupForm({ ...supForm, name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Contact Person</label>
              <input
                required
                placeholder="Contact name"
                value={supForm.contact_person}
                onChange={(e) => setSupForm({ ...supForm, contact_person: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Material Specialty</label>
              <input
                required
                value={supForm.material_specialty}
                onChange={(e) => setSupForm({ ...supForm, material_specialty: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Lead Time (Days)</label>
              <input
                type="number"
                required
                min={1}
                value={supForm.lead_time_days}
                onChange={(e) => setSupForm({ ...supForm, lead_time_days: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">QC Pass Rate (%)</label>
              <input
                type="number"
                required
                min={0}
                max={100}
                value={supForm.quality_pass_rate}
                onChange={(e) => setSupForm({ ...supForm, quality_pass_rate: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowSupplierForm(false)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-slate-900 hover:bg-slate-800 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Supplier'}
            </button>
          </div>
        </form>
      )}

      {showSafetyForm && (
        <form onSubmit={handleAddSafety} className="rounded-xl border border-rose-200 bg-white p-5 shadow-xs space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Record Safety Checklist or Incident</h3>
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Type</label>
              <select
                value={safetyForm.record_type}
                onChange={(e) => setSafetyForm({ ...safetyForm, record_type: e.target.value as 'Checklist' | 'Incident' })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option value="Checklist">Checklist</option>
                <option value="Incident">Incident</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Area / Zone</label>
              <input
                required
                value={safetyForm.area}
                onChange={(e) => setSafetyForm({ ...safetyForm, area: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Title</label>
              <input
                required
                placeholder="Safety check or hazard"
                value={safetyForm.title}
                onChange={(e) => setSafetyForm({ ...safetyForm, title: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Severity</label>
              <select
                value={safetyForm.severity}
                onChange={(e) => setSafetyForm({ ...safetyForm, severity: e.target.value as SafetyRecord['severity'] })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option>Low</option>
                <option>Medium</option>
                <option>High</option>
                <option>Critical</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Compliance Score (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={safetyForm.compliance_score}
                onChange={(e) => setSafetyForm({ ...safetyForm, compliance_score: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowSafetyForm(false)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-rose-600 hover:bg-rose-700 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Submitting...' : 'Submit Safety Record'}
            </button>
          </div>
        </form>
      )}

      {/* Sub-Tabs */}
      <div className="flex gap-2 border-b border-slate-200 pb-2">
        {[
          { id: 'cost', label: `Budgets & Expense Variance (${variances.length})` },
          { id: 'suppliers', label: `Suppliers & Purchase Orders (${pos.length})` },
          { id: 'safety', label: `Safety Checklists & Incidents (${safety.length})` },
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

      {tab === 'cost' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto shadow-xs">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[11px] border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">Budget (Click to Edit)</th>
                  <th className="py-3 px-4 text-right">Actual Spent</th>
                  <th className="py-3 px-4 text-right">Variance</th>
                  <th className="py-3 px-4">Utilization</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {variances.map((v) => {
                  const isOver = v.variance < 0;
                  return (
                    <tr key={v.id} className={isOver ? 'bg-rose-50/40' : 'hover:bg-slate-50/70'}>
                      <td className="py-3 px-4 font-semibold text-slate-900">{v.department}</td>
                      <td className="py-3 px-4 text-slate-700">{v.category}</td>
                      <td className="py-3 px-4 text-right font-mono">
                        {editingBudgetId === v.id ? (
                          <span className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              value={editBudgetAmount}
                              onChange={(e) => setEditBudgetAmount(Number(e.target.value))}
                              className="w-24 rounded border border-slate-300 px-2 py-0.5 text-right text-xs"
                            />
                            <button
                              onClick={() => handleSaveBudget(v.id)}
                              className="rounded bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white cursor-pointer"
                            >
                              Save
                            </button>
                          </span>
                        ) : (
                          <button
                            onClick={() => {
                              setEditingBudgetId(v.id);
                              setEditBudgetAmount(v.allocated_amount);
                            }}
                            className="hover:underline cursor-pointer"
                          >
                            ${v.allocated_amount.toLocaleString()}
                          </button>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold">${v.spent_amount.toLocaleString()}</td>
                      <td className={`py-3 px-4 text-right font-mono font-bold ${isOver ? 'text-rose-600' : 'text-emerald-600'}`}>
                        {isOver ? `-$${Math.abs(v.variance).toLocaleString()}` : `+$${v.variance.toLocaleString()}`}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <div className="w-24 h-2 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${isOver ? 'bg-rose-500' : v.utilizationPct > 85 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                              style={{ width: `${Math.min(100, v.utilizationPct)}%` }}
                            />
                          </div>
                          <span className="font-mono font-semibold">{v.utilizationPct}%</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto shadow-xs">
            <div className="px-4 py-3 border-b border-slate-100 text-xs font-bold text-slate-800">
              Recent Expense Ledger
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[11px] border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Ref</th>
                  <th className="py-2.5 px-4">Department / Category</th>
                  <th className="py-2.5 px-4">Description</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {expenses.map((ex) => (
                  <tr key={ex.id}>
                    <td className="py-2.5 px-4 font-mono text-slate-500">{ex.date}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-700">{ex.reference_no}</td>
                    <td className="py-2.5 px-4 text-slate-800">{ex.department} • {ex.category}</td>
                    <td className="py-2.5 px-4 text-slate-600">{ex.description}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold">${ex.amount.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'suppliers' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto shadow-xs">
            <div className="px-4 py-3 border-b border-slate-100 text-xs font-bold text-slate-800">
              Supplier Delivery & Quality Scorecards
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[11px] border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Supplier</th>
                  <th className="py-3 px-4">Specialty</th>
                  <th className="py-3 px-4 text-right">Lead Time</th>
                  <th className="py-3 px-4 text-right">On-Time %</th>
                  <th className="py-3 px-4 text-right">QC Pass %</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {suppliers.map((s) => {
                  const onTime = s.total_deliveries > 0 ? (s.on_time_deliveries / s.total_deliveries) * 100 : 100;
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{s.name}</div>
                        <div className="text-[11px] text-slate-500">Contact: {s.contact_person}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-600">{s.material_specialty}</td>
                      <td className="py-3 px-4 text-right font-mono">{s.lead_time_days}d</td>
                      <td className={`py-3 px-4 text-right font-mono font-bold ${onTime < 85 ? 'text-rose-600' : 'text-emerald-600'}`}>
                        {onTime.toFixed(1)}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono">{s.quality_pass_rate}%</td>
                      <td className="py-3 px-4">
                        <Badge label={s.status} tone={statusTone(s.status)} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto shadow-xs">
            <div className="px-4 py-3 border-b border-slate-100 text-xs font-bold text-slate-800">
              Purchase Orders & Incoming Deliveries
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[11px] border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">PO #</th>
                  <th className="py-3 px-4">Supplier / Material</th>
                  <th className="py-3 px-4 text-right">Qty / Cost</th>
                  <th className="py-3 px-4">Expected</th>
                  <th className="py-3 px-4">Delivery</th>
                  <th className="py-3 px-4">Incoming QC</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pos.map((po) => (
                  <tr key={po.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono font-bold text-slate-900">{po.po_number}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{po.material_name}</div>
                      <div className="text-[11px] text-slate-500">{po.supplier_name}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono">
                      {po.quantity.toLocaleString()} {po.unit} (${po.total_cost.toLocaleString()})
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600">{po.expected_date}</td>
                    <td className="py-3 px-4">
                      <Badge label={po.delivery_status} tone={statusTone(po.delivery_status)} />
                    </td>
                    <td className="py-3 px-4">
                      <Badge label={po.quality_status} tone={statusTone(po.quality_status)} />
                    </td>
                    <td className="py-3 px-4 text-right space-x-1 whitespace-nowrap">
                      {po.delivery_status !== 'Delivered' && (
                        <>
                          <button
                            onClick={() => handleUpdatePO(po, { delivery_status: 'Delivered', quality_status: 'Passed' })}
                            className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 cursor-pointer"
                          >
                            Receive & Pass QC
                          </button>
                          {po.delivery_status !== 'Delayed' && (
                            <button
                              onClick={() => handleUpdatePO(po, { delivery_status: 'Delayed' })}
                              className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-700 cursor-pointer"
                            >
                              Mark Delayed
                            </button>
                          )}
                        </>
                      )}
                      {po.quality_status === 'Failed' && (
                        <button
                          onClick={() => handleUpdatePO(po, { quality_status: 'Passed' })}
                          className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-700 cursor-pointer"
                        >
                          Pass Re-QC
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'safety' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto shadow-xs">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[11px] border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Area / Dept</th>
                <th className="py-3 px-4">Title & Notes</th>
                <th className="py-3 px-4 text-right">Compliance</th>
                <th className="py-3 px-4">Severity</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {safety.map((sf) => (
                <tr key={sf.id} className={sf.status === 'Action Required' ? 'bg-rose-50/40' : 'hover:bg-slate-50/70'}>
                  <td className="py-3 px-4 font-mono text-slate-500">{sf.date}</td>
                  <td className="py-3 px-4">
                    <Badge label={sf.record_type} tone={sf.record_type === 'Incident' ? 'danger' : 'info'} />
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">{sf.area}</div>
                    <div className="text-[11px] text-slate-500">{sf.department}</div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">{sf.title}</div>
                    <div className="text-[11px] text-slate-500">{sf.notes}</div>
                  </td>
                  <td className={`py-3 px-4 text-right font-mono font-bold ${sf.compliance_score < 85 ? 'text-rose-600' : 'text-emerald-600'}`}>
                    {sf.compliance_score}%
                  </td>
                  <td className="py-3 px-4">
                    <Badge label={sf.severity} tone={severityTone(sf.severity)} />
                  </td>
                  <td className="py-3 px-4">
                    <Badge label={sf.status} tone={statusTone(sf.status)} />
                  </td>
                  <td className="py-3 px-4 text-right space-x-1 whitespace-nowrap">
                    {sf.status === 'Action Required' ? (
                      <button
                        onClick={() => handleUpdateSafety(sf.id, 'Resolved', 96)}
                        className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 cursor-pointer"
                      >
                        Resolve Hazard
                      </button>
                    ) : (
                      <button
                        onClick={() => handleUpdateSafety(sf.id, 'Action Required', 75)}
                        className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-700 cursor-pointer"
                      >
                        Reopen
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
