import React, { useEffect, useState } from 'react';
import {
  Bell,
  Boxes,
  CheckCheck,
  ClipboardList,
  DollarSign,
  Factory,
  LayoutDashboard,
  Menu,
  ScanSearch,
  Sparkles,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { fetchJson, postJson } from './api';
import { Badge, severityTone } from './components/SharedUI';
import { CostSupplierSafetyPage } from './pages/CostSupplierSafetyPage';
import { MaintenanceOrdersPage } from './pages/MaintenanceOrdersPage';
import { OverviewDashboard } from './pages/OverviewDashboard';
import { ProblemDecisionPage } from './pages/ProblemDecisionPage';
import { ProductionInventoryPage } from './pages/ProductionInventoryPage';
import { QualityWorkforcePage } from './pages/QualityWorkforcePage';
import { WhatIfBenchmarkPage } from './pages/WhatIfBenchmarkPage';
import { NotificationItem, User } from './types';

type NavKey =
  | 'overview'
  | 'production'
  | 'quality'
  | 'maintenance'
  | 'cost'
  | 'problems'
  | 'whatif';

export function App() {
  const [activeTab, setActiveTab] = useState<NavKey>('overview');
  const [users, setUsers] = useState<User[]>([]);
  const [activeUserId, setActiveUserId] = useState<number>(1);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [showNotifs, setShowNotifs] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [scanning, setScanning] = useState(false);
  const [scanBanner, setScanBanner] = useState<string | null>(null);

  const loadMeta = async () => {
    const [u, n] = await Promise.all([
      fetchJson<User[]>('/users'),
      fetchJson<NotificationItem[]>('/notifications'),
    ]);
    setUsers(u);
    setNotifications(n);
    if (u.length > 0 && !u.find((x) => x.id === activeUserId)) {
      setActiveUserId(u[0].id);
    }
  };

  useEffect(() => {
    loadMeta();
  }, [refreshKey]);

  const currentUser = users.find((u) => u.id === activeUserId) || {
    id: 1,
    name: 'Tariqul Hasan',
    role: 'Factory Owner',
    department: 'Executive',
    email: '',
  };

  const unreadCount = notifications.filter((n) => n.is_read === 0).length;

  const handleGlobalScan = async () => {
    setScanning(true);
    try {
      const res = await postJson<{ totalDetectedRules: number; newlyCreated: number; updatedCount: number }>(
        '/problems/scan',
        { analysisDays: 14 }
      );
      setScanBanner(
        `Scan complete: ${res.totalDetectedRules} checks evaluated (${res.newlyCreated} new, ${res.updatedCount} updated).`
      );
      setRefreshKey((k) => k + 1);
      setTimeout(() => setScanBanner(null), 5000);
    } catch (err) {
      setScanBanner(err instanceof Error ? `Scan failed: ${err.message}` : 'Scan failed');
    } finally {
      setScanning(false);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await postJson('/notifications/mark-read', {});
      await loadMeta();
    } catch (err) {
      setScanBanner(err instanceof Error ? err.message : 'Failed to mark notifications read');
    }
  };

  const navItems: { key: NavKey; label: string; sub: string; icon: React.ReactNode }[] = [
    { key: 'overview', label: 'Control Tower', sub: 'Unified Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    { key: 'production', label: 'Production & Inventory', sub: 'Output, Stock & Alerts', icon: <Boxes className="w-4 h-4" /> },
    { key: 'quality', label: 'Quality & Workforce', sub: 'Defects, Shifts & Staff', icon: <Users className="w-4 h-4" /> },
    { key: 'maintenance', label: 'Maintenance & Orders', sub: 'Machines & Delivery', icon: <Wrench className="w-4 h-4" /> },
    { key: 'cost', label: 'Cost, Supplier & Safety', sub: 'Budgets, POs & Compliance', icon: <DollarSign className="w-4 h-4" /> },
    { key: 'problems', label: 'Problems & Decisions', sub: 'Detection & Support', icon: <ClipboardList className="w-4 h-4" /> },
    { key: 'whatif', label: 'What-If & Benchmarks', sub: 'Simulation & Rankings', icon: <Sparkles className="w-4 h-4" /> },
  ];

  const handleDataChanged = () => setRefreshKey((k) => k + 1);

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-68 bg-slate-900 text-slate-100 flex flex-col transition-transform lg:translate-x-0 lg:static ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-5 py-5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-500 flex items-center justify-center text-white shadow-sm">
              <Factory className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold tracking-tight text-white leading-tight">SmartGarments</p>
              <p className="text-[10px] uppercase tracking-wider text-indigo-300 font-semibold">
                Factory OS v2
              </p>
            </div>
          </div>
          <button onClick={() => setMobileMenuOpen(false)} className="lg:hidden text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                onClick={() => {
                  setActiveTab(item.key);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <span className={active ? 'text-white' : 'text-slate-400'}>{item.icon}</span>
                <div>
                  <div className="text-xs font-semibold leading-tight">{item.label}</div>
                  <div className={`text-[10px] mt-0.5 ${active ? 'text-indigo-100' : 'text-slate-400'}`}>
                    {item.sub}
                  </div>
                </div>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 text-[10px] text-slate-400 space-y-1">
          <p className="font-semibold text-slate-300 uppercase tracking-wider">Project Team</p>
          <p>Siful Islam Marzan (2120675)</p>
          <p>Md. Eftekhar Alam Khan Fardin (2220829)</p>
          <p>Fuad Naheean (1910591)</p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Utility Header */}
        <header className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-slate-200 px-4 lg:px-8 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-600"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="hidden sm:block">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Active Stakeholder Persona
              </p>
              <div className="flex items-center gap-2">
                <select
                  value={activeUserId}
                  onChange={(e) => setActiveUserId(Number(e.target.value))}
                  className="text-xs font-bold text-slate-900 bg-transparent outline-none cursor-pointer"
                >
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} — {u.role} ({u.department})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {scanBanner && (
              <span className="hidden md:inline-block rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-medium text-emerald-700">
                {scanBanner}
              </span>
            )}
            <button
              onClick={handleGlobalScan}
              disabled={scanning}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              <ScanSearch className="w-3.5 h-3.5" />
              {scanning ? 'Scanning...' : 'Scan Factory'}
            </button>

            <div className="relative">
              <button
                onClick={() => setShowNotifs((v) => !v)}
                className="relative p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer"
                title="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {showNotifs && (
                <div className="absolute right-0 mt-2 w-88 max-w-[90vw] rounded-xl border border-slate-200 bg-white shadow-lg z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">
                      Factory Alerts & Notifications ({unreadCount} unread)
                    </span>
                    <button
                      onClick={handleMarkAllRead}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
                    >
                      <CheckCheck className="w-3.5 h-3.5" /> Mark read
                    </button>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {notifications.slice(0, 12).map((n) => (
                      <div key={n.id} className={`p-3 text-xs ${n.is_read === 0 ? 'bg-indigo-50/40' : ''}`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">{n.title}</span>
                          <Badge label={n.severity} tone={severityTone(n.severity)} />
                        </div>
                        <p className="mt-1 text-[11px] text-slate-600">{n.message}</p>
                        <p className="mt-1 text-[10px] text-slate-400">
                          {n.module} • Target: {n.target_role}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Container */}
        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewDashboard onNavigate={(t) => setActiveTab(t as NavKey)} refreshKey={refreshKey} />
          )}
          {activeTab === 'production' && (
            <ProductionInventoryPage activeUser={currentUser.name} onDataChanged={handleDataChanged} />
          )}
          {activeTab === 'quality' && (
            <QualityWorkforcePage activeUser={currentUser.name} onDataChanged={handleDataChanged} />
          )}
          {activeTab === 'maintenance' && (
            <MaintenanceOrdersPage activeUser={currentUser.name} onDataChanged={handleDataChanged} />
          )}
          {activeTab === 'cost' && (
            <CostSupplierSafetyPage activeUser={currentUser.name} onDataChanged={handleDataChanged} />
          )}
          {activeTab === 'problems' && (
            <ProblemDecisionPage activeUser={currentUser.name} users={users} onDataChanged={handleDataChanged} />
          )}
          {activeTab === 'whatif' && <WhatIfBenchmarkPage activeUser={currentUser.name} />}
        </main>
      </div>
    </div>
  );
}

export default App;
