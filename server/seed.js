const { db } = require('./db');

function dayOffset(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function monthKey() {
  return new Date().toISOString().slice(0, 7);
}

function seedDatabase() {
  const existingUsers = db.prepare('SELECT COUNT(*) as count FROM users').get();
  if (existingUsers.count > 0) return;

  // 1. Stakeholders / Users (All roles from the PDF specification)
  const users = [
    ['Tariqul Hasan', 'Factory Owner', 'Executive', 'tariqul@smartgarments.com'],
    ['Siful Islam Marzan', 'Factory Manager', 'Operations', 'marzan@smartgarments.com'],
    ['Md. Eftekhar Alam Khan Fardin', 'Production Planner', 'Planning', 'fardin@smartgarments.com'],
    ['Fuad Naheean', 'Department Manager', 'Sewing', 'fuad@smartgarments.com'],
    ['Kamrul Islam', 'Production Supervisor', 'Sewing', 'kamrul@smartgarments.com'],
    ['Rashed Mia', 'Storekeeper', 'Inventory', 'rashed@smartgarments.com'],
    ['Nadia Sultana', 'Inventory Manager', 'Inventory', 'nadia@smartgarments.com'],
    ['Farhana Yasmin', 'Quality Inspector', 'Quality Control', 'farhana@smartgarments.com'],
    ['Mahmudul Haque', 'Quality Manager', 'Quality Control', 'mahmud@smartgarments.com'],
    ['Sabina Akter', 'HR Manager', 'Human Resources', 'sabina@smartgarments.com'],
    ['Jubayer Ahmed', 'Machine Technician', 'Maintenance', 'jubayer@smartgarments.com'],
    ['Shafiqur Rahman', 'Maintenance Manager', 'Maintenance', 'shafiq@smartgarments.com'],
    ['Ariful Chowdhury', 'Order Officer', 'Merchandising', 'arif@smartgarments.com'],
    ['Tanvir Hossain', 'Finance Manager', 'Finance', 'tanvir@smartgarments.com'],
    ['Mehedi Hasan', 'Procurement Manager', 'Procurement', 'mehedi@smartgarments.com'],
    ['Rezaul Karim', 'Safety Officer', 'Compliance & Safety', 'rezaul@smartgarments.com'],
  ];
  const insertUser = db.prepare('INSERT INTO users (name, role, department, email) VALUES (?, ?, ?, ?)');
  for (const u of users) insertUser.run(...u);

  // 2. Suppliers
  const suppliers = [
    ['Bengal Textile Mills Ltd.', 'Mr. Alamgir', 'Denim & Woven Fabrics', 6, 4.7, 42, 40, 97.5, 'Active'],
    ['Apex Knitwear Yarns', 'Ms. Taslima', 'Cotton Jersey & Rib', 5, 4.5, 35, 32, 95.8, 'Active'],
    ['Dhaka Trim & Zippers Co.', 'Mr. Rafiq', 'Zippers, Buttons & Rivets', 9, 3.3, 28, 20, 86.2, 'Watchlist'],
    ['Padma Dyeing & Threads', 'Mr. Solaiman', 'Polyester Sewing Threads', 4, 4.8, 50, 48, 98.4, 'Active'],
    ['Chittagong Packaging Hub', 'Ms. Nusrat', 'Poly Bags & Export Cartons', 8, 3.8, 22, 17, 90.0, 'Active'],
  ];
  const insertSupplier = db.prepare(
    'INSERT INTO suppliers (name, contact_person, material_specialty, lead_time_days, rating, total_deliveries, on_time_deliveries, quality_pass_rate, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const s of suppliers) insertSupplier.run(...s);

  // 3. Materials (with realistic low-stock & critical shortages)
  const materials = [
    ['FAB-DEN-12', '12oz Indigo Stretch Denim', 'Fabric', 'Meters', 420, 600, 1500, 4.85, 1],
    ['FAB-JER-180', '180 GSM Combed Cotton Jersey', 'Fabric', 'Kg', 1850, 800, 2000, 6.20, 2],
    ['TRM-ZIP-YKK', 'Brass Metal Zippers 18cm', 'Trims', 'Pieces', 1400, 2500, 8000, 0.28, 3],
    ['THR-POL-402', 'Core-Spun Polyester Thread (Navy)', 'Thread', 'Cones', 680, 300, 1000, 1.95, 4],
    ['TRM-BTN-14', '4-Hole Matte Shirt Buttons', 'Trims', 'Pieces', 12400, 5000, 15000, 0.04, 3],
    ['PKG-CTN-EX', '5-Ply Export Master Cartons', 'Packaging', 'Boxes', 210, 400, 1200, 1.35, 5],
    ['FAB-TWL-240', '240 GSM Chino Twill (Khaki)', 'Fabric', 'Meters', 980, 500, 1200, 4.10, 1],
  ];
  const insertMat = db.prepare(
    'INSERT INTO materials (sku, name, category, unit, current_stock, min_stock_level, reorder_qty, unit_cost, supplier_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const m of materials) insertMat.run(...m);

  // Stock Movements
  const movements = [
    [1, 'RECEIPT', 800, 'PO-2026-101 Batch A', 'Rashed Mia'],
    [1, 'ISSUE', 380, 'Issued to Cutting Dept for ORD-4012', 'Rashed Mia'],
    [2, 'RECEIPT', 2200, 'PO-2026-102 Cotton Knit Lot', 'Rashed Mia'],
    [2, 'ISSUE', 350, 'Issued to Sewing Line B', 'Nadia Sultana'],
    [3, 'ISSUE', 1600, 'Issued to Sewing Line A & C', 'Rashed Mia'],
    [6, 'ISSUE', 290, 'Packing Dept Shipment Prep', 'Rashed Mia'],
  ];
  const insertMov = db.prepare(
    'INSERT INTO stock_movements (material_id, movement_type, quantity, reference_note, performed_by) VALUES (?, ?, ?, ?, ?)'
  );
  for (const mv of movements) insertMov.run(...mv);

  // 4. Production Plans (7 days of data across Lines A, B, C, D & Cutting/Finishing)
  const plans = [
    [dayOffset(-4), 'Line A', 'Sewing', 'ST-DNM-501', 600, 565, 14, 'Day', 'Kamrul Islam', 'Completed', 'Normal output'],
    [dayOffset(-4), 'Line B', 'Sewing', 'ST-POLO-210', 750, 742, 8, 'Day', 'Kamrul Islam', 'Completed', 'High efficiency'],
    [dayOffset(-3), 'Line A', 'Sewing', 'ST-DNM-501', 600, 460, 26, 'Day', 'Kamrul Islam', 'Completed', 'Thread tension issues & machine stop'],
    [dayOffset(-3), 'Line C', 'Sewing', 'ST-CHN-308', 550, 535, 11, 'Day', 'Fuad Naheean', 'Completed', 'Smooth run'],
    [dayOffset(-2), 'Line A', 'Sewing', 'ST-DNM-501', 620, 435, 31, 'Day', 'Kamrul Islam', 'Completed', 'Juki machine breakdown + 3 operators absent'],
    [dayOffset(-2), 'Line B', 'Sewing', 'ST-POLO-210', 750, 738, 9, 'Day', 'Kamrul Islam', 'Completed', 'On target'],
    [dayOffset(-1), 'Line A', 'Sewing', 'ST-DNM-501', 620, 448, 29, 'Day', 'Kamrul Islam', 'Completed', 'Understaffed on pocket attach'],
    [dayOffset(-1), 'Line B', 'Sewing', 'ST-POLO-210', 760, 745, 7, 'Day', 'Kamrul Islam', 'Completed', 'Benchmark line performance'],
    [dayOffset(-1), 'Line C', 'Sewing', 'ST-CHN-308', 580, 490, 28, 'Day', 'Fuad Naheean', 'Completed', 'Zipper shortage slowed mid-shift'],
    [dayOffset(-1), 'Line D', 'Finishing', 'ST-POLO-210', 700, 680, 10, 'Day', 'Fuad Naheean', 'Completed', 'Ironing & tagging'],
    [dayOffset(0), 'Line A', 'Sewing', 'ST-DNM-501', 620, 430, 27, 'Day', 'Kamrul Islam', 'In Progress', 'Active delay due to M-104 breakdown'],
    [dayOffset(0), 'Line B', 'Sewing', 'ST-POLO-210', 760, 740, 8, 'Day', 'Kamrul Islam', 'In Progress', 'Tracking ahead of schedule'],
    [dayOffset(0), 'Cutting Floor 1', 'Cutting', 'ST-DNM-501', 800, 775, 6, 'Day', 'Kamrul Islam', 'In Progress', 'Denim stock running low'],
    [dayOffset(0), 'Packing Unit 1', 'Packing', 'ST-POLO-210', 720, 695, 4, 'Day', 'Fuad Naheean', 'In Progress', 'Carton stock warning'],
  ];
  const insertPlan = db.prepare(
    'INSERT INTO production_plans (date, line_name, department, style_code, target_qty, actual_qty, rejected_qty, shift, supervisor_name, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const p of plans) insertPlan.run(...p);

  // 5. Quality Inspections (with recurring defect types on Line A & Line C)
  const inspections = [
    [dayOffset(-3), 'Line A', 'Sewing', 'ST-DNM-501', 'Broken Stitch', 300, 278, 22, 'Farhana Yasmin', 'High', 'Lockstitch tension instability'],
    [dayOffset(-2), 'Line A', 'Sewing', 'ST-DNM-501', 'Broken Stitch', 320, 294, 26, 'Farhana Yasmin', 'High', 'Recurring on heavy denim seams'],
    [dayOffset(-1), 'Line A', 'Sewing', 'ST-DNM-501', 'Broken Stitch', 310, 284, 26, 'Farhana Yasmin', 'Critical', '3rd consecutive day of Broken Stitch spike'],
    [dayOffset(-1), 'Line B', 'Sewing', 'ST-POLO-210', 'Loose Thread', 400, 393, 7, 'Farhana Yasmin', 'Low', 'Within AQL 1.5 tolerance'],
    [dayOffset(-1), 'Line C', 'Sewing', 'ST-CHN-308', 'Skipped Stitch', 280, 256, 24, 'Mahmudul Haque', 'High', 'Needle bar timing drift'],
    [dayOffset(0), 'Line C', 'Sewing', 'ST-CHN-308', 'Skipped Stitch', 260, 239, 21, 'Farhana Yasmin', 'High', 'Recurring skipped stitch on waistband'],
    [dayOffset(0), 'Line D', 'Finishing', 'ST-POLO-210', 'Oil Stain', 350, 338, 12, 'Mahmudul Haque', 'Medium', 'Minor oil spot near placket'],
    [dayOffset(0), 'Line B', 'Sewing', 'ST-POLO-210', 'Measurement Mismatch', 380, 374, 6, 'Farhana Yasmin', 'Low', 'Excellent quality control'],
  ];
  const insertQC = db.prepare(
    'INSERT INTO quality_inspections (date, line_name, department, style_code, defect_type, inspected_qty, passed_qty, failed_qty, inspector_name, severity, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const q of inspections) insertQC.run(...q);

  // 6. Staffing Needs & Workforce Attendance
  const staffingNeeds = [
    ['Sewing', 'Line A', 'Day', 10],
    ['Sewing', 'Line B', 'Day', 8],
    ['Sewing', 'Line C', 'Day', 8],
    ['Cutting', 'Cutting Floor 1', 'Day', 5],
    ['Finishing', 'Line D', 'Day', 6],
  ];
  const insertNeed = db.prepare('INSERT INTO department_staffing_needs (department, line_name, shift, required_headcount) VALUES (?, ?, ?, ?)');
  for (const sn of staffingNeeds) insertNeed.run(...sn);

  const attendance = [
    // Line A (requires 10, today has 3 absent + 2 late -> staff shortage & absenteeism!)
    [dayOffset(0), 'EMP-101', 'Rahim Uddin', 'Sewing', 'Line A', 'Day', '08:00', '17:00', '08:02', '18:30', 'Present', 1.5, ''],
    [dayOffset(0), 'EMP-102', 'Salma Khatun', 'Sewing', 'Line A', 'Day', '08:00', '17:00', '08:28', '17:00', 'Late', 0, 'Traffic delay'],
    [dayOffset(0), 'EMP-103', 'Sumon Mia', 'Sewing', 'Line A', 'Day', '08:00', '17:00', '', '', 'Absent', 0, 'Unplanned absence'],
    [dayOffset(0), 'EMP-104', 'Nasrin Begum', 'Sewing', 'Line A', 'Day', '08:00', '17:00', '', '', 'Absent', 0, 'Sick leave'],
    [dayOffset(0), 'EMP-105', 'Rubel Hossain', 'Sewing', 'Line A', 'Day', '08:00', '17:00', '08:35', '17:00', 'Late', 0, 'Late check-in'],
    [dayOffset(0), 'EMP-106', 'Mitu Akter', 'Sewing', 'Line A', 'Day', '08:00', '17:00', '07:55', '19:30', 'Present', 2.5, 'Covering absent station'],
    [dayOffset(0), 'EMP-107', 'Sohel Rana', 'Sewing', 'Line A', 'Day', '08:00', '17:00', '', '', 'Absent', 0, 'No call'],
    [dayOffset(0), 'EMP-108', 'Parvin Sultana', 'Sewing', 'Line A', 'Day', '08:00', '17:00', '07:58', '19:00', 'Present', 2.0, 'Overtime'],
    [dayOffset(0), 'EMP-109', 'Jamal Sheikh', 'Sewing', 'Line A', 'Day', '08:00', '17:00', '08:00', '17:00', 'Present', 0, ''],
    [dayOffset(0), 'EMP-110', 'Rina Das', 'Sewing', 'Line A', 'Day', '08:00', '17:00', '07:56', '18:00', 'Present', 1.0, ''],
    // Line B (requires 8, all 8 present)
    [dayOffset(0), 'EMP-201', 'Babul Chandra', 'Sewing', 'Line B', 'Day', '08:00', '17:00', '07:52', '17:00', 'Present', 0, 'Top operator'],
    [dayOffset(0), 'EMP-202', 'Shilpi Rani', 'Sewing', 'Line B', 'Day', '08:00', '17:00', '07:55', '17:00', 'Present', 0, ''],
    [dayOffset(0), 'EMP-203', 'Monirul Islam', 'Sewing', 'Line B', 'Day', '08:00', '17:00', '07:58', '17:30', 'Present', 0.5, ''],
    [dayOffset(0), 'EMP-204', 'Jannat Ara', 'Sewing', 'Line B', 'Day', '08:00', '17:00', '07:54', '17:00', 'Present', 0, ''],
    [dayOffset(0), 'EMP-205', 'Sajib Kumar', 'Sewing', 'Line B', 'Day', '08:00', '17:00', '07:59', '17:00', 'Present', 0, ''],
    [dayOffset(0), 'EMP-206', 'Tania Rahman', 'Sewing', 'Line B', 'Day', '08:00', '17:00', '07:57', '17:00', 'Present', 0, ''],
    [dayOffset(0), 'EMP-207', 'Alamin Sheikh', 'Sewing', 'Line B', 'Day', '08:00', '17:00', '08:00', '17:00', 'Present', 0, ''],
    [dayOffset(0), 'EMP-208', 'Khaleda Begum', 'Sewing', 'Line B', 'Day', '08:00', '17:00', '07:53', '17:00', 'Present', 0, ''],
    // Line C (requires 8, 7 present, 1 late)
    [dayOffset(0), 'EMP-301', 'Habibullah', 'Sewing', 'Line C', 'Day', '08:00', '17:00', '07:58', '18:00', 'Present', 1.0, ''],
    [dayOffset(0), 'EMP-302', 'Feroza Khatun', 'Sewing', 'Line C', 'Day', '08:00', '17:00', '08:22', '17:00', 'Late', 0, ''],
    [dayOffset(0), 'EMP-303', 'Nayeem Hasan', 'Sewing', 'Line C', 'Day', '08:00', '17:00', '07:59', '17:00', 'Present', 0, ''],
    [dayOffset(0), 'EMP-304', 'Ruksana Parvin', 'Sewing', 'Line C', 'Day', '08:00', '17:00', '08:00', '17:00', 'Present', 0, ''],
    [dayOffset(0), 'EMP-305', 'Azizul Hakim', 'Sewing', 'Line C', 'Day', '08:00', '17:00', '07:56', '17:00', 'Present', 0, ''],
    [dayOffset(0), 'EMP-306', 'Laila Begum', 'Sewing', 'Line C', 'Day', '08:00', '17:00', '07:55', '17:00', 'Present', 0, ''],
    [dayOffset(0), 'EMP-307', 'Imran Khan', 'Sewing', 'Line C', 'Day', '08:00', '17:00', '08:00', '18:30', 'Present', 1.5, ''],
    // Cutting & Finishing
    [dayOffset(0), 'EMP-401', 'Delwar Hossain', 'Cutting', 'Cutting Floor 1', 'Day', '08:00', '17:00', '07:50', '17:00', 'Present', 0, 'Master Cutter'],
    [dayOffset(0), 'EMP-402', 'ashraful Alam', 'Cutting', 'Cutting Floor 1', 'Day', '08:00', '17:00', '07:55', '17:00', 'Present', 0, ''],
    [dayOffset(0), 'EMP-403', 'Mokhlesur', 'Cutting', 'Cutting Floor 1', 'Day', '08:00', '17:00', '07:59', '17:00', 'Present', 0, ''],
    [dayOffset(0), 'EMP-404', 'Kazi Mamun', 'Cutting', 'Cutting Floor 1', 'Day', '08:00', '17:00', '08:01', '17:00', 'Present', 0, ''],
    [dayOffset(0), 'EMP-501', 'Sharmin Akter', 'Finishing', 'Line D', 'Day', '08:00', '17:00', '07:55', '17:00', 'Present', 0, ''],
    [dayOffset(0), 'EMP-502', 'Ripon Mia', 'Finishing', 'Line D', 'Day', '08:00', '17:00', '07:57', '17:00', 'Present', 0, ''],
    [dayOffset(0), 'EMP-503', 'Anwara Begum', 'Finishing', 'Line D', 'Day', '08:00', '17:00', '08:00', '17:00', 'Present', 0, ''],
    [dayOffset(0), 'EMP-504', 'Zahirul Islam', 'Finishing', 'Line D', 'Day', '08:00', '17:00', '07:58', '17:00', 'Present', 0, ''],
    [dayOffset(0), 'EMP-505', 'Hasina Momtaz', 'Finishing', 'Line D', 'Day', '08:00', '17:00', '07:56', '17:00', 'Present', 0, ''],
    [dayOffset(0), 'EMP-506', 'Selim Reza', 'Finishing', 'Line D', 'Day', '08:00', '17:00', '07:59', '17:00', 'Present', 0, ''],
  ];
  const insertAtt = db.prepare(
    'INSERT INTO workforce_attendance (date, employee_id, employee_name, department, line_name, shift, scheduled_start, scheduled_end, check_in, check_out, status, overtime_hours, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const a of attendance) insertAtt.run(...a);

  // 7. Machines & Maintenance Logs
  const machines = [
    ['M-104', 'Juki DDL-8700 Lockstitch #4', 'Lockstitch Sewing', 'Line A', 'Sewing', 'Breakdown', 42, dayOffset(-45), dayOffset(-5), 'Hook gear seized; causing broken stitches & line stoppage'],
    ['M-105', 'Brother S-7300A Nexio #5', 'Electronic Lockstitch', 'Line A', 'Sewing', 'Operational', 88, dayOffset(-12), dayOffset(18), ''],
    ['M-108', 'Kansai Special FX-4404', 'Waistband Multi-Needle', 'Line C', 'Sewing', 'Maintenance', 68, dayOffset(-34), dayOffset(-2), 'Needle bar timing recalibration in progress'],
    ['M-201', 'Juki MO-6714S Overlock', '4-Thread Overlock', 'Line B', 'Sewing', 'Operational', 95, dayOffset(-8), dayOffset(22), ''],
    ['M-202', 'Pegasus W500 Flatlock', 'Coverstitch', 'Line B', 'Sewing', 'Operational', 92, dayOffset(-10), dayOffset(20), ''],
    ['M-301', 'Lectra Vector Auto-Cutter', 'CNC Fabric Cutter', 'Cutting Floor 1', 'Cutting', 'Operational', 91, dayOffset(-15), dayOffset(15), ''],
    ['M-401', 'Veit 8363 Steam Finisher', 'Steam Tunnel Press', 'Line D', 'Finishing', 'Operational', 89, dayOffset(-20), dayOffset(10), ''],
  ];
  const insertMachine = db.prepare(
    'INSERT INTO machines (machine_code, name, type, line_name, department, status, health_score, last_maintenance_date, next_maintenance_date, fault_notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const mc of machines) insertMachine.run(...mc);

  const maintLogs = [
    [1, 'Emergency Hook Gear & Bobbin Case Replacement', 'Emergency', dayOffset(0), '', 'Jubayer Ahmed', 'In Progress', 320, 'Awaiting replacement rotary hook assembly'],
    [3, 'Needle Bar Timing & Tension Calibration', 'Corrective', dayOffset(-1), '', 'Jubayer Ahmed', 'In Progress', 145, 'Preventing skipped stitches on Line C'],
    [4, 'Routine Lubrication & Blade Sharpening', 'Preventive', dayOffset(-8), dayOffset(-8), 'Jubayer Ahmed', 'Completed', 65, 'Passed vibration test'],
    [6, 'Laser Alignment & Blade Belt Check', 'Preventive', dayOffset(4), '', 'Shafiqur Rahman', 'Scheduled', 180, 'Upcoming scheduled check'],
  ];
  const insertMaint = db.prepare(
    'INSERT INTO maintenance_logs (machine_id, task_title, task_type, scheduled_date, completed_date, technician_name, status, cost, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const ml of maintLogs) insertMaint.run(...ml);

  // 8. Customer Orders & Delivery Tracking
  const orders = [
    ['ORD-2048', 'Nordic Denim Co.', 'Men Slim Fit Stretch Jeans (ST-DNM-501)', 'Sewing', 'Line A', 5000, 3180, dayOffset(2), '', 'Delayed', 14.50, 'At critical risk: Line A breakdown + denim low stock'],
    ['ORD-2049', 'Metro Apparel EU', 'Classic Pique Polo Shirt (ST-POLO-210)', 'Sewing', 'Line B', 6000, 5650, dayOffset(5), '', 'In Production', 8.80, 'Ahead of schedule; Line B running at 98%'],
    ['ORD-2050', 'UrbanChic Retail', 'Tapered Chino Trousers (ST-CHN-308)', 'Sewing', 'Line C', 4200, 2950, dayOffset(4), '', 'In Production', 12.20, 'Monitor zipper availability closely'],
    ['ORD-2045', 'Hanseatic Basics', 'Crewneck Cotton Tee (ST-TEE-102)', 'Finishing', 'Line D', 4500, 4500, dayOffset(-1), dayOffset(-1), 'Dispatched', 6.40, 'Shipped via Chittagong Port on schedule'],
    ['ORD-2051', 'Solstice Athleisure', 'Performance Fleece Hoodie (ST-HDY-404)', 'Sewing', 'Line B', 3000, 1200, dayOffset(11), '', 'In Production', 16.00, 'On track'],
  ];
  const insertOrder = db.prepare(
    'INSERT INTO customer_orders (order_code, customer_name, style_name, department, line_name, ordered_qty, completed_qty, deadline_date, dispatch_date, dispatch_status, unit_price, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const o of orders) insertOrder.run(...o);

  // 9. Budgets & Expenses
  const mk = monthKey();
  const budgets = [
    ['Sewing', 'Labor & Overtime', mk, 42000],
    ['Sewing', 'Maintenance & Spares', mk, 6500],
    ['Cutting', 'Raw Materials', mk, 58000],
    ['Finishing', 'Utilities & Steam', mk, 9500],
    ['Packing', 'Packaging & Logistics', mk, 12000],
    ['Compliance & Safety', 'PPE & Fire Safety', mk, 5000],
  ];
  const insertBudget = db.prepare('INSERT INTO budgets (department, category, period_month, allocated_amount) VALUES (?, ?, ?, ?)');
  for (const b of budgets) insertBudget.run(...b);

  const expenses = [
    [dayOffset(-10), 'Sewing', 'Labor & Overtime', 'Line A/B/C Regular Payroll Cycle 1', 26500, 'Tanvir Hossain', 'EXP-901'],
    [dayOffset(-2), 'Sewing', 'Labor & Overtime', 'Excessive Line A Overtime Surge + Bonus', 18400, 'Tanvir Hossain', 'EXP-914'], // Overruns 42000 -> 44900!
    [dayOffset(-3), 'Sewing', 'Maintenance & Spares', 'Emergency Juki Rotary Hook & Drive Motors', 4850, 'Shafiqur Rahman', 'EXP-918'],
    [dayOffset(-1), 'Sewing', 'Maintenance & Spares', 'Kansai Needle Bar Parts & Calibration', 2150, 'Shafiqur Rahman', 'EXP-922'], // Overruns 6500 -> 7000!
    [dayOffset(-8), 'Cutting', 'Raw Materials', 'Indigo Denim & Cotton Jersey Fabric Batch', 44200, 'Mehedi Hasan', 'EXP-905'],
    [dayOffset(-4), 'Finishing', 'Utilities & Steam', 'Boiler Gas & Steam Finishing Power', 6800, 'Tanvir Hossain', 'EXP-910'],
    [dayOffset(-5), 'Packing', 'Packaging & Logistics', 'Export Cartons & Barcode Labels', 8400, 'Mehedi Hasan', 'EXP-911'],
    [dayOffset(-6), 'Compliance & Safety', 'PPE & Fire Safety', 'Fire Extinguisher Refill & Needle Guards', 3100, 'Rezaul Karim', 'EXP-909'],
  ];
  const insertExpense = db.prepare('INSERT INTO expenses (date, department, category, description, amount, approved_by, reference_no) VALUES (?, ?, ?, ?, ?, ?, ?)');
  for (const e of expenses) insertExpense.run(...e);

  // 10. Purchase Orders
  const pos = [
    ['PO-2026-105', 3, 3, 8000, 2240, dayOffset(-12), dayOffset(-2), '', 'Delayed', 'Pending', 'Supplier missed deadline by 2 days; blocking Line A/C trims'],
    ['PO-2026-106', 1, 1, 1500, 7275, dayOffset(-4), dayOffset(2), '', 'Ordered', 'Pending', 'In transit from Gazipur mill'],
    ['PO-2026-107', 5, 6, 1200, 1620, dayOffset(-9), dayOffset(-1), '', 'Delayed', 'Pending', 'Carton batch delayed at port customs'],
    ['PO-2026-104', 2, 2, 2000, 12400, dayOffset(-15), dayOffset(-9), dayOffset(-9), 'Delivered', 'Passed', '100% GSM test pass'],
    ['PO-2026-103', 3, 5, 10000, 400, dayOffset(-18), dayOffset(-10), dayOffset(-8), 'Delivered', 'Failed', '14% button cracking failed incoming QC'],
  ];
  const insertPO = db.prepare(
    'INSERT INTO purchase_orders (po_number, supplier_id, material_id, quantity, total_cost, order_date, expected_date, delivered_date, delivery_status, quality_status, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const po of pos) insertPO.run(...po);

  // 11. Safety Records (Checklists & Incidents)
  const safety = [
    [dayOffset(-2), 'Checklist', 'Sewing Floor - Line A', 'Sewing', 'Needle Guard & Eye-Shield Monthly Audit', 'High', 74, 'Action Required', 'Rezaul Karim', '4 machines missing transparent needle guards'],
    [dayOffset(-1), 'Incident', 'Boiler & Steam Zone', 'Finishing', 'Minor Steam Valve Pressure Leak Near Press #2', 'High', 65, 'Action Required', 'Rezaul Karim', 'Area cordoned; gasket replacement scheduled'],
    [dayOffset(-4), 'Checklist', 'Cutting Floor 1', 'Cutting', 'Metal Mesh Glove & Emergency Stop Audit', 'Low', 96, 'Compliant', 'Rezaul Karim', 'All operators wearing PPE'],
    [dayOffset(-5), 'Checklist', 'Main Warehouse & Chemical Store', 'Inventory', 'Fire Exit Clearance & Extinguisher Pressure Check', 'Medium', 88, 'Compliant', 'Rezaul Karim', 'Aisles cleared and tagged'],
  ];
  const insertSafety = db.prepare(
    'INSERT INTO safety_records (date, record_type, area, department, title, severity, compliance_score, status, reported_by, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const sf of safety) insertSafety.run(...sf);

  // 12. Automated Detection Thresholds (Module 5 Input)
  const thresholds = [
    ['min_productivity_pct', 'Min Line Productivity (%)', 'Production & Inventory', 85, '%', 'Lines operating below this target attainment % trigger low productivity alerts'],
    ['max_defect_rate_pct', 'Max Defect Rate (%)', 'Quality Control & Workforce', 4.5, '%', 'Inspections or production lines exceeding this defect rate trigger quality alerts'],
    ['max_absenteeism_pct', 'Max Workforce Absenteeism (%)', 'Quality Control & Workforce', 10, '%', 'Lines exceeding this absence percentage trigger workforce shortage alerts'],
    ['order_delay_risk_days', 'Order Deadline Buffer (Days)', 'Machine Maintenance & Order Delivery', 3, 'days', 'Incomplete orders within this many days of deadline trigger delivery risk alerts'],
    ['budget_overrun_warn_pct', 'Budget Utilization Warning (%)', 'Cost, Supplier & Safety', 95, '%', 'Departments exceeding this budget threshold trigger financial variance alerts'],
    ['min_supplier_ontime_pct', 'Min Supplier On-Time Rate (%)', 'Cost, Supplier & Safety', 85, '%', 'Suppliers below this delivery rate trigger procurement reliability alerts'],
    ['min_safety_compliance_pct', 'Min Safety Compliance Score (%)', 'Cost, Supplier & Safety', 85, '%', 'Safety audits below this score trigger compliance risk alerts'],
  ];
  const insertThresh = db.prepare('INSERT INTO thresholds (key, label, module, value, unit, description) VALUES (?, ?, ?, ?, ?, ?)');
  for (const t of thresholds) insertThresh.run(...t);
}

module.exports = { seedDatabase };
