const path = require('node:path');
const os = require('node:os');
const sqlite = require('node:sqlite');

const DatabaseCtor = sqlite.DatabaseSync || sqlite.Database;
const isVercel = Boolean(process.env.VERCEL || process.env.NOW_REGION);
const dbPath = isVercel
  ? path.join(os.tmpdir(), 'factory.db')
  : path.join(__dirname, '..', 'factory.db');

const db = new DatabaseCtor(dbPath);

if (!isVercel) {
  db.exec('PRAGMA journal_mode = WAL;');
}
db.exec('PRAGMA foreign_keys = ON;');

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      department TEXT NOT NULL,
      email TEXT NOT NULL
    );

    -- Module 1: Production & Inventory Management
    CREATE TABLE IF NOT EXISTS production_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      line_name TEXT NOT NULL,
      department TEXT NOT NULL,
      style_code TEXT NOT NULL,
      target_qty INTEGER NOT NULL,
      actual_qty INTEGER NOT NULL DEFAULT 0,
      rejected_qty INTEGER NOT NULL DEFAULT 0,
      shift TEXT NOT NULL DEFAULT 'Day',
      supervisor_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'In Progress',
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      contact_person TEXT NOT NULL,
      material_specialty TEXT NOT NULL,
      lead_time_days INTEGER NOT NULL DEFAULT 7,
      rating REAL NOT NULL DEFAULT 4.5,
      total_deliveries INTEGER NOT NULL DEFAULT 0,
      on_time_deliveries INTEGER NOT NULL DEFAULT 0,
      quality_pass_rate REAL NOT NULL DEFAULT 95.0,
      status TEXT NOT NULL DEFAULT 'Active'
    );

    CREATE TABLE IF NOT EXISTS materials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sku TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      unit TEXT NOT NULL,
      current_stock REAL NOT NULL DEFAULT 0,
      min_stock_level REAL NOT NULL DEFAULT 100,
      reorder_qty REAL NOT NULL DEFAULT 500,
      unit_cost REAL NOT NULL DEFAULT 0,
      supplier_id INTEGER,
      last_updated TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS stock_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      material_id INTEGER NOT NULL,
      movement_type TEXT NOT NULL CHECK (movement_type IN ('RECEIPT', 'ISSUE')),
      quantity REAL NOT NULL,
      reference_note TEXT DEFAULT '',
      performed_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE
    );

    -- Module 2: Quality Control & Workforce Management
    CREATE TABLE IF NOT EXISTS quality_inspections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      line_name TEXT NOT NULL,
      department TEXT NOT NULL,
      style_code TEXT NOT NULL,
      defect_type TEXT NOT NULL,
      inspected_qty INTEGER NOT NULL,
      passed_qty INTEGER NOT NULL,
      failed_qty INTEGER NOT NULL,
      inspector_name TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'Medium',
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS workforce_attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      employee_id TEXT NOT NULL,
      employee_name TEXT NOT NULL,
      department TEXT NOT NULL,
      line_name TEXT NOT NULL,
      shift TEXT NOT NULL DEFAULT 'Day',
      scheduled_start TEXT NOT NULL DEFAULT '08:00',
      scheduled_end TEXT NOT NULL DEFAULT '17:00',
      check_in TEXT DEFAULT '',
      check_out TEXT DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('Present', 'Late', 'Absent')),
      overtime_hours REAL NOT NULL DEFAULT 0,
      notes TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS department_staffing_needs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      department TEXT NOT NULL,
      line_name TEXT NOT NULL,
      shift TEXT NOT NULL DEFAULT 'Day',
      required_headcount INTEGER NOT NULL
    );

    -- Module 3: Machine Maintenance & Order Delivery Management
    CREATE TABLE IF NOT EXISTS machines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      machine_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      line_name TEXT NOT NULL,
      department TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Operational', 'Maintenance', 'Breakdown')),
      health_score INTEGER NOT NULL DEFAULT 90,
      last_maintenance_date TEXT NOT NULL,
      next_maintenance_date TEXT NOT NULL,
      fault_notes TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS maintenance_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      machine_id INTEGER NOT NULL,
      task_title TEXT NOT NULL,
      task_type TEXT NOT NULL CHECK (task_type IN ('Preventive', 'Corrective', 'Emergency')),
      scheduled_date TEXT NOT NULL,
      completed_date TEXT DEFAULT '',
      technician_name TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Scheduled', 'In Progress', 'Completed')),
      cost REAL NOT NULL DEFAULT 0,
      notes TEXT DEFAULT '',
      FOREIGN KEY (machine_id) REFERENCES machines(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS customer_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_code TEXT NOT NULL UNIQUE,
      customer_name TEXT NOT NULL,
      style_name TEXT NOT NULL,
      department TEXT NOT NULL,
      line_name TEXT NOT NULL,
      ordered_qty INTEGER NOT NULL,
      completed_qty INTEGER NOT NULL DEFAULT 0,
      deadline_date TEXT NOT NULL,
      dispatch_date TEXT DEFAULT '',
      dispatch_status TEXT NOT NULL CHECK (dispatch_status IN ('In Production', 'Ready to Dispatch', 'Dispatched', 'Delayed')),
      unit_price REAL NOT NULL DEFAULT 12.0,
      notes TEXT DEFAULT ''
    );

    -- Module 4: Cost, Supplier & Safety Management
    CREATE TABLE IF NOT EXISTS budgets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      department TEXT NOT NULL,
      category TEXT NOT NULL,
      period_month TEXT NOT NULL,
      allocated_amount REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      department TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      amount REAL NOT NULL,
      approved_by TEXT NOT NULL,
      reference_no TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS purchase_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      po_number TEXT NOT NULL UNIQUE,
      supplier_id INTEGER NOT NULL,
      material_id INTEGER NOT NULL,
      quantity REAL NOT NULL,
      total_cost REAL NOT NULL,
      order_date TEXT NOT NULL,
      expected_date TEXT NOT NULL,
      delivered_date TEXT DEFAULT '',
      delivery_status TEXT NOT NULL CHECK (delivery_status IN ('Ordered', 'Delivered', 'Delayed')),
      quality_status TEXT NOT NULL CHECK (quality_status IN ('Pending', 'Passed', 'Failed')),
      notes TEXT DEFAULT '',
      FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE CASCADE,
      FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS safety_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      record_type TEXT NOT NULL CHECK (record_type IN ('Checklist', 'Incident')),
      area TEXT NOT NULL,
      department TEXT NOT NULL,
      title TEXT NOT NULL,
      severity TEXT NOT NULL CHECK (severity IN ('Low', 'Medium', 'High', 'Critical')),
      compliance_score INTEGER NOT NULL DEFAULT 100,
      status TEXT NOT NULL CHECK (status IN ('Compliant', 'Action Required', 'Resolved')),
      reported_by TEXT NOT NULL,
      notes TEXT DEFAULT ''
    );

    -- Module 5: Centralized Problem Reporting & Intelligent Decision Support
    CREATE TABLE IF NOT EXISTS thresholds (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      key TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL,
      module TEXT NOT NULL,
      value REAL NOT NULL,
      unit TEXT NOT NULL,
      description TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS problems (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      rule_key TEXT DEFAULT '',
      source_module TEXT NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      severity TEXT NOT NULL CHECK (severity IN ('Low', 'Medium', 'High', 'Critical')),
      detected_type TEXT NOT NULL CHECK (detected_type IN ('Automated', 'Manual')),
      metric_value TEXT DEFAULT '',
      threshold_value TEXT DEFAULT '',
      assigned_to_user_id INTEGER,
      status TEXT NOT NULL CHECK (status IN ('Open', 'Investigating', 'In Progress', 'Resolved')),
      recommendation TEXT NOT NULL DEFAULT '',
      recommendation_reason TEXT NOT NULL DEFAULT '',
      priority_score INTEGER NOT NULL DEFAULT 50,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (assigned_to_user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS problem_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      problem_id INTEGER NOT NULL,
      actor_name TEXT NOT NULL,
      action TEXT NOT NULL,
      details TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (problem_id) REFERENCES problems(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'Medium',
      module TEXT NOT NULL,
      target_role TEXT NOT NULL DEFAULT 'All',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Module 6: What-If Analysis & Performance Benchmarking
    CREATE TABLE IF NOT EXISTS whatif_scenarios (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      created_by TEXT NOT NULL,
      analysis_period TEXT NOT NULL DEFAULT '30d',
      assumptions_json TEXT NOT NULL,
      baseline_metrics_json TEXT NOT NULL,
      simulated_metrics_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

module.exports = { db, initSchema };
