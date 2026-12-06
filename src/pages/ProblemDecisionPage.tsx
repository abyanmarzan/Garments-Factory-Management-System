import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ClipboardList,
  History,
  Plus,
  ScanSearch,
  SlidersHorizontal,
  UserCheck,
} from 'lucide-react';
import { fetchJson, patchJson, postJson } from '../api';
import { Badge, ModuleHeader, StatCard, severityTone, statusTone } from '../components/SharedUI';
import { FactoryProblem, Threshold, User } from '../types';

export function ProblemDecisionPage({
  activeUser,
  users,
  onDataChanged,
}: {
  activeUser: string;
  users: User[];
  onDataChanged: () => void;
}) {
  const [problems, setProblems] = useState<FactoryProblem[]>([]);
  const [thresholds, setThresholds] = useState<Threshold[]>([]);
  const [selectedProblem, setSelectedProblem] = useState<FactoryProblem | null>(null);
  const [analysisDays, setAnalysisDays] = useState(14);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [thresholdDrafts, setThresholdDrafts] = useState<Record<number, number>>({});

  const [filterSeverity, setFilterSeverity] = useState<string>('All');
  const [filterStatus, setFilterStatus] = useState<string>('Active');
  const [filterModule, setFilterModule] = useState<string>('All');

  const [showReportForm, setShowReportForm] = useState(false);
  const [showThresholds, setShowThresholds] = useState(false);

  const [reportForm, setReportForm] = useState({
    source_module: 'Production & Inventory',
    category: 'Machine Issue',
    title: '',
    description: '',
    severity: 'High' as FactoryProblem['severity'],
    assigned_to_user_id: users[0]?.id || '',
  });

  const [actionNote, setActionNote] = useState('');

  const loadAll = async () => {
    const [probs, thresh] = await Promise.all([
      fetchJson<FactoryProblem[]>('/problems'),
      fetchJson<Threshold[]>('/thresholds'),
    ]);
    setProblems(probs);
    setThresholds(thresh);
    setThresholdDrafts(Object.fromEntries(thresh.map((t) => [t.id, t.value])));
    if (selectedProblem) {
      const updated = probs.find((p) => p.id === selectedProblem.id);
      if (updated) setSelectedProblem(updated);
    } else if (probs.length > 0) {
      setSelectedProblem(probs[0]);
    }
  };

  useEffect(() => {
    loadAll().catch((err) => setErrorMsg(err instanceof Error ? err.message : 'Failed to load problems.'));
  }, []);

  useEffect(() => {
    if (users.length > 0 && !reportForm.assigned_to_user_id) {
      setReportForm((prev) => ({ ...prev, assigned_to_user_id: users[0].id }));
    }
  }, [users]);

  const handleRunScan = async () => {
    setScanning(true);
    setErrorMsg(null);
    try {
      await postJson('/problems/scan', { analysisDays });
      await loadAll();
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Automated scan failed.');
    } finally {
      setScanning(false);
    }
  };

  const handleManualReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      await postJson('/problems', {
        ...reportForm,
        reported_by: activeUser,
      });
      setShowReportForm(false);
      setReportForm((prev) => ({ ...prev, title: '', description: '' }));
      await loadAll();
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to report problem.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateProblem = async (
    id: number,
    updates: { status?: FactoryProblem['status']; assigned_to_user_id?: number | null; note?: string }
  ) => {
    setSaving(true);
    setErrorMsg(null);
    try {
      await patchJson(`/problems/${id}`, {
        ...updates,
        actor_name: activeUser,
      });
      setActionNote('');
      await loadAll();
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update problem.');
    } finally {
      setSaving(false);
    }
  };

  const handleThresholdUpdate = async (t: Threshold, newVal: number) => {
    setSaving(true);
    setErrorMsg(null);
    try {
      await patchJson(`/thresholds/${t.id}`, { value: newVal });
      await loadAll();
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update threshold.');
    } finally {
      setSaving(false);
    }
  };

  const filtered = problems.filter((p) => {
    if (filterSeverity !== 'All' && p.severity !== filterSeverity) return false;
    if (filterStatus === 'Active' && p.status === 'Resolved') return false;
    if (filterStatus !== 'All' && filterStatus !== 'Active' && p.status !== filterStatus) return false;
    if (filterModule !== 'All' && p.source_module !== filterModule) return false;
    return true;
  });

  const openCount = problems.filter((p) => p.status !== 'Resolved').length;
  const criticalCount = problems.filter((p) => p.status !== 'Resolved' && p.severity === 'Critical').length;
  const resolvedCount = problems.filter((p) => p.status === 'Resolved').length;

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Centralized Problem Reporting & Intelligent Decision Support"
        subtitle="Collect and classify detected or manually reported problems, assign responsible stakeholders, analyze operational data against thresholds, and generate prioritized recommendations with reasons."
        owner="Fuad Naheean (1910591)"
        stakeholders={['Factory Users', 'Department Manager', 'Factory Manager', 'Factory Owner']}
        actions={
          <>
            <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
              <span className="text-slate-500">Analysis Window:</span>
              <select
                value={analysisDays}
                onChange={(e) => setAnalysisDays(Number(e.target.value))}
                className="font-semibold text-slate-900 outline-none bg-transparent"
              >
                <option value={7}>Last 7 Days</option>
                <option value={14}>Last 14 Days</option>
                <option value={30}>Last 30 Days</option>
              </select>
            </div>
            <button
              onClick={handleRunScan}
              disabled={scanning}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              <ScanSearch className="w-4 h-4" /> {scanning ? 'Scanning...' : 'Run Automated Detection'}
            </button>
            <button
              onClick={() => setShowReportForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Report Problem
            </button>
            <button
              onClick={() => setShowThresholds((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4" /> Thresholds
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
          title="Active Problems"
          value={openCount}
          subtitle={`${problems.filter((p) => p.detected_type === 'Automated' && p.status !== 'Resolved').length} automated • ${problems.filter((p) => p.detected_type === 'Manual' && p.status !== 'Resolved').length} manual`}
          accent={openCount > 0 ? 'amber' : 'emerald'}
          icon={<ClipboardList className="w-5 h-5" />}
        />
        <StatCard
          title="Critical Priority"
          value={criticalCount}
          subtitle="Immediate executive escalation"
          accent={criticalCount > 0 ? 'rose' : 'emerald'}
          icon={<AlertTriangle className="w-5 h-5" />}
        />
        <StatCard
          title="Decision Recommendations"
          value={openCount}
          subtitle="Data-backed action plans with reasons"
          accent="indigo"
          icon={<Bot className="w-5 h-5" />}
        />
        <StatCard
          title="Resolved & Audited"
          value={resolvedCount}
          subtitle="Closed with full audit trail"
          accent="emerald"
          icon={<CheckCircle2 className="w-5 h-5" />}
        />
      </div>

      {/* Threshold Configuration Panel */}
      {showThresholds && (
        <div className="rounded-xl border border-indigo-200 bg-white p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Automated Detection Thresholds</h3>
              <p className="text-xs text-slate-500">
                Adjusting any threshold automatically re-evaluates live factory records.
              </p>
            </div>
            <button
              onClick={() => setShowThresholds(false)}
              className="text-xs font-medium text-slate-500 hover:text-slate-700 cursor-pointer"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {thresholds.map((t) => (
              <div key={t.id} className="rounded-lg border border-slate-200 p-3 bg-slate-50/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800">{t.label}</span>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      step="0.5"
                      value={thresholdDrafts[t.id] ?? t.value}
                      onChange={(e) =>
                        setThresholdDrafts((prev) => ({ ...prev, [t.id]: Number(e.target.value) }))
                      }
                      className="w-16 rounded border border-slate-300 bg-white px-2 py-0.5 text-right font-mono text-xs font-bold"
                    />
                    <span className="text-[11px] text-slate-500">{t.unit}</span>
                    <button
                      type="button"
                      disabled={saving || (thresholdDrafts[t.id] ?? t.value) === t.value}
                      onClick={() => handleThresholdUpdate(t, thresholdDrafts[t.id] ?? t.value)}
                      className="ml-1 rounded bg-slate-900 hover:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-white cursor-pointer disabled:opacity-40"
                    >
                      Save
                    </button>
                  </div>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">{t.description}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Manual Problem Reporting Form */}
      {showReportForm && (
        <form onSubmit={handleManualReport} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Report a Factory Problem Manually</h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Source Module</label>
              <select
                value={reportForm.source_module}
                onChange={(e) => setReportForm({ ...reportForm, source_module: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option>Production & Inventory</option>
                <option>Quality Control & Workforce</option>
                <option>Machine Maintenance & Order Delivery</option>
                <option>Cost, Supplier & Safety</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
              <input
                required
                value={reportForm.category}
                onChange={(e) => setReportForm({ ...reportForm, category: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Severity</label>
              <select
                value={reportForm.severity}
                onChange={(e) => setReportForm({ ...reportForm, severity: e.target.value as FactoryProblem['severity'] })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option>Low</option>
                <option>Medium</option>
                <option>High</option>
                <option>Critical</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Assign To</label>
              <select
                value={reportForm.assigned_to_user_id}
                onChange={(e) => setReportForm({ ...reportForm, assigned_to_user_id: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.role})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              required
              placeholder="Short problem title..."
              value={reportForm.title}
              onChange={(e) => setReportForm({ ...reportForm, title: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            />
            <input
              required
              placeholder="Detailed operational description..."
              value={reportForm.description}
              onChange={(e) => setReportForm({ ...reportForm, description: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowReportForm(false)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-slate-900 hover:bg-slate-800 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Submitting...' : 'Submit & Generate Recommendation'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs">
        <span className="font-semibold text-slate-500 uppercase tracking-wider text-[11px]">Filters:</span>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="rounded-lg border border-slate-200 px-2.5 py-1 font-medium"
        >
          <option value="Active">Active (Open / In Progress)</option>
          <option value="All">All Statuses</option>
          <option value="Open">Open</option>
          <option value="Investigating">Investigating</option>
          <option value="In Progress">In Progress</option>
          <option value="Resolved">Resolved</option>
        </select>
        <select
          value={filterSeverity}
          onChange={(e) => setFilterSeverity(e.target.value)}
          className="rounded-lg border border-slate-200 px-2.5 py-1 font-medium"
        >
          <option value="All">All Severities</option>
          <option value="Critical">Critical</option>
          <option value="High">High</option>
          <option value="Medium">Medium</option>
          <option value="Low">Low</option>
        </select>
        <select
          value={filterModule}
          onChange={(e) => setFilterModule(e.target.value)}
          className="rounded-lg border border-slate-200 px-2.5 py-1 font-medium"
        >
          <option value="All">All Modules</option>
          <option value="Production & Inventory">Production & Inventory</option>
          <option value="Quality Control & Workforce">Quality Control & Workforce</option>
          <option value="Machine Maintenance & Order Delivery">Machine Maintenance & Order Delivery</option>
          <option value="Cost, Supplier & Safety">Cost, Supplier & Safety</option>
        </select>
        <span className="ml-auto text-slate-500 font-medium">Showing {filtered.length} problem(s)</span>
      </div>

      {/* Master-Detail View: Central Problem List + Intelligent Decision Support Pane */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: Central Problem List */}
        <div className="xl:col-span-6 space-y-2.5 max-h-[700px] overflow-y-auto pr-1">
          {filtered.map((p) => {
            const isSelected = selectedProblem?.id === p.id;
            return (
              <button
                key={p.id}
                onClick={() => setSelectedProblem(p)}
                className={`w-full text-left rounded-xl border p-4 transition cursor-pointer ${
                  isSelected
                    ? 'border-indigo-500 bg-indigo-50/40 ring-1 ring-indigo-500'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <span
                      className={`inline-flex items-center justify-center w-8 h-8 rounded-lg text-xs font-bold tabular-nums shrink-0 ${
                        p.priority_score >= 90
                          ? 'bg-rose-600 text-white'
                          : p.priority_score >= 75
                          ? 'bg-amber-500 text-white'
                          : 'bg-slate-800 text-white'
                      }`}
                    >
                      {p.priority_score}
                    </span>
                    <div>
                      <h3 className="text-xs font-bold text-slate-900">{p.title}</h3>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {p.source_module} • {p.category}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <Badge label={p.severity} tone={severityTone(p.severity)} />
                    <Badge label={p.status} tone={statusTone(p.status)} />
                  </div>
                </div>
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>
                    Assigned: <strong className="text-slate-700">{p.assigned_name || 'Unassigned'}</strong>
                  </span>
                  <span className="font-mono">
                    {p.detected_type} • {p.metric_value}
                  </span>
                </div>
              </button>
            );
          })}
          {filtered.length === 0 && (
            <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-xs text-slate-500">
              No problems match your current filters.
            </div>
          )}
        </div>

        {/* Right: Intelligent Decision Support, Assignment & Audit Trail */}
        <div className="xl:col-span-6">
          {selectedProblem ? (
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-5 sticky top-4">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  <div className="flex items-center gap-2">
                    <Badge label={`Priority ${selectedProblem.priority_score}/100`} tone="indigo" />
                    <Badge label={selectedProblem.severity} tone={severityTone(selectedProblem.severity)} />
                    <Badge label={selectedProblem.detected_type} tone="neutral" />
                  </div>
                  <h2 className="mt-2 text-base font-bold text-slate-900">{selectedProblem.title}</h2>
                  <p className="mt-1 text-xs text-slate-600">{selectedProblem.description}</p>
                </div>
              </div>

              {/* Metric vs Threshold */}
              <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-xs border border-slate-100">
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Observed Value</span>
                  <p className="mt-0.5 font-mono font-bold text-rose-600">{selectedProblem.metric_value}</p>
                </div>
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Target Threshold</span>
                  <p className="mt-0.5 font-mono font-bold text-slate-800">{selectedProblem.threshold_value}</p>
                </div>
              </div>

              {/* Intelligent Recommendation + Reason */}
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-indigo-900">
                  <Bot className="w-4 h-4 text-indigo-600" />
                  Intelligent Decision Support Recommendation
                </div>
                <p className="text-xs font-semibold text-slate-900 leading-relaxed">
                  {selectedProblem.recommendation}
                </p>
                <div className="pt-2 border-t border-indigo-200/70 text-xs text-indigo-950">
                  <span className="font-semibold">Reasoning & Data Evidence: </span>
                  {selectedProblem.recommendation_reason}
                </div>
              </div>

              {/* Assignment & Status Workflow */}
              <div className="space-y-3 pt-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1">
                      <UserCheck className="w-3.5 h-3.5" /> Responsible Stakeholder
                    </label>
                    <select
                      value={selectedProblem.assigned_to_user_id || ''}
                      onChange={(e) =>
                        handleUpdateProblem(selectedProblem.id, {
                          assigned_to_user_id: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    >
                      <option value="">Unassigned</option>
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.role})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Resolution Status</label>
                    <select
                      value={selectedProblem.status}
                      onChange={(e) =>
                        handleUpdateProblem(selectedProblem.id, {
                          status: e.target.value as FactoryProblem['status'],
                        })
                      }
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium"
                    >
                      <option value="Open">Open</option>
                      <option value="Investigating">Investigating</option>
                      <option value="In Progress">In Progress</option>
                      <option value="Resolved">Resolved</option>
                    </select>
                  </div>
                </div>

                <div className="flex gap-2">
                  <input
                    placeholder="Add action note to audit log..."
                    value={actionNote}
                    onChange={(e) => setActionNote(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <button
                    disabled={saving || !actionNote.trim()}
                    onClick={() =>
                      actionNote.trim() && handleUpdateProblem(selectedProblem.id, { note: actionNote.trim() })
                    }
                    className="rounded-lg bg-slate-900 hover:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                  >
                    {saving ? 'Saving...' : 'Log Note'}
                  </button>
                </div>
              </div>

              {/* Audit History */}
              <div className="pt-3 border-t border-slate-100">
                <h4 className="flex items-center gap-1.5 text-xs font-bold text-slate-800 mb-2.5">
                  <History className="w-3.5 h-3.5 text-slate-500" /> Audit History
                </h4>
                <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                  {(selectedProblem.auditHistory || []).map((a) => (
                    <div key={a.id} className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] border border-slate-100">
                      <div className="flex justify-between font-semibold text-slate-800">
                        <span>{a.action} — {a.actor_name}</span>
                        <span className="font-mono text-slate-400">{a.created_at.slice(0, 16)}</span>
                      </div>
                      <p className="mt-0.5 text-slate-600">{a.details}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 p-12 text-center text-xs text-slate-500">
              Select a problem from the central list to inspect intelligent recommendations and audit history.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
