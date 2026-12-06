require('dotenv').config();
const { Pool } = require('pg');

const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;

if (!connectionString) {
  throw new Error(
    'DATABASE_URL (or POSTGRES_URL) environment variable is required to connect to Supabase PostgreSQL.'
  );
}

const isLocalDb =
  connectionString.includes('localhost') || connectionString.includes('127.0.0.1');

const pool = new Pool({
  connectionString,
  ssl: isLocalDb ? false : { rejectUnauthorized: false },
  max: 10,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 10000,
});

async function query(text, params = []) {
  return pool.query(text, params);
}

async function queryAll(text, params = []) {
  const res = await pool.query(text, params);
  return res.rows;
}

async function queryOne(text, params = []) {
  const res = await pool.query(text, params);
  return res.rows[0] || null;
}

async function initSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      department TEXT NOT NULL,
      email TEXT NOT NULL
    );

    -- Module 1: Production & Inventory Management
    CREATE TABLE IF NOT EXISTS production_plans (
      id SERIAL PRIMARY KEY,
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
      created_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      contact_person TEXT NOT NULL,
      material_specialty TEXT NOT NULL,
      lead_time_days INTEGER NOT NULL DEFAULT 7,
      rating DOUBLE PRECISION NOT NULL DEFAULT 4.5,
      total_deliveries INTEGER NOT NULL DEFAULT 0,
      on_time_deliveries INTEGER NOT NULL DEFAULT 0,
      quality_pass_rate DOUBLE PRECISION NOT NULL DEFAULT 95.0,
      status TEXT NOT NULL DEFAULT 'Active'
    );

    CREATE TABLE IF NOT EXISTS materials (
      id SERIAL PRIMARY KEY,
      sku TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      unit TEXT NOT NULL,
      current_stock DOUBLE PRECISION NOT NULL DEFAULT 0,
      min_stock_level DOUBLE PRECISION NOT NULL DEFAULT 100,
      reorder_qty DOUBLE PRECISION NOT NULL DEFAULT 500,
      unit_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
      supplier_id INTEGER REFERENCES suppliers(id) ON DELETE SET NULL,
      last_updated TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')
    );

    CREATE TABLE IF NOT EXISTS stock_movements (
      id SERIAL PRIMARY KEY,
      material_id INTEGER NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
      movement_type TEXT NOT NULL CHECK (movement_type IN ('RECEIPT', 'ISSUE')),
      quantity DOUBLE PRECISION NOT NULL,
      reference_note TEXT DEFAULT '',
      performed_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')
    );

    -- Module 2: Quality Control & Workforce Management
    CREATE TABLE IF NOT EXISTS quality_inspections (
      id SERIAL PRIMARY KEY,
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
      created_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')
    );

    CREATE TABLE IF NOT EXISTS workforce_attendance (
      id SERIAL PRIMARY KEY,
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
      overtime_hours DOUBLE PRECISION NOT NULL DEFAULT 0,
      notes TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS department_staffing_needs (
      id SERIAL PRIMARY KEY,
      department TEXT NOT NULL,
      line_name TEXT NOT NULL,
      shift TEXT NOT NULL DEFAULT 'Day',
      required_headcount INTEGER NOT NULL
    );

    -- Module 3: Machine Maintenance & Order Delivery Management
    CREATE TABLE IF NOT EXISTS machines (
      id SERIAL PRIMARY KEY,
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
      id SERIAL PRIMARY KEY,
      machine_id INTEGER NOT NULL REFERENCES machines(id) ON DELETE CASCADE,
      task_title TEXT NOT NULL,
      task_type TEXT NOT NULL CHECK (task_type IN ('Preventive', 'Corrective', 'Emergency')),
      scheduled_date TEXT NOT NULL,
      completed_date TEXT DEFAULT '',
      technician_name TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Scheduled', 'In Progress', 'Completed')),
      cost DOUBLE PRECISION NOT NULL DEFAULT 0,
      notes TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS customer_orders (
      id SERIAL PRIMARY KEY,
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
      unit_price DOUBLE PRECISION NOT NULL DEFAULT 12.0,
      notes TEXT DEFAULT ''
    );

    -- Module 4: Cost, Supplier & Safety Management
    CREATE TABLE IF NOT EXISTS budgets (
      id SERIAL PRIMARY KEY,
      department TEXT NOT NULL,
      category TEXT NOT NULL,
      period_month TEXT NOT NULL,
      allocated_amount DOUBLE PRECISION NOT NULL
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id SERIAL PRIMARY KEY,
      date TEXT NOT NULL,
      department TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      amount DOUBLE PRECISION NOT NULL,
      approved_by TEXT NOT NULL,
      reference_no TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS purchase_orders (
      id SERIAL PRIMARY KEY,
      po_number TEXT NOT NULL UNIQUE,
      supplier_id INTEGER NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
      material_id INTEGER NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
      quantity DOUBLE PRECISION NOT NULL,
      total_cost DOUBLE PRECISION NOT NULL,
      order_date TEXT NOT NULL,
      expected_date TEXT NOT NULL,
      delivered_date TEXT DEFAULT '',
      delivery_status TEXT NOT NULL CHECK (delivery_status IN ('Ordered', 'Delivered', 'Delayed')),
      quality_status TEXT NOT NULL CHECK (quality_status IN ('Pending', 'Passed', 'Failed')),
      notes TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS safety_records (
      id SERIAL PRIMARY KEY,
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
      id SERIAL PRIMARY KEY,
      key TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL,
      module TEXT NOT NULL,
      value DOUBLE PRECISION NOT NULL,
      unit TEXT NOT NULL,
      description TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS problems (
      id SERIAL PRIMARY KEY,
      rule_key TEXT DEFAULT '',
      source_module TEXT NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      severity TEXT NOT NULL CHECK (severity IN ('Low', 'Medium', 'High', 'Critical')),
      detected_type TEXT NOT NULL CHECK (detected_type IN ('Automated', 'Manual')),
      metric_value TEXT DEFAULT '',
      threshold_value TEXT DEFAULT '',
      assigned_to_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      status TEXT NOT NULL CHECK (status IN ('Open', 'Investigating', 'In Progress', 'Resolved')),
      recommendation TEXT NOT NULL DEFAULT '',
      recommendation_reason TEXT NOT NULL DEFAULT '',
      priority_score INTEGER NOT NULL DEFAULT 50,
      created_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS'),
      updated_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')
    );

    CREATE TABLE IF NOT EXISTS problem_audit_logs (
      id SERIAL PRIMARY KEY,
      problem_id INTEGER NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
      actor_name TEXT NOT NULL,
      action TEXT NOT NULL,
      details TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'Medium',
      module TEXT NOT NULL,
      target_role TEXT NOT NULL DEFAULT 'All',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')
    );

    -- Module 6: What-If Analysis & Performance Benchmarking
    CREATE TABLE IF NOT EXISTS whatif_scenarios (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      created_by TEXT NOT NULL,
      analysis_period TEXT NOT NULL DEFAULT '30d',
      assumptions_json TEXT NOT NULL,
      baseline_metrics_json TEXT NOT NULL,
      simulated_metrics_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')
    );
  `);
}

module.exports = { pool, query, queryAll, queryOne, initSchema };
