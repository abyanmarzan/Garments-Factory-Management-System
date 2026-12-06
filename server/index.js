const express = require('express');
const cors = require('cors');
const path = require('node:path');
const fs = require('node:fs');
const { db, initSchema } = require('./db');
const { seedDatabase } = require('./seed');
const { detectFactoryProblems } = require('./engine');
const { getBaselineMetrics, runWhatIfSimulation, getBenchmarks } = require('./simulator');

let initialized = false;
function ensureInitialized() {
  if (initialized) return;
  initSchema();
  seedDatabase();
  const problemCount = db.prepare('SELECT COUNT(*) as c FROM problems').get().c;
  if (problemCount === 0) {
    detectFactoryProblems(14);
  }
  initialized = true;
}

ensureInitialized();

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());
app.use((req, res, next) => {
  ensureInitialized();
  next();
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

// Stakeholders / Users
app.get('/api/users', (req, res) => {
  const users = db.prepare('SELECT * FROM users ORDER BY id ASC').all();
  res.json(users);
});

// Unified Executive Dashboard Overview
app.get('/api/dashboard', (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const currentMonth = today.slice(0, 7);

  const prodStats = db.prepare(`
    SELECT COALESCE(SUM(target_qty), 0) as target_qty,
           COALESCE(SUM(actual_qty), 0) as actual_qty,
           COALESCE(SUM(rejected_qty), 0) as rejected_qty
    FROM production_plans
  `).get();

  const lowStockCount = db.prepare(`
    SELECT COUNT(*) as count FROM materials WHERE current_stock <= min_stock_level
  `).get().count;

  const qcStats = db.prepare(`
    SELECT COALESCE(SUM(inspected_qty), 0) as inspected,
           COALESCE(SUM(passed_qty), 0) as passed,
           COALESCE(SUM(failed_qty), 0) as failed
    FROM quality_inspections
  `).get();

  const attStats = db.prepare(`
    SELECT COUNT(*) as total,
           SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) as present,
           SUM(CASE WHEN status = 'Late' THEN 1 ELSE 0 END) as late,
           SUM(CASE WHEN status = 'Absent' THEN 1 ELSE 0 END) as absent,
           COALESCE(SUM(overtime_hours), 0) as overtime
    FROM workforce_attendance
    WHERE date = ?
  `).get(today);

  const machineStats = db.prepare(`
    SELECT COUNT(*) as total,
           SUM(CASE WHEN status = 'Operational' THEN 1 ELSE 0 END) as operational,
           SUM(CASE WHEN status = 'Maintenance' THEN 1 ELSE 0 END) as maintenance,
           SUM(CASE WHEN status = 'Breakdown' THEN 1 ELSE 0 END) as breakdown
    FROM machines
  `).get();

  const orderStats = db.prepare(`
    SELECT COUNT(*) as total,
           SUM(CASE WHEN dispatch_status = 'Delayed' THEN 1 ELSE 0 END) as delayed,
           SUM(CASE WHEN dispatch_status = 'Dispatched' THEN 1 ELSE 0 END) as dispatched,
           SUM(ordered_qty) as ordered_qty,
           SUM(completed_qty) as completed_qty
    FROM customer_orders
  `).get();

  const budgetTotal = db.prepare(`SELECT COALESCE(SUM(allocated_amount), 0) as total FROM budgets WHERE period_month = ?`).get(currentMonth).total;
  const expenseTotal = db.prepare(`SELECT COALESCE(SUM(amount), 0) as total FROM expenses`).get().total;

  const safetyOpen = db.prepare(`SELECT COUNT(*) as count FROM safety_records WHERE status = 'Action Required'`).get().count;

  const openProblems = db.prepare(`
    SELECT p.*, u.name as assigned_name, u.role as assigned_role
    FROM problems p
    LEFT JOIN users u ON p.assigned_to_user_id = u.id
    WHERE p.status != 'Resolved'
    ORDER BY p.priority_score DESC
  `).all();

  const lineEfficiency = db.prepare(`
    SELECT line_name, department,
           SUM(target_qty) as target_qty,
           SUM(actual_qty) as actual_qty,
           SUM(rejected_qty) as rejected_qty
    FROM production_plans
    GROUP BY line_name, department
  `).all().map((l) => ({
    ...l,
    efficiencyPct: l.target_qty > 0 ? Number(((l.actual_qty / l.target_qty) * 100).toFixed(1)) : 0,
  }));

  const unreadNotifications = db.prepare(`SELECT COUNT(*) as count FROM notifications WHERE is_read = 0`).get().count;

  res.json({
    production: {
      targetQty: prodStats.target_qty,
      actualQty: prodStats.actual_qty,
      rejectedQty: prodStats.rejected_qty,
      attainmentPct: prodStats.target_qty > 0 ? Number(((prodStats.actual_qty / prodStats.target_qty) * 100).toFixed(1)) : 0,
      lowStockCount,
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
      safetyActionRequired: safetyOpen,
    },
    problems: {
      openCount: openProblems.length,
      criticalCount: openProblems.filter((p) => p.severity === 'Critical').length,
      topProblems: openProblems.slice(0, 5),
    },
    unreadNotifications,
  });
});

// ==========================================
// MODULE 1: Production & Inventory Management
// ==========================================
app.get('/api/production/plans', (req, res) => {
  const plans = db.prepare('SELECT * FROM production_plans ORDER BY date DESC, id DESC').all();
  res.json(plans);
});

app.post('/api/production/plans', (req, res) => {
  const { date, line_name, department, style_code, target_qty, actual_qty, rejected_qty, shift, supervisor_name, status, notes } = req.body;
  const info = db.prepare(`
    INSERT INTO production_plans (date, line_name, department, style_code, target_qty, actual_qty, rejected_qty, shift, supervisor_name, status, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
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
    notes || ''
  );
  detectFactoryProblems(14);
  const created = db.prepare('SELECT * FROM production_plans WHERE id = ?').get(Number(info.lastInsertRowid));
  res.status(201).json(created);
});

app.patch('/api/production/plans/:id', (req, res) => {
  const id = Number(req.params.id);
  const { actual_qty, rejected_qty, status, notes } = req.body;
  const existing = db.prepare('SELECT * FROM production_plans WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Production plan not found' });

  db.prepare(`
    UPDATE production_plans
    SET actual_qty = ?, rejected_qty = ?, status = ?, notes = ?
    WHERE id = ?
  `).run(
    actual_qty !== undefined ? Number(actual_qty) : existing.actual_qty,
    rejected_qty !== undefined ? Number(rejected_qty) : existing.rejected_qty,
    status || existing.status,
    notes !== undefined ? notes : existing.notes,
    id
  );
  detectFactoryProblems(14);
  res.json(db.prepare('SELECT * FROM production_plans WHERE id = ?').get(id));
});

app.get('/api/inventory/materials', (req, res) => {
  const rows = db.prepare(`
    SELECT m.*, s.name as supplier_name
    FROM materials m
    LEFT JOIN suppliers s ON m.supplier_id = s.id
    ORDER BY (m.current_stock <= m.min_stock_level) DESC, m.id ASC
  `).all();
  res.json(rows);
});

app.post('/api/inventory/materials', (req, res) => {
  const { sku, name, category, unit, current_stock, min_stock_level, reorder_qty, unit_cost, supplier_id } = req.body;
  const info = db.prepare(`
    INSERT INTO materials (sku, name, category, unit, current_stock, min_stock_level, reorder_qty, unit_cost, supplier_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    sku,
    name,
    category,
    unit,
    Number(current_stock || 0),
    Number(min_stock_level || 100),
    Number(reorder_qty || 500),
    Number(unit_cost || 0),
    supplier_id ? Number(supplier_id) : null
  );
  detectFactoryProblems(14);
  res.status(201).json(db.prepare('SELECT * FROM materials WHERE id = ?').get(Number(info.lastInsertRowid)));
});

app.get('/api/inventory/movements', (req, res) => {
  const rows = db.prepare(`
    SELECT sm.*, m.sku, m.name as material_name, m.unit
    FROM stock_movements sm
    JOIN materials m ON sm.material_id = m.id
    ORDER BY sm.id DESC
    LIMIT 100
  `).all();
  res.json(rows);
});

app.post('/api/inventory/movements', (req, res) => {
  const { material_id, movement_type, quantity, reference_note, performed_by } = req.body;
  const matId = Number(material_id);
  const qty = Number(quantity);
  const mat = db.prepare('SELECT * FROM materials WHERE id = ?').get(matId);
  if (!mat) return res.status(404).json({ error: 'Material not found' });
  if (qty <= 0) return res.status(400).json({ error: 'Quantity must be positive' });

  const newStock = movement_type === 'RECEIPT' ? mat.current_stock + qty : Math.max(0, mat.current_stock - qty);

  db.prepare(`UPDATE materials SET current_stock = ?, last_updated = datetime('now') WHERE id = ?`).run(newStock, matId);
  const info = db.prepare(`
    INSERT INTO stock_movements (material_id, movement_type, quantity, reference_note, performed_by)
    VALUES (?, ?, ?, ?, ?)
  `).run(matId, movement_type, qty, reference_note || '', performed_by || 'Rashed Mia');

  detectFactoryProblems(14);
  res.status(201).json({
    movement: db.prepare('SELECT * FROM stock_movements WHERE id = ?').get(Number(info.lastInsertRowid)),
    updatedMaterial: db.prepare('SELECT * FROM materials WHERE id = ?').get(matId),
  });
});

// ==========================================
// MODULE 2: Quality Control & Workforce
// ==========================================
app.get('/api/quality/inspections', (req, res) => {
  const rows = db.prepare('SELECT * FROM quality_inspections ORDER BY date DESC, id DESC').all();
  res.json(rows);
});

app.post('/api/quality/inspections', (req, res) => {
  const { date, line_name, department, style_code, defect_type, inspected_qty, passed_qty, failed_qty, inspector_name, severity, notes } = req.body;
  const insp = Number(inspected_qty);
  const fail = Number(failed_qty);
  const pass = passed_qty !== undefined ? Number(passed_qty) : Math.max(0, insp - fail);

  const info = db.prepare(`
    INSERT INTO quality_inspections (date, line_name, department, style_code, defect_type, inspected_qty, passed_qty, failed_qty, inspector_name, severity, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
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
    notes || ''
  );
  detectFactoryProblems(14);
  res.status(201).json(db.prepare('SELECT * FROM quality_inspections WHERE id = ?').get(Number(info.lastInsertRowid)));
});

app.get('/api/workforce/attendance', (req, res) => {
  const rows = db.prepare('SELECT * FROM workforce_attendance ORDER BY date DESC, line_name ASC, id ASC').all();
  res.json(rows);
});

app.post('/api/workforce/attendance', (req, res) => {
  const { date, employee_id, employee_name, department, line_name, shift, check_in, check_out, status, overtime_hours, notes } = req.body;
  const info = db.prepare(`
    INSERT INTO workforce_attendance (date, employee_id, employee_name, department, line_name, shift, scheduled_start, scheduled_end, check_in, check_out, status, overtime_hours, notes)
    VALUES (?, ?, ?, ?, ?, ?, '08:00', '17:00', ?, ?, ?, ?, ?)
  `).run(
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
    notes || ''
  );
  detectFactoryProblems(14);
  res.status(201).json(db.prepare('SELECT * FROM workforce_attendance WHERE id = ?').get(Number(info.lastInsertRowid)));
});

app.get('/api/workforce/summary', (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const lineSummary = db.prepare(`
    SELECT n.department, n.line_name, n.shift, n.required_headcount,
           COUNT(a.id) as rostered,
           SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) as present,
           SUM(CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END) as late,
           SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END) as absent,
           COALESCE(SUM(a.overtime_hours), 0) as overtime_hours
    FROM department_staffing_needs n
    LEFT JOIN workforce_attendance a ON a.line_name = n.line_name AND a.date = ?
    GROUP BY n.id, n.department, n.line_name, n.shift, n.required_headcount
  `).all(today);

  const defectSummary = db.prepare(`
    SELECT defect_type, COUNT(*) as report_count, SUM(failed_qty) as total_failed
    FROM quality_inspections
    GROUP BY defect_type
    ORDER BY total_failed DESC
  `).all();

  res.json({ lineSummary, defectSummary });
});

// ==========================================
// MODULE 3: Machine Maintenance & Order Delivery
// ==========================================
app.get('/api/machines', (req, res) => {
  const rows = db.prepare('SELECT * FROM machines ORDER BY status = "Breakdown" DESC, status = "Maintenance" DESC, machine_code ASC').all();
  res.json(rows);
});

app.post('/api/machines', (req, res) => {
  const { machine_code, name, type, line_name, department, status, health_score, last_maintenance_date, next_maintenance_date, fault_notes } = req.body;
  const info = db.prepare(`
    INSERT INTO machines (machine_code, name, type, line_name, department, status, health_score, last_maintenance_date, next_maintenance_date, fault_notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    machine_code,
    name,
    type,
    line_name,
    department || 'Sewing',
    status || 'Operational',
    Number(health_score ?? 90),
    last_maintenance_date || new Date().toISOString().slice(0, 10),
    next_maintenance_date || new Date().toISOString().slice(0, 10),
    fault_notes || ''
  );
  detectFactoryProblems(14);
  res.status(201).json(db.prepare('SELECT * FROM machines WHERE id = ?').get(Number(info.lastInsertRowid)));
});

app.patch('/api/machines/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM machines WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Machine not found' });

  const { status, health_score, last_maintenance_date, next_maintenance_date, fault_notes } = req.body;
  db.prepare(`
    UPDATE machines
    SET status = ?, health_score = ?, last_maintenance_date = ?, next_maintenance_date = ?, fault_notes = ?
    WHERE id = ?
  `).run(
    status || existing.status,
    health_score !== undefined ? Number(health_score) : existing.health_score,
    last_maintenance_date || existing.last_maintenance_date,
    next_maintenance_date || existing.next_maintenance_date,
    fault_notes !== undefined ? fault_notes : existing.fault_notes,
    id
  );
  detectFactoryProblems(14);
  res.json(db.prepare('SELECT * FROM machines WHERE id = ?').get(id));
});

