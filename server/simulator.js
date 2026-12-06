const { queryAll, queryOne } = require('./db');

function daysAgoStr(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

async function getBaselineMetrics(periodDays = 30) {
  const startDate = daysAgoStr(periodDays);

  const [prod, qc, machines, orders, expenses, att] = await Promise.all([
    queryOne(
      `SELECT COALESCE(SUM(target_qty), 0)::int as total_target,
              COALESCE(SUM(actual_qty), 0)::int as total_actual,
              COALESCE(SUM(rejected_qty), 0)::int as total_rejected,
              COUNT(DISTINCT date)::int as active_days
       FROM production_plans
       WHERE date >= $1`,
      [startDate]
    ),
    queryOne(
      `SELECT COALESCE(SUM(inspected_qty), 0)::int as inspected,
              COALESCE(SUM(failed_qty), 0)::int as failed
       FROM quality_inspections
       WHERE date >= $1`,
      [startDate]
    ),
    queryOne(`
      SELECT COUNT(*)::int as total,
             SUM(CASE WHEN status = 'Operational' THEN 1 ELSE 0 END)::int as operational,
             COALESCE(AVG(health_score), 0)::float as avg_health
      FROM machines
    `),
    queryOne(`
      SELECT COUNT(*)::int as total_orders,
             SUM(CASE WHEN dispatch_status IN ('In Production', 'Ready to Dispatch', 'Dispatched') THEN 1 ELSE 0 END)::int as on_track_orders,
             COALESCE(AVG(unit_price), 0)::float as avg_unit_price,
             COALESCE(SUM(ordered_qty - completed_qty), 0)::int as remaining_units
      FROM customer_orders
    `),
    queryOne(`SELECT COALESCE(SUM(amount), 0)::float as total_spend FROM expenses`),
    queryOne(`
      SELECT COUNT(*)::int as total_records,
             SUM(CASE WHEN status IN ('Present', 'Late') THEN 1 ELSE 0 END)::int as present_records,
             COALESCE(SUM(overtime_hours), 0)::float as total_ot
      FROM workforce_attendance
    `),
  ]);

  const activeDays = Math.max(1, prod.active_days || 5);
  const dailyOutput = Math.round(prod.total_actual / activeDays);
  const targetAttainmentPct = prod.total_target > 0 ? (prod.total_actual / prod.total_target) * 100 : 88;
  const defectRatePct = qc.inspected > 0 ? (qc.failed / qc.inspected) * 100 : 3.8;
  const machineAvailabilityPct = machines.total > 0 ? (machines.operational / machines.total) * 100 : 85;
  const onTimeOrderPct = orders.total_orders > 0 ? (orders.on_track_orders / orders.total_orders) * 100 : 80;
  const attendanceRatePct = att.total_records > 0 ? (att.present_records / att.total_records) * 100 : 90;

  const monthlyOutput = dailyOutput * 26;
  const avgUnitPrice = orders.avg_unit_price || 11.5;
  const unitProductionCost =
    monthlyOutput > 0
      ? Math.max(4.5, Math.min(11.0, (expenses.total_spend / Math.max(1, prod.total_actual)) * 0.45 + 4.8))
      : 6.8;
  const monthlyRevenue = monthlyOutput * avgUnitPrice * (1 - defectRatePct / 200);
  const monthlyCost = monthlyOutput * unitProductionCost;
  const grossMarginPct = monthlyRevenue > 0 ? ((monthlyRevenue - monthlyCost) / monthlyRevenue) * 100 : 28;

  return {
    periodDays,
    dailyOutput,
    monthlyOutput,
    targetAttainmentPct: Number(targetAttainmentPct.toFixed(1)),
    defectRatePct: Number(defectRatePct.toFixed(2)),
    machineAvailabilityPct: Number(machineAvailabilityPct.toFixed(1)),
    onTimeOrderPct: Number(onTimeOrderPct.toFixed(1)),
    attendanceRatePct: Number(attendanceRatePct.toFixed(1)),
    unitCost: Number(unitProductionCost.toFixed(2)),
    avgUnitPrice: Number(avgUnitPrice.toFixed(2)),
    monthlyRevenue: Math.round(monthlyRevenue),
    monthlyCost: Math.round(monthlyCost),
    monthlyProfit: Math.round(monthlyRevenue - monthlyCost),
    grossMarginPct: Number(grossMarginPct.toFixed(1)),
    overtimeHoursPerDay: Number((att.total_ot || 8).toFixed(1)),
  };
}

async function runWhatIfSimulation(assumptions = {}, periodDays = 30) {
  const baseline = await getBaselineMetrics(periodDays);

  const staffingDeltaPct = Number(assumptions.staffingDeltaPct ?? 0);
  const shiftMode = assumptions.shiftMode || 'single';
  const machineCapacityBoostPct = Number(assumptions.machineCapacityBoostPct ?? 0);
  const defectReductionPct = Number(assumptions.defectReductionPct ?? 0);
  const materialCostDeltaPct = Number(assumptions.materialCostDeltaPct ?? 0);

  let shiftOutputMult = 1.0;
  let laborOverheadMult = 1.0;
  let fatigueDefectPenalty = 0;

  if (shiftMode === 'overtime_2h') {
    shiftOutputMult = 1.22;
    laborOverheadMult = 1.14;
    fatigueDefectPenalty = 0.45;
  } else if (shiftMode === 'double_shift') {
    shiftOutputMult = 1.82;
    laborOverheadMult = 1.62;
    fatigueDefectPenalty = 0.15;
  }

  const effectiveStaffMult = 1 + (staffingDeltaPct > 0 ? staffingDeltaPct * 0.0085 : staffingDeltaPct * 0.011);
  const machineMult = 1 + machineCapacityBoostPct * 0.009;

  const simDailyOutput = Math.max(100, Math.round(baseline.dailyOutput * effectiveStaffMult * shiftOutputMult * machineMult));
  const simMonthlyOutput = simDailyOutput * 26;

  const basePlusFatigue = baseline.defectRatePct + fatigueDefectPenalty;
  const simDefectRatePct = Math.max(
    0.5,
    Number((basePlusFatigue * (1 - defectReductionPct / 100) * (1 - machineCapacityBoostPct * 0.004)).toFixed(2))
  );

  const simMachineAvailPct = Math.min(99.5, Number((baseline.machineAvailabilityPct + machineCapacityBoostPct * 0.45).toFixed(1)));
  const outputRatio = simDailyOutput / Math.max(1, baseline.dailyOutput);
  const simAttainmentPct = Math.min(115, Number((baseline.targetAttainmentPct * outputRatio).toFixed(1)));

  const simOnTimePct = Math.min(
    99.5,
    Math.max(
      40,
      Number((baseline.onTimeOrderPct + (outputRatio - 1) * 38 + (simMachineAvailPct - baseline.machineAvailabilityPct) * 0.6).toFixed(1))
    )
  );

  const materialComponent = baseline.unitCost * 0.55 * (1 + materialCostDeltaPct / 100);
  const laborComponent = (baseline.unitCost * 0.30 * ((1 + staffingDeltaPct / 100) * laborOverheadMult)) / Math.max(0.6, outputRatio);
  const overheadComponent = (baseline.unitCost * 0.15) / Math.max(0.7, Math.pow(outputRatio, 0.75));
  const reworkSavings = (baseline.defectRatePct - simDefectRatePct) * 0.08;

  const simUnitCost = Math.max(3.0, Number((materialComponent + laborComponent + overheadComponent - reworkSavings).toFixed(2)));
  const simRevenue = Math.round(simMonthlyOutput * baseline.avgUnitPrice * (1 - simDefectRatePct / 200));
  const simCost = Math.round(simMonthlyOutput * simUnitCost);
  const simProfit = simRevenue - simCost;
  const simMarginPct = simRevenue > 0 ? Number(((simProfit / simRevenue) * 100).toFixed(1)) : 0;

  return {
    assumptions: {
      staffingDeltaPct,
      shiftMode,
      machineCapacityBoostPct,
      defectReductionPct,
      materialCostDeltaPct,
    },
    baseline,
    simulated: {
      dailyOutput: simDailyOutput,
      monthlyOutput: simMonthlyOutput,
      targetAttainmentPct: simAttainmentPct,
      defectRatePct: simDefectRatePct,
      machineAvailabilityPct: simMachineAvailPct,
      onTimeOrderPct: simOnTimePct,
      unitCost: simUnitCost,
      monthlyRevenue: simRevenue,
      monthlyCost: simCost,
      monthlyProfit: simProfit,
      grossMarginPct: simMarginPct,
    },
    deltas: {
      dailyOutputDiff: simDailyOutput - baseline.dailyOutput,
      dailyOutputPct: Number((((simDailyOutput - baseline.dailyOutput) / Math.max(1, baseline.dailyOutput)) * 100).toFixed(1)),
      defectRateDiff: Number((simDefectRatePct - baseline.defectRatePct).toFixed(2)),
      unitCostDiff: Number((simUnitCost - baseline.unitCost).toFixed(2)),
      monthlyProfitDiff: simProfit - baseline.monthlyProfit,
      onTimeOrderDiff: Number((simOnTimePct - baseline.onTimeOrderPct).toFixed(1)),
    },
  };
}

async function getBenchmarks(periodDays = 30) {
  const startDate = daysAgoStr(periodDays);

  const [deptProd, deptQC, deptSafety, lineProd, lineQC, lineMach, empRows, supRows] = await Promise.all([
    queryAll(
      `SELECT department,
              SUM(target_qty)::int as target_qty,
              SUM(actual_qty)::int as actual_qty,
              SUM(rejected_qty)::int as rejected_qty
       FROM production_plans
       WHERE date >= $1
       GROUP BY department`,
      [startDate]
    ),
    queryAll(
      `SELECT department, SUM(inspected_qty)::int as inspected, SUM(failed_qty)::int as failed
       FROM quality_inspections WHERE date >= $1 GROUP BY department`,
      [startDate]
    ),
    queryAll(`SELECT department, AVG(compliance_score)::float as avg_safety FROM safety_records GROUP BY department`),
    queryAll(
      `SELECT line_name, department,
              SUM(target_qty)::int as target_qty,
              SUM(actual_qty)::int as actual_qty,
              SUM(rejected_qty)::int as rejected_qty
       FROM production_plans
       WHERE date >= $1
       GROUP BY line_name, department`,
      [startDate]
    ),
    queryAll(
      `SELECT line_name, SUM(inspected_qty)::int as inspected, SUM(failed_qty)::int as failed
       FROM quality_inspections WHERE date >= $1 GROUP BY line_name`,
      [startDate]
    ),
    queryAll(`
      SELECT line_name, AVG(health_score)::float as avg_health,
             SUM(CASE WHEN status = 'Operational' THEN 1 ELSE 0 END)::int as op_count,
             COUNT(*)::int as total_count
      FROM machines GROUP BY line_name
    `),
    queryAll(`
      SELECT employee_id, employee_name, department, line_name,
             COUNT(*)::int as days_logged,
             SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END)::int as present_days,
             SUM(CASE WHEN status = 'Late' THEN 1 ELSE 0 END)::int as late_days,
             SUM(CASE WHEN status = 'Absent' THEN 1 ELSE 0 END)::int as absent_days,
             COALESCE(SUM(overtime_hours), 0)::float as total_ot
      FROM workforce_attendance
      GROUP BY employee_id, employee_name, department, line_name
    `),
    queryAll('SELECT * FROM suppliers'),
  ]);
  const qcDeptMap = Object.fromEntries(deptQC.map((d) => [d.department, d]));
  const safetyMap = Object.fromEntries(deptSafety.map((s) => [s.department, s.avg_safety]));

  const departments = deptProd
    .map((d) => {
      const efficiency = d.target_qty > 0 ? (d.actual_qty / d.target_qty) * 100 : 0;
      const qc = qcDeptMap[d.department];
      const defectRate =
        qc && qc.inspected > 0 ? (qc.failed / qc.inspected) * 100 : d.actual_qty > 0 ? (d.rejected_qty / d.actual_qty) * 100 : 0;
      const safetyScore = safetyMap[d.department] ?? 92;
      const compositeScore = Math.max(0, Math.min(100, efficiency * 0.55 + (100 - defectRate * 5) * 0.25 + safetyScore * 0.2));
      return {
        name: d.department,
        targetQty: d.target_qty,
        actualQty: d.actual_qty,
        efficiencyPct: Number(efficiency.toFixed(1)),
        defectRatePct: Number(defectRate.toFixed(2)),
        safetyScore: Number(safetyScore.toFixed(1)),
        compositeScore: Number(compositeScore.toFixed(1)),
      };
    })
    .sort((a, b) => b.compositeScore - a.compositeScore);

  const qcLineMap = Object.fromEntries(lineQC.map((l) => [l.line_name, l]));
  const machLineMap = Object.fromEntries(lineMach.map((m) => [m.line_name, m]));

  const lines = lineProd
    .map((l) => {
      const efficiency = l.target_qty > 0 ? (l.actual_qty / l.target_qty) * 100 : 0;
      const qc = qcLineMap[l.line_name];
      const defectRate =
        qc && qc.inspected > 0 ? (qc.failed / qc.inspected) * 100 : l.actual_qty > 0 ? (l.rejected_qty / l.actual_qty) * 100 : 0;
      const mc = machLineMap[l.line_name];
      const machineHealth = mc ? mc.avg_health : 90;
      const compositeScore = Math.max(0, Math.min(100, efficiency * 0.5 + (100 - defectRate * 5) * 0.3 + machineHealth * 0.2));
      return {
        lineName: l.line_name,
        department: l.department,
        targetQty: l.target_qty,
        actualQty: l.actual_qty,
        efficiencyPct: Number(efficiency.toFixed(1)),
        defectRatePct: Number(defectRate.toFixed(2)),
        machineHealth: Number(machineHealth.toFixed(1)),
        compositeScore: Number(compositeScore.toFixed(1)),
      };
    })
    .sort((a, b) => b.compositeScore - a.compositeScore);

  const employees = empRows
    .map((e) => {
      const attendancePct = e.days_logged > 0 ? ((e.present_days + e.late_days) / e.days_logged) * 100 : 100;
      const punctualityPct = e.days_logged > 0 ? (e.present_days / e.days_logged) * 100 : 100;
      const score = Math.max(0, Math.min(100, attendancePct * 0.6 + punctualityPct * 0.4 - (e.total_ot > 2 ? 3 : 0)));
      return {
        employeeId: e.employee_id,
        name: e.employee_name,
        department: e.department,
        lineName: e.line_name,
        attendancePct: Number(attendancePct.toFixed(1)),
        punctualityPct: Number(punctualityPct.toFixed(1)),
        overtimeHours: Number(e.total_ot.toFixed(1)),
        statusBadge: e.absent_days > 0 ? 'Absenteeism Risk' : e.late_days > 0 ? 'Late Check-in' : 'Benchmark',
        reliabilityScore: Number(score.toFixed(1)),
      };
    })
    .sort((a, b) => b.reliabilityScore - a.reliabilityScore);

  const suppliers = supRows
    .map((s) => {
      const onTimePct = s.total_deliveries > 0 ? (s.on_time_deliveries / s.total_deliveries) * 100 : 100;
      const compositeScore = onTimePct * 0.45 + s.quality_pass_rate * 0.4 + Math.max(0, 100 - s.lead_time_days * 4) * 0.15;
      return {
        id: s.id,
        name: s.name,
        specialty: s.material_specialty,
        leadTimeDays: s.lead_time_days,
        onTimePct: Number(onTimePct.toFixed(1)),
        qualityPassRate: Number(s.quality_pass_rate.toFixed(1)),
        rating: s.rating,
        status: s.status,
        compositeScore: Number(compositeScore.toFixed(1)),
      };
    })
    .sort((a, b) => b.compositeScore - a.compositeScore);

  const opportunities = [];
  if (lines.length >= 2) {
    const best = lines[0];
    const worst = lines[lines.length - 1];
    const gap = Number((best.efficiencyPct - worst.efficiencyPct).toFixed(1));
    if (gap > 10) {
      opportunities.push({
        area: 'Production Line Balancing',
        title: `Close ${gap}% efficiency gap between ${best.lineName} and ${worst.lineName}`,
        impact: `Up to +${Math.round((worst.targetQty * gap) / 100)} units output gain per period`,
        action: `Adopt ${best.lineName}'s workstation pitch & preventive check cadence on ${worst.lineName}; resolve machine/staff bottlenecks first.`,
      });
    }
  }
  if (suppliers.length >= 2) {
    const worstSup = suppliers[suppliers.length - 1];
    const bestSup = suppliers[0];
    if (worstSup.onTimePct < 85) {
      opportunities.push({
        area: 'Supplier Mix Optimization',
        title: `Reallocate trim/material share from ${worstSup.name} (${worstSup.onTimePct}% on-time)`,
        impact: `Reduces stockout-induced idle hours & incoming QC rejections by ~${(100 - worstSup.qualityPassRate).toFixed(1)}%`,
        action: `Qualify backup vendors matching ${bestSup.name}'s ${bestSup.onTimePct}% delivery SLA and shift 40% of PO volume.`,
      });
    }
  }
  const highDefectLine = [...lines].sort((a, b) => b.defectRatePct - a.defectRatePct)[0];
  if (highDefectLine && highDefectLine.defectRatePct > 4) {
    opportunities.push({
      area: 'Quality Rework Reduction',
      title: `Cut ${highDefectLine.lineName} defect rate (${highDefectLine.defectRatePct}%) to plant benchmark`,
      impact: `Saves ~$${Math.round(highDefectLine.actualQty * (highDefectLine.defectRatePct / 100) * 3.5)} in rework & scrap per period`,
      action: `Deploy inline stitch verification and predictive hook/needle replacement every 40 operating hours.`,
    });
  }

  return {
    periodDays,
    departments,
    lines,
    employees,
    suppliers,
    opportunities,
  };
}

module.exports = { getBaselineMetrics, runWhatIfSimulation, getBenchmarks };
