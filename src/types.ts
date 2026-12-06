export interface User {
  id: number;
  name: string;
  role: string;
  department: string;
  email: string;
}

export interface ProductionPlan {
  id: number;
  date: string;
  line_name: string;
  department: string;
  style_code: string;
  target_qty: number;
  actual_qty: number;
  rejected_qty: number;
  shift: string;
  supervisor_name: string;
  status: string;
  notes: string;
}

export interface Material {
  id: number;
  sku: string;
  name: string;
  category: string;
  unit: string;
  current_stock: number;
  min_stock_level: number;
  reorder_qty: number;
  unit_cost: number;
  supplier_id: number | null;
  supplier_name?: string;
  last_updated: string;
}

export interface StockMovement {
  id: number;
  material_id: number;
  movement_type: 'RECEIPT' | 'ISSUE';
  quantity: number;
  reference_note: string;
  performed_by: string;
  created_at: string;
  sku?: string;
  material_name?: string;
  unit?: string;
}

export interface QualityInspection {
  id: number;
  date: string;
  line_name: string;
  department: string;
  style_code: string;
  defect_type: string;
  inspected_qty: number;
  passed_qty: number;
  failed_qty: number;
  inspector_name: string;
  severity: string;
  notes: string;
}

export interface AttendanceRecord {
  id: number;
  date: string;
  employee_id: string;
  employee_name: string;
  department: string;
  line_name: string;
  shift: string;
  scheduled_start: string;
  scheduled_end: string;
  check_in: string;
  check_out: string;
  status: 'Present' | 'Late' | 'Absent';
  overtime_hours: number;
  notes: string;
}

export interface WorkforceLineSummary {
  department: string;
  line_name: string;
  shift: string;
  required_headcount: number;
  rostered: number;
  present: number;
  late: number;
  absent: number;
  overtime_hours: number;
}

export interface Machine {
  id: number;
  machine_code: string;
  name: string;
  type: string;
  line_name: string;
  department: string;
  status: 'Operational' | 'Maintenance' | 'Breakdown';
  health_score: number;
  last_maintenance_date: string;
  next_maintenance_date: string;
  fault_notes: string;
}

export interface MaintenanceLog {
  id: number;
  machine_id: number;
  machine_code?: string;
  machine_name?: string;
  line_name?: string;
  task_title: string;
  task_type: 'Preventive' | 'Corrective' | 'Emergency';
  scheduled_date: string;
  completed_date: string;
  technician_name: string;
  status: 'Scheduled' | 'In Progress' | 'Completed';
  cost: number;
  notes: string;
}

export interface CustomerOrder {
  id: number;
  order_code: string;
  customer_name: string;
  style_name: string;
  department: string;
  line_name: string;
  ordered_qty: number;
  completed_qty: number;
  deadline_date: string;
  dispatch_date: string;
  dispatch_status: 'In Production' | 'Ready to Dispatch' | 'Dispatched' | 'Delayed';
  unit_price: number;
  notes: string;
}

export interface BudgetVariance {
  id: number;
  department: string;
  category: string;
  period_month: string;
  allocated_amount: number;
  spent_amount: number;
  variance: number;
  utilizationPct: number;
}

export interface ExpenseRecord {
  id: number;
  date: string;
  department: string;
  category: string;
  description: string;
  amount: number;
  approved_by: string;
  reference_no: string;
}

export interface Supplier {
  id: number;
  name: string;
  contact_person: string;
  material_specialty: string;
  lead_time_days: number;
  rating: number;
  total_deliveries: number;
  on_time_deliveries: number;
  quality_pass_rate: number;
  status: string;
}

export interface PurchaseOrder {
  id: number;
  po_number: string;
  supplier_id: number;
  supplier_name?: string;
  material_id: number;
  material_name?: string;
  unit?: string;
  quantity: number;
  total_cost: number;
  order_date: string;
  expected_date: string;
  delivered_date: string;
  delivery_status: 'Ordered' | 'Delivered' | 'Delayed';
  quality_status: 'Pending' | 'Passed' | 'Failed';
  notes: string;
}

export interface SafetyRecord {
  id: number;
  date: string;
  record_type: 'Checklist' | 'Incident';
  area: string;
  department: string;
  title: string;
  severity: 'Low' | 'Medium' | 'High' | 'Critical';
  compliance_score: number;
  status: 'Compliant' | 'Action Required' | 'Resolved';
  reported_by: string;
  notes: string;
}

export interface ProblemAuditLog {
  id: number;
  problem_id: number;
  actor_name: string;
  action: string;
  details: string;
  created_at: string;
}

export interface FactoryProblem {
  id: number;
  rule_key: string;
  source_module: string;
  category: string;
  title: string;
  description: string;
  severity: 'Low' | 'Medium' | 'High' | 'Critical';
  detected_type: 'Automated' | 'Manual';
  metric_value: string;
  threshold_value: string;
  assigned_to_user_id: number | null;
  assigned_name?: string;
  assigned_role?: string;
  status: 'Open' | 'Investigating' | 'In Progress' | 'Resolved';
  recommendation: string;
  recommendation_reason: string;
  priority_score: number;
  created_at: string;
  updated_at: string;
  auditHistory?: ProblemAuditLog[];
}

export interface Threshold {
  id: number;
  key: string;
  label: string;
  module: string;
  value: number;
  unit: string;
  description: string;
}

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  severity: string;
  module: string;
  target_role: string;
  is_read: number;
  created_at: string;
}
