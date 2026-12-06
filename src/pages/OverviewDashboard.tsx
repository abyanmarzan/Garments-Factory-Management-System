import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  ClipboardList,
  DollarSign,
  Factory,
  ShieldAlert,
  Sparkles,
  Truck,
  Users,
  Wrench,
} from 'lucide-react';
import { fetchJson } from '../api';
import { Badge, StatCard, severityTone } from '../components/SharedUI';
import { FactoryProblem } from '../types';

interface DashboardData {
  production: {
    targetQty: number;
    actualQty: number;
    rejectedQty: number;
    attainmentPct: number;
    lowStockCount: number;
    lineEfficiency: {
      line_name: string;
      department: string;
      target_qty: number;
      actual_qty: number;
      rejected_qty: number;
      efficiencyPct: number;
    }[];
  };
  qualityWorkforce: {
    inspected: number;
    passed: number;
    failed: number;
    defectRatePct: number;
    attendance: {
      total: number;
      present: number;
      late: number;
      absent: number;
      overtime: number;
    };
  };
  maintenanceOrders: {
    machines: { total: number; operational: number; maintenance: number; breakdown: number };
    orders: { total: number; delayed: number; dispatched: number; ordered_qty: number; completed_qty: number };
  };
  costSafety: {
    budgetTotal: number;
    expenseTotal: number;
    budgetVariance: number;
    budgetUtilizationPct: number;
    safetyActionRequired: number;
  };
  problems: {
    openCount: number;
    criticalCount: number;
    topProblems: FactoryProblem[];
  };
  unreadNotifications: number;
}

