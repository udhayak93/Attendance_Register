import React, { useEffect, useState } from 'react';
import {
  Users,
  UserCheck,
  UserX,
  CalendarClock,
  ArrowRight,
  History,
  Calendar,
  AlertCircle,
} from 'lucide-react';
import { api } from '../api.js';
import { BrandMark } from '../components/BrandLogo.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import {
  AttendanceTrendChart,
  StatusDistributionBar,
} from '../components/Charts.jsx';
import {
  formatDateDisplay,
  formatISTTimestamp,
  formatMinutes,
} from '../utils/ist.js';

export function DashboardPage({ user, onNavigate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const isAdmin = user?.role === 'ADMIN';

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getDashboard()
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="enterprise-card p-5 h-28 animate-pulse bg-white" />
          ))}
        </div>
        <div className="enterprise-card p-6 h-72 animate-pulse bg-white" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="enterprise-card p-6 border-rose-200 bg-rose-50 text-rose-800 text-sm">
        Failed to load dashboard: {error}
      </div>
    );
  }

  const {
    today,
    isSunday,
    holiday,
    totalActive,
    maxEmployees,
    counts,
    pendingLeaves,
    todaySnapshot,
    trend,
    recentAudits,
    upcomingHolidays,
  } = data;

  const workingPresent = (counts.Present || 0) + (counts['Half Day'] || 0);
  const attendancePct =
    totalActive > 0 ? Math.round((workingPresent / totalActive) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Top context strip */}
      <div className="enterprise-card px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-gradient-to-r from-[#013220] to-[#065236] text-white border-none">
        <div className="flex items-center gap-3.5">
          <BrandMark size="lg" variant="light" />
          <div>
            <div className="text-xs font-medium uppercase tracking-wider text-emerald-200">
              Today in Asia/Kolkata (IST)
            </div>
            <div className="mt-0.5 text-lg font-bold">
              {formatDateDisplay(today)}
            </div>
            <div className="mt-1 text-xs text-slate-200">
              {holiday
                ? `Company Holiday: ${holiday.title}`
                : isSunday
                  ? 'Sunday Weekly Holiday — Default status is Weekly Off'
                  : 'Standard Working Day • Flexible hours with manual IN/OUT tracking'}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {isAdmin && (
            <button
              onClick={() => onNavigate('daily')}
              className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-[#013220] hover:bg-slate-100 transition-colors cursor-pointer"
            >
              Mark Today&apos;s Attendance
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            onClick={() => onNavigate('reports')}
            className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20 transition-colors cursor-pointer"
          >
            Export Reports
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="enterprise-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Active Employees
            </span>
            <div className="rounded-lg bg-slate-100 p-2 text-[#013220]">
              <Users className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">
              {totalActive}
            </span>
            <span className="text-xs font-medium text-slate-500 tabular-nums">
              / {maxEmployees} max (&lt; 25 rule)
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#065236]"
              style={{
                width: `${Math.min(100, (totalActive / maxEmployees) * 100)}%`,
              }}
            />
          </div>
        </div>

        <div className="enterprise-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Present Today
            </span>
            <div className="rounded-lg bg-emerald-50 p-2 text-emerald-700">
              <UserCheck className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">
              {counts.Present || 0}
            </span>
            <span className="text-xs font-medium text-emerald-700 tabular-nums">
              +{counts['Half Day'] || 0} half day ({attendancePct}%)
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Unmarked today:{' '}
            <span className="font-semibold text-slate-700 tabular-nums">
              {counts.Unmarked || 0}
            </span>
          </div>
        </div>

        <div className="enterprise-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Absent &amp; On Leave
            </span>
            <div className="rounded-lg bg-rose-50 p-2 text-rose-700">
              <UserX className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-3">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">
              {(counts.Absent || 0) + (counts.Leave || 0)}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              {counts.Absent || 0} absent • {counts.Leave || 0} leave
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Off / Holiday:{' '}
            <span className="font-semibold text-slate-700 tabular-nums">
              {(counts['Weekly Off'] || 0) + (counts.Holiday || 0)}
            </span>
          </div>
        </div>

        <div className="enterprise-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Pending Leaves
            </span>
            <div className="rounded-lg bg-amber-50 p-2 text-amber-700">
              <CalendarClock className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">
              {pendingLeaves}
            </span>
            <span className="text-xs text-slate-500">awaiting review</span>
          </div>
          <button
            onClick={() => onNavigate('leaves')}
            className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#065236] hover:underline cursor-pointer"
          >
            Open Leave Management <ArrowRight className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="enterprise-card p-5 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                14-Day Attendance Trend
              </h2>
              <p className="text-xs text-slate-500">
                Daily attendance breakdown across active staff (IST)
              </p>
            </div>
          </div>
          <AttendanceTrendChart trend={trend} totalActive={totalActive} />
        </div>

        <div className="enterprise-card p-5">
          <div className="mb-4">
            <h2 className="text-sm font-bold text-slate-900">
              Today&apos;s Distribution
            </h2>
            <p className="text-xs text-slate-500">
              Status share across {totalActive} active employees
            </p>
          </div>
          <StatusDistributionBar counts={counts} total={totalActive} />
        </div>
      </div>

      {/* Bottom Row: Today's Register Snapshot + Audit & Holidays */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="enterprise-card xl:col-span-2 overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Today&apos;s Attendance Snapshot
              </h2>
              <p className="text-xs text-slate-500">
                Live register status for {today}
              </p>
            </div>
            <button
              onClick={() => onNavigate('daily')}
              className="btn-secondary text-xs py-1.5 px-3"
            >
              View Full Register
            </button>
          </div>

          {todaySnapshot.length === 0 ? (
            <div className="p-8 text-center">
              <AlertCircle className="h-8 w-8 text-slate-300 mx-auto" />
              <p className="mt-2 text-sm font-medium text-slate-700">
                No active employees found
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Add employees in the Employee Directory (up to 24 active staff) to
                begin marking attendance.
              </p>
              {isAdmin && (
                <button
                  onClick={() => onNavigate('directory')}
                  className="btn-primary mt-4 text-xs"
                >
                  Go to Employee Directory
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Department</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">IN / OUT (IST)</th>
                    <th className="py-3 px-4 text-right">Duration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {todaySnapshot.slice(0, 10).map((emp) => (
                    <tr key={emp.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-slate-900 text-xs sm:text-sm">
                          {emp.full_name}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {emp.employee_code}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">
                        {emp.department}
                      </td>
                      <td className="py-2.5 px-4">
                        <StatusBadge status={emp.status} size="xs" />
                      </td>
                      <td className="py-2.5 px-4 text-xs tabular-nums text-slate-700">
                        {emp.in_time || emp.out_time
                          ? `${emp.in_time || '—'} – ${emp.out_time || '—'}`
                          : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right text-xs font-medium tabular-nums text-slate-700">
                        {formatMinutes(emp.worked_minutes)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="space-y-6">
          {/* Recent Audit Activity */}
          <div className="enterprise-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-[#065236]" />
                <h2 className="text-sm font-bold text-slate-900">
                  Recent Audit Activity
                </h2>
              </div>
            </div>
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
              {recentAudits.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  No attendance changes recorded yet.
                </div>
              ) : (
                recentAudits.map((a) => (
                  <div key={a.id} className="px-4 py-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800 truncate">
                        {a.employee_code} • {a.employee_name}
                      </span>
                      <StatusBadge status={a.new_status} size="xs" />
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                      <span>
                        Date: <strong className="tabular-nums">{a.attendance_date}</strong> ({a.action})
                      </span>
                      <span className="tabular-nums">
                        {formatISTTimestamp(a.changed_at).slice(11, 20)}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Upcoming Holidays */}
          <div className="enterprise-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-[#065236]" />
                <h2 className="text-sm font-bold text-slate-900">
                  Upcoming Holidays
                </h2>
              </div>
              <button
                onClick={() => onNavigate('settings')}
                className="text-xs font-medium text-[#065236] hover:underline cursor-pointer"
              >
                Manage
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {upcomingHolidays.length === 0 ? (
                <div className="p-5 text-center text-xs text-slate-500">
                  No upcoming holidays configured. Sundays remain automatic Weekly Off.
                </div>
              ) : (
                upcomingHolidays.map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between px-4 py-3 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-slate-800">{h.title}</div>
                      {h.description && (
                        <div className="text-[11px] text-slate-500">
                          {h.description}
                        </div>
                      )}
                    </div>
                    <span className="rounded-md bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 tabular-nums">
                      {h.holiday_date}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
