const express = require('express');
const cors = require('cors');
const path = require('node:path');
const fs = require('node:fs');
const { query, queryAll, queryOne, initSchema } = require('./db');
const { seedDatabase } = require('./seed');
const { detectFactoryProblems } = require('./engine');
const { runWhatIfSimulation, getBenchmarks } = require('./simulator');

let initPromise = null;
async function ensureInitialized() {
  if (!initPromise) {
    initPromise = (async () => {
      try {
        const existing = await queryOne('SELECT COUNT(*)::int as c FROM problems');
        if (existing && existing.c > 0) return;
      } catch {
        // Table doesn't exist yet; fall through to initSchema
      }
      await initSchema();
      await seedDatabase();
      const row = await queryOne('SELECT COUNT(*)::int as c FROM problems');
      if (!row || row.c === 0) {
        await detectFactoryProblems(14);
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());
app.use(
  asyncHandler(async (req, res, next) => {
    await ensureInitialized();
    next();
  })
);

// Health check
app.get(
  '/api/health',
  asyncHandler(async (req, res) => {
    await query('SELECT 1');
    res.json({ ok: true, database: 'postgresql', timestamp: new Date().toISOString() });
  })
);

// Stakeholders / Users
app.get(
  '/api/users',
  asyncHandler(async (req, res) => {
    const users = await queryAll('SELECT * FROM users ORDER BY id ASC');
    res.json(users);
  })
);

// Unified Executive Dashboard Overview
app.get(
  '/api/dashboard',
  asyncHandler(async (req, res) => {
    const today = new Date().toISOString().slice(0, 10);
    const currentMonth = today.slice(0, 7);

    const [
      prodStats,
      lowStockRow,
      qcStats,
      attStats,
      machineStats,
      orderStats,
      budgetRow,
      expenseRow,
      safetyRow,
      openProblems,
      lineRows,
      unreadRow,
    ] = await Promise.all([
      queryOne(`
        SELECT COALESCE(SUM(target_qty), 0)::int as target_qty,
               COALESCE(SUM(actual_qty), 0)::int as actual_qty,
               COALESCE(SUM(rejected_qty), 0)::int as rejected_qty
        FROM production_plans
      `),
      queryOne(`SELECT COUNT(*)::int as count FROM materials WHERE current_stock <= min_stock_level`),
      queryOne(`
        SELECT COALESCE(SUM(inspected_qty), 0)::int as inspected,
               COALESCE(SUM(passed_qty), 0)::int as passed,
               COALESCE(SUM(failed_qty), 0)::int as failed
        FROM quality_inspections
      `),
      queryOne(
        `SELECT COUNT(*)::int as total,
                SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END)::int as present,
                SUM(CASE WHEN status = 'Late' THEN 1 ELSE 0 END)::int as late,
                SUM(CASE WHEN status = 'Absent' THEN 1 ELSE 0 END)::int as absent,
                COALESCE(SUM(overtime_hours), 0)::float as overtime
         FROM workforce_attendance
         WHERE date = $1`,
        [today]
      ),
      queryOne(`
        SELECT COUNT(*)::int as total,
               SUM(CASE WHEN status = 'Operational' THEN 1 ELSE 0 END)::int as operational,
               SUM(CASE WHEN status = 'Maintenance' THEN 1 ELSE 0 END)::int as maintenance,
               SUM(CASE WHEN status = 'Breakdown' THEN 1 ELSE 0 END)::int as breakdown
        FROM machines
      `),
      queryOne(`
        SELECT COUNT(*)::int as total,
               SUM(CASE WHEN dispatch_status = 'Delayed' THEN 1 ELSE 0 END)::int as delayed,
               SUM(CASE WHEN dispatch_status = 'Dispatched' THEN 1 ELSE 0 END)::int as dispatched,
               COALESCE(SUM(ordered_qty), 0)::int as ordered_qty,
               COALESCE(SUM(completed_qty), 0)::int as completed_qty
        FROM customer_orders
      `),
      queryOne(`SELECT COALESCE(SUM(allocated_amount), 0)::float as total FROM budgets WHERE period_month = $1`, [currentMonth]),
      queryOne(`SELECT COALESCE(SUM(amount), 0)::float as total FROM expenses`),
      queryOne(`SELECT COUNT(*)::int as count FROM safety_records WHERE status = 'Action Required'`),
      queryAll(`
        SELECT p.*, u.name as assigned_name, u.role as assigned_role
        FROM problems p
        LEFT JOIN users u ON p.assigned_to_user_id = u.id
        WHERE p.status != 'Resolved'
        ORDER BY p.priority_score DESC
      `),
      queryAll(`
        SELECT line_name, department,
               SUM(target_qty)::int as target_qty,
               SUM(actual_qty)::int as actual_qty,
               SUM(rejected_qty)::int as rejected_qty
        FROM production_plans
        GROUP BY line_name, department
      `),
      queryOne(`SELECT COUNT(*)::int as count FROM notifications WHERE is_read = 0`),
    ]);

    const lineEfficiency = lineRows.map((l) => ({
      ...l,
      efficiencyPct: l.target_qty > 0 ? Number(((l.actual_qty / l.target_qty) * 100).toFixed(1)) : 0,
    }));

    const budgetTotal = budgetRow.total;
    const expenseTotal = expenseRow.total;

    res.json({
      production: {
        targetQty: prodStats.target_qty,
        actualQty: prodStats.actual_qty,
        rejectedQty: prodStats.rejected_qty,
        attainmentPct: prodStats.target_qty > 0 ? Number(((prodStats.actual_qty / prodStats.target_qty) * 100).toFixed(1)) : 0,
        lowStockCount: lowStockRow.count,
        lineEfficiency,
      },
      qualityWorkforce: {
        inspected: qcStats.inspected,
        passed: qcStats.passed,
        failed: qcStats.failed,
        defectRatePct: qcStats.inspected > 0 ? Number(((qcStats.failed / qcStats.inspected) * 100).toFixed(2)) : 0,
        attendance: attStats,
      },
      maintenanceOrders: {
        machines: machineStats,
        orders: orderStats,
      },
      costSafety: {
        budgetTotal,
        expenseTotal,
        budgetVariance: expenseTotal - budgetTotal,
        budgetUtilizationPct: budgetTotal > 0 ? Number(((expenseTotal / budgetTotal) * 100).toFixed(1)) : 0,
        safetyActionRequired: safetyRow.count,
      },
      problems: {
        openCount: openProblems.length,
        criticalCount: openProblems.filter((p) => p.severity === 'Critical').length,
        topProblems: openProblems.slice(0, 5),
      },
      unreadNotifications: unreadRow.count,
    });
  })
);

// ==========================================
// MODULE 1: Production & Inventory Management
// ==========================================
app.get(
  '/api/production/plans',
  asyncHandler(async (req, res) => {
    const plans = await queryAll('SELECT * FROM production_plans ORDER BY date DESC, id DESC');
    res.json(plans);
  })
);

app.post(
  '/api/production/plans',
  asyncHandler(async (req, res) => {
    const { date, line_name, department, style_code, target_qty, actual_qty, rejected_qty, shift, supervisor_name, status, notes } = req.body;
    const r = await query(
      `INSERT INTO production_plans (date, line_name, department, style_code, target_qty, actual_qty, rejected_qty, shift, supervisor_name, status, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [
        date || new Date().toISOString().slice(0, 10),
        line_name,
        department || 'Sewing',
        style_code,
        Number(target_qty),
        Number(actual_qty || 0),
        Number(rejected_qty || 0),
        shift || 'Day',
        supervisor_name || 'Kamrul Islam',
        status || 'In Progress',
        notes || '',
      ]
    );
    await detectFactoryProblems(14);
    res.status(201).json(r.rows[0]);
  })
);

app.patch(
  '/api/production/plans/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await queryOne('SELECT * FROM production_plans WHERE id = $1', [id]);
    if (!existing) return res.status(404).json({ error: 'Production plan not found' });

    const { actual_qty, rejected_qty, status, notes } = req.body;
    const r = await query(
      `UPDATE production_plans
       SET actual_qty = $1, rejected_qty = $2, status = $3, notes = $4
       WHERE id = $5
       RETURNING *`,
      [
        actual_qty !== undefined ? Number(actual_qty) : existing.actual_qty,
        rejected_qty !== undefined ? Number(rejected_qty) : existing.rejected_qty,
        status || existing.status,
        notes !== undefined ? notes : existing.notes,
        id,
      ]
    );
    await detectFactoryProblems(14);
    res.json(r.rows[0]);
  })
);

app.delete(
  '/api/production/plans/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await query('DELETE FROM production_plans WHERE id = $1', [id]);
    await detectFactoryProblems(14);
    res.json({ ok: true });
  })
);

app.get(
  '/api/inventory/materials',
  asyncHandler(async (req, res) => {
    const rows = await queryAll(`
      SELECT m.*, s.name as supplier_name
      FROM materials m
      LEFT JOIN suppliers s ON m.supplier_id = s.id
      ORDER BY (m.current_stock <= m.min_stock_level) DESC, m.id ASC
    `);
    res.json(rows);
  })
);

app.post(
  '/api/inventory/materials',
  asyncHandler(async (req, res) => {
    const { sku, name, category, unit, current_stock, min_stock_level, reorder_qty, unit_cost, supplier_id } = req.body;
    const r = await query(
      `INSERT INTO materials (sku, name, category, unit, current_stock, min_stock_level, reorder_qty, unit_cost, supplier_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        sku,
        name,
        category,
        unit,
        Number(current_stock || 0),
        Number(min_stock_level || 100),
        Number(reorder_qty || 500),
        Number(unit_cost || 0),
        supplier_id ? Number(supplier_id) : null,
      ]
    );
    await detectFactoryProblems(14);
    res.status(201).json(r.rows[0]);
  })
);

app.patch(
  '/api/inventory/materials/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await queryOne('SELECT * FROM materials WHERE id = $1', [id]);
    if (!existing) return res.status(404).json({ error: 'Material not found' });

    const { min_stock_level, reorder_qty, unit_cost } = req.body;
    const r = await query(
      `UPDATE materials
       SET min_stock_level = $1, reorder_qty = $2, unit_cost = $3,
           last_updated = to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')
       WHERE id = $4
       RETURNING *`,
      [
        min_stock_level !== undefined ? Number(min_stock_level) : existing.min_stock_level,
        reorder_qty !== undefined ? Number(reorder_qty) : existing.reorder_qty,
        unit_cost !== undefined ? Number(unit_cost) : existing.unit_cost,
        id,
      ]
    );
    await detectFactoryProblems(14);
    res.json(r.rows[0]);
  })
);

app.get(
  '/api/inventory/movements',
  asyncHandler(async (req, res) => {
    const rows = await queryAll(`
      SELECT sm.*, m.sku, m.name as material_name, m.unit
      FROM stock_movements sm
      JOIN materials m ON sm.material_id = m.id
      ORDER BY sm.id DESC
      LIMIT 100
    `);
    res.json(rows);
  })
);

app.post(
  '/api/inventory/movements',
  asyncHandler(async (req, res) => {
    const { material_id, movement_type, quantity, reference_note, performed_by } = req.body;
    const matId = Number(material_id);
    const qty = Number(quantity);
    const mat = await queryOne('SELECT * FROM materials WHERE id = $1', [matId]);
    if (!mat) return res.status(404).json({ error: 'Material not found' });
    if (qty <= 0) return res.status(400).json({ error: 'Quantity must be positive' });

    const newStock = movement_type === 'RECEIPT' ? mat.current_stock + qty : Math.max(0, mat.current_stock - qty);

    const updatedMat = await query(
      `UPDATE materials
       SET current_stock = $1, last_updated = to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')
       WHERE id = $2
       RETURNING *`,
      [newStock, matId]
    );
    const mov = await query(
      `INSERT INTO stock_movements (material_id, movement_type, quantity, reference_note, performed_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [matId, movement_type, qty, reference_note || '', performed_by || 'Rashed Mia']
    );

    await detectFactoryProblems(14);
    res.status(201).json({
      movement: mov.rows[0],
      updatedMaterial: updatedMat.rows[0],
    });
  })
);

// ==========================================
// MODULE 2: Quality Control & Workforce
// ==========================================
app.get(
  '/api/quality/inspections',
  asyncHandler(async (req, res) => {
    const rows = await queryAll('SELECT * FROM quality_inspections ORDER BY date DESC, id DESC');
    res.json(rows);
  })
);

app.post(
  '/api/quality/inspections',
  asyncHandler(async (req, res) => {
    const { date, line_name, department, style_code, defect_type, inspected_qty, passed_qty, failed_qty, inspector_name, severity, notes } = req.body;
    const insp = Number(inspected_qty);
    const fail = Number(failed_qty);
    const pass = passed_qty !== undefined ? Number(passed_qty) : Math.max(0, insp - fail);

    const r = await query(
      `INSERT INTO quality_inspections (date, line_name, department, style_code, defect_type, inspected_qty, passed_qty, failed_qty, inspector_name, severity, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [
        date || new Date().toISOString().slice(0, 10),
        line_name,
        department || 'Sewing',
        style_code,
        defect_type,
        insp,
        pass,
        fail,
        inspector_name || 'Farhana Yasmin',
        severity || 'Medium',
        notes || '',
      ]
    );
    await detectFactoryProblems(14);
    res.status(201).json(r.rows[0]);
  })
);

app.patch(
  '/api/quality/inspections/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await queryOne('SELECT * FROM quality_inspections WHERE id = $1', [id]);
    if (!existing) return res.status(404).json({ error: 'Inspection not found' });

    const { inspected_qty, failed_qty, severity, notes } = req.body;
    const insp = inspected_qty !== undefined ? Number(inspected_qty) : existing.inspected_qty;
    const fail = failed_qty !== undefined ? Number(failed_qty) : existing.failed_qty;
    const pass = Math.max(0, insp - fail);
    const r = await query(
      `UPDATE quality_inspections
       SET inspected_qty = $1, passed_qty = $2, failed_qty = $3, severity = $4, notes = $5
       WHERE id = $6
       RETURNING *`,
      [insp, pass, fail, severity || existing.severity, notes !== undefined ? notes : existing.notes, id]
    );
    await detectFactoryProblems(14);
    res.json(r.rows[0]);
  })
);

app.get(
  '/api/workforce/attendance',
  asyncHandler(async (req, res) => {
    const rows = await queryAll('SELECT * FROM workforce_attendance ORDER BY date DESC, line_name ASC, id ASC');
    res.json(rows);
  })
);

app.post(
  '/api/workforce/attendance',
  asyncHandler(async (req, res) => {
    const { date, employee_id, employee_name, department, line_name, shift, check_in, check_out, status, overtime_hours, notes } = req.body;
    const r = await query(
      `INSERT INTO workforce_attendance (date, employee_id, employee_name, department, line_name, shift, scheduled_start, scheduled_end, check_in, check_out, status, overtime_hours, notes)
       VALUES ($1, $2, $3, $4, $5, $6, '08:00', '17:00', $7, $8, $9, $10, $11)
       RETURNING *`,
      [
        date || new Date().toISOString().slice(0, 10),
        employee_id,
        employee_name,
        department || 'Sewing',
        line_name,
        shift || 'Day',
        check_in || '',
        check_out || '',
        status || 'Present',
        Number(overtime_hours || 0),
        notes || '',
      ]
    );
    await detectFactoryProblems(14);
    res.status(201).json(r.rows[0]);
  })
);

app.patch(
  '/api/workforce/attendance/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await queryOne('SELECT * FROM workforce_attendance WHERE id = $1', [id]);
    if (!existing) return res.status(404).json({ error: 'Attendance record not found' });

    const { status, check_in, check_out, overtime_hours, notes } = req.body;
    const r = await query(
      `UPDATE workforce_attendance
       SET status = $1, check_in = $2, check_out = $3, overtime_hours = $4, notes = $5
       WHERE id = $6
       RETURNING *`,
      [
        status || existing.status,
        check_in !== undefined ? check_in : existing.check_in,
        check_out !== undefined ? check_out : existing.check_out,
        overtime_hours !== undefined ? Number(overtime_hours) : existing.overtime_hours,
        notes !== undefined ? notes : existing.notes,
        id,
      ]
    );
    await detectFactoryProblems(14);
    res.json(r.rows[0]);
  })
);

