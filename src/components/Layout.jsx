import React, { useEffect, useState } from 'react';
import {
  LayoutGrid,
  Users,
  ClipboardCheck,
  Calendar,
  CalendarRange,
  FileText,
  Settings,
  LogOut,
  Menu,
  X,
  Download,
} from 'lucide-react';
import { formatISTClock } from '../utils/ist.js';
import { BrandLogo } from './BrandLogo.jsx';

export const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
  { id: 'directory', label: 'Employees', icon: Users },
  { id: 'daily', label: 'Daily Register', icon: ClipboardCheck },
  { id: 'monthly', label: 'Monthly Calendar', icon: Calendar },
  { id: 'leaves', label: 'Leaves', icon: CalendarRange },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'settings', label: 'Settings', icon: Settings },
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
    if (outcome === 'accepted') setInstallPrompt(null);
  };

  const isAdmin = user?.role === 'ADMIN';
  const currentTitle =
    NAV_ITEMS.find((n) => n.id === activePage)?.label || 'Dashboard';

  const SidebarContent = () => (
    <div className="flex h-full flex-col bg-[#013220] text-white">
      <div className="border-b border-white/10 px-4 py-4">
        <BrandLogo
          size="sm"
          variant="light"
          companyName={companyName || 'VAIKUNTHAN PVT LTD'}
          subtitle="Attendance"
        />
      </div>

      <nav className="flex-1 space-y-1 px-3 py-4 overflow-y-auto">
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
              className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors cursor-pointer text-left ${
                active
                  ? 'bg-white/12 text-white'
                  : 'text-emerald-100/75 hover:bg-white/6 hover:text-white'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  active ? 'text-emerald-300' : 'text-emerald-200/60'
                }`}
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-white">
              {user?.full_name}
            </div>
            <div className="text-[11px] text-emerald-200/70">
              {isAdmin ? 'Admin' : 'View-Only'}
            </div>
          </div>
          <button
            onClick={onLogout}
            className="rounded-lg p-1.5 text-emerald-200/80 hover:bg-white/10 hover:text-white cursor-pointer"
            title="Sign Out"
            aria-label="Sign Out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F6F7F9]">
      <aside className="hidden lg:block lg:w-60 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        <SidebarContent />
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-64 max-w-[80vw] h-full shadow-xl">
            <button
              onClick={() => setMobileMenuOpen(false)}
              className="absolute right-3 top-3.5 rounded-lg p-1.5 text-emerald-100 hover:bg-white/10"
              aria-label="Close menu"
            >
              <X className="h-4 w-4" />
            </button>
            <SidebarContent />
          </div>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
          <div className="flex h-14 items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3 min-w-0">
              <button
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <h1 className="truncate text-base font-semibold text-slate-900">
                {currentTitle}
              </h1>
            </div>

            <div className="flex items-center gap-2.5">
              {installPrompt && (
                <button
                  onClick={handleInstallApp}
                  className="btn-secondary py-1.5 px-2.5 text-xs"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Install App</span>
                </button>
              )}

              <span className="hidden md:inline-block text-xs text-slate-500 tabular-nums">
                {istClock} IST
              </span>

              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                  isAdmin
                    ? 'bg-[#013220] text-white'
                    : 'bg-amber-50 text-amber-800 border border-amber-200'
                }`}
              >
                {isAdmin ? 'Admin' : 'View-Only'}
              </span>
            </div>
          </div>
        </header>

        {!isAdmin && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 sm:px-6 lg:px-8 py-1.5 text-xs text-amber-900">
            View-only session — only the authorized Admin can mark or edit records.
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1320px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
