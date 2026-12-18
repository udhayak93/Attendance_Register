import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { BrandLogo } from '../components/BrandLogo.jsx';
import { PasswordInput } from '../components/PasswordInput.jsx';

export function SettingsPage({ user }) {
  const isAdmin = user?.role === 'ADMIN';
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [flexNote, setFlexNote] = useState('');
  const [hrEnabled, setHrEnabled] = useState(false);
  const [hrUsername, setHrUsername] = useState('hr.viewer');
  const [hrFullName, setHrFullName] = useState('HR View-Only Staff');
  const [hrPassword, setHrPassword] = useState('');

  const [holidayDate, setHolidayDate] = useState('');
  const [holidayTitle, setHolidayTitle] = useState('');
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
    setTimeout(() => setSuccess(''), 3500);
  };

  const handleSaveCompany = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api.updateSettings({ flexible_hours_note: flexNote });
      showMsg('Policy note updated.');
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
          ? 'HR/Staff view-only access enabled.'
          : 'HR/Staff view-only access disabled.'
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
      });
      setHolidayDate('');
      setHolidayTitle('');
      showMsg('Holiday added.');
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
      showMsg('Admin password updated.');
    } catch (err) {
      setError(err.message);
    }
  };

  if (loading) {
    return (
      <div className="enterprise-card p-8 text-center text-xs text-slate-500">
        Loading settings...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {success && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-800">
          {success}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Organization */}
        <div className="enterprise-card p-5 space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <BrandLogo
              size="sm"
              variant="dark"
              companyName={data?.settings?.company_name || 'VAIKUNTHAN PVT LTD'}
              subtitle="Organization Policy"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <div className="text-slate-400">Timezone</div>
              <div className="font-medium text-slate-900">
                {data?.settings?.timezone} (IST)
              </div>
            </div>
            <div>
              <div className="text-slate-400">Staff Limit</div>
              <div className="font-medium text-slate-900">
                Max {data?.settings?.max_employees} (&lt; 25)
              </div>
            </div>
            <div>
              <div className="text-slate-400">Weekly Holiday</div>
              <div className="font-medium text-slate-900">Sunday</div>
            </div>
            <div>
              <div className="text-slate-400">Payroll</div>
              <div className="font-medium text-slate-900">No Salary Calc</div>
            </div>
          </div>

          <form onSubmit={handleSaveCompany} className="space-y-3 pt-1">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Working Hours Note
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
              <button type="submit" className="btn-primary">
                Save Note
              </button>
            )}
          </form>
        </div>

        {/* Access Control */}
        <div className="enterprise-card p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Access Control
              </h2>
              <p className="text-xs text-slate-500">
                Single active Admin • Public registration disabled
              </p>
            </div>
            <span className="rounded-full bg-[#013220] px-2.5 py-0.5 text-[10px] font-medium text-white">
              ACTIVE • 1 OF 1
            </span>
          </div>

          <div className="text-xs text-slate-600">
            Admin:{' '}
            <strong className="text-slate-900">{data?.admin?.full_name}</strong>{' '}
            (<span className="font-mono">{data?.admin?.username}</span>)
          </div>

          <form
            onSubmit={handleSaveHrViewer}
            className="border-t border-slate-100 pt-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">
                HR / Staff View-Only Access
              </span>
              <label className="inline-flex items-center gap-2 cursor-pointer text-xs">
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
              <input
                type="text"
                disabled={!isAdmin}
                className="enterprise-input text-xs"
                placeholder="HR username"
                value={hrUsername}
                onChange={(e) => setHrUsername(e.target.value)}
              />
              <input
                type="text"
                disabled={!isAdmin}
                className="enterprise-input text-xs"
                placeholder="Display name"
                value={hrFullName}
                onChange={(e) => setHrFullName(e.target.value)}
              />
            </div>

            {isAdmin && (
              <>
                <PasswordInput
                  className="text-xs"
                  placeholder={
                    data?.hrViewer
                      ? 'New password (optional)'
                      : 'Password (min 8 chars)'
                  }
                  value={hrPassword}
                  onChange={(e) => setHrPassword(e.target.value)}
                />
                <button type="submit" className="btn-secondary">
                  Save HR Access
                </button>
              </>
            )}
          </form>
        </div>
      </div>

      {/* Holidays & Password */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="enterprise-card p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-3">
            Company Holidays
          </h2>

          {isAdmin && (
            <form
              onSubmit={handleAddHoliday}
              className="flex flex-col sm:flex-row gap-2"
            >
              <input
                type="date"
                required
                className="enterprise-input text-xs sm:w-40"
                value={holidayDate}
                onChange={(e) => setHolidayDate(e.target.value)}
              />
              <input
                type="text"
                required
                className="enterprise-input text-xs flex-1"
                placeholder="Holiday title"
                value={holidayTitle}
                onChange={(e) => setHolidayTitle(e.target.value)}
              />
              <button type="submit" className="btn-primary shrink-0">
                Add
              </button>
            </form>
          )}

          <div className="divide-y divide-slate-100 text-xs">
            {(data?.holidays || []).length === 0 ? (
              <div className="py-4 text-center text-slate-400">
                No holidays configured.
              </div>
            ) : (
              data.holidays.map((h) => (
                <div
                  key={h.id}
                  className="py-2 flex items-center justify-between"
                >
                  <div>
                    <span className="font-medium text-slate-900">
                      {h.title}
                    </span>
                    <span className="ml-2 text-slate-400 tabular-nums">
                      {h.holiday_date}
                    </span>
                  </div>
                  {isAdmin && (
                    <button
                      onClick={() => handleDeleteHoliday(h.id)}
                      className="text-rose-600 hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {isAdmin && (
          <div className="enterprise-card p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-3">
              Admin Password
            </h2>

            <form onSubmit={handleChangePassword} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Current Password
                </label>
                <PasswordInput
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  New Password (min 8 chars)
                </label>
                <PasswordInput
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
              <button type="submit" className="btn-primary">
                Update Password
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