app.get(
  '/api/workforce/summary',
  asyncHandler(async (req, res) => {
    const today = new Date().toISOString().slice(0, 10);
    const lineSummary = await queryAll(
      `SELECT n.department, n.line_name, n.shift, n.required_headcount,
              COUNT(a.id)::int as rostered,
              SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END)::int as present,
              SUM(CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END)::int as late,
              SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END)::int as absent,
              COALESCE(SUM(a.overtime_hours), 0)::float as overtime_hours
       FROM department_staffing_needs n
       LEFT JOIN workforce_attendance a ON a.line_name = n.line_name AND a.date = $1
       GROUP BY n.id, n.department, n.line_name, n.shift, n.required_headcount`,
      [today]
    );

    const defectSummary = await queryAll(`
      SELECT defect_type, COUNT(*)::int as report_count, SUM(failed_qty)::int as total_failed
      FROM quality_inspections
      GROUP BY defect_type
      ORDER BY total_failed DESC
    `);

    res.json({ lineSummary, defectSummary });
  })
);

// ==========================================
// MODULE 3: Machine Maintenance & Order Delivery
// ==========================================
app.get(
  '/api/machines',
  asyncHandler(async (req, res) => {
    const rows = await queryAll(
      `SELECT * FROM machines ORDER BY (status = 'Breakdown') DESC, (status = 'Maintenance') DESC, machine_code ASC`
    );
    res.json(rows);
  })
);