app.get('/api/maintenance/logs', (req, res) => {
  const rows = db.prepare(`
    SELECT ml.*, m.machine_code, m.name as machine_name, m.line_name
    FROM maintenance_logs ml
    JOIN machines m ON ml.machine_id = m.id
    ORDER BY ml.id DESC
  `).all();
  res.json(rows);
});

app.post('/api/maintenance/logs', (req, res) => {
  const { machine_id, task_title, task_type, scheduled_date, technician_name, status, cost, notes } = req.body;
  const info = db.prepare(`
    INSERT INTO maintenance_logs (machine_id, task_title, task_type, scheduled_date, completed_date, technician_name, status, cost, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    Number(machine_id),
    task_title,
    task_type || 'Preventive',
    scheduled_date || new Date().toISOString().slice(0, 10),
    status === 'Completed' ? new Date().toISOString().slice(0, 10) : '',
    technician_name || 'Jubayer Ahmed',
    status || 'Scheduled',
    Number(cost || 0),
    notes || ''
  );
  if (status === 'Completed') {
    const nextDate = new Date();
    nextDate.setDate(nextDate.getDate() + 30);
    db.prepare(`UPDATE machines SET status = 'Operational', health_score = 94, last_maintenance_date = ?, next_maintenance_date = ?, fault_notes = '' WHERE id = ?`).run(
      new Date().toISOString().slice(0, 10),
      nextDate.toISOString().slice(0, 10),
      Number(machine_id)
    );
  }
  detectFactoryProblems(14);
  res.status(201).json(db.prepare('SELECT * FROM maintenance_logs WHERE id = ?').get(Number(info.lastInsertRowid)));
});

app.patch('/api/maintenance/logs/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM maintenance_logs WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Maintenance log not found' });

  const { status } = req.body;
  const completedDate = status === 'Completed' ? new Date().toISOString().slice(0, 10) : existing.completed_date;
  db.prepare(`UPDATE maintenance_logs SET status = ?, completed_date = ? WHERE id = ?`).run(status || existing.status, completedDate, id);

  if (status === 'Completed') {
    const nextDate = new Date();
    nextDate.setDate(nextDate.getDate() + 30);
    db.prepare(`UPDATE machines SET status = 'Operational', health_score = 95, last_maintenance_date = ?, next_maintenance_date = ?, fault_notes = '' WHERE id = ?`).run(
      completedDate,
      nextDate.toISOString().slice(0, 10),
      existing.machine_id
    );
  }
  detectFactoryProblems(14);
  res.json(db.prepare('SELECT * FROM maintenance_logs WHERE id = ?').get(id));
});

app.get('/api/orders', (req, res) => {
  const rows = db.prepare('SELECT * FROM customer_orders ORDER BY deadline_date ASC').all();
  res.json(rows);
});

app.post('/api/orders', (req, res) => {
  const { order_code, customer_name, style_name, department, line_name, ordered_qty, completed_qty, deadline_date, dispatch_status, unit_price, notes } = req.body;
  const info = db.prepare(`
    INSERT INTO customer_orders (order_code, customer_name, style_name, department, line_name, ordered_qty, completed_qty, deadline_date, dispatch_status, unit_price, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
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
    notes || ''
  );
  detectFactoryProblems(14);
  res.status(201).json(db.prepare('SELECT * FROM customer_orders WHERE id = ?').get(Number(info.lastInsertRowid)));
});

app.patch('/api/orders/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM customer_orders WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Order not found' });

  const { completed_qty, dispatch_status, dispatch_date, notes } = req.body;
  db.prepare(`
    UPDATE customer_orders
    SET completed_qty = ?, dispatch_status = ?, dispatch_date = ?, notes = ?
    WHERE id = ?
  `).run(
    completed_qty !== undefined ? Number(completed_qty) : existing.completed_qty,
    dispatch_status || existing.dispatch_status,
    dispatch_date !== undefined ? dispatch_date : existing.dispatch_date,
    notes !== undefined ? notes : existing.notes,
    id
  );
  detectFactoryProblems(14);
  res.json(db.prepare('SELECT * FROM customer_orders WHERE id = ?').get(id));
});

