import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { AuthScreen } from './components/AuthScreen.jsx';
import { BrandMark } from './components/BrandLogo.jsx';
import { Layout } from './components/Layout.jsx';
import { DashboardPage } from './pages/DashboardPage.jsx';

const DirectoryPage = lazy(() =>
  import('./pages/DirectoryPage.jsx').then((m) => ({ default: m.DirectoryPage }))
);
const DailyRegisterPage = lazy(() =>
  import('./pages/DailyRegisterPage.jsx').then((m) => ({
    default: m.DailyRegisterPage,
  }))
);
const MonthlyCalendarPage = lazy(() =>
  import('./pages/MonthlyCalendarPage.jsx').then((m) => ({
    default: m.MonthlyCalendarPage,
  }))
);
const LeaveManagementPage = lazy(() =>
  import('./pages/LeaveManagementPage.jsx').then((m) => ({
    default: m.LeaveManagementPage,
  }))
);
const ReportsPage = lazy(() =>
  import('./pages/ReportsPage.jsx').then((m) => ({ default: m.ReportsPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage.jsx').then((m) => ({ default: m.SettingsPage }))
);

function PageLoader() {
  return (
    <div className="enterprise-card p-8 text-center text-xs text-slate-500">
      Loading...
    </div>
  );
}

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
      const session = await api.getSession();
      setAuthStatus({
        initialized: session.initialized,
        companyName: session.companyName,
        timezone: session.timezone,
        hrViewerEnabled: session.hrViewerEnabled,
      });
      setUser(session.user || null);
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
    const session = await api.getSession();
    setAuthStatus({
      initialized: session.initialized,
      companyName: session.companyName,
      timezone: session.timezone,
      hrViewerEnabled: session.hrViewerEnabled,
    });
  };

  if (booting) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <BrandMark size="md" variant="dark" />
          <div className="text-xs font-medium text-slate-500">
            VAIKUNTHAN PVT LTD
          </div>
        </div>
      </div>
    );
  }

  if (bootError) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center p-6">
        <div className="max-w-md w-full enterprise-card p-6 space-y-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-[#013220]">
            VAIKUNTHAN PVT LTD
          </div>
          <h1 className="text-lg font-semibold text-slate-900">
            Database Configuration Required
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">{bootError}</p>
          <button onClick={bootstrap} className="btn-primary">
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
      <Suspense fallback={<PageLoader />}>{renderPage()}</Suspense>
    </Layout>
  );
}

export default App;