app.post(
  '/api/machines',
  asyncHandler(async (req, res) => {
    const { machine_code, name, type, line_name, department, status, health_score, last_maintenance_date, next_maintenance_date, fault_notes } = req.body;
    const r = await query(
      `INSERT INTO machines (machine_code, name, type, line_name, department, status, health_score, last_maintenance_date, next_maintenance_date, fault_notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [
        machine_code,
        name,
        type,
        line_name,
        department || 'Sewing',
        status || 'Operational',
        Number(health_score ?? 90),
        last_maintenance_date || new Date().toISOString().slice(0, 10),
        next_maintenance_date || new Date().toISOString().slice(0, 10),
        fault_notes || '',
      ]
    );
    await detectFactoryProblems(14);
    res.status(201).json(r.rows[0]);
  })
);

app.patch(
  '/api/machines/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await queryOne('SELECT * FROM machines WHERE id = $1', [id]);
    if (!existing) return res.status(404).json({ error: 'Machine not found' });

    const { status, health_score, last_maintenance_date, next_maintenance_date, fault_notes } = req.body;
    const r = await query(
      `UPDATE machines
       SET status = $1, health_score = $2, last_maintenance_date = $3, next_maintenance_date = $4, fault_notes = $5
       WHERE id = $6
       RETURNING *`,
      [
        status || existing.status,
        health_score !== undefined ? Number(health_score) : existing.health_score,
        last_maintenance_date || existing.last_maintenance_date,
        next_maintenance_date || existing.next_maintenance_date,
        fault_notes !== undefined ? fault_notes : existing.fault_notes,
        id,
      ]
    );
    await detectFactoryProblems(14);
    res.json(r.rows[0]);
  })
);

app.delete(
  '/api/production/plans/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await query('DELETE FROM production_plans WHERE id = $1', [id]);
    await detectFactoryProblems(14);
    res.json({ ok: true });
  })
);

app.get(
  '/api/maintenance/logs',
  asyncHandler(async (req, res) => {
    const rows = await queryAll(`
      SELECT ml.*, m.machine_code, m.name as machine_name, m.line_name
      FROM maintenance_logs ml
      JOIN machines m ON ml.machine_id = m.id
      ORDER BY ml.id DESC
    `);
    res.json(rows);
  })
);

app.post(
  '/api/maintenance/logs',
  asyncHandler(async (req, res) => {
    const { machine_id, task_title, task_type, scheduled_date, technician_name, status, cost, notes } = req.body;
    const mId = Number(machine_id);
    const today = new Date().toISOString().slice(0, 10);
    const r = await query(
      `INSERT INTO maintenance_logs (machine_id, task_title, task_type, scheduled_date, completed_date, technician_name, status, cost, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        mId,
        task_title,
        task_type || 'Preventive',
        scheduled_date || today,
        status === 'Completed' ? today : '',
        technician_name || 'Jubayer Ahmed',
        status || 'Scheduled',
        Number(cost || 0),
        notes || '',
      ]
    );
    if (status === 'Completed') {
      const nextDate = new Date();
      nextDate.setDate(nextDate.getDate() + 30);
      await query(
        `UPDATE machines SET status = 'Operational', health_score = 94, last_maintenance_date = $1, next_maintenance_date = $2, fault_notes = '' WHERE id = $3`,
        [today, nextDate.toISOString().slice(0, 10), mId]
      );
    }
    await detectFactoryProblems(14);
    res.status(201).json(r.rows[0]);
  })
);