export function OverviewDashboard({
  onNavigate,
  refreshKey,
}: {
  onNavigate: (tab: string) => void;
  refreshKey: number;
}) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetchJson<DashboardData>('/dashboard')
      .then(setData)
      .finally(() => setLoading(false));
  }, [refreshKey]);

  if (loading || !data) {
    return (
      <div className="py-20 text-center text-sm text-slate-500">
        Loading Smart Factory Control Tower...
      </div>
    );
  }

  const orderProgressPct =
    data.maintenanceOrders.orders.ordered_qty > 0
      ? ((data.maintenanceOrders.orders.completed_qty / data.maintenanceOrders.orders.ordered_qty) * 100).toFixed(1)
      : '0';

  return (
    <div className="space-y-6">
      {/* Executive Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 p-6 text-white shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-indigo-200">
              <Factory className="w-3.5 h-3.5" />
              Executive Factory Control Tower
            </div>
            <h1 className="mt-2.5 text-2xl font-bold tracking-tight">
              A Smart Garments Factory Management System
            </h1>
            <p className="mt-1 text-sm text-slate-300 max-w-3xl">
              Unified real-time visibility across Production, Inventory, Quality, Workforce, Machine Maintenance, Order Delivery, Cost, Suppliers, Safety, Automated Problem Detection, and What-If Simulation.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              onClick={() => onNavigate('problems')}
              className="inline-flex items-center gap-2 rounded-lg bg-rose-500 hover:bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition cursor-pointer"
            >
              <AlertTriangle className="w-4 h-4" />
              {data.problems.openCount} Active Problems ({data.problems.criticalCount} Critical)
            </button>
            <button
              onClick={() => onNavigate('whatif')}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-500 hover:bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              Open What-If Simulator
            </button>
          </div>
        </div>
      </div>

      {/* Top KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          title="Output Attainment"
          value={`${data.production.attainmentPct}%`}
          subtitle={`${data.production.actualQty.toLocaleString()} / ${data.production.targetQty.toLocaleString()} pcs produced`}
          accent={data.production.attainmentPct >= 88 ? 'emerald' : 'amber'}
          icon={<Activity className="w-5 h-5" />}
        />
        <StatCard
          title="Quality Defect Rate"
          value={`${data.qualityWorkforce.defectRatePct}%`}
          subtitle={`${data.qualityWorkforce.failed} failed of ${data.qualityWorkforce.inspected.toLocaleString()} inspected`}
          accent={data.qualityWorkforce.defectRatePct > 4.5 ? 'rose' : 'emerald'}
          icon={<CheckCircle2 className="w-5 h-5" />}
        />
        <StatCard
          title="Machine & Order Health"
          value={`${data.maintenanceOrders.machines.operational}/${data.maintenanceOrders.machines.total} Running`}
          subtitle={`${data.maintenanceOrders.orders.delayed} delayed order(s) • ${orderProgressPct}% total order volume`}
          accent={data.maintenanceOrders.machines.breakdown > 0 ? 'rose' : 'sky'}
          icon={<Wrench className="w-5 h-5" />}
        />
        <StatCard
          title="Budget Utilization"
          value={`${data.costSafety.budgetUtilizationPct}%`}
          subtitle={`$${data.costSafety.expenseTotal.toLocaleString()} spent of $${data.costSafety.budgetTotal.toLocaleString()}`}
          accent={data.costSafety.budgetUtilizationPct > 95 ? 'amber' : 'indigo'}
          icon={<DollarSign className="w-5 h-5" />}
        />
      </div>

      {/* Middle Section: Line Performance + Top Automated Recommendations */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Production Line Efficiency */}
        <div className="xl:col-span-5 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Production Line Efficiency</h2>
              <p className="text-xs text-slate-500">Actual vs Planned Target Attainment</p>
            </div>
            <button
              onClick={() => onNavigate('production')}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1 cursor-pointer"
            >
              Details <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-3.5">
            {data.production.lineEfficiency.map((line) => {
              const barColor =
                line.efficiencyPct >= 90
                  ? 'bg-emerald-500'
                  : line.efficiencyPct >= 80
                  ? 'bg-amber-500'
                  : 'bg-rose-500';
              return (
                <div key={line.line_name}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-semibold text-slate-800">
                      {line.line_name} <span className="font-normal text-slate-400">({line.department})</span>
                    </span>
                    <span className="font-mono font-semibold text-slate-700">
                      {line.actual_qty.toLocaleString()}/{line.target_qty.toLocaleString()} ({line.efficiencyPct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${barColor}`}
                      style={{ width: `${Math.min(100, line.efficiencyPct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Quick Operational Status Strip */}
          <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-slate-50 p-2.5">
              <p className="text-[11px] text-slate-500">Low Stock Items</p>
              <p className="text-base font-bold text-rose-600">{data.production.lowStockCount}</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-2.5">
              <p className="text-[11px] text-slate-500">Absent Today</p>
              <p className="text-base font-bold text-amber-600">{data.qualityWorkforce.attendance.absent || 0}</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-2.5">
              <p className="text-[11px] text-slate-500">Safety Alerts</p>
              <p className="text-base font-bold text-rose-600">{data.costSafety.safetyActionRequired}</p>
            </div>
          </div>
        </div>

        {/* Prioritized Decision Support Queue */}
        <div className="xl:col-span-7 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Top Prioritized Problems & Intelligent Recommendations
              </h2>
              <p className="text-xs text-slate-500">
                Automatically ranked by operational, delivery, and financial impact
              </p>
            </div>
            <button
              onClick={() => onNavigate('problems')}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1 cursor-pointer"
            >
              Manage All ({data.problems.openCount}) <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-3">
            {data.problems.topProblems.map((p) => (
              <div
                key={p.id}
                className="rounded-lg border border-slate-200 p-3.5 hover:border-slate-300 transition bg-slate-50/50"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center justify-center w-7 h-7 rounded-md bg-slate-900 text-white text-xs font-bold tabular-nums">
                      {p.priority_score}
                    </span>
                    <div>
                      <h3 className="text-xs font-bold text-slate-900">{p.title}</h3>
                      <p className="text-[11px] text-slate-500">
                        {p.source_module} • Assigned: {p.assigned_name || 'Unassigned'} ({p.assigned_role || 'Pending'})
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge label={p.severity} tone={severityTone(p.severity)} />
                    <Badge label={p.status} tone="info" />
                  </div>
                </div>
                <div className="mt-2.5 rounded-md bg-indigo-50/70 border border-indigo-100 px-3 py-2 text-xs text-slate-700">
                  <span className="font-semibold text-indigo-800">Recommended Action: </span>
                  {p.recommendation}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 6 Feature Modules Navigation Cards (matching PDF structure) */}
      <div>
        <h2 className="text-sm font-bold text-slate-900 mb-3">Factory Management Modules</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[
            {
              key: 'production',
              title: '1. Production & Inventory Management',
              owner: 'Siful Islam Marzan (2120675)',
              desc: 'Track production plans, output vs target, material stock receipts/issues, and automated low-stock alerts.',
              icon: <Boxes className="w-5 h-5 text-emerald-600" />,
              stat: `${data.production.lowStockCount} low-stock alerts`,
            },
            {
              key: 'quality',
              title: '2. Quality Control & Workforce Management',
              owner: 'Siful Islam Marzan (2120675)',
              desc: 'Monitor defect rates, recurring defects, shift attendance, lateness, overtime, and staffing shortages.',
              icon: <Users className="w-5 h-5 text-sky-600" />,
              stat: `${data.qualityWorkforce.defectRatePct}% defect rate`,
            },
            {
              key: 'maintenance',
              title: '3. Machine Maintenance & Order Delivery',
              owner: 'Md. Eftekhar Alam Khan Fardin (2220829)',
              desc: 'Track machine health & breakdowns, maintenance schedules, customer order progress, and dispatch deadlines.',
              icon: <Truck className="w-5 h-5 text-amber-600" />,
              stat: `${data.maintenanceOrders.machines.breakdown} breakdown • ${data.maintenanceOrders.orders.delayed} delayed`,
            },
            {
              key: 'cost',
              title: '4. Cost, Supplier & Safety Management',
              owner: 'Md. Eftekhar Alam Khan Fardin (2220829)',
              desc: 'Analyze budget variances, supplier delivery/quality ratings, purchase orders, and safety compliance.',
              icon: <ShieldAlert className="w-5 h-5 text-rose-600" />,
              stat: `${data.costSafety.budgetUtilizationPct}% budget used`,
            },
            {
              key: 'problems',
              title: '5. Centralized Problems & Decision Support',
              owner: 'Fuad Naheean (1910591)',
              desc: 'Automated & manual problem reporting, stakeholder assignment, prioritized recommendations, and audit history.',
              icon: <ClipboardList className="w-5 h-5 text-indigo-600" />,
              stat: `${data.problems.openCount} active issues`,
            },
            {
              key: 'whatif',
              title: '6. What-If Analysis & Benchmarking',
              owner: 'Fuad Naheean (1910591)',
              desc: 'Simulate staffing, shift, capacity & cost scenarios safely; benchmark departments, lines, staff & suppliers.',
              icon: <Sparkles className="w-5 h-5 text-violet-600" />,
              stat: 'Live Scenario Engine',
            },
          ].map((m) => (
            <button
              key={m.key}
              onClick={() => onNavigate(m.key)}
              className="text-left rounded-xl border border-slate-200 bg-white p-4 hover:border-indigo-300 hover:shadow-sm transition group cursor-pointer"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">{m.icon}</div>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                  {m.stat}
                </span>
              </div>
              <h3 className="mt-3 text-sm font-bold text-slate-900 group-hover:text-indigo-600 transition">
                {m.title}
              </h3>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">{m.desc}</p>
              <p className="mt-2.5 text-[11px] font-medium text-slate-400">Assigned: {m.owner}</p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
