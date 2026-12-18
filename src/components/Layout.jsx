import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  ClipboardCheck,
  CalendarDays,
  CalendarOff,
  FileSpreadsheet,
  Settings,
  LogOut,
  Menu,
  X,
  ShieldCheck,
  Eye,
  Clock,
  Download,
} from 'lucide-react';
import { formatISTClock } from '../utils/ist.js';
import { BrandLogo, BrandMark } from './BrandLogo.jsx';

export const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'directory', label: 'Employee Directory', icon: Users },
  { id: 'daily', label: 'Daily Attendance Register', icon: ClipboardCheck },
  { id: 'monthly', label: 'Monthly Calendar', icon: CalendarDays },
  { id: 'leaves', label: 'Leave Management', icon: CalendarOff },
  { id: 'reports', label: 'Attendance Reports', icon: FileSpreadsheet },
  { id: 'settings', label: 'Company Settings', icon: Settings },
];

export function Layout({
  activePage,
  onNavigate,
  user,
  companyName,
  onLogout,
  children,
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [istClock, setIstClock] = useState(() => formatISTClock());
  const [installPrompt, setInstallPrompt] = useState(null);

  useEffect(() => {
    const timer = setInterval(() => setIstClock(formatISTClock()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const handlePrompt = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    const handleInstalled = () => setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', handlePrompt);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handlePrompt);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const handleInstallApp = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    if (outcome === 'accepted') {
      setInstallPrompt(null);
    }
  };

  const isAdmin = user?.role === 'ADMIN';
  const currentTitle =
    NAV_ITEMS.find((n) => n.id === activePage)?.label || 'Dashboard';

  const SidebarContent = () => (
    <div className="flex h-full flex-col bg-[#013220] text-white">
      {/* Brand header */}
      <div className="border-b border-white/10 px-5 py-5">
        <BrandLogo
          size="md"
          variant="light"
          companyName={companyName || 'VAIKUNTHAN PVT LTD'}
          subtitle="Attendance Register"
        />
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 px-3 py-4 overflow-y-auto">
        <div className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          HRMS Modules
        </div>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                onNavigate(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer text-left ${
                active
                  ? 'bg-[#065236] text-white shadow-xs ring-1 ring-white/15'
                  : 'text-slate-300 hover:bg-white/5 hover:text-white'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  active ? 'text-emerald-300' : 'text-slate-400'
                }`}
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Bottom user card */}
      <div className="border-t border-white/10 p-4 space-y-3 bg-[#012216]/60">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#065236] text-xs font-bold text-emerald-200 border border-white/10">
            {user?.full_name?.slice(0, 2).toUpperCase() || 'VP'}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold text-white">
              {user?.full_name}
            </div>
            <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-slate-300">
              {isAdmin ? (
                <>
                  <ShieldCheck className="h-3 w-3 text-emerald-400" />
                  <span>Authorized Admin</span>
                </>
              ) : (
                <>
                  <Eye className="h-3 w-3 text-amber-300" />
                  <span>HR/Staff View-Only</span>
                </>
              )}
            </div>
          </div>
        </div>
        <button
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F3F5F8]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        <SidebarContent />
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw] h-full shadow-2xl">
            <button
              onClick={() => setMobileMenuOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
              aria-label="Close navigation menu"
            >
              <X className="h-5 w-5" />
            </button>
            <SidebarContent />
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
          <div className="flex h-16 items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3 min-w-0">
              <button
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
                aria-label="Open navigation menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="lg:hidden">
                <BrandMark size="sm" variant="dark" />
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-base sm:text-lg font-bold text-slate-900">
                  {currentTitle}
                </h1>
                <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500">
                  <span>{companyName || 'VAIKUNTHAN PVT LTD'}</span>
                  <span>•</span>
                  <span>Asia/Kolkata (IST)</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {installPrompt && (
                <button
                  onClick={handleInstallApp}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#013220]/25 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-[#013220] hover:bg-emerald-100 transition-colors cursor-pointer"
                  title="Install as standalone desktop/mobile Web App"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Install App</span>
                </button>
              )}

              <div className="hidden md:flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 tabular-nums">
                <Clock className="h-3.5 w-3.5 text-[#065236]" />
                <span>{istClock} IST</span>
              </div>

              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                  isAdmin
                    ? 'bg-[#013220] text-white'
                    : 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/20'
                }`}
              >
                {isAdmin ? (
                  <>
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="hidden sm:inline">Admin Mode</span>
                    <span className="sm:hidden">Admin</span>
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">View-Only Access</span>
                    <span className="sm:hidden">View</span>
                  </>
                )}
              </span>
            </div>
          </div>
        </header>

        {/* Read-only banner for HR Viewer */}
        {!isAdmin && (
          <div className="border-b border-amber-200 bg-amber-50/80 px-4 sm:px-6 lg:px-8 py-2 text-xs text-amber-900 flex items-center gap-2">
            <Eye className="h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>
              <strong>View-Only Session:</strong> Only the authorized Admin can
              mark, edit, or correct attendance, manage employees, approve leaves,
              or modify company settings.
            </span>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
