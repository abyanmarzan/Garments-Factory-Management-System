import React, { useEffect, useState } from 'react';
import { AlertCircle, Clock, Plus, ShieldCheck, Users } from 'lucide-react';
import { fetchJson, patchJson, postJson } from '../api';
import { Badge, ModuleHeader, StatCard, severityTone, statusTone } from '../components/SharedUI';
import { AttendanceRecord, QualityInspection, WorkforceLineSummary } from '../types';

export function QualityWorkforcePage({
  activeUser,
  onDataChanged,
}: {
  activeUser: string;
  onDataChanged: () => void;
}) {
  const [inspections, setInspections] = useState<QualityInspection[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [summary, setSummary] = useState<{
    lineSummary: WorkforceLineSummary[];
    defectSummary: { defect_type: string; report_count: number; total_failed: number }[];
  }>({ lineSummary: [], defectSummary: [] });
  const [tab, setTab] = useState<'quality' | 'workforce' | 'attendance'>('quality');

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [showQCForm, setShowQCForm] = useState(false);
  const [qcForm, setQcForm] = useState({
    line_name: 'Line A',
    department: 'Sewing',
    style_code: 'ST-DNM-501',
    defect_type: 'Broken Stitch',
    inspected_qty: 300,
    failed_qty: 12,
    severity: 'Medium',
    notes: '',
  });

  const [showAttForm, setShowAttForm] = useState(false);
  const [attForm, setAttForm] = useState({
    employee_id: `EMP-${Math.floor(600 + Math.random() * 300)}`,
    employee_name: '',
    department: 'Sewing',
    line_name: 'Line A',
    shift: 'Day',
    check_in: '08:00',
    check_out: '17:00',
    status: 'Present' as 'Present' | 'Late' | 'Absent',
    overtime_hours: 0,
    notes: '',
  });

  const loadAll = async () => {
    const [qc, att, sum] = await Promise.all([
      fetchJson<QualityInspection[]>('/quality/inspections'),
      fetchJson<AttendanceRecord[]>('/workforce/attendance'),
      fetchJson<{
        lineSummary: WorkforceLineSummary[];
        defectSummary: { defect_type: string; report_count: number; total_failed: number }[];
      }>('/workforce/summary'),
    ]);
    setInspections(qc);
    setAttendance(att);
    setSummary(sum);
  };

  useEffect(() => {
    loadAll().catch((err) => setErrorMsg(err instanceof Error ? err.message : 'Failed to load data.'));
  }, []);

  const totalInspected = inspections.reduce((a, b) => a + b.inspected_qty, 0);
  const totalFailed = inspections.reduce((a, b) => a + b.failed_qty, 0);
  const defectRatePct = totalInspected > 0 ? ((totalFailed / totalInspected) * 100).toFixed(2) : '0';

  const absentCount = attendance.filter((a) => a.status === 'Absent').length;
  const lateCount = attendance.filter((a) => a.status === 'Late').length;
  const totalOvertime = attendance.reduce((a, b) => a + b.overtime_hours, 0);

  const handleAddQC = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      await postJson('/quality/inspections', {
        ...qcForm,
        passed_qty: Math.max(0, qcForm.inspected_qty - qcForm.failed_qty),
        inspector_name: activeUser,
      });
      setShowQCForm(false);
      await loadAll();
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save QC inspection.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateQCSeverity = async (q: QualityInspection, severity: string) => {
    setErrorMsg(null);
    try {
      await patchJson(`/quality/inspections/${q.id}`, { severity });
      await loadAll();
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update inspection.');
    }
  };

  const handleAddAtt = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      await postJson('/workforce/attendance', attForm);
      setShowAttForm(false);
      setAttForm((prev) => ({
        ...prev,
        employee_id: `EMP-${Math.floor(600 + Math.random() * 300)}`,
        employee_name: '',
        notes: '',
      }));
      await loadAll();
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to record attendance.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateAtt = async (
    a: AttendanceRecord,
    updates: { status?: AttendanceRecord['status']; overtime_hours?: number }
  ) => {
    setErrorMsg(null);
    try {
      await patchJson(`/workforce/attendance/${a.id}`, updates);
      await loadAll();
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update attendance.');
    }
  };

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Quality Control & Workforce Management"
        subtitle="Calculate defect rates and workforce summaries; detect recurring defects, absenteeism, lateness, excessive overtime, and staffing shortages."
        owner="Siful Islam Marzan (2120675)"
        stakeholders={['Quality Inspector', 'Quality Manager', 'HR Manager', 'Department Manager']}
        actions={
          <>
            <button
              onClick={() => setShowQCForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Log QC Inspection
            </button>
            <button
              onClick={() => setShowAttForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Record Attendance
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
          title="Overall Defect Rate"
          value={`${defectRatePct}%`}
          subtitle={`${totalFailed} failed out of ${totalInspected.toLocaleString()} inspected`}
          accent={Number(defectRatePct) > 4.5 ? 'rose' : 'emerald'}
          icon={<ShieldCheck className="w-5 h-5" />}
        />
        <StatCard
          title="Top Recurring Defect"
          value={summary.defectSummary[0]?.defect_type || 'None'}
          subtitle={`${summary.defectSummary[0]?.total_failed || 0} pcs across ${summary.defectSummary[0]?.report_count || 0} batches`}
          accent="amber"
          icon={<AlertCircle className="w-5 h-5" />}
        />
        <StatCard
          title="Absenteeism & Lateness"
          value={`${absentCount} Absent / ${lateCount} Late`}
          subtitle={`Out of ${attendance.length} daily shift logs`}
          accent={absentCount > 2 ? 'rose' : 'sky'}
          icon={<Users className="w-5 h-5" />}
        />
        <StatCard
          title="Logged Overtime"
          value={`${totalOvertime.toFixed(1)} hrs`}
          subtitle="Across active floor shifts"
          accent={totalOvertime > 10 ? 'amber' : 'indigo'}
          icon={<Clock className="w-5 h-5" />}
        />
      </div>

      {/* Add QC Form */}
      {showQCForm && (
        <form onSubmit={handleAddQC} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Record Quality Control Inspection</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-7 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Line</label>
              <select
                value={qcForm.line_name}
                onChange={(e) => setQcForm({ ...qcForm, line_name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option>Line A</option>
                <option>Line B</option>
                <option>Line C</option>
                <option>Line D</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Department</label>
              <select
                value={qcForm.department}
                onChange={(e) => setQcForm({ ...qcForm, department: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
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
                value={qcForm.style_code}
                onChange={(e) => setQcForm({ ...qcForm, style_code: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Defect Type</label>
              <select
                value={qcForm.defect_type}
                onChange={(e) => setQcForm({ ...qcForm, defect_type: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option>Broken Stitch</option>
                <option>Skipped Stitch</option>
                <option>Oil Stain</option>
                <option>Loose Thread</option>
                <option>Measurement Mismatch</option>
                <option>Open Seam</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Inspected Qty</label>
              <input
                type="number"
                required
                min={1}
                value={qcForm.inspected_qty}
                onChange={(e) => setQcForm({ ...qcForm, inspected_qty: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Failed Qty</label>
              <input
                type="number"
                required
                min={0}
                value={qcForm.failed_qty}
                onChange={(e) => setQcForm({ ...qcForm, failed_qty: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Severity</label>
              <select
                value={qcForm.severity}
                onChange={(e) => setQcForm({ ...qcForm, severity: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option>Low</option>
                <option>Medium</option>
                <option>High</option>
                <option>Critical</option>
              </select>
            </div>
          </div>
          <div className="flex justify-between gap-3">
            <input
              placeholder="Defect notes..."
              value={qcForm.notes}
              onChange={(e) => setQcForm({ ...qcForm, notes: e.target.value })}
              className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowQCForm(false)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-slate-900 hover:bg-slate-800 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Submitting...' : 'Submit Inspection'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Add Attendance Form */}
      {showAttForm && (
        <form onSubmit={handleAddAtt} className="rounded-xl border border-indigo-200 bg-white p-5 shadow-xs space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Record Workforce Check-In / Out</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-7 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Emp ID</label>
              <input
                required
                value={attForm.employee_id}
                onChange={(e) => setAttForm({ ...attForm, employee_id: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Name</label>
              <input
                required
                placeholder="Operator name"
                value={attForm.employee_name}
                onChange={(e) => setAttForm({ ...attForm, employee_name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Department</label>
              <select
                value={attForm.department}
                onChange={(e) => setAttForm({ ...attForm, department: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option>Sewing</option>
                <option>Cutting</option>
                <option>Finishing</option>
                <option>Packing</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Line</label>
              <select
                value={attForm.line_name}
                onChange={(e) => setAttForm({ ...attForm, line_name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option>Line A</option>
                <option>Line B</option>
                <option>Line C</option>
                <option>Line D</option>
                <option>Cutting Floor 1</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Status</label>
              <select
                value={attForm.status}
                onChange={(e) => setAttForm({ ...attForm, status: e.target.value as 'Present' | 'Late' | 'Absent' })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option value="Present">Present</option>
                <option value="Late">Late</option>
                <option value="Absent">Absent</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Check-In</label>
              <input
                value={attForm.check_in}
                onChange={(e) => setAttForm({ ...attForm, check_in: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Overtime (hrs)</label>
              <input
                type="number"
                step="0.5"
                min={0}
                value={attForm.overtime_hours}
                onChange={(e) => setAttForm({ ...attForm, overtime_hours: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAttForm(false)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 hover:bg-indigo-700 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Attendance'}
            </button>
          </div>
        </form>
      )}

      {/* Sub-Tabs */}
      <div className="flex gap-2 border-b border-slate-200 pb-2">
        {[
          { id: 'quality', label: `Quality Inspections & Defects (${inspections.length})` },
          { id: 'workforce', label: `Line Staffing & Shortage Summary (${summary.lineSummary.length})` },
          { id: 'attendance', label: `Shift Check-In/Out Log (${attendance.length})` },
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

      {tab === 'quality' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-8 rounded-xl border border-slate-200 bg-white overflow-x-auto shadow-xs">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[11px] border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Line / Style</th>
                  <th className="py-3 px-4">Defect Type</th>
                  <th className="py-3 px-4 text-right">Inspected</th>
                  <th className="py-3 px-4 text-right">Failed</th>
                  <th className="py-3 px-4 text-right">Defect %</th>
                  <th className="py-3 px-4">Severity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {inspections.map((q) => {
                  const rate = q.inspected_qty > 0 ? (q.failed_qty / q.inspected_qty) * 100 : 0;
                  return (
                    <tr key={q.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono text-slate-500">{q.date}</td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{q.line_name}</div>
                        <div className="text-[11px] font-mono text-slate-500">{q.style_code}</div>
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-800">{q.defect_type}</td>
                      <td className="py-3 px-4 text-right font-mono">{q.inspected_qty}</td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-rose-600">{q.failed_qty}</td>
                      <td className={`py-3 px-4 text-right font-mono font-bold ${rate > 4.5 ? 'text-rose-600' : 'text-emerald-600'}`}>
                        {rate.toFixed(1)}%
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={q.severity}
                          onChange={(e) => handleUpdateQCSeverity(q, e.target.value)}
                          className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold cursor-pointer"
                        >
                          <option>Low</option>
                          <option>Medium</option>
                          <option>High</option>
                          <option>Critical</option>
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="xl:col-span-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="text-sm font-bold text-slate-900 mb-1">Defect Type Breakdown</h3>
            <p className="text-xs text-slate-500 mb-4">Identifies recurring defect patterns across lines</p>
            <div className="space-y-3">
              {summary.defectSummary.map((d) => {
                const maxFailed = summary.defectSummary[0]?.total_failed || 1;
                return (
                  <div key={d.defect_type}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="font-semibold text-slate-800">{d.defect_type}</span>
                      <span className="font-mono text-slate-600">
                        {d.total_failed} pcs ({d.report_count}x)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-rose-500"
                        style={{ width: `${(d.total_failed / maxFailed) * 100}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {tab === 'workforce' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto shadow-xs">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[11px] border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Line / Department</th>
                <th className="py-3 px-4 text-right">Required</th>
                <th className="py-3 px-4 text-right">Active (Present+Late)</th>
                <th className="py-3 px-4 text-right">Absent</th>
                <th className="py-3 px-4 text-right">Late</th>
                <th className="py-3 px-4 text-right">Overtime</th>
                <th className="py-3 px-4">Staffing Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {summary.lineSummary.map((ls) => {
                const active = (ls.present || 0) + (ls.late || 0);
                const shortage = ls.required_headcount - active;
                return (
                  <tr key={ls.line_name} className={shortage > 0 ? 'bg-amber-50/40' : 'hover:bg-slate-50/70'}>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{ls.line_name}</div>
                      <div className="text-[11px] text-slate-500">{ls.department} • {ls.shift}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono">{ls.required_headcount}</td>
                    <td className="py-3 px-4 text-right font-mono font-bold">{active}</td>
                    <td className="py-3 px-4 text-right font-mono text-rose-600">{ls.absent || 0}</td>
                    <td className="py-3 px-4 text-right font-mono text-amber-600">{ls.late || 0}</td>
                    <td className="py-3 px-4 text-right font-mono">{(ls.overtime_hours || 0).toFixed(1)}h</td>
                    <td className="py-3 px-4">
                      {shortage > 0 ? (
                        <Badge label={`Shortage: -${shortage} staff`} tone="danger" />
                      ) : (
                        <Badge label="Fully Staffed" tone="success" />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'attendance' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto shadow-xs">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[11px] border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Emp ID</th>
                <th className="py-3 px-4">Employee</th>
                <th className="py-3 px-4">Line / Dept</th>
                <th className="py-3 px-4">Check-In / Out</th>
                <th className="py-3 px-4 text-right">Overtime</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Update</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {attendance.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-mono text-slate-500">{a.employee_id}</td>
                  <td className="py-3 px-4 font-semibold text-slate-900">{a.employee_name}</td>
                  <td className="py-3 px-4 text-slate-600">{a.line_name} ({a.department})</td>
                  <td className="py-3 px-4 font-mono text-slate-600">
                    {a.check_in || '—'} → {a.check_out || '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono">{a.overtime_hours}h</td>
                  <td className="py-3 px-4">
                    <select
                      value={a.status}
                      onChange={(e) => handleUpdateAtt(a, { status: e.target.value as AttendanceRecord['status'] })}
                      className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold cursor-pointer"
                    >
                      <option value="Present">Present</option>
                      <option value="Late">Late</option>
                      <option value="Absent">Absent</option>
                    </select>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      onClick={() => handleUpdateAtt(a, { overtime_hours: a.overtime_hours + 1 })}
                      className="rounded border border-slate-200 hover:bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 cursor-pointer"
                    >
                      +1h OT
                    </button>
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
