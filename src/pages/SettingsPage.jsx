import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  ShieldCheck,
  Eye,
  CalendarPlus,
  Trash2,
  KeyRound,
  CheckCircle2,
} from 'lucide-react';
import { api } from '../api.js';

export function SettingsPage({ user }) {
  const isAdmin = user?.role === 'ADMIN';
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [flexNote, setFlexNote] = useState('');

  // HR viewer form
  const [hrEnabled, setHrEnabled] = useState(false);
  const [hrUsername, setHrUsername] = useState('hr.viewer');
  const [hrFullName, setHrFullName] = useState('HR View-Only Staff');
  const [hrPassword, setHrPassword] = useState('');

  // Holiday form
  const [holidayDate, setHolidayDate] = useState('');
  const [holidayTitle, setHolidayTitle] = useState('');
  const [holidayDesc, setHolidayDesc] = useState('');

  // Admin password change
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getSettings();
      setData(res);
      setFlexNote(res.settings?.flexible_hours_note || '');
      setHrEnabled(res.settings?.hr_viewer_enabled === 1);
      if (res.hrViewer) {
        setHrUsername(res.hrViewer.username);
        setHrFullName(res.hrViewer.full_name);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const showMsg = (msg) => {
    setError('');
    setSuccess(msg);
    setTimeout(() => setSuccess(''), 4000);
  };

  const handleSaveCompany = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api.updateSettings({ flexible_hours_note: flexNote });
      showMsg('Company working-hours policy updated.');
      await loadSettings();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSaveHrViewer = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api.updateHrViewer({
        enabled: hrEnabled,
        username: hrUsername,
        full_name: hrFullName,
        password: hrPassword || undefined,
      });
      setHrPassword('');
      showMsg(
        hrEnabled
          ? 'HR/Staff view-only access saved and enabled.'
          : 'HR/Staff view-only access disabled and active sessions revoked.'
      );
      await loadSettings();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleAddHoliday = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api.addHoliday({
        holiday_date: holidayDate,
        title: holidayTitle,
        description: holidayDesc,
      });
      setHolidayDate('');
      setHolidayTitle('');
      setHolidayDesc('');
      showMsg('Company holiday added.');
      await loadSettings();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteHoliday = async (id) => {
    setError('');
    try {
      await api.deleteHoliday(id);
      showMsg('Holiday removed.');
      await loadSettings();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      showMsg('Admin password updated successfully.');
    } catch (err) {
      setError(err.message);
    }
  };

  if (loading) {
    return (
      <div className="enterprise-card p-10 text-center text-sm text-slate-500">
        Loading company settings...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {success && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          {success}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Company Governance Card */}
        <div className="enterprise-card p-5 space-y-4">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
            <Building2 className="h-5 w-5 text-[#013220]" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Organization &amp; Policy Rules
              </h2>
              <p className="text-xs text-slate-500">
                Core enterprise configuration enforced at database &amp; API level
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg bg-slate-50 p-3 border border-slate-100">
              <div className="text-slate-500">Organization</div>
              <div className="mt-0.5 font-bold text-slate-900">
                {data?.settings?.company_name}
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 p-3 border border-slate-100">
              <div className="text-slate-500">Timezone</div>
              <div className="mt-0.5 font-bold text-slate-900">
                {data?.settings?.timezone} (IST)
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 p-3 border border-slate-100">
              <div className="text-slate-500">Workforce Cap</div>
              <div className="mt-0.5 font-bold text-slate-900">
                Below 25 (Max {data?.settings?.max_employees} Active)
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 p-3 border border-slate-100">
              <div className="text-slate-500">Weekly Off &amp; Payroll</div>
              <div className="mt-0.5 font-bold text-slate-900">
                Sunday Off • No Salary Calc
              </div>
            </div>
          </div>

          <form onSubmit={handleSaveCompany} className="space-y-3 pt-1">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Flexible Working Hours Policy Note
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                className="enterprise-input"
                value={flexNote}
                onChange={(e) => setFlexNote(e.target.value)}
              />
            </div>
            {isAdmin && (
              <button type="submit" className="btn-primary text-xs">
                Save Policy Note
              </button>
            )}
          </form>
        </div>

        {/* Access Control Card */}
        <div className="enterprise-card p-5 space-y-5">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
            <ShieldCheck className="h-5 w-5 text-[#013220]" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Access Control &amp; Role Governance
              </h2>
              <p className="text-xs text-slate-500">
                Strictly one Admin account • Public registration disabled
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800">
                Authorized Admin Account (1 of 1)
              </span>
              <span className="rounded-full bg-[#013220] px-2.5 py-0.5 text-[10px] font-semibold text-white">
                SOLE ADMIN
              </span>
            </div>
            <div className="mt-1.5 text-slate-600">
              {data?.admin?.full_name} (
              <span className="font-mono font-medium">
                {data?.admin?.username}
              </span>
              )
            </div>
          </div>

          {/* HR Viewer Toggle */}
          <form
            onSubmit={handleSaveHrViewer}
            className="rounded-xl border border-slate-200 p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Eye className="h-4 w-4 text-amber-600" />
                <span className="text-xs font-bold text-slate-800">
                  HR / Staff View-Only Access
                </span>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={hrEnabled}
                  onChange={(e) => setHrEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#013220]"
                />
                <span>{hrEnabled ? 'Enabled' : 'Disabled'}</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  HR Username
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  className="enterprise-input text-xs"
                  value={hrUsername}
                  onChange={(e) => setHrUsername(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Display Name
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  className="enterprise-input text-xs"
                  value={hrFullName}
                  onChange={(e) => setHrFullName(e.target.value)}
                />
              </div>
            </div>

            {isAdmin && (
              <>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    {data?.hrViewer
                      ? 'Reset Password (leave blank to keep existing)'
                      : 'Set Password (min 8 chars)'}
                  </label>
                  <input
                    type="password"
                    className="enterprise-input text-xs"
                    placeholder={
                      data?.hrViewer
                        ? 'Enter new password to reset'
                        : 'Minimum 8 characters'
                    }
                    value={hrPassword}
                    onChange={(e) => setHrPassword(e.target.value)}
                  />
                </div>
                <button type="submit" className="btn-secondary text-xs">
                  Save HR/Staff View-Only Settings
                </button>
              </>
            )}
          </form>
        </div>
      </div>

      {/* Bottom Row: Holiday Calendar & Admin Password */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Holiday Management */}
        <div className="enterprise-card p-5 space-y-4">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
            <CalendarPlus className="h-5 w-5 text-[#013220]" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Company Holidays
              </h2>
              <p className="text-xs text-slate-500">
                Sundays are automatic Weekly Off; configure public/company
                holidays here
              </p>
            </div>
          </div>

          {isAdmin && (
            <form
              onSubmit={handleAddHoliday}
              className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
            >
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Date *
                </label>
                <input
                  type="date"
                  required
                  className="enterprise-input text-xs"
                  value={holidayDate}
                  onChange={(e) => setHolidayDate(e.target.value)}
                />
              </div>
              <div className="sm:col-span-5">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Holiday Name *
                </label>
                <input
                  type="text"
                  required
                  className="enterprise-input text-xs"
                  placeholder="e.g. Republic Day"
                  value={holidayTitle}
                  onChange={(e) => setHolidayTitle(e.target.value)}
                />
              </div>
              <div className="sm:col-span-3">
                <button type="submit" className="btn-primary w-full text-xs">
                  Add Holiday
                </button>
              </div>
            </form>
          )}

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {(data?.holidays || []).length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No holidays added yet.
              </div>
            ) : (
              data.holidays.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between px-4 py-2.5 text-xs bg-white"
                >
                  <div>
                    <span className="font-semibold text-slate-900">
                      {h.title}
                    </span>
                    <span className="ml-2 font-mono text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                      {h.holiday_date}
                    </span>
                  </div>
                  {isAdmin && (
                    <button
                      onClick={() => handleDeleteHoliday(h.id)}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                      title="Remove holiday"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Admin Change Password */}
        {isAdmin && (
          <div className="enterprise-card p-5 space-y-4">
            <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
              <KeyRound className="h-5 w-5 text-[#013220]" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Admin Credentials Security
                </h2>
                <p className="text-xs text-slate-500">
                  Rotate the authorized Admin password (revokes older sessions)
                </p>
              </div>
            </div>

            <form onSubmit={handleChangePassword} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Current Password
                </label>
                <input
                  type="password"
                  required
                  className="enterprise-input"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  New Password (minimum 8 characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  className="enterprise-input"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
              <button type="submit" className="btn-primary text-xs">
                Update Admin Password
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