// ==========================================
// MODULE 4: Cost, Supplier & Safety Management
// ==========================================
app.get('/api/cost/summary', (req, res) => {
  const currentMonth = new Date().toISOString().slice(0, 7);
  const variances = db.prepare(`
    SELECT b.id, b.department, b.category, b.period_month, b.allocated_amount,
           COALESCE(SUM(e.amount), 0) as spent_amount
    FROM budgets b
    LEFT JOIN expenses e ON e.department = b.department AND e.category = b.category
    WHERE b.period_month = ?
    GROUP BY b.id, b.department, b.category, b.period_month, b.allocated_amount
  `).all(currentMonth).map((v) => ({
    ...v,
    variance: v.allocated_amount - v.spent_amount,
    utilizationPct: v.allocated_amount > 0 ? Number(((v.spent_amount / v.allocated_amount) * 100).toFixed(1)) : 0,
  }));

  const expenses = db.prepare('SELECT * FROM expenses ORDER BY date DESC, id DESC').all();
  res.json({ variances, expenses });
});

app.post('/api/cost/expenses', (req, res) => {
  const { date, department, category, description, amount, approved_by, reference_no } = req.body;
  const info = db.prepare(`
    INSERT INTO expenses (date, department, category, description, amount, approved_by, reference_no)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    date || new Date().toISOString().slice(0, 10),
    department,
    category,
    description,
    Number(amount),
    approved_by || 'Tanvir Hossain',
    reference_no || `EXP-${Math.floor(1000 + Math.random() * 9000)}`
  );
  detectFactoryProblems(14);
  res.status(201).json(db.prepare('SELECT * FROM expenses WHERE id = ?').get(Number(info.lastInsertRowid)));
});

app.get('/api/suppliers', (req, res) => {
  const rows = db.prepare('SELECT * FROM suppliers ORDER BY rating DESC').all();
  res.json(rows);
});

app.post('/api/suppliers', (req, res) => {
  const { name, contact_person, material_specialty, lead_time_days, rating, quality_pass_rate } = req.body;
  const info = db.prepare(`
    INSERT INTO suppliers (name, contact_person, material_specialty, lead_time_days, rating, total_deliveries, on_time_deliveries, quality_pass_rate, status)
    VALUES (?, ?, ?, ?, ?, 10, 10, ?, 'Active')
  `).run(name, contact_person, material_specialty, Number(lead_time_days || 7), Number(rating || 4.5), Number(quality_pass_rate || 95));
  res.status(201).json(db.prepare('SELECT * FROM suppliers WHERE id = ?').get(Number(info.lastInsertRowid)));
});

app.get('/api/purchase-orders', (req, res) => {
  const rows = db.prepare(`
    SELECT po.*, s.name as supplier_name, m.name as material_name, m.unit
    FROM purchase_orders po
    JOIN suppliers s ON po.supplier_id = s.id
    JOIN materials m ON po.material_id = m.id
    ORDER BY po.id DESC
  `).all();
  res.json(rows);
});

app.post('/api/purchase-orders', (req, res) => {
  const { po_number, supplier_id, material_id, quantity, total_cost, expected_date, notes } = req.body;
  const info = db.prepare(`
    INSERT INTO purchase_orders (po_number, supplier_id, material_id, quantity, total_cost, order_date, expected_date, delivery_status, quality_status, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'Ordered', 'Pending', ?)
  `).run(
    po_number || `PO-${Date.now().toString().slice(-6)}`,
    Number(supplier_id),
    Number(material_id),
    Number(quantity),
    Number(total_cost),
    new Date().toISOString().slice(0, 10),
    expected_date,
    notes || ''
  );
  detectFactoryProblems(14);
  res.status(201).json(db.prepare('SELECT * FROM purchase_orders WHERE id = ?').get(Number(info.lastInsertRowid)));
});

app.patch('/api/purchase-orders/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM purchase_orders WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'PO not found' });

  const { delivery_status, quality_status } = req.body;
  const deliveredDate = delivery_status === 'Delivered' ? new Date().toISOString().slice(0, 10) : existing.delivered_date;

  db.prepare(`UPDATE purchase_orders SET delivery_status = ?, quality_status = ?, delivered_date = ? WHERE id = ?`).run(
    delivery_status || existing.delivery_status,
    quality_status || existing.quality_status,
    deliveredDate,
    id
  );

  // If newly delivered and passed, receive into inventory automatically!
  if (existing.delivery_status !== 'Delivered' && delivery_status === 'Delivered' && quality_status !== 'Failed') {
    db.prepare(`UPDATE materials SET current_stock = current_stock + ?, last_updated = datetime('now') WHERE id = ?`).run(
      existing.quantity,
      existing.material_id
    );
    db.prepare(`INSERT INTO stock_movements (material_id, movement_type, quantity, reference_note, performed_by) VALUES (?, 'RECEIPT', ?, ?, 'Storekeeper')`).run(
      existing.material_id,
      existing.quantity,
      `Received from ${existing.po_number}`
    );
  }
  detectFactoryProblems(14);
  res.json(db.prepare('SELECT * FROM purchase_orders WHERE id = ?').get(id));
});

app.get('/api/safety', (req, res) => {
  const rows = db.prepare('SELECT * FROM safety_records ORDER BY status = "Action Required" DESC, date DESC, id DESC').all();
  res.json(rows);
});

app.post('/api/safety', (req, res) => {
  const { date, record_type, area, department, title, severity, compliance_score, status, reported_by, notes } = req.body;
  const info = db.prepare(`
    INSERT INTO safety_records (date, record_type, area, department, title, severity, compliance_score, status, reported_by, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    date || new Date().toISOString().slice(0, 10),
    record_type || 'Checklist',
    area,
    department,
    title,
    severity || 'Medium',
    Number(compliance_score ?? 85),
    status || 'Action Required',
    reported_by || 'Rezaul Karim',
    notes || ''
  );
  detectFactoryProblems(14);
  res.status(201).json(db.prepare('SELECT * FROM safety_records WHERE id = ?').get(Number(info.lastInsertRowid)));
});

app.patch('/api/safety/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM safety_records WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Safety record not found' });

  const { status, compliance_score } = req.body;
  db.prepare(`UPDATE safety_records SET status = ?, compliance_score = ? WHERE id = ?`).run(
    status || existing.status,
    compliance_score !== undefined ? Number(compliance_score) : existing.compliance_score,
    id
  );
  detectFactoryProblems(14);
  res.json(db.prepare('SELECT * FROM safety_records WHERE id = ?').get(id));
});

