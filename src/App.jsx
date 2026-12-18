import React, { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { AuthScreen } from './components/AuthScreen.jsx';
import { BrandMark } from './components/BrandLogo.jsx';
import { Layout } from './components/Layout.jsx';
import { DashboardPage } from './pages/DashboardPage.jsx';
import { DirectoryPage } from './pages/DirectoryPage.jsx';
import { DailyRegisterPage } from './pages/DailyRegisterPage.jsx';
import { MonthlyCalendarPage } from './pages/MonthlyCalendarPage.jsx';
import { LeaveManagementPage } from './pages/LeaveManagementPage.jsx';
import { ReportsPage } from './pages/ReportsPage.jsx';
import { SettingsPage } from './pages/SettingsPage.jsx';

export function App() {
  const [booting, setBooting] = useState(true);
  const [authStatus, setAuthStatus] = useState(null);
  const [bootError, setBootError] = useState('');
  const [user, setUser] = useState(null);
  const [activePage, setActivePage] = useState('dashboard');

  const bootstrap = useCallback(async () => {
    setBooting(true);
    setBootError('');
    try {
      const status = await api.getAuthStatus();
      setAuthStatus(status);
      if (status.initialized) {
        try {
          const me = await api.me();
          setUser(me.user);
        } catch {
          setUser(null);
        }
      } else {
        setUser(null);
      }
    } catch (err) {
      setBootError(err.message || 'Unable to connect to backend service');
    } finally {
      setBooting(false);
    }
  }, []);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  const handleLogout = async () => {
    await api.logout();
    setUser(null);
    const status = await api.getAuthStatus();
    setAuthStatus(status);
  };

  if (booting) {
    return (
      <div className="min-h-screen bg-[#013220] flex items-center justify-center text-white">
        <div className="text-center space-y-3 flex flex-col items-center">
          <BrandMark size="lg" variant="light" />
          <div className="text-sm font-bold tracking-wider uppercase text-emerald-300">
            VAIKUNTHAN PVT LTD
          </div>
          <div className="text-xs text-slate-300">
            Initializing Attendance Register...
          </div>
        </div>
      </div>
    );
  }

  if (bootError) {
    return (
      <div className="min-h-screen bg-[#F3F5F8] flex items-center justify-center p-6">
        <div className="max-w-lg w-full enterprise-card p-7 space-y-4">
          <div className="inline-flex rounded-lg bg-[#013220] px-3 py-1 text-xs font-semibold text-white">
            VAIKUNTHAN PVT LTD — Deployment Setup
          </div>
          <h1 className="text-lg font-bold text-slate-900">
            Database Configuration Required
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            {bootError}
          </p>
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-700 space-y-1.5">
            <div className="font-semibold text-slate-900">
              How to complete setup on Vercel:
            </div>
            <div>
              1. Open your Vercel project → <strong>Storage</strong> → attach
              a <strong>Neon / Prisma Postgres</strong> or{' '}
              <strong>Turso</strong> database.
            </div>
            <div>
              2. Redeploy the project so{' '}
              <code className="font-mono">DATABASE_URL</code> (or{' '}
              <code className="font-mono">TURSO_DATABASE_URL</code>) is active.
            </div>
          </div>
          <button onClick={bootstrap} className="btn-primary text-xs">
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        authStatus={authStatus || { initialized: false }}
        onSuccess={(loggedInUser) => {
          setUser(loggedInUser);
          setActivePage('dashboard');
          api.getAuthStatus().then(setAuthStatus).catch(() => {});
        }}
      />
    );
  }

  const renderPage = () => {
    switch (activePage) {
      case 'dashboard':
        return <DashboardPage user={user} onNavigate={setActivePage} />;
      case 'directory':
        return <DirectoryPage user={user} />;
      case 'daily':
        return <DailyRegisterPage user={user} />;
      case 'monthly':
        return <MonthlyCalendarPage user={user} />;
      case 'leaves':
        return <LeaveManagementPage user={user} />;
      case 'reports':
        return <ReportsPage user={user} />;
      case 'settings':
        return <SettingsPage user={user} />;
      default:
        return <DashboardPage user={user} onNavigate={setActivePage} />;
    }
  };

  return (
    <Layout
      activePage={activePage}
      onNavigate={setActivePage}
      user={user}
      companyName={authStatus?.companyName}
      onLogout={handleLogout}
    >
      {renderPage()}
    </Layout>
  );
}

export default App;