app.patch(
  '/api/maintenance/logs/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await queryOne('SELECT * FROM maintenance_logs WHERE id = $1', [id]);
    if (!existing) return res.status(404).json({ error: 'Maintenance log not found' });

    const { status } = req.body;
    const completedDate = status === 'Completed' ? new Date().toISOString().slice(0, 10) : existing.completed_date;
    const r = await query(
      `UPDATE maintenance_logs SET status = $1, completed_date = $2 WHERE id = $3 RETURNING *`,
      [status || existing.status, completedDate, id]
    );

    if (status === 'Completed') {
      const nextDate = new Date();
      nextDate.setDate(nextDate.getDate() + 30);
      await query(
        `UPDATE machines SET status = 'Operational', health_score = 95, last_maintenance_date = $1, next_maintenance_date = $2, fault_notes = '' WHERE id = $3`,
        [completedDate, nextDate.toISOString().slice(0, 10), existing.machine_id]
      );
    }
    await detectFactoryProblems(14);
    res.json(r.rows[0]);
  })
);

app.delete(
  '/api/production/plans/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await query('DELETE FROM production_plans WHERE id = $1', [id]);
    await detectFactoryProblems(14);
    res.json({ ok: true });
  })
);

app.get(
  '/api/orders',
  asyncHandler(async (req, res) => {
    const rows = await queryAll('SELECT * FROM customer_orders ORDER BY deadline_date ASC');
    res.json(rows);
  })
);