// ==========================================
// MODULE 5: Centralized Problem Reporting & Decision Support
// ==========================================
app.post('/api/problems/scan', (req, res) => {
  const analysisDays = Number(req.body?.analysisDays || 14);
  const result = detectFactoryProblems(analysisDays);
  res.json(result);
});

app.get('/api/problems', (req, res) => {
  const problems = db.prepare(`
    SELECT p.*, u.name as assigned_name, u.role as assigned_role
    FROM problems p
    LEFT JOIN users u ON p.assigned_to_user_id = u.id
    ORDER BY (p.status = 'Resolved') ASC, p.priority_score DESC, p.id DESC
  `).all();

  const audits = db.prepare('SELECT * FROM problem_audit_logs ORDER BY id DESC').all();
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
});

app.post('/api/problems', (req, res) => {
  const { source_module, category, title, description, severity, assigned_to_user_id, reported_by } = req.body;

  // Intelligent auto-recommendation lookup based on category/module
  let recommendation = 'Assign responsible supervisor for root-cause inspection, contain immediate production/quality impact, and log corrective action.';
  let recommendation_reason = `Manually reported ${severity || 'Medium'} issue in ${source_module}; requires structured triage and SLA tracking.`;
  const priorityMap = { Critical: 95, High: 80, Medium: 60, Low: 40 };

  if ((category || '').toLowerCase().includes('machine')) {
    recommendation = 'Dispatch Maintenance Technician for fault isolation, switch line to backup unit if available, and log spare parts requirement.';
    recommendation_reason = 'Machine faults directly degrade line capacity and trigger recurring stitch/cutting defects.';
  } else if ((category || '').toLowerCase().includes('quality')) {
    recommendation = 'Quarantine affected lot, conduct 100% inline verification on current batch, and recalibrate workstation parameters.';
    recommendation_reason = 'Early defect containment prevents rework cascade across downstream finishing and packing.';
  } else if ((category || '').toLowerCase().includes('safety')) {
    recommendation = 'Restrict hazard zone immediately, issue PPE/engineering fix, and complete Safety Officer verification sign-off.';
    recommendation_reason = 'Safety compliance risks carry immediate worker welfare and buyer audit exposure.';
  }

  const info = db.prepare(`
    INSERT INTO problems (
      rule_key, source_module, category, title, description, severity,
      detected_type, metric_value, threshold_value, assigned_to_user_id,
      status, recommendation, recommendation_reason, priority_score
    ) VALUES ('', ?, ?, ?, ?, ?, 'Manual', 'Manual Report', 'User Reported', ?, 'Open', ?, ?, ?)
  `).run(
    source_module || 'Production & Inventory',
    category || 'Operational Issue',
    title,
    description,
    severity || 'Medium',
    assigned_to_user_id ? Number(assigned_to_user_id) : null,
    recommendation,
    recommendation_reason,
    priorityMap[severity] || 60
  );

  const problemId = Number(info.lastInsertRowid);
  db.prepare(`INSERT INTO problem_audit_logs (problem_id, actor_name, action, details) VALUES (?, ?, 'Manual Report Filed', ?)`).run(
    problemId,
    reported_by || 'Factory User',
    `Reported [${severity || 'Medium'}] issue: ${title}`
  );
  db.prepare(`INSERT INTO notifications (title, message, severity, module, target_role) VALUES (?, ?, ?, ?, 'Factory Manager')`).run(
    `New Problem Reported: ${title}`,
    description,
    severity || 'Medium',
    source_module || 'Operations'
  );

  res.status(201).json(db.prepare('SELECT * FROM problems WHERE id = ?').get(problemId));
});

