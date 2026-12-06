const { query, queryAll } = require('./db');

function getDaysAgoStr(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function getTodayStr() {
  return new Date().toISOString().slice(0, 10);
}

async function getThresholdMap() {
  const rows = await queryAll('SELECT key, value FROM thresholds');
  const map = {};
  for (const r of rows) map[r.key] = Number(r.value);
  return {
    min_productivity_pct: map.min_productivity_pct ?? 85,
    max_defect_rate_pct: map.max_defect_rate_pct ?? 4.5,
    max_absenteeism_pct: map.max_absenteeism_pct ?? 10,
    order_delay_risk_days: map.order_delay_risk_days ?? 3,
    budget_overrun_warn_pct: map.budget_overrun_warn_pct ?? 95,
    min_supplier_ontime_pct: map.min_supplier_ontime_pct ?? 85,
    min_safety_compliance_pct: map.min_safety_compliance_pct ?? 85,
  };
}

async function detectFactoryProblems(analysisDays = 14) {
  const startDate = getDaysAgoStr(analysisDays);
  const today = getTodayStr();
  const currentMonth = today.slice(0, 7);

  // Fetch thresholds, lookup maps, and all operational datasets in parallel
  const [
    thresholdRows,
    userRows,
    existingRows,
    prodByLine,
    lowMaterials,
    qcByLine,
    recurringDefects,
    staffing,
    badMachines,
    orders,
    budgetSummary,
    suppliers,
    delayedPOs,
    safetyIssues,
  ] = await Promise.all([
    queryAll('SELECT key, value FROM thresholds'),
    queryAll('SELECT id, role FROM users ORDER BY id ASC'),
    queryAll("SELECT id, rule_key, status, title, description, severity, metric_value, threshold_value, priority_score FROM problems WHERE rule_key != '' ORDER BY id DESC"),
    queryAll(
      `SELECT line_name, department,
              SUM(target_qty)::int as total_target,
              SUM(actual_qty)::int as total_actual,
              SUM(rejected_qty)::int as total_rejected
       FROM production_plans
       WHERE date >= $1
       GROUP BY line_name, department`,
      [startDate]
    ),
    queryAll(`
      SELECT m.*, s.name as supplier_name
      FROM materials m
      LEFT JOIN suppliers s ON m.supplier_id = s.id
      WHERE m.current_stock <= m.min_stock_level
    `),
    queryAll(
      `SELECT line_name, department,
              SUM(inspected_qty)::int as total_inspected,
              SUM(failed_qty)::int as total_failed
       FROM quality_inspections
       WHERE date >= $1
       GROUP BY line_name, department`,
      [startDate]
    ),
    queryAll(
      `SELECT defect_type, line_name, COUNT(*)::int as occurrences, SUM(failed_qty)::int as total_failed
       FROM quality_inspections
       WHERE date >= $1
       GROUP BY defect_type, line_name
       HAVING COUNT(*) >= 2 AND SUM(failed_qty) >= 20`,
      [startDate]
    ),
    queryAll(
      `SELECT n.department, n.line_name, n.required_headcount,
              SUM(CASE WHEN a.status IN ('Present', 'Late') THEN 1 ELSE 0 END)::int as active_count,
              SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END)::int as absent_count,
              SUM(CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END)::int as late_count,
              COALESCE(SUM(a.overtime_hours), 0)::float as total_ot
       FROM department_staffing_needs n
       LEFT JOIN workforce_attendance a ON a.line_name = n.line_name AND a.date = $1
       GROUP BY n.department, n.line_name, n.required_headcount`,
      [today]
    ),
    queryAll(`SELECT * FROM machines WHERE status = 'Breakdown' OR next_maintenance_date < $1`, [today]),
    queryAll(`SELECT * FROM customer_orders WHERE dispatch_status != 'Dispatched'`),
    queryAll(
      `SELECT b.department, b.category, b.allocated_amount::float as allocated_amount,
              COALESCE(SUM(e.amount), 0)::float as spent_amount
       FROM budgets b
       LEFT JOIN expenses e ON e.department = b.department AND e.category = b.category
       WHERE b.period_month = $1
       GROUP BY b.id, b.department, b.category, b.allocated_amount`,
      [currentMonth]
    ),
    queryAll(`SELECT * FROM suppliers WHERE total_deliveries > 0`),
    queryAll(`
      SELECT po.*, s.name as supplier_name, m.name as material_name
      FROM purchase_orders po
      JOIN suppliers s ON po.supplier_id = s.id
      JOIN materials m ON po.material_id = m.id
      WHERE po.delivery_status = 'Delayed' OR po.quality_status = 'Failed'
    `),
    queryAll(`SELECT * FROM safety_records`),
  ]);

  const tMap = {};
  for (const r of thresholdRows) tMap[r.key] = Number(r.value);
  const thresholds = {
    min_productivity_pct: tMap.min_productivity_pct ?? 85,
    max_defect_rate_pct: tMap.max_defect_rate_pct ?? 4.5,
    max_absenteeism_pct: tMap.max_absenteeism_pct ?? 10,
    order_delay_risk_days: tMap.order_delay_risk_days ?? 3,
    budget_overrun_warn_pct: tMap.budget_overrun_warn_pct ?? 95,
    min_supplier_ontime_pct: tMap.min_supplier_ontime_pct ?? 85,
    min_safety_compliance_pct: tMap.min_safety_compliance_pct ?? 85,
  };

  const userIdByRole = {};
  for (const u of userRows) {
    if (!userIdByRole[u.role]) userIdByRole[u.role] = u.id;
  }

  const existingByRule = {};
  for (const p of existingRows) {
    if (!existingByRule[p.rule_key]) existingByRule[p.rule_key] = p;
  }

  const detected = [];

  // 1. PRODUCTION
  for (const row of prodByLine) {
    if (row.total_target <= 0) continue;
    const attainment = (row.total_actual / row.total_target) * 100;
    if (attainment < thresholds.min_productivity_pct) {
      const gap = Math.round(row.total_target - row.total_actual);
      const severity = attainment < 75 ? 'Critical' : 'High';
      const priority = Math.min(99, Math.round(70 + (thresholds.min_productivity_pct - attainment) * 1.4));
      detected.push({
        rule_key: `PROD_LOW_${row.line_name}`,
        source_module: 'Production & Inventory',
        category: 'Low Productivity',
        title: `Low Output Efficiency on ${row.line_name} (${attainment.toFixed(1)}%)`,
        description: `${row.line_name} (${row.department}) achieved ${row.total_actual} of ${row.total_target} planned units over the last ${analysisDays} days (${gap} units behind target).`,
        severity,
        metric_value: `${attainment.toFixed(1)}%`,
        threshold_value: `${thresholds.min_productivity_pct}%`,
        default_role: 'Production Supervisor',
        recommendation: `Rebalance bottleneck workstations on ${row.line_name}, temporarily shift 2-3 float operators from high-efficiency lines (e.g., Line B), and clear blocking machine/material constraints.`,
        recommendation_reason: `Output attainment (${attainment.toFixed(1)}%) is ${(thresholds.min_productivity_pct - attainment).toFixed(1)}% below the ${thresholds.min_productivity_pct}% threshold, creating a ${gap}-unit shortfall that threatens active delivery schedules.`,
        priority_score: priority,
      });
    }
  }

  // 2. INVENTORY
  for (const mat of lowMaterials) {
    const ratio = mat.min_stock_level > 0 ? (mat.current_stock / mat.min_stock_level) * 100 : 0;
    const severity = ratio <= 60 ? 'Critical' : 'High';
    const priority = Math.min(98, Math.round(68 + (100 - ratio) * 0.5));
    detected.push({
      rule_key: `INV_LOW_${mat.sku}`,
      source_module: 'Production & Inventory',
      category: 'Material Shortage',
      title: `Low Stock Alert: ${mat.name} (${mat.sku})`,
      description: `Current stock is ${mat.current_stock} ${mat.unit}, below the minimum reorder level of ${mat.min_stock_level} ${mat.unit}.`,
      severity,
      metric_value: `${mat.current_stock} ${mat.unit}`,
      threshold_value: `${mat.min_stock_level} ${mat.unit}`,
      default_role: 'Inventory Manager',
      recommendation: `Issue urgent replenishment PO for ${mat.reorder_qty} ${mat.unit} (est. $${(mat.reorder_qty * mat.unit_cost).toFixed(0)}) and expedite open deliveries from ${mat.supplier_name || 'approved supplier'}.`,
      recommendation_reason: `Inventory buffer has dropped to ${ratio.toFixed(0)}% of minimum safety stock (${mat.current_stock} vs ${mat.min_stock_level} ${mat.unit}), risking imminent sewing/cutting stoppages.`,
      priority_score: priority,
    });
  }

  // 3. QUALITY CONTROL
  for (const row of qcByLine) {
    if (row.total_inspected <= 0) continue;
    const defectRate = (row.total_failed / row.total_inspected) * 100;
    if (defectRate > thresholds.max_defect_rate_pct) {
      const severity = defectRate > thresholds.max_defect_rate_pct * 1.7 ? 'Critical' : 'High';
      const priority = Math.min(97, Math.round(65 + (defectRate - thresholds.max_defect_rate_pct) * 5));
      detected.push({
        rule_key: `QC_RATE_${row.line_name}`,
        source_module: 'Quality Control & Workforce',
        category: 'Quality Defect Spike',
        title: `Elevated Defect Rate on ${row.line_name} (${defectRate.toFixed(1)}%)`,
        description: `${row.total_failed} of ${row.total_inspected} inspected garments failed QC on ${row.line_name} during the last ${analysisDays} days.`,
        severity,
        metric_value: `${defectRate.toFixed(1)}%`,
        threshold_value: `${thresholds.max_defect_rate_pct}%`,
        default_role: 'Quality Manager',
        recommendation: `Conduct inline 100% roving inspection at mid-line checkpoints on ${row.line_name}, recalibrate stitch tension/needle timing, and hold operator refresher briefing.`,
        recommendation_reason: `Line defect rate (${defectRate.toFixed(1)}%) exceeds the ${thresholds.max_defect_rate_pct}% AQL ceiling by ${(defectRate - thresholds.max_defect_rate_pct).toFixed(1)}%, increasing rework cost and rejection loss.`,
        priority_score: priority,
      });
    }
  }

  for (const rec of recurringDefects) {
    detected.push({
      rule_key: `QC_REC_${rec.line_name}_${rec.defect_type.replace(/\s+/g, '_')}`,
      source_module: 'Quality Control & Workforce',
      category: 'Recurring Defect',
      title: `Recurring "${rec.defect_type}" Defects on ${rec.line_name}`,
      description: `"${rec.defect_type}" appeared in ${rec.occurrences} consecutive inspections on ${rec.line_name}, causing ${rec.total_failed} failed garments.`,
      severity: rec.occurrences >= 3 ? 'Critical' : 'High',
      metric_value: `${rec.occurrences}x (${rec.total_failed} pcs)`,
      threshold_value: '< 2 occurrences',
      default_role: 'Quality Manager',
      recommendation: `Perform root-cause machine & thread audit for "${rec.defect_type}" on ${rec.line_name}; replace worn needles/hooks and inspect incoming thread batch.`,
      recommendation_reason: `Repeated occurrence (${rec.occurrences} separate inspection batches totaling ${rec.total_failed} defective pieces) points to a systemic machine calibration or material issue rather than isolated operator error.`,
      priority_score: Math.min(95, 72 + rec.occurrences * 6),
    });
  }

  // 4. WORKFORCE
  for (const st of staffing) {
    const active = st.active_count || 0;
    const absent = st.absent_count || 0;
    const shortage = st.required_headcount - active;
    const absencePct = st.required_headcount > 0 ? (absent / st.required_headcount) * 100 : 0;

    if (shortage > 0 || absencePct > thresholds.max_absenteeism_pct) {
      const severity = shortage >= 3 || absencePct >= 25 ? 'Critical' : 'High';
      detected.push({
        rule_key: `HR_SHORTAGE_${st.line_name}`,
        source_module: 'Quality Control & Workforce',
        category: 'Workforce Shortage',
        title: `Staff Shortage & Absenteeism on ${st.line_name} (-${shortage} operators)`,
        description: `${st.line_name} has ${active} active operators vs ${st.required_headcount} required (${absent} absent, ${st.late_count || 0} late; ${st.total_ot || 0}h overtime logged).`,
        severity,
        metric_value: `${active}/${st.required_headcount} (${absencePct.toFixed(0)}% absent)`,
        threshold_value: `<= ${thresholds.max_absenteeism_pct}% absent`,
        default_role: 'HR Manager',
        recommendation: `Deploy ${shortage} multi-skilled reserve operators to ${st.line_name} immediately, cap individual overtime above 2h/day to prevent fatigue defects, and follow up on unplanned absences.`,
        recommendation_reason: `A ${shortage}-operator deficit (${absencePct.toFixed(0)}% absenteeism) directly throttles line balancing and forces excessive overtime (${st.total_ot || 0}h) on remaining staff.`,
        priority_score: Math.min(94, 65 + shortage * 8),
      });
    }
  }

  // 5. MACHINE MAINTENANCE
  for (const mc of badMachines) {
    const isBreakdown = mc.status === 'Breakdown';
    detected.push({
      rule_key: `MACH_${mc.machine_code}`,
      source_module: 'Machine Maintenance & Order Delivery',
      category: isBreakdown ? 'Machine Breakdown' : 'Overdue Maintenance',
      title: isBreakdown
        ? `Machine Breakdown: ${mc.machine_code} (${mc.name})`
        : `Overdue Maintenance: ${mc.machine_code} (${mc.name})`,
      description: isBreakdown
        ? `${mc.name} on ${mc.line_name} is in BREAKDOWN state (Health: ${mc.health_score}/100). Fault: ${mc.fault_notes}`
        : `${mc.name} on ${mc.line_name} passed scheduled maintenance date (${mc.next_maintenance_date}). Current status: ${mc.status}.`,
      severity: isBreakdown ? 'Critical' : 'High',
      metric_value: isBreakdown ? `Breakdown (${mc.health_score}% health)` : `Due ${mc.next_maintenance_date}`,
      threshold_value: 'Operational / On Schedule',
      default_role: 'Maintenance Manager',
      recommendation: isBreakdown
        ? `Prioritize emergency repair on ${mc.machine_code} and move backup machine into ${mc.line_name} to restore full stitch capacity.`
        : `Complete pending calibration/preventive service on ${mc.machine_code} during next shift changeover to avoid catastrophic breakdown.`,
      recommendation_reason: isBreakdown
        ? `Active breakdown on ${mc.line_name} halts critical operations and correlates directly with stitch defects and order slippage.`
        : `Operating past maintenance due date (${mc.next_maintenance_date}) degrades health score (${mc.health_score}%) and causes recurring quality defects.`,
      priority_score: isBreakdown ? 96 : 78,
    });
  }

  // 6. ORDER DELIVERY
  for (const ord of orders) {
    const daysLeft = Math.ceil((new Date(ord.deadline_date) - new Date(today)) / 86400000);
    const completionPct = ord.ordered_qty > 0 ? (ord.completed_qty / ord.ordered_qty) * 100 : 0;
    const isDelayed =
      ord.dispatch_status === 'Delayed' ||
      daysLeft < 0 ||
      (daysLeft <= thresholds.order_delay_risk_days && completionPct < 90);

    if (isDelayed) {
      const remaining = ord.ordered_qty - ord.completed_qty;
      const severity = daysLeft <= 2 ? 'Critical' : 'High';
      detected.push({
        rule_key: `ORD_RISK_${ord.order_code}`,
        source_module: 'Machine Maintenance & Order Delivery',
        category: 'Order Delivery Risk',
        title: `Delivery Delay Risk: ${ord.order_code} (${ord.customer_name})`,
        description: `Order ${ord.order_code} (${ord.style_name}) is ${completionPct.toFixed(1)}% complete (${remaining} pcs remaining) with deadline ${ord.deadline_date} (${daysLeft} days left).`,
        severity,
        metric_value: `${completionPct.toFixed(1)}% (${daysLeft}d left)`,
        threshold_value: `>= 90% within ${thresholds.order_delay_risk_days}d`,
        default_role: 'Order Officer',
        recommendation: `Authorize parallel line sharing (offload 25% of ${remaining} remaining units to Line B after current batch) or add a 2-hour overtime shift on ${ord.line_name}, and proactively notify ${ord.customer_name}.`,
        recommendation_reason: `With ${remaining} units remaining and only ${daysLeft} day(s) until shipment deadline, current ${ord.line_name} throughput cannot meet the commitment without capacity reallocation.`,
        priority_score: Math.min(99, 82 + Math.max(0, 5 - daysLeft) * 4),
      });
    }
  }

  // 7. COST MANAGEMENT
  for (const bg of budgetSummary) {
    if (bg.allocated_amount <= 0) continue;
    const utilPct = (bg.spent_amount / bg.allocated_amount) * 100;
    if (utilPct >= thresholds.budget_overrun_warn_pct) {
      const variance = bg.spent_amount - bg.allocated_amount;
      const isOver = variance > 0;
      detected.push({
        rule_key: `COST_BUDGET_${bg.department}_${bg.category.replace(/\s+/g, '_')}`,
        source_module: 'Cost, Supplier & Safety',
        category: 'Budget Overrun',
        title: `${isOver ? 'Budget Overrun' : 'Budget Warning'}: ${bg.department} - ${bg.category}`,
        description: `Actual spending reached $${bg.spent_amount.toLocaleString()} against $${bg.allocated_amount.toLocaleString()} monthly budget (${utilPct.toFixed(1)}%).`,
        severity: isOver ? 'High' : 'Medium',
        metric_value: `$${bg.spent_amount.toLocaleString()} (${utilPct.toFixed(1)}%)`,
        threshold_value: `${thresholds.budget_overrun_warn_pct}% ($${bg.allocated_amount.toLocaleString()})`,
        default_role: 'Finance Manager',
        recommendation: `Freeze discretionary overtime/emergency spend in ${bg.department} (${bg.category}), investigate root drivers (unplanned absenteeism or breakdown spares), and reallocate contingency funds.`,
        recommendation_reason: `Spending is at ${utilPct.toFixed(1)}% of allocation (${isOver ? `$${variance.toLocaleString()} over budget` : 'nearing cap'}), directly eroding per-unit garment gross margin.`,
        priority_score: isOver ? 84 : 68,
      });
    }
  }

  // 8. SUPPLIER PERFORMANCE
  for (const sup of suppliers) {
    const onTimePct = (sup.on_time_deliveries / sup.total_deliveries) * 100;
    if (onTimePct < thresholds.min_supplier_ontime_pct) {
      detected.push({
        rule_key: `SUP_PERF_${sup.id}`,
        source_module: 'Cost, Supplier & Safety',
        category: 'Supplier Reliability Risk',
        title: `Underperforming Supplier: ${sup.name} (${onTimePct.toFixed(1)}% On-Time)`,
        description: `${sup.name} (${sup.material_specialty}) has ${onTimePct.toFixed(1)}% on-time delivery and ${sup.quality_pass_rate}% incoming QC pass rate.`,
        severity: onTimePct < 75 ? 'High' : 'Medium',
        metric_value: `${onTimePct.toFixed(1)}% on-time / ${sup.quality_pass_rate}% QC`,
        threshold_value: `>= ${thresholds.min_supplier_ontime_pct}% on-time`,
        default_role: 'Procurement Manager',
        recommendation: `Split upcoming ${sup.material_specialty} orders across a secondary qualified vendor and enforce SLA penalty clauses on delayed POs.`,
        recommendation_reason: `Delivery reliability (${onTimePct.toFixed(1)}%) is below the ${thresholds.min_supplier_ontime_pct}% threshold and directly contributes to material stockouts on the sewing floor.`,
        priority_score: 79,
      });
    }
  }

  for (const po of delayedPOs) {
    const isQualityFail = po.quality_status === 'Failed';
    detected.push({
      rule_key: `PO_ISSUE_${po.po_number}`,
      source_module: 'Cost, Supplier & Safety',
      category: isQualityFail ? 'Incoming Material QC Fail' : 'Delayed Purchase Order',
      title: `${isQualityFail ? 'Material QC Failure' : 'Delayed PO'}: ${po.po_number} (${po.material_name})`,
      description: `PO ${po.po_number} from ${po.supplier_name}: delivery=${po.delivery_status}, quality=${po.quality_status}. ${po.notes}`,
      severity: 'High',
      metric_value: `${po.delivery_status} / QC ${po.quality_status}`,
      threshold_value: 'On-Time & Passed',
      default_role: 'Procurement Manager',
      recommendation: isQualityFail
        ? `Quarantine defective batch from ${po.po_number}, demand immediate replacement shipment from ${po.supplier_name}, and issue debit note.`
        : `Escalate with ${po.supplier_name} for immediate courier/air dispatch of ${po.material_name} to protect downstream cutting/packing.`,
      recommendation_reason: `Unresolved PO disruption on ${po.material_name} directly threatens material availability and order dispatch dates.`,
      priority_score: 83,
    });
  }

  // 9. SAFETY & COMPLIANCE
  for (const sf of safetyIssues) {
    if (sf.status === 'Action Required' || sf.compliance_score < thresholds.min_safety_compliance_pct) {
      detected.push({
        rule_key: `SAFETY_${sf.id}`,
        source_module: 'Cost, Supplier & Safety',
        category: 'Safety & Compliance Risk',
        title: `Safety Risk: ${sf.title} (${sf.area})`,
        description: `${sf.record_type} in ${sf.area} (${sf.department}) scored ${sf.compliance_score}% compliance. Status: ${sf.status}. ${sf.notes}`,
        severity: sf.severity,
        metric_value: `${sf.compliance_score}% (${sf.status})`,
        threshold_value: `>= ${thresholds.min_safety_compliance_pct}% & Compliant`,
        default_role: 'Safety Officer',
        recommendation: `Execute immediate corrective remediation in ${sf.area}, fit missing guards/seals, and log verification re-inspection within 24 hours.`,
        recommendation_reason: `Unresolved safety hazards (${sf.compliance_score}% score) create worker injury risk and buyer compliance audit failure exposure.`,
        priority_score: sf.severity === 'Critical' ? 97 : 86,
      });
    }
  }

  // Batch all updates and inserts in parallel
  const writeOps = [];
  let newlyCreated = 0;
  let updatedCount = 0;

  for (const item of detected) {
    const existing = existingByRule[item.rule_key];
    const assignedId = userIdByRole[item.default_role] ?? null;

    if (existing && existing.status !== 'Resolved') {
      const changed =
        existing.title !== item.title ||
        existing.description !== item.description ||
        existing.severity !== item.severity ||
        existing.metric_value !== item.metric_value ||
        existing.threshold_value !== item.threshold_value ||
        existing.priority_score !== item.priority_score;
      if (changed) {
        updatedCount++;
        writeOps.push(
          query(
            `UPDATE problems
             SET title = $1, description = $2, severity = $3, metric_value = $4, threshold_value = $5,
                 recommendation = $6, recommendation_reason = $7, priority_score = $8,
                 updated_at = to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')
             WHERE id = $9`,
            [
              item.title,
              item.description,
              item.severity,
              item.metric_value,
              item.threshold_value,
              item.recommendation,
              item.recommendation_reason,
              item.priority_score,
              existing.id,
            ]
          )
        );
      }
    } else if (!existing) {
      newlyCreated++;
      writeOps.push(
        (async () => {
          const inserted = await query(
            `INSERT INTO problems (
               rule_key, source_module, category, title, description, severity,
               detected_type, metric_value, threshold_value, assigned_to_user_id,
               status, recommendation, recommendation_reason, priority_score
             ) VALUES ($1, $2, $3, $4, $5, $6, 'Automated', $7, $8, $9, 'Open', $10, $11, $12)
             RETURNING id`,
            [
              item.rule_key,
              item.source_module,
              item.category,
              item.title,
              item.description,
              item.severity,
              item.metric_value,
              item.threshold_value,
              assignedId,
              item.recommendation,
              item.recommendation_reason,
              item.priority_score,
            ]
          );
          const newId = inserted.rows[0].id;
          await Promise.all([
            query(
              'INSERT INTO problem_audit_logs (problem_id, actor_name, action, details) VALUES ($1, $2, $3, $4)',
              [
                newId,
                'Automated Detection Engine',
                'Problem Detected',
                `Auto-classified [${item.severity}] under ${item.source_module} and assigned to ${item.default_role}.`,
              ]
            ),
            query(
              'INSERT INTO notifications (title, message, severity, module, target_role) VALUES ($1, $2, $3, $4, $5)',
              [item.title, item.recommendation, item.severity, item.source_module, item.default_role]
            ),
          ]);
        })()
      );
    }
  }

  await Promise.all(writeOps);

  return {
    scannedAt: new Date().toISOString(),
    analysisDays,
    totalDetectedRules: detected.length,
    newlyCreated,
    updatedCount,
  };
}

module.exports = { detectFactoryProblems, getThresholdMap };