app.post(
  '/api/orders',
  asyncHandler(async (req, res) => {
    const { order_code, customer_name, style_name, department, line_name, ordered_qty, completed_qty, deadline_date, dispatch_status, unit_price, notes } = req.body;
    const r = await query(
      `INSERT INTO customer_orders (order_code, customer_name, style_name, department, line_name, ordered_qty, completed_qty, deadline_date, dispatch_status, unit_price, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [
        order_code,
        customer_name,
        style_name,
        department || 'Sewing',
        line_name || 'Line A',
        Number(ordered_qty),
        Number(completed_qty || 0),
        deadline_date,
        dispatch_status || 'In Production',
        Number(unit_price || 12),
        notes || '',
      ]
    );
    await detectFactoryProblems(14);
    res.status(201).json(r.rows[0]);
  })
);

app.patch(
  '/api/orders/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await queryOne('SELECT * FROM customer_orders WHERE id = $1', [id]);
    if (!existing) return res.status(404).json({ error: 'Order not found' });

    const { completed_qty, dispatch_status, dispatch_date, notes } = req.body;
    const r = await query(
      `UPDATE customer_orders
       SET completed_qty = $1, dispatch_status = $2, dispatch_date = $3, notes = $4
       WHERE id = $5
       RETURNING *`,
      [
        completed_qty !== undefined ? Number(completed_qty) : existing.completed_qty,
        dispatch_status || existing.dispatch_status,
        dispatch_date !== undefined ? dispatch_date : existing.dispatch_date,
        notes !== undefined ? notes : existing.notes,
        id,
      ]
    );
    await detectFactoryProblems(14);
    res.json(r.rows[0]);
  })
);

app.delete(
  '/api/production/plans/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await query('DELETE FROM production_plans WHERE id = $1', [id]);
    await detectFactoryProblems(14);
    res.json({ ok: true });
  })
);

// ==========================================
// MODULE 4: Cost, Supplier & Safety Management
// ==========================================
app.get(
  '/api/cost/summary',
  asyncHandler(async (req, res) => {
    const currentMonth = new Date().toISOString().slice(0, 7);
    const rows = await queryAll(
      `SELECT b.id, b.department, b.category, b.period_month, b.allocated_amount::float as allocated_amount,
              COALESCE(SUM(e.amount), 0)::float as spent_amount
       FROM budgets b
       LEFT JOIN expenses e ON e.department = b.department AND e.category = b.category
       WHERE b.period_month = $1
       GROUP BY b.id, b.department, b.category, b.period_month, b.allocated_amount`,
      [currentMonth]
    );

    const variances = rows.map((v) => ({
      ...v,
      variance: v.allocated_amount - v.spent_amount,
      utilizationPct: v.allocated_amount > 0 ? Number(((v.spent_amount / v.allocated_amount) * 100).toFixed(1)) : 0,
    }));

    const expenses = await queryAll('SELECT * FROM expenses ORDER BY date DESC, id DESC');
    res.json({ variances, expenses });
  })
);

app.post(
  '/api/cost/expenses',
  asyncHandler(async (req, res) => {
    const { date, department, category, description, amount, approved_by, reference_no } = req.body;
    const r = await query(
      `INSERT INTO expenses (date, department, category, description, amount, approved_by, reference_no)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        date || new Date().toISOString().slice(0, 10),
        department,
        category,
        description,
        Number(amount),
        approved_by || 'Tanvir Hossain',
        reference_no || `EXP-${Math.floor(1000 + Math.random() * 9000)}`,
      ]
    );
    await detectFactoryProblems(14);
    res.status(201).json(r.rows[0]);
  })
);

