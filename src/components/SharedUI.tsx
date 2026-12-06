import React from 'react';

export function Badge({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'indigo';
}) {
  const classes: Record<string, string> = {
    neutral: 'bg-slate-100 text-slate-700 border-slate-200',
    success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    warning: 'bg-amber-50 text-amber-700 border-amber-200',
    danger: 'bg-rose-50 text-rose-700 border-rose-200',
    info: 'bg-sky-50 text-sky-700 border-sky-200',
    indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium border ${classes[tone]}`}>
      {label}
    </span>
  );
}

export function severityTone(severity: string): 'danger' | 'warning' | 'info' | 'neutral' {
  if (severity === 'Critical') return 'danger';
  if (severity === 'High') return 'warning';
  if (severity === 'Medium') return 'info';
  return 'neutral';
}

export function statusTone(status: string): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  const s = status.toLowerCase();
  if (['completed', 'operational', 'present', 'dispatched', 'delivered', 'passed', 'compliant', 'resolved', 'active'].includes(s)) {
    return 'success';
  }
  if (['in progress', 'maintenance', 'late', 'ordered', 'investigating', 'ready to dispatch', 'scheduled'].includes(s)) {
    return 'info';
  }
  if (['warning', 'pending', 'watchlist'].includes(s)) {
    return 'warning';
  }
  if (['breakdown', 'absent', 'delayed', 'failed', 'action required', 'open', 'critical'].includes(s)) {
    return 'danger';
  }
  return 'neutral';
}

export function StatCard({
  title,
  value,
  subtitle,
  icon,
  accent = 'slate',
}: {
  title: string;
  value: string | number;
  subtitle?: string;
  icon?: React.ReactNode;
  accent?: 'slate' | 'emerald' | 'amber' | 'rose' | 'indigo' | 'sky';
}) {
  const ring: Record<string, string> = {
    slate: 'border-slate-200 bg-white',
    emerald: 'border-emerald-200/80 bg-white',
    amber: 'border-amber-200/80 bg-white',
    rose: 'border-rose-200/80 bg-white',
    indigo: 'border-indigo-200/80 bg-white',
    sky: 'border-sky-200/80 bg-white',
  };
  const iconBg: Record<string, string> = {
    slate: 'bg-slate-100 text-slate-700',
    emerald: 'bg-emerald-50 text-emerald-600',
    amber: 'bg-amber-50 text-amber-600',
    rose: 'bg-rose-50 text-rose-600',
    indigo: 'bg-indigo-50 text-indigo-600',
    sky: 'bg-sky-50 text-sky-600',
  };

  return (
    <div className={`rounded-xl border p-4 shadow-xs ${ring[accent]}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">{title}</p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">{value}</p>
          {subtitle && <p className="mt-1 text-xs text-slate-500">{subtitle}</p>}
        </div>
        {icon && <div className={`p-2.5 rounded-lg ${iconBg[accent]}`}>{icon}</div>}
      </div>
    </div>
  );
}

export function ModuleHeader({
  title,
  subtitle,
  owner,
  stakeholders,
  actions,
}: {
  title: string;
  subtitle: string;
  owner: string;
  stakeholders: string[];
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-5 border-b border-slate-200">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">{title}</h1>
          <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-900 text-slate-100 font-medium">
            Lead: {owner}
          </span>
        </div>
        <p className="mt-1 text-sm text-slate-600">{subtitle}</p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-1">Stakeholders:</span>
          {stakeholders.map((s) => (
            <span key={s} className="text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
              {s}
            </span>
          ))}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