app.patch('/api/problems/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM problems WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Problem not found' });

  const { status, assigned_to_user_id, actor_name, note } = req.body;
  const nextStatus = status || existing.status;
  const nextAssignee = assigned_to_user_id !== undefined ? (assigned_to_user_id ? Number(assigned_to_user_id) : null) : existing.assigned_to_user_id;

  db.prepare(`
    UPDATE problems
    SET status = ?, assigned_to_user_id = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(nextStatus, nextAssignee, id);

  const changes = [];
  if (status && status !== existing.status) changes.push(`Status: ${existing.status} -> ${status}`);
  if (assigned_to_user_id !== undefined && Number(assigned_to_user_id) !== existing.assigned_to_user_id) {
    const assignee = assigned_to_user_id ? db.prepare('SELECT name, role FROM users WHERE id = ?').get(Number(assigned_to_user_id)) : null;
    changes.push(`Assigned to: ${assignee ? `${assignee.name} (${assignee.role})` : 'Unassigned'}`);
  }
  if (note) changes.push(`Note: ${note}`);

  db.prepare(`INSERT INTO problem_audit_logs (problem_id, actor_name, action, details) VALUES (?, ?, 'Updated', ?)`).run(
    id,
    actor_name || 'Factory Manager',
    changes.join(' | ') || 'Record reviewed'
  );

  res.json(db.prepare(`
    SELECT p.*, u.name as assigned_name, u.role as assigned_role
    FROM problems p LEFT JOIN users u ON p.assigned_to_user_id = u.id
    WHERE p.id = ?
  `).get(id));
});

app.get('/api/thresholds', (req, res) => {
  res.json(db.prepare('SELECT * FROM thresholds ORDER BY id ASC').all());
});

app.patch('/api/thresholds/:id', (req, res) => {
  const id = Number(req.params.id);
  const { value } = req.body;
  db.prepare('UPDATE thresholds SET value = ? WHERE id = ?').run(Number(value), id);
  const scan = detectFactoryProblems(14);
  res.json({ updated: db.prepare('SELECT * FROM thresholds WHERE id = ?').get(id), scan });
});

app.get('/api/notifications', (req, res) => {
  const rows = db.prepare('SELECT * FROM notifications ORDER BY id DESC LIMIT 40').all();
  res.json(rows);
});

app.post('/api/notifications/mark-read', (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1').run();
  res.json({ ok: true });
});

// ==========================================
// MODULE 6: What-If Analysis & Performance Benchmarking
// ==========================================
app.post('/api/whatif/simulate', (req, res) => {
  const { assumptions, periodDays } = req.body;
  const result = runWhatIfSimulation(assumptions || {}, Number(periodDays || 30));
  res.json(result);
});

app.get('/api/whatif/scenarios', (req, res) => {
  const rows = db.prepare('SELECT * FROM whatif_scenarios ORDER BY id DESC').all();
  res.json(
    rows.map((r) => ({
      ...r,
      assumptions: JSON.parse(r.assumptions_json),
      baseline: JSON.parse(r.baseline_metrics_json),
      simulated: JSON.parse(r.simulated_metrics_json),
    }))
  );
});

app.post('/api/whatif/scenarios', (req, res) => {
  const { name, description, created_by, analysis_period, assumptions, periodDays } = req.body;
  const simResult = runWhatIfSimulation(assumptions || {}, Number(periodDays || 30));
  const info = db.prepare(`
    INSERT INTO whatif_scenarios (name, description, created_by, analysis_period, assumptions_json, baseline_metrics_json, simulated_metrics_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    name,
    description || '',
    created_by || 'Production Planner',
    analysis_period || `${periodDays || 30}d`,
    JSON.stringify(simResult.assumptions),
    JSON.stringify(simResult.baseline),
    JSON.stringify(simResult.simulated)
  );
  res.status(201).json({ id: Number(info.lastInsertRowid), ...simResult });
});

app.delete('/api/whatif/scenarios/:id', (req, res) => {
  db.prepare('DELETE FROM whatif_scenarios WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

app.get('/api/benchmarks', (req, res) => {
  const periodDays = Number(req.query.periodDays || 30);
  res.json(getBenchmarks(periodDays));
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