app.patch(
  '/api/cost/budgets/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await queryOne('SELECT * FROM budgets WHERE id = $1', [id]);
    if (!existing) return res.status(404).json({ error: 'Budget not found' });

    const { allocated_amount } = req.body;
    const r = await query('UPDATE budgets SET allocated_amount = $1 WHERE id = $2 RETURNING *', [
      Number(allocated_amount),
      id,
    ]);
    await detectFactoryProblems(14);
    res.json(r.rows[0]);
  })
);

app.get(
  '/api/suppliers',
  asyncHandler(async (req, res) => {
    const rows = await queryAll('SELECT * FROM suppliers ORDER BY rating DESC');
    res.json(rows);
  })
);

app.post(
  '/api/suppliers',
  asyncHandler(async (req, res) => {
    const { name, contact_person, material_specialty, lead_time_days, rating, quality_pass_rate } = req.body;
    const r = await query(
      `INSERT INTO suppliers (name, contact_person, material_specialty, lead_time_days, rating, total_deliveries, on_time_deliveries, quality_pass_rate, status)
       VALUES ($1, $2, $3, $4, $5, 10, 10, $6, 'Active')
       RETURNING *`,
      [name, contact_person, material_specialty, Number(lead_time_days || 7), Number(rating || 4.5), Number(quality_pass_rate || 95)]
    );
    res.status(201).json(r.rows[0]);
  })
);

app.get(
  '/api/purchase-orders',
  asyncHandler(async (req, res) => {
    const rows = await queryAll(`
      SELECT po.*, s.name as supplier_name, m.name as material_name, m.unit
      FROM purchase_orders po
      JOIN suppliers s ON po.supplier_id = s.id
      JOIN materials m ON po.material_id = m.id
      ORDER BY po.id DESC
    `);
    res.json(rows);
  })
);

app.post(
  '/api/purchase-orders',
  asyncHandler(async (req, res) => {
    const { po_number, supplier_id, material_id, quantity, total_cost, expected_date, notes } = req.body;
    const r = await query(
      `INSERT INTO purchase_orders (po_number, supplier_id, material_id, quantity, total_cost, order_date, expected_date, delivery_status, quality_status, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'Ordered', 'Pending', $8)
       RETURNING *`,
      [
        po_number || `PO-${Date.now().toString().slice(-6)}`,
        Number(supplier_id),
        Number(material_id),
        Number(quantity),
        Number(total_cost),
        new Date().toISOString().slice(0, 10),
        expected_date,
        notes || '',
      ]
    );
    await detectFactoryProblems(14);
    res.status(201).json(r.rows[0]);
  })
);

app.patch(
  '/api/purchase-orders/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await queryOne('SELECT * FROM purchase_orders WHERE id = $1', [id]);
    if (!existing) return res.status(404).json({ error: 'PO not found' });

    const { delivery_status, quality_status } = req.body;
    const deliveredDate = delivery_status === 'Delivered' ? new Date().toISOString().slice(0, 10) : existing.delivered_date;

    const r = await query(
      `UPDATE purchase_orders SET delivery_status = $1, quality_status = $2, delivered_date = $3 WHERE id = $4 RETURNING *`,
      [delivery_status || existing.delivery_status, quality_status || existing.quality_status, deliveredDate, id]
    );

    if (existing.delivery_status !== 'Delivered' && delivery_status === 'Delivered' && quality_status !== 'Failed') {
      await query(
        `UPDATE materials SET current_stock = current_stock + $1, last_updated = to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS') WHERE id = $2`,
        [existing.quantity, existing.material_id]
      );
      await query(
        `INSERT INTO stock_movements (material_id, movement_type, quantity, reference_note, performed_by) VALUES ($1, 'RECEIPT', $2, $3, 'Storekeeper')`,
        [existing.material_id, existing.quantity, `Received from ${existing.po_number}`]
      );
    }
    await detectFactoryProblems(14);
    res.json(r.rows[0]);
  })
);

app.delete(
  '/api/production/plans/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await query('DELETE FROM production_plans WHERE id = $1', [id]);
    await detectFactoryProblems(14);
    res.json({ ok: true });
  })
);

app.get(
  '/api/safety',
  asyncHandler(async (req, res) => {
    const rows = await queryAll(
      `SELECT * FROM safety_records ORDER BY (status = 'Action Required') DESC, date DESC, id DESC`
    );
    res.json(rows);
  })
);

