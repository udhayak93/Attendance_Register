import React, { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { AuthScreen } from './components/AuthScreen.jsx';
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
  const [user, setUser] = useState(null);
  const [activePage, setActivePage] = useState('dashboard');

  const bootstrap = useCallback(async () => {
    setBooting(true);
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
        <div className="text-center space-y-2">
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
