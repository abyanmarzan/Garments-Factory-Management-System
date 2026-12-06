import React, { useEffect, useState } from 'react';
import { AlertTriangle, Calendar, CheckCircle2, Plus, Truck, Wrench } from 'lucide-react';
import { fetchJson, patchJson, postJson } from '../api';
import { Badge, ModuleHeader, StatCard, statusTone } from '../components/SharedUI';
import { CustomerOrder, Machine, MaintenanceLog } from '../types';

export function MaintenanceOrdersPage({
  activeUser,
  onDataChanged,
}: {
  activeUser: string;
  onDataChanged: () => void;
}) {
  const [machines, setMachines] = useState<Machine[]>([]);
  const [logs, setLogs] = useState<MaintenanceLog[]>([]);
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [tab, setTab] = useState<'machines' | 'schedule' | 'orders'>('machines');

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [showMaintForm, setShowMaintForm] = useState(false);
  const [maintForm, setMaintForm] = useState({
    machine_id: 1,
    task_title: '',
    task_type: 'Preventive' as 'Preventive' | 'Corrective' | 'Emergency',
    scheduled_date: new Date().toISOString().slice(0, 10),
    cost: 120,
    notes: '',
  });

  const [showOrderForm, setShowOrderForm] = useState(false);
  const [orderForm, setOrderForm] = useState({
    order_code: `ORD-${Math.floor(2052 + Math.random() * 7000)}`,
    customer_name: '',
    style_name: '',
    line_name: 'Line B',
    ordered_qty: 2500,
    deadline_date: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    unit_price: 11.5,
    notes: '',
  });

  const loadAll = async () => {
    const [m, l, o] = await Promise.all([
      fetchJson<Machine[]>('/machines'),
      fetchJson<MaintenanceLog[]>('/maintenance/logs'),
      fetchJson<CustomerOrder[]>('/orders'),
    ]);
    setMachines(m);
    setLogs(l);
    setOrders(o);
    if (m.length > 0 && !m.find((x) => x.id === maintForm.machine_id)) {
      setMaintForm((prev) => ({ ...prev, machine_id: m[0].id }));
    }
  };

  useEffect(() => {
    loadAll().catch((err) => setErrorMsg(err instanceof Error ? err.message : 'Failed to load data.'));
  }, []);

  const operationalCount = machines.filter((m) => m.status === 'Operational').length;
  const breakdownCount = machines.filter((m) => m.status === 'Breakdown').length;
  const delayedOrders = orders.filter((o) => o.dispatch_status === 'Delayed').length;

  const handleUpdateMachineStatus = async (machine: Machine, status: Machine['status']) => {
    setErrorMsg(null);
    try {
      await patchJson(`/machines/${machine.id}`, {
        status,
        health_score: status === 'Operational' ? 92 : status === 'Maintenance' ? 70 : 40,
        fault_notes: status === 'Operational' ? '' : machine.fault_notes || 'Logged via Maintenance Console',
      });
      await loadAll();
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update machine status.');
    }
  };

  const handleScheduleMaint = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      await postJson('/maintenance/logs', {
        ...maintForm,
        technician_name: activeUser,
        status: 'Scheduled',
      });
      setShowMaintForm(false);
      setMaintForm((prev) => ({ ...prev, task_title: '', notes: '' }));
      await loadAll();
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to schedule maintenance.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateTaskStatus = async (logId: number, status: MaintenanceLog['status']) => {
    setErrorMsg(null);
    try {
      await patchJson(`/maintenance/logs/${logId}`, { status });
      await loadAll();
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update task.');
    }
  };

  const handleAddOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      await postJson('/orders', orderForm);
      setShowOrderForm(false);
      setOrderForm((prev) => ({
        ...prev,
        order_code: `ORD-${Math.floor(2052 + Math.random() * 7000)}`,
        customer_name: '',
        style_name: '',
      }));
      await loadAll();
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create order.');
    } finally {
      setSaving(false);
    }
  };

  const handleAdvanceOrder = async (order: CustomerOrder) => {
    setErrorMsg(null);
    try {
      const nextCompleted = Math.min(order.ordered_qty, order.completed_qty + 500);
      const nextStatus = nextCompleted >= order.ordered_qty ? 'Ready to Dispatch' : 'In Production';
      await patchJson(`/orders/${order.id}`, {
        completed_qty: nextCompleted,
        dispatch_status: nextStatus,
      });
      await loadAll();
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update order progress.');
    }
  };

  const handleDispatchOrder = async (order: CustomerOrder) => {
    setErrorMsg(null);
    try {
      await patchJson(`/orders/${order.id}`, {
        completed_qty: order.ordered_qty,
        dispatch_status: 'Dispatched',
        dispatch_date: new Date().toISOString().slice(0, 10),
      });
      await loadAll();
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to dispatch order.');
    }
  };

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Machine Maintenance & Order Delivery Management"
        subtitle="Track machine status, maintenance schedules, and availability; monitor customer order progress against deadlines and detect breakdowns or delivery delays."
        owner="Md. Eftekhar Alam Khan Fardin (2220829)"
        stakeholders={['Machine Technician', 'Maintenance Manager', 'Factory Manager', 'Order Officer']}
        actions={
          <>
            <button
              onClick={() => setShowMaintForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <Wrench className="w-4 h-4" /> Schedule Maintenance
            </button>
            <button
              onClick={() => setShowOrderForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <Plus className="w-4 h-4" /> New Customer Order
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

      {(breakdownCount > 0 || delayedOrders > 0) && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-950 space-y-1">
            <p className="font-bold">Breakdown & Delivery Delay Alerts</p>
            <p>
              • {breakdownCount} machine(s) currently in Breakdown status • {delayedOrders} customer order(s) flagged Delayed against shipment deadline.
            </p>
          </div>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          title="Machine Availability"
          value={`${machines.length > 0 ? ((operationalCount / machines.length) * 100).toFixed(1) : 0}%`}
          subtitle={`${operationalCount} of ${machines.length} machines operational`}
          accent={breakdownCount > 0 ? 'rose' : 'emerald'}
          icon={<Wrench className="w-5 h-5" />}
        />
        <StatCard
          title="Active Breakdowns"
          value={breakdownCount}
          subtitle={`${machines.filter((m) => m.status === 'Maintenance').length} in scheduled maintenance`}
          accent={breakdownCount > 0 ? 'rose' : 'emerald'}
        />
        <StatCard
          title="Customer Orders"
          value={orders.length}
          subtitle={`${orders.filter((o) => o.dispatch_status === 'Dispatched').length} dispatched • ${delayedOrders} delayed`}
          accent={delayedOrders > 0 ? 'amber' : 'sky'}
          icon={<Truck className="w-5 h-5" />}
        />
        <StatCard
          title="Maintenance Tasks"
          value={logs.filter((l) => l.status !== 'Completed').length}
          subtitle={`${logs.filter((l) => l.status === 'Completed').length} completed logs`}
          accent="indigo"
          icon={<Calendar className="w-5 h-5" />}
        />
      </div>

      {/* Schedule Maintenance Form */}
      {showMaintForm && (
        <form onSubmit={handleScheduleMaint} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Schedule Machine Maintenance Task</h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Machine</label>
              <select
                value={maintForm.machine_id}
                onChange={(e) => setMaintForm({ ...maintForm, machine_id: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                {machines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.machine_code} — {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Task Title</label>
              <input
                required
                placeholder="e.g. Motor bearing & hook check"
                value={maintForm.task_title}
                onChange={(e) => setMaintForm({ ...maintForm, task_title: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Task Type</label>
              <select
                value={maintForm.task_type}
                onChange={(e) => setMaintForm({ ...maintForm, task_type: e.target.value as 'Preventive' | 'Corrective' | 'Emergency' })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option value="Preventive">Preventive</option>
                <option value="Corrective">Corrective</option>
                <option value="Emergency">Emergency</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Est. Cost ($)</label>
              <input
                type="number"
                value={maintForm.cost}
                onChange={(e) => setMaintForm({ ...maintForm, cost: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowMaintForm(false)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-slate-900 hover:bg-slate-800 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Task'}
            </button>
          </div>
        </form>
      )}

      {/* New Order Form */}
      {showOrderForm && (
        <form onSubmit={handleAddOrder} className="rounded-xl border border-indigo-200 bg-white p-5 shadow-xs space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Register Customer Order</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Order Code</label>
              <input
                required
                value={orderForm.order_code}
                onChange={(e) => setOrderForm({ ...orderForm, order_code: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Buyer / Customer</label>
              <input
                required
                placeholder="Buyer name"
                value={orderForm.customer_name}
                onChange={(e) => setOrderForm({ ...orderForm, customer_name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Style Name</label>
              <input
                required
                placeholder="Garment style"
                value={orderForm.style_name}
                onChange={(e) => setOrderForm({ ...orderForm, style_name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Assigned Line</label>
              <select
                value={orderForm.line_name}
                onChange={(e) => setOrderForm({ ...orderForm, line_name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option>Line A</option>
                <option>Line B</option>
                <option>Line C</option>
                <option>Line D</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Ordered Qty</label>
              <input
                type="number"
                required
                min={1}
                value={orderForm.ordered_qty}
                onChange={(e) => setOrderForm({ ...orderForm, ordered_qty: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Deadline</label>
              <input
                type="date"
                required
                value={orderForm.deadline_date}
                onChange={(e) => setOrderForm({ ...orderForm, deadline_date: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowOrderForm(false)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 hover:bg-indigo-700 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Creating...' : 'Create Order'}
            </button>
          </div>
        </form>
      )}

      {/* Sub-Tabs */}
      <div className="flex gap-2 border-b border-slate-200 pb-2">
        {[
          { id: 'machines', label: `Machine Registry & Faults (${machines.length})` },
          { id: 'schedule', label: `Maintenance Schedule & History (${logs.length})` },
          { id: 'orders', label: `Customer Orders & Dispatch (${orders.length})` },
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

      {tab === 'machines' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto shadow-xs">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[11px] border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Code</th>
                <th className="py-3 px-4">Machine & Type</th>
                <th className="py-3 px-4">Line / Dept</th>
                <th className="py-3 px-4">Health Score</th>
                <th className="py-3 px-4">Next Maint.</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Fault / Notes</th>
                <th className="py-3 px-4 text-right">Status Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {machines.map((m) => (
                <tr key={m.id} className={m.status === 'Breakdown' ? 'bg-rose-50/40' : 'hover:bg-slate-50/70'}>
                  <td className="py-3 px-4 font-mono font-bold text-slate-900">{m.machine_code}</td>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">{m.name}</div>
                    <div className="text-[11px] text-slate-500">{m.type}</div>
                  </td>
                  <td className="py-3 px-4 text-slate-700">{m.line_name} ({m.department})</td>
                  <td className="py-3 px-4 font-mono font-semibold">
                    <span className={m.health_score < 60 ? 'text-rose-600' : m.health_score < 80 ? 'text-amber-600' : 'text-emerald-600'}>
                      {m.health_score}%
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-600">{m.next_maintenance_date}</td>
                  <td className="py-3 px-4">
                    <Badge label={m.status} tone={statusTone(m.status)} />
                  </td>
                  <td className="py-3 px-4 text-slate-500 max-w-xs">{m.fault_notes || 'Nominal'}</td>
                  <td className="py-3 px-4 text-right space-x-1 whitespace-nowrap">
                    {m.status !== 'Operational' && (
                      <button
                        onClick={() => handleUpdateMachineStatus(m, 'Operational')}
                        className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-700 cursor-pointer"
                      >
                        Mark Fixed
                      </button>
                    )}
                    {m.status === 'Operational' && (
                      <>
                        <button
                          onClick={() => handleUpdateMachineStatus(m, 'Maintenance')}
                          className="rounded border border-sky-200 bg-sky-50 px-2 py-1 text-[11px] font-medium text-sky-700 cursor-pointer"
                        >
                          Maintenance
                        </button>
                        <button
                          onClick={() => handleUpdateMachineStatus(m, 'Breakdown')}
                          className="rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-medium text-rose-700 cursor-pointer"
                        >
                          Flag Fault
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'schedule' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto shadow-xs">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[11px] border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Machine</th>
                <th className="py-3 px-4">Task Title</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Scheduled</th>
                <th className="py-3 px-4">Technician</th>
                <th className="py-3 px-4 text-right">Cost</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4">
                    <span className="font-mono font-semibold text-slate-900">{l.machine_code}</span>
                    <div className="text-[11px] text-slate-500">{l.line_name}</div>
                  </td>
                  <td className="py-3 px-4 font-semibold text-slate-800">{l.task_title}</td>
                  <td className="py-3 px-4">
                    <Badge label={l.task_type} tone={l.task_type === 'Emergency' ? 'danger' : 'info'} />
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-600">{l.scheduled_date}</td>
                  <td className="py-3 px-4 text-slate-700">{l.technician_name}</td>
                  <td className="py-3 px-4 text-right font-mono">${l.cost.toFixed(0)}</td>
                  <td className="py-3 px-4">
                    <Badge label={l.status} tone={statusTone(l.status)} />
                  </td>
                  <td className="py-3 px-4 text-right space-x-1 whitespace-nowrap">
                    {l.status === 'Scheduled' && (
                      <button
                        onClick={() => handleUpdateTaskStatus(l.id, 'In Progress')}
                        className="rounded border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-medium text-sky-700 cursor-pointer"
                      >
                        Start
                      </button>
                    )}
                    {l.status !== 'Completed' && (
                      <button
                        onClick={() => handleUpdateTaskStatus(l.id, 'Completed')}
                        className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3 h-3" /> Complete
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'orders' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto shadow-xs">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[11px] border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Order</th>
                <th className="py-3 px-4">Customer & Style</th>
                <th className="py-3 px-4">Assigned Line</th>
                <th className="py-3 px-4">Progress</th>
                <th className="py-3 px-4">Deadline</th>
                <th className="py-3 px-4">Dispatch Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.map((o) => {
                const pct = o.ordered_qty > 0 ? (o.completed_qty / o.ordered_qty) * 100 : 0;
                return (
                  <tr key={o.id} className={o.dispatch_status === 'Delayed' ? 'bg-rose-50/40' : 'hover:bg-slate-50/70'}>
                    <td className="py-3 px-4 font-mono font-bold text-slate-900">{o.order_code}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{o.customer_name}</div>
                      <div className="text-[11px] text-slate-500">{o.style_name}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-700">{o.line_name}</td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <div className="w-24 h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${pct >= 90 ? 'bg-emerald-500' : 'bg-indigo-500'}`}
                            style={{ width: `${Math.min(100, pct)}%` }}
                          />
                        </div>
                        <span className="font-mono text-slate-700">
                          {o.completed_qty.toLocaleString()}/{o.ordered_qty.toLocaleString()} ({pct.toFixed(0)}%)
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600">{o.deadline_date}</td>
                    <td className="py-3 px-4">
                      <Badge label={o.dispatch_status} tone={statusTone(o.dispatch_status)} />
                    </td>
                    <td className="py-3 px-4 text-right space-x-1 whitespace-nowrap">
                      {o.dispatch_status !== 'Dispatched' && (
                        <>
                          <button
                            onClick={() => handleAdvanceOrder(o)}
                            className="rounded border border-slate-200 hover:bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 cursor-pointer"
                          >
                            +500 pcs
                          </button>
                          <button
                            onClick={() => handleDispatchOrder(o)}
                            className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-700 cursor-pointer"
                          >
                            Dispatch
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