app.post(
  '/api/safety',
  asyncHandler(async (req, res) => {
    const { date, record_type, area, department, title, severity, compliance_score, status, reported_by, notes } = req.body;
    const r = await query(
      `INSERT INTO safety_records (date, record_type, area, department, title, severity, compliance_score, status, reported_by, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [
        date || new Date().toISOString().slice(0, 10),
        record_type || 'Checklist',
        area,
        department,
        title,
        severity || 'Medium',
        Number(compliance_score ?? 85),
        status || 'Action Required',
        reported_by || 'Rezaul Karim',
        notes || '',
      ]
    );
    await detectFactoryProblems(14);
    res.status(201).json(r.rows[0]);
  })
);

app.patch(
  '/api/safety/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await queryOne('SELECT * FROM safety_records WHERE id = $1', [id]);
    if (!existing) return res.status(404).json({ error: 'Safety record not found' });

    const { status, compliance_score } = req.body;
    const r = await query(
      `UPDATE safety_records SET status = $1, compliance_score = $2 WHERE id = $3 RETURNING *`,
      [status || existing.status, compliance_score !== undefined ? Number(compliance_score) : existing.compliance_score, id]
    );
    await detectFactoryProblems(14);
    res.json(r.rows[0]);
  })
);

app.delete(
  '/api/production/plans/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await query('DELETE FROM production_plans WHERE id = $1', [id]);
    await detectFactoryProblems(14);
    res.json({ ok: true });
  })
);

// ==========================================
// MODULE 5: Centralized Problem Reporting & Decision Support
// ==========================================
app.post(
  '/api/problems/scan',
  asyncHandler(async (req, res) => {
    const analysisDays = Number(req.body?.analysisDays || 14);
    const result = await detectFactoryProblems(analysisDays);
    res.json(result);
  })
);

app.get(
  '/api/problems',
  asyncHandler(async (req, res) => {
    const problems = await queryAll(`
      SELECT p.*, u.name as assigned_name, u.role as assigned_role
      FROM problems p
      LEFT JOIN users u ON p.assigned_to_user_id = u.id
      ORDER BY (p.status = 'Resolved') ASC, p.priority_score DESC, p.id DESC
    `);

    const audits = await queryAll('SELECT * FROM problem_audit_logs ORDER BY id DESC');
    const auditByProblem = {};
    for (const a of audits) {
      if (!auditByProblem[a.problem_id]) auditByProblem[a.problem_id] = [];
      auditByProblem[a.problem_id].push(a);
    }

    res.json(
      problems.map((p) => ({
        ...p,
        auditHistory: auditByProblem[p.id] || [],
      }))
    );
  })
);

app.post(
  '/api/problems',
  asyncHandler(async (req, res) => {
    const { source_module, category, title, description, severity, assigned_to_user_id, reported_by } = req.body;

    let recommendation =
      'Assign responsible supervisor for root-cause inspection, contain immediate production/quality impact, and log corrective action.';
    let recommendation_reason = `Manually reported ${severity || 'Medium'} issue in ${source_module}; requires structured triage and SLA tracking.`;
    const priorityMap = { Critical: 95, High: 80, Medium: 60, Low: 40 };

    if ((category || '').toLowerCase().includes('machine')) {
      recommendation =
        'Dispatch Maintenance Technician for fault isolation, switch line to backup unit if available, and log spare parts requirement.';
      recommendation_reason = 'Machine faults directly degrade line capacity and trigger recurring stitch/cutting defects.';
    } else if ((category || '').toLowerCase().includes('quality')) {
      recommendation = 'Quarantine affected lot, conduct 100% inline verification on current batch, and recalibrate workstation parameters.';
      recommendation_reason = 'Early defect containment prevents rework cascade across downstream finishing and packing.';
    } else if ((category || '').toLowerCase().includes('safety')) {
      recommendation = 'Restrict hazard zone immediately, issue PPE/engineering fix, and complete Safety Officer verification sign-off.';
      recommendation_reason = 'Safety compliance risks carry immediate worker welfare and buyer audit exposure.';
    }

    const r = await query(
      `INSERT INTO problems (
         rule_key, source_module, category, title, description, severity,
         detected_type, metric_value, threshold_value, assigned_to_user_id,
         status, recommendation, recommendation_reason, priority_score
       ) VALUES ('', $1, $2, $3, $4, $5, 'Manual', 'Manual Report', 'User Reported', $6, 'Open', $7, $8, $9)
       RETURNING *`,
      [
        source_module || 'Production & Inventory',
        category || 'Operational Issue',
        title,
        description,
        severity || 'Medium',
        assigned_to_user_id ? Number(assigned_to_user_id) : null,
        recommendation,
        recommendation_reason,
        priorityMap[severity] || 60,
      ]
    );

    const problem = r.rows[0];
    await query(
      `INSERT INTO problem_audit_logs (problem_id, actor_name, action, details) VALUES ($1, $2, 'Manual Report Filed', $3)`,
      [problem.id, reported_by || 'Factory User', `Reported [${severity || 'Medium'}] issue: ${title}`]
    );
    await query(
      `INSERT INTO notifications (title, message, severity, module, target_role) VALUES ($1, $2, $3, $4, 'Factory Manager')`,
      [`New Problem Reported: ${title}`, description, severity || 'Medium', source_module || 'Operations']
    );

    res.status(201).json(problem);
  })
);

app.patch(
  '/api/problems/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await queryOne('SELECT * FROM problems WHERE id = $1', [id]);
    if (!existing) return res.status(404).json({ error: 'Problem not found' });

    const { status, assigned_to_user_id, actor_name, note } = req.body;
    const nextStatus = status || existing.status;
    const nextAssignee =
      assigned_to_user_id !== undefined ? (assigned_to_user_id ? Number(assigned_to_user_id) : null) : existing.assigned_to_user_id;

    await query(
      `UPDATE problems
       SET status = $1, assigned_to_user_id = $2, updated_at = to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')
       WHERE id = $3`,
      [nextStatus, nextAssignee, id]
    );

    const changes = [];
    if (status && status !== existing.status) changes.push(`Status: ${existing.status} -> ${status}`);
    if (assigned_to_user_id !== undefined && Number(assigned_to_user_id) !== existing.assigned_to_user_id) {
      const assignee = assigned_to_user_id
        ? await queryOne('SELECT name, role FROM users WHERE id = $1', [Number(assigned_to_user_id)])
        : null;
      changes.push(`Assigned to: ${assignee ? `${assignee.name} (${assignee.role})` : 'Unassigned'}`);
    }
    if (note) changes.push(`Note: ${note}`);

    await query(
      `INSERT INTO problem_audit_logs (problem_id, actor_name, action, details) VALUES ($1, $2, 'Updated', $3)`,
      [id, actor_name || 'Factory Manager', changes.join(' | ') || 'Record reviewed']
    );

    const updated = await queryOne(
      `SELECT p.*, u.name as assigned_name, u.role as assigned_role
       FROM problems p LEFT JOIN users u ON p.assigned_to_user_id = u.id
       WHERE p.id = $1`,
      [id]
    );
    res.json(updated);
  })
);

app.get(
  '/api/thresholds',
  asyncHandler(async (req, res) => {
    res.json(await queryAll('SELECT * FROM thresholds ORDER BY id ASC'));
  })
);

app.patch(
  '/api/thresholds/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const { value } = req.body;
    const r = await query('UPDATE thresholds SET value = $1 WHERE id = $2 RETURNING *', [Number(value), id]);
    const scan = await detectFactoryProblems(14);
    res.json({ updated: r.rows[0], scan });
  })
);

app.get(
  '/api/notifications',
  asyncHandler(async (req, res) => {
    const rows = await queryAll('SELECT * FROM notifications ORDER BY id DESC LIMIT 40');
    res.json(rows);
  })
);

app.post(
  '/api/notifications/mark-read',
  asyncHandler(async (req, res) => {
    await query('UPDATE notifications SET is_read = 1');
    res.json({ ok: true });
  })
);

// ==========================================
// MODULE 6: What-If Analysis & Performance Benchmarking
// ==========================================
app.post(
  '/api/whatif/simulate',
  asyncHandler(async (req, res) => {
    const { assumptions, periodDays } = req.body;
    const result = await runWhatIfSimulation(assumptions || {}, Number(periodDays || 30));
    res.json(result);
  })
);

app.get(
  '/api/whatif/scenarios',
  asyncHandler(async (req, res) => {
    const rows = await queryAll('SELECT * FROM whatif_scenarios ORDER BY id DESC');
    res.json(
      rows.map((r) => ({
        ...r,
        assumptions: JSON.parse(r.assumptions_json),
        baseline: JSON.parse(r.baseline_metrics_json),
        simulated: JSON.parse(r.simulated_metrics_json),
      }))
    );
  })
);

app.post(
  '/api/whatif/scenarios',
  asyncHandler(async (req, res) => {
    const { name, description, created_by, analysis_period, assumptions, periodDays } = req.body;
    const simResult = await runWhatIfSimulation(assumptions || {}, Number(periodDays || 30));
    const r = await query(
      `INSERT INTO whatif_scenarios (name, description, created_by, analysis_period, assumptions_json, baseline_metrics_json, simulated_metrics_json)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [
        name,
        description || '',
        created_by || 'Production Planner',
        analysis_period || `${periodDays || 30}d`,
        JSON.stringify(simResult.assumptions),
        JSON.stringify(simResult.baseline),
        JSON.stringify(simResult.simulated),
      ]
    );
    res.status(201).json({ id: r.rows[0].id, ...simResult });
  })
);

app.delete(
  '/api/whatif/scenarios/:id',
  asyncHandler(async (req, res) => {
    await query('DELETE FROM whatif_scenarios WHERE id = $1', [Number(req.params.id)]);
    res.json({ ok: true });
  })
);

app.get(
  '/api/benchmarks',
  asyncHandler(async (req, res) => {
    const periodDays = Number(req.query.periodDays || 30);
    res.json(await getBenchmarks(periodDays));
  })
);

// Error handler
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: err.message || 'Internal Server Error' });
});

// Serve built frontend locally in production if dist exists
if (!process.env.VERCEL && require.main === module) {
  const distPath = path.join(__dirname, '..', 'dist');
  if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('/{*splat}', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, () => {
    console.log(`Smart Garments Factory API listening on http://localhost:${PORT}`);
  });
}

module.exports = app;
