import React, { useEffect, useState } from 'react';
import { BarChart3, BookmarkPlus, Lightbulb, Play, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import { deleteJson, fetchJson, postJson } from '../api';
import { Badge, ModuleHeader, StatCard } from '../components/SharedUI';

interface SimMetrics {
  dailyOutput: number;
  monthlyOutput: number;
  targetAttainmentPct: number;
  defectRatePct: number;
  machineAvailabilityPct: number;
  onTimeOrderPct: number;
  unitCost: number;
  monthlyRevenue: number;
  monthlyCost: number;
  monthlyProfit: number;
  grossMarginPct: number;
}

interface SimResponse {
  assumptions: {
    staffingDeltaPct: number;
    shiftMode: 'single' | 'overtime_2h' | 'double_shift';
    machineCapacityBoostPct: number;
    defectReductionPct: number;
    materialCostDeltaPct: number;
  };
  baseline: SimMetrics;
  simulated: SimMetrics;
  deltas: {
    dailyOutputDiff: number;
    dailyOutputPct: number;
    defectRateDiff: number;
    unitCostDiff: number;
    monthlyProfitDiff: number;
    onTimeOrderDiff: number;
  };
}

interface SavedScenario {
  id: number;
  name: string;
  description: string;
  created_by: string;
  analysis_period: string;
  assumptions: SimResponse['assumptions'];
  baseline: SimMetrics;
  simulated: SimMetrics;
  created_at: string;
}

interface BenchmarkData {
  periodDays: number;
  departments: {
    name: string;
    targetQty: number;
    actualQty: number;
    efficiencyPct: number;
    defectRatePct: number;
    safetyScore: number;
    compositeScore: number;
  }[];
  lines: {
    lineName: string;
    department: string;
    targetQty: number;
    actualQty: number;
    efficiencyPct: number;
    defectRatePct: number;
    machineHealth: number;
    compositeScore: number;
  }[];
  employees: {
    employeeId: string;
    name: string;
    department: string;
    lineName: string;
    attendancePct: number;
    punctualityPct: number;
    overtimeHours: number;
    statusBadge: string;
    reliabilityScore: number;
  }[];
  suppliers: {
    id: number;
    name: string;
    specialty: string;
    leadTimeDays: number;
    onTimePct: number;
    qualityPassRate: number;
    rating: number;
    status: string;
    compositeScore: number;
  }[];
  opportunities: {
    area: string;
    title: string;
    impact: string;
    action: string;
  }[];
}

export function WhatIfBenchmarkPage({ activeUser }: { activeUser: string }) {
  const [tab, setTab] = useState<'whatif' | 'benchmark'>('whatif');
  const [periodDays, setPeriodDays] = useState(30);

  const [assumptions, setAssumptions] = useState<SimResponse['assumptions']>({
    staffingDeltaPct: 10,
    shiftMode: 'overtime_2h',
    machineCapacityBoostPct: 15,
    defectReductionPct: 30,
    materialCostDeltaPct: 0,
  });

  const [simResult, setSimResult] = useState<SimResponse | null>(null);
  const [scenarios, setScenarios] = useState<SavedScenario[]>([]);
  const [scenarioName, setScenarioName] = useState('');
  const [benchmarks, setBenchmarks] = useState<BenchmarkData | null>(null);
  const [benchEntity, setBenchEntity] = useState<'lines' | 'departments' | 'employees' | 'suppliers'>('lines');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runSim = async (customAssumptions = assumptions, days = periodDays) => {
    setErrorMsg(null);
    try {
      const res = await postJson<SimResponse>('/whatif/simulate', {
        assumptions: customAssumptions,
        periodDays: days,
      });
      setSimResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Simulation failed.');
    }
  };

  const loadScenarios = async () => {
    setScenarios(await fetchJson<SavedScenario[]>('/whatif/scenarios'));
  };

  const loadBenchmarks = async (days = periodDays) => {
    setBenchmarks(await fetchJson<BenchmarkData>(`/benchmarks?periodDays=${days}`));
  };

  useEffect(() => {
    runSim();
    loadScenarios().catch((err) => setErrorMsg(err instanceof Error ? err.message : 'Failed to load scenarios.'));
    loadBenchmarks().catch((err) => setErrorMsg(err instanceof Error ? err.message : 'Failed to load benchmarks.'));
  }, [periodDays]);

  const handleSaveScenario = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scenarioName.trim()) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await postJson('/whatif/scenarios', {
        name: scenarioName.trim(),
        description: `Staff ${assumptions.staffingDeltaPct >= 0 ? '+' : ''}${assumptions.staffingDeltaPct}%, Shift: ${assumptions.shiftMode}, Machine +${assumptions.machineCapacityBoostPct}%`,
        created_by: activeUser,
        assumptions,
        periodDays,
      });
      setScenarioName('');
      await loadScenarios();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save scenario.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    const baselineReset: SimResponse['assumptions'] = {
      staffingDeltaPct: 0,
      shiftMode: 'single',
      machineCapacityBoostPct: 0,
      defectReductionPct: 0,
      materialCostDeltaPct: 0,
    };
    setAssumptions(baselineReset);
    runSim(baselineReset, periodDays);
  };

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="What-If Analysis & Performance Benchmarking"
        subtitle="Simulate staffing, shift, capacity, quality, and cost alternatives without modifying live records; benchmark departments, lines, employees, and suppliers to uncover improvement opportunities."
        owner="Fuad Naheean (1910591)"
        stakeholders={['Factory Manager', 'Production Planner', 'Factory Owner']}
        actions={
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs">
            <span className="text-slate-500">Baseline Period:</span>
            <select
              value={periodDays}
              onChange={(e) => setPeriodDays(Number(e.target.value))}
              className="font-semibold text-slate-900 outline-none bg-transparent"
            >
              <option value={7}>Last 7 Days</option>
              <option value={14}>Last 14 Days</option>
              <option value={30}>Last 30 Days</option>
            </select>
          </div>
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

      {/* Primary Mode Switch */}
      <div className="flex gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setTab('whatif')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
            tab === 'whatif' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Sparkles className="w-4 h-4" /> What-If Scenario Simulator (Sandbox)
        </button>
        <button
          onClick={() => setTab('benchmark')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
            tab === 'benchmark' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <BarChart3 className="w-4 h-4" /> Performance Benchmarking & Opportunities
        </button>
      </div>

      {tab === 'whatif' && simResult && (
        <div className="space-y-6">
          {/* Sandbox Notice */}
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-xs text-indigo-950 flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Safe Non-Destructive Sandbox:</strong> Simulations read live factory baseline metrics without altering production, inventory, or financial database records.
            </span>
            <button
              onClick={handleReset}
              className="inline-flex items-center gap-1 rounded-md border border-indigo-300 bg-white px-2.5 py-1 font-semibold text-indigo-700 hover:bg-indigo-50 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset to Baseline
            </button>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* Left: Assumption Controls */}
            <div className="xl:col-span-5 rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Alternative Assumptions</h3>
                <button
                  onClick={() => runSim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" /> Simulate Impact
                </button>
              </div>

              <div className="space-y-4 text-xs">
                <div>
                  <div className="flex justify-between font-semibold text-slate-700 mb-1">
                    <span>Staffing Headcount Adjustment</span>
                    <span className="font-mono text-indigo-600">
                      {assumptions.staffingDeltaPct >= 0 ? '+' : ''}{assumptions.staffingDeltaPct}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-20}
                    max={40}
                    step={5}
                    value={assumptions.staffingDeltaPct}
                    onChange={(e) => {
                      const next = { ...assumptions, staffingDeltaPct: Number(e.target.value) };
                      setAssumptions(next);
                      runSim(next);
                    }}
                    className="w-full accent-indigo-600"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Shift & Overtime Structure</label>
                  <select
                    value={assumptions.shiftMode}
                    onChange={(e) => {
                      const next = { ...assumptions, shiftMode: e.target.value as SimResponse['assumptions']['shiftMode'] };
                      setAssumptions(next);
                      runSim(next);
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium"
                  >
                    <option value="single">Standard 1 Shift (8h/day)</option>
                    <option value="overtime_2h">Extended Overtime (+2h/day)</option>
                    <option value="double_shift">Double Shift Operation (16h/day)</option>
                  </select>
                </div>

                <div>
                  <div className="flex justify-between font-semibold text-slate-700 mb-1">
                    <span>Machine Capacity / Maintenance Boost</span>
                    <span className="font-mono text-indigo-600">+{assumptions.machineCapacityBoostPct}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={30}
                    step={5}
                    value={assumptions.machineCapacityBoostPct}
                    onChange={(e) => {
                      const next = { ...assumptions, machineCapacityBoostPct: Number(e.target.value) };
                      setAssumptions(next);
                      runSim(next);
                    }}
                    className="w-full accent-indigo-600"
                  />
                </div>

                <div>
                  <div className="flex justify-between font-semibold text-slate-700 mb-1">
                    <span>Quality Training / Defect Reduction</span>
                    <span className="font-mono text-emerald-600">-{assumptions.defectReductionPct}% defects</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={60}
                    step={5}
                    value={assumptions.defectReductionPct}
                    onChange={(e) => {
                      const next = { ...assumptions, defectReductionPct: Number(e.target.value) };
                      setAssumptions(next);
                      runSim(next);
                    }}
                    className="w-full accent-emerald-600"
                  />
                </div>

                <div>
                  <div className="flex justify-between font-semibold text-slate-700 mb-1">
                    <span>Raw Material Price Shift</span>
                    <span className="font-mono text-slate-700">
                      {assumptions.materialCostDeltaPct >= 0 ? '+' : ''}{assumptions.materialCostDeltaPct}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-15}
                    max={25}
                    step={5}
                    value={assumptions.materialCostDeltaPct}
                    onChange={(e) => {
                      const next = { ...assumptions, materialCostDeltaPct: Number(e.target.value) };
                      setAssumptions(next);
                      runSim(next);
                    }}
                    className="w-full accent-slate-700"
                  />
                </div>
              </div>

              {/* Save Scenario */}
              <form onSubmit={handleSaveScenario} className="pt-4 border-t border-slate-100 flex gap-2">
                <input
                  required
                  placeholder="Name scenario (e.g., Peak Export Surge)..."
                  value={scenarioName}
                  onChange={(e) => setScenarioName(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save'}
                </button>
              </form>
            </div>

            {/* Right: Baseline vs Simulated Results */}
            <div className="xl:col-span-7 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <StatCard
                  title="Projected Daily Output"
                  value={`${simResult.simulated.dailyOutput.toLocaleString()} pcs`}
                  subtitle={`Baseline: ${simResult.baseline.dailyOutput.toLocaleString()} (${simResult.deltas.dailyOutputDiff >= 0 ? '+' : ''}${simResult.deltas.dailyOutputPct}%)`}
                  accent={simResult.deltas.dailyOutputDiff >= 0 ? 'emerald' : 'rose'}
                />
                <StatCard
                  title="Projected Monthly Profit"
                  value={`$${simResult.simulated.monthlyProfit.toLocaleString()}`}
                  subtitle={`Baseline: $${simResult.baseline.monthlyProfit.toLocaleString()} (${simResult.deltas.monthlyProfitDiff >= 0 ? '+' : '-'}$${Math.abs(simResult.deltas.monthlyProfitDiff).toLocaleString()})`}
                  accent={simResult.deltas.monthlyProfitDiff >= 0 ? 'indigo' : 'rose'}
                />
                <StatCard
                  title="Simulated Defect Rate"
                  value={`${simResult.simulated.defectRatePct}%`}
                  subtitle={`Baseline: ${simResult.baseline.defectRatePct}% (${simResult.deltas.defectRateDiff >= 0 ? '+' : ''}${simResult.deltas.defectRateDiff}%)`}
                  accent={simResult.deltas.defectRateDiff <= 0 ? 'emerald' : 'amber'}
                />
                <StatCard
                  title="On-Time Delivery Forecast"
                  value={`${simResult.simulated.onTimeOrderPct}%`}
                  subtitle={`Baseline: ${simResult.baseline.onTimeOrderPct}% • Unit Cost: $${simResult.simulated.unitCost} (vs $${simResult.baseline.unitCost})`}
                  accent="sky"
                />
              </div>

              {/* Side-by-Side Comparison Table */}
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs">
                <div className="px-4 py-3 border-b border-slate-100 text-xs font-bold text-slate-800">
                  Baseline vs. Simulated Scenario Comparison
                </div>
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[11px] border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-4">Metric</th>
                      <th className="py-2.5 px-4 text-right">Current Baseline</th>
                      <th className="py-2.5 px-4 text-right">Simulated Scenario</th>
                      <th className="py-2.5 px-4 text-right">Net Impact</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {[
                      {
                        label: 'Monthly Production Volume',
                        base: `${simResult.baseline.monthlyOutput.toLocaleString()} pcs`,
                        sim: `${simResult.simulated.monthlyOutput.toLocaleString()} pcs`,
                        diff: `${simResult.simulated.monthlyOutput - simResult.baseline.monthlyOutput >= 0 ? '+' : ''}${(simResult.simulated.monthlyOutput - simResult.baseline.monthlyOutput).toLocaleString()} pcs`,
                      },
                      {
                        label: 'Target Attainment',
                        base: `${simResult.baseline.targetAttainmentPct}%`,
                        sim: `${simResult.simulated.targetAttainmentPct}%`,
                        diff: `${(simResult.simulated.targetAttainmentPct - simResult.baseline.targetAttainmentPct).toFixed(1)}%`,
                      },
                      {
                        label: 'Machine Availability',
                        base: `${simResult.baseline.machineAvailabilityPct}%`,
                        sim: `${simResult.simulated.machineAvailabilityPct}%`,
                        diff: `+${(simResult.simulated.machineAvailabilityPct - simResult.baseline.machineAvailabilityPct).toFixed(1)}%`,
                      },
                      {
                        label: 'Unit Production Cost',
                        base: `$${simResult.baseline.unitCost.toFixed(2)}`,
                        sim: `$${simResult.simulated.unitCost.toFixed(2)}`,
                        diff: `${simResult.deltas.unitCostDiff >= 0 ? '+' : '-'}$${Math.abs(simResult.deltas.unitCostDiff).toFixed(2)}`,
                      },
                      {
                        label: 'Gross Margin (%)',
                        base: `${simResult.baseline.grossMarginPct}%`,
                        sim: `${simResult.simulated.grossMarginPct}%`,
                        diff: `${(simResult.simulated.grossMarginPct - simResult.baseline.grossMarginPct).toFixed(1)}%`,
                      },
                    ].map((row) => (
                      <tr key={row.label}>
                        <td className="py-2.5 px-4 font-semibold text-slate-800">{row.label}</td>
                        <td className="py-2.5 px-4 text-right font-mono text-slate-500">{row.base}</td>
                        <td className="py-2.5 px-4 text-right font-mono font-bold text-indigo-700">{row.sim}</td>
                        <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-800">{row.diff}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Saved Scenarios */}
          {scenarios.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Saved What-If Scenarios ({scenarios.length})</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {scenarios.map((sc) => (
                  <div key={sc.id} className="rounded-lg border border-slate-200 p-3.5 bg-slate-50/50 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-bold text-slate-900">{sc.name}</h4>
                        <p className="text-[11px] text-slate-500">{sc.description}</p>
                      </div>
                      <button
                        onClick={async () => {
                          await deleteJson(`/whatif/scenarios/${sc.id}`);
                          await loadScenarios();
                        }}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                        title="Delete scenario"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200/70 text-[11px]">
                      <div>
                        <span className="text-slate-400">Daily Out</span>
                        <p className="font-mono font-bold text-slate-800">{sc.simulated.dailyOutput}</p>
                      </div>
                      <div>
                        <span className="text-slate-400">Defects</span>
                        <p className="font-mono font-bold text-slate-800">{sc.simulated.defectRatePct}%</p>
                      </div>
                      <div>
                        <span className="text-slate-400">Profit/Mo</span>
                        <p className="font-mono font-bold text-emerald-700">${sc.simulated.monthlyProfit.toLocaleString()}</p>
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        setAssumptions(sc.assumptions);
                        runSim(sc.assumptions);
                      }}
                      className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
                    >
                      Load into Simulator →
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'benchmark' && benchmarks && (
        <div className="space-y-6">
          {/* Improvement Opportunities */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-emerald-950">
              <Lightbulb className="w-4 h-4 text-emerald-600" />
              Identified Improvement Opportunities
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {benchmarks.opportunities.map((op, i) => (
                <div key={i} className="rounded-lg bg-white border border-emerald-200 p-3.5 space-y-1.5">
                  <Badge label={op.area} tone="success" />
                  <h4 className="text-xs font-bold text-slate-900">{op.title}</h4>
                  <p className="text-[11px] font-semibold text-emerald-700">{op.impact}</p>
                  <p className="text-[11px] text-slate-600">{op.action}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Entity Selector */}
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'lines', label: `Production Lines (${benchmarks.lines.length})` },
              { id: 'departments', label: `Departments (${benchmarks.departments.length})` },
              { id: 'employees', label: `Employees (${benchmarks.employees.length})` },
              { id: 'suppliers', label: `Suppliers (${benchmarks.suppliers.length})` },
            ].map((b) => (
              <button
                key={b.id}
                onClick={() => setBenchEntity(b.id as typeof benchEntity)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                  benchEntity === b.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>

          {benchEntity === 'lines' && (
            <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto shadow-xs">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[11px] border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Rank</th>
                    <th className="py-3 px-4">Line / Dept</th>
                    <th className="py-3 px-4 text-right">Actual / Target</th>
                    <th className="py-3 px-4 text-right">Efficiency %</th>
                    <th className="py-3 px-4 text-right">Defect Rate %</th>
                    <th className="py-3 px-4 text-right">Machine Health</th>
                    <th className="py-3 px-4">Benchmark Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {benchmarks.lines.map((l, idx) => (
                    <tr key={l.lineName} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono font-bold text-slate-500">#{idx + 1}</td>
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        {l.lineName} <span className="text-slate-400 font-normal">({l.department})</span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono">{l.actualQty.toLocaleString()} / {l.targetQty.toLocaleString()}</td>
                      <td className={`py-3 px-4 text-right font-mono font-bold ${l.efficiencyPct < 85 ? 'text-rose-600' : 'text-emerald-600'}`}>
                        {l.efficiencyPct}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono">{l.defectRatePct}%</td>
                      <td className="py-3 px-4 text-right font-mono">{l.machineHealth}%</td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <div className="w-24 h-2 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${l.compositeScore >= 85 ? 'bg-emerald-500' : l.compositeScore >= 75 ? 'bg-amber-500' : 'bg-rose-500'}`}
                              style={{ width: `${l.compositeScore}%` }}
                            />
                          </div>
                          <span className="font-mono font-bold">{l.compositeScore}</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {benchEntity === 'departments' && (
            <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto shadow-xs">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[11px] border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Rank</th>
                    <th className="py-3 px-4">Department</th>
                    <th className="py-3 px-4 text-right">Output</th>
                    <th className="py-3 px-4 text-right">Efficiency %</th>
                    <th className="py-3 px-4 text-right">Defect Rate %</th>
                    <th className="py-3 px-4 text-right">Safety Score</th>
                    <th className="py-3 px-4 text-right">Composite Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {benchmarks.departments.map((d, idx) => (
                    <tr key={d.name} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono font-bold text-slate-500">#{idx + 1}</td>
                      <td className="py-3 px-4 font-semibold text-slate-900">{d.name}</td>
                      <td className="py-3 px-4 text-right font-mono">{d.actualQty.toLocaleString()} / {d.targetQty.toLocaleString()}</td>
                      <td className="py-3 px-4 text-right font-mono font-bold">{d.efficiencyPct}%</td>
                      <td className="py-3 px-4 text-right font-mono">{d.defectRatePct}%</td>
                      <td className="py-3 px-4 text-right font-mono">{d.safetyScore}%</td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-indigo-700">{d.compositeScore}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {benchEntity === 'employees' && (
            <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto shadow-xs">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[11px] border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Rank</th>
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Line / Dept</th>
                    <th className="py-3 px-4 text-right">Attendance %</th>
                    <th className="py-3 px-4 text-right">Punctuality %</th>
                    <th className="py-3 px-4 text-right">Overtime</th>
                    <th className="py-3 px-4">Standing</th>
                    <th className="py-3 px-4 text-right">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {benchmarks.employees.slice(0, 15).map((e, idx) => (
                    <tr key={e.employeeId} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono text-slate-500">#{idx + 1}</td>
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        {e.name} <span className="font-mono text-slate-400">({e.employeeId})</span>
                      </td>
                      <td className="py-3 px-4 text-slate-600">{e.lineName} ({e.department})</td>
                      <td className="py-3 px-4 text-right font-mono">{e.attendancePct}%</td>
                      <td className="py-3 px-4 text-right font-mono">{e.punctualityPct}%</td>
                      <td className="py-3 px-4 text-right font-mono">{e.overtimeHours}h</td>
                      <td className="py-3 px-4">
                        <Badge
                          label={e.statusBadge}
                          tone={e.statusBadge === 'Benchmark' ? 'success' : e.statusBadge === 'Late Check-in' ? 'warning' : 'danger'}
                        />
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold">{e.reliabilityScore}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {benchEntity === 'suppliers' && (
            <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto shadow-xs">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[11px] border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Rank</th>
                    <th className="py-3 px-4">Supplier</th>
                    <th className="py-3 px-4">Specialty</th>
                    <th className="py-3 px-4 text-right">Lead Time</th>
                    <th className="py-3 px-4 text-right">On-Time %</th>
                    <th className="py-3 px-4 text-right">Quality Pass %</th>
                    <th className="py-3 px-4 text-right">Benchmark Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {benchmarks.suppliers.map((s, idx) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono font-bold text-slate-500">#{idx + 1}</td>
                      <td className="py-3 px-4 font-semibold text-slate-900">{s.name}</td>
                      <td className="py-3 px-4 text-slate-600">{s.specialty}</td>
                      <td className="py-3 px-4 text-right font-mono">{s.leadTimeDays}d</td>
                      <td className={`py-3 px-4 text-right font-mono font-bold ${s.onTimePct < 85 ? 'text-rose-600' : 'text-emerald-600'}`}>
                        {s.onTimePct}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono">{s.qualityPassRate}%</td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-indigo-700">{s.compositeScore}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
