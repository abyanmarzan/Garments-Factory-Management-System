const { db } = require('./db');

function daysAgoStr(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function getBaselineMetrics(periodDays = 30) {
  const startDate = daysAgoStr(periodDays);

  const prod = db.prepare(`
    SELECT COALESCE(SUM(target_qty), 0) as total_target,
           COALESCE(SUM(actual_qty), 0) as total_actual,
           COALESCE(SUM(rejected_qty), 0) as total_rejected,
           COUNT(DISTINCT date) as active_days
    FROM production_plans
    WHERE date >= ?
  `).get(startDate);

  const qc = db.prepare(`
    SELECT COALESCE(SUM(inspected_qty), 0) as inspected,
           COALESCE(SUM(failed_qty), 0) as failed
    FROM quality_inspections
    WHERE date >= ?
  `).get(startDate);

  const machines = db.prepare(`
    SELECT COUNT(*) as total,
           SUM(CASE WHEN status = 'Operational' THEN 1 ELSE 0 END) as operational,
           AVG(health_score) as avg_health
    FROM machines
  `).get();

  const orders = db.prepare(`
    SELECT COUNT(*) as total_orders,
           SUM(CASE WHEN dispatch_status IN ('In Production', 'Ready to Dispatch', 'Dispatched') THEN 1 ELSE 0 END) as on_track_orders,
           AVG(unit_price) as avg_unit_price,
           SUM(ordered_qty - completed_qty) as remaining_units
    FROM customer_orders
  `).get();

  const expenses = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) as total_spend
    FROM expenses
  `).get();

  const att = db.prepare(`
    SELECT COUNT(*) as total_records,
           SUM(CASE WHEN status IN ('Present', 'Late') THEN 1 ELSE 0 END) as present_records,
           COALESCE(SUM(overtime_hours), 0) as total_ot
    FROM workforce_attendance
  `).get();

  const activeDays = Math.max(1, prod.active_days || 5);
  const dailyOutput = Math.round(prod.total_actual / activeDays);
  const targetAttainmentPct = prod.total_target > 0 ? (prod.total_actual / prod.total_target) * 100 : 88;
  const defectRatePct = qc.inspected > 0 ? (qc.failed / qc.inspected) * 100 : 3.8;
  const machineAvailabilityPct = machines.total > 0 ? (machines.operational / machines.total) * 100 : 85;
  const onTimeOrderPct = orders.total_orders > 0 ? (orders.on_track_orders / orders.total_orders) * 100 : 80;
  const attendanceRatePct = att.total_records > 0 ? (att.present_records / att.total_records) * 100 : 90;

  const monthlyOutput = dailyOutput * 26;
  const avgUnitPrice = orders.avg_unit_price || 11.5;
  const unitProductionCost = monthlyOutput > 0 ? Math.max(4.5, Math.min(11.0, (expenses.total_spend / Math.max(1, prod.total_actual)) * 0.45 + 4.8)) : 6.8;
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

function runWhatIfSimulation(assumptions = {}, periodDays = 30) {
  const baseline = getBaselineMetrics(periodDays);

  const staffingDeltaPct = Number(assumptions.staffingDeltaPct ?? 0); // e.g. -20 to +40
  const shiftMode = assumptions.shiftMode || 'single'; // 'single' | 'overtime_2h' | 'double_shift'
  const machineCapacityBoostPct = Number(assumptions.machineCapacityBoostPct ?? 0); // 0 to 30
  const defectReductionPct = Number(assumptions.defectReductionPct ?? 0); // 0 to 60 (% reduction of current defect rate)
  const materialCostDeltaPct = Number(assumptions.materialCostDeltaPct ?? 0); // -15 to +25

  // Shift multiplier & overtime cost factor
  let shiftOutputMult = 1.0;
  let laborOverheadMult = 1.0;
  let fatigueDefectPenalty = 0;

  if (shiftMode === 'overtime_2h') {
    shiftOutputMult = 1.22;
    laborOverheadMult = 1.14;
    fatigueDefectPenalty = 0.45; // fatigue adds slight defect pressure
  } else if (shiftMode === 'double_shift') {
    shiftOutputMult = 1.82;
    laborOverheadMult = 1.62;
    fatigueDefectPenalty = 0.15;
  }

  // Diminishing returns on staffing beyond +20% without machine boost
  const effectiveStaffMult = 1 + (staffingDeltaPct > 0 ? staffingDeltaPct * 0.0085 : staffingDeltaPct * 0.011);
  const machineMult = 1 + machineCapacityBoostPct * 0.009;

  const simDailyOutput = Math.max(100, Math.round(baseline.dailyOutput * effectiveStaffMult * shiftOutputMult * machineMult));
  const simMonthlyOutput = simDailyOutput * 26;

  // Defect rate simulation
  const basePlusFatigue = baseline.defectRatePct + fatigueDefectPenalty;
  const simDefectRatePct = Math.max(
    0.5,
    Number((basePlusFatigue * (1 - defectReductionPct / 100) * (1 - machineCapacityBoostPct * 0.004)).toFixed(2))
  );

  // Machine availability improves with capacity/maintenance boost
  const simMachineAvailPct = Math.min(99.5, Number((baseline.machineAvailabilityPct + machineCapacityBoostPct * 0.45).toFixed(1)));

  // Target attainment scales with output boost
  const outputRatio = simDailyOutput / Math.max(1, baseline.dailyOutput);
  const simAttainmentPct = Math.min(115, Number((baseline.targetAttainmentPct * outputRatio).toFixed(1)));

  // On-time delivery improves when output & machine availability improve
  const simOnTimePct = Math.min(
    99.5,
    Math.max(40, Number((baseline.onTimeOrderPct + (outputRatio - 1) * 38 + (simMachineAvailPct - baseline.machineAvailabilityPct) * 0.6).toFixed(1)))
  );

  // Cost modeling (Material ~55%, Labor ~30%, Overhead ~15%)
  const materialComponent = baseline.unitCost * 0.55 * (1 + materialCostDeltaPct / 100);
  const laborComponent = baseline.unitCost * 0.30 * ((1 + staffingDeltaPct / 100) * laborOverheadMult) / Math.max(0.6, outputRatio);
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

function getBenchmarks(periodDays = 30) {
  const startDate = daysAgoStr(periodDays);

  // 1. Department Benchmarking
  const deptProd = db.prepare(`
    SELECT department,
           SUM(target_qty) as target_qty,
           SUM(actual_qty) as actual_qty,
           SUM(rejected_qty) as rejected_qty
    FROM production_plans
    WHERE date >= ?
    GROUP BY department
  `).all(startDate);

  const deptQC = db.prepare(`
    SELECT department, SUM(inspected_qty) as inspected, SUM(failed_qty) as failed
    FROM quality_inspections WHERE date >= ? GROUP BY department
  `).all(startDate);
  const qcDeptMap = Object.fromEntries(deptQC.map((d) => [d.department, d]));

  const deptSafety = db.prepare(`
    SELECT department, AVG(compliance_score) as avg_safety
    FROM safety_records GROUP BY department
  `).all();
  const safetyMap = Object.fromEntries(deptSafety.map((s) => [s.department, s.avg_safety]));

  const departments = deptProd.map((d) => {
    const efficiency = d.target_qty > 0 ? (d.actual_qty / d.target_qty) * 100 : 0;
    const qc = qcDeptMap[d.department];
    const defectRate = qc && qc.inspected > 0 ? (qc.failed / qc.inspected) * 100 : (d.actual_qty > 0 ? (d.rejected_qty / d.actual_qty) * 100 : 0);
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
  }).sort((a, b) => b.compositeScore - a.compositeScore);

  // 2. Production Line Benchmarking
  const lineProd = db.prepare(`
    SELECT line_name, department,
           SUM(target_qty) as target_qty,
           SUM(actual_qty) as actual_qty,
           SUM(rejected_qty) as rejected_qty
    FROM production_plans
    WHERE date >= ?
    GROUP BY line_name, department
  `).all(startDate);

  const lineQC = db.prepare(`
    SELECT line_name, SUM(inspected_qty) as inspected, SUM(failed_qty) as failed
    FROM quality_inspections WHERE date >= ? GROUP BY line_name
  `).all(startDate);
  const qcLineMap = Object.fromEntries(lineQC.map((l) => [l.line_name, l]));

  const lineMach = db.prepare(`
    SELECT line_name, AVG(health_score) as avg_health,
           SUM(CASE WHEN status = 'Operational' THEN 1 ELSE 0 END) as op_count,
           COUNT(*) as total_count
    FROM machines GROUP BY line_name
  `).all();
  const machLineMap = Object.fromEntries(lineMach.map((m) => [m.line_name, m]));

  const lines = lineProd.map((l) => {
    const efficiency = l.target_qty > 0 ? (l.actual_qty / l.target_qty) * 100 : 0;
    const qc = qcLineMap[l.line_name];
    const defectRate = qc && qc.inspected > 0 ? (qc.failed / qc.inspected) * 100 : (l.actual_qty > 0 ? (l.rejected_qty / l.actual_qty) * 100 : 0);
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
  }).sort((a, b) => b.compositeScore - a.compositeScore);

  // 3. Employee Benchmarking (top & bottom performers based on attendance, punctuality, overtime balance)
  const empRows = db.prepare(`
    SELECT employee_id, employee_name, department, line_name,
           COUNT(*) as days_logged,
           SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) as present_days,
           SUM(CASE WHEN status = 'Late' THEN 1 ELSE 0 END) as late_days,
           SUM(CASE WHEN status = 'Absent' THEN 1 ELSE 0 END) as absent_days,
           SUM(overtime_hours) as total_ot
    FROM workforce_attendance
    GROUP BY employee_id, employee_name, department, line_name
  `).all();

  const employees = empRows.map((e) => {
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
  }).sort((a, b) => b.reliabilityScore - a.reliabilityScore);

  // 4. Supplier Benchmarking
  const supRows = db.prepare('SELECT * FROM suppliers').all();
  const suppliers = supRows.map((s) => {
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
  }).sort((a, b) => b.compositeScore - a.compositeScore);

  // 5. Auto-generated Improvement Opportunities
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
