import React, { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { api } from '../api.js';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { AttendanceTrendChart } from '../components/Charts.jsx';
import { formatDateDisplay, formatMinutes } from '../utils/ist.js';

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
      <div className="space-y-5">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="enterprise-card p-5 h-24 animate-pulse" />
          ))}
        </div>
        <div className="enterprise-card p-6 h-64 animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="enterprise-card p-5 border-rose-200 bg-rose-50 text-rose-700 text-sm">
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
  } = data;

  const workingPresent = (counts.Present || 0) + (counts['Half Day'] || 0);
  const attendancePct =
    totalActive > 0 ? Math.round((workingPresent / totalActive) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Minimal Context Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-slate-900">
            {formatDateDisplay(today)}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            {holiday
              ? `Company Holiday: ${holiday.title}`
              : isSunday
                ? 'Sunday Weekly Holiday (Weekly Off)'
                : 'Working Day • Asia/Kolkata (IST)'}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {isAdmin && (
            <button
              onClick={() => onNavigate('daily')}
              className="btn-primary"
            >
              Mark Today&apos;s Attendance
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            onClick={() => onNavigate('reports')}
            className="btn-secondary"
          >
            Reports
          </button>
        </div>
      </div>

      {/* 4 Minimal Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="enterprise-card p-4">
          <div className="text-xs font-medium text-slate-500">Active Staff</div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-semibold text-slate-900 tabular-nums">
              {totalActive}
            </span>
            <span className="text-xs text-slate-400 tabular-nums">
              / {maxEmployees}
            </span>
          </div>
        </div>

        <div className="enterprise-card p-4">
          <div className="text-xs font-medium text-slate-500">Present Today</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-emerald-700 tabular-nums">
              {counts.Present || 0}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              {attendancePct}%
            </span>
          </div>
        </div>

        <div className="enterprise-card p-4">
          <div className="text-xs font-medium text-slate-500">
            Absent &amp; Leave
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-slate-900 tabular-nums">
              {(counts.Absent || 0) + (counts.Leave || 0)}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              {counts.Absent || 0}A · {counts.Leave || 0}L
            </span>
          </div>
        </div>

        <div className="enterprise-card p-4">
          <div className="text-xs font-medium text-slate-500">
            Pending Leaves
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-2xl font-semibold text-slate-900 tabular-nums">
              {pendingLeaves}
            </span>
            <button
              onClick={() => onNavigate('leaves')}
              className="text-xs font-medium text-[#013220] hover:underline cursor-pointer"
            >
              Review
            </button>
          </div>
        </div>
      </div>

      {/* 14-Day Trend */}
      <div className="enterprise-card p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-slate-900">
            14-Day Attendance Trend
          </h2>
          <span className="text-xs text-slate-400">Asia/Kolkata</span>
        </div>
        <AttendanceTrendChart trend={trend} totalActive={totalActive} />
      </div>

      {/* Snapshot + Audit */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="enterprise-card lg:col-span-2 overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">
              Today&apos;s Register
            </h2>
            <button
              onClick={() => onNavigate('daily')}
              className="text-xs font-medium text-[#013220] hover:underline cursor-pointer"
            >
              Open Register
            </button>
          </div>

          {todaySnapshot.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-slate-600">No active employees yet.</p>
              {isAdmin && (
                <button
                  onClick={() => onNavigate('directory')}
                  className="btn-primary mt-3"
                >
                  Add Employee
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] font-medium uppercase text-slate-400">
                    <th className="py-2.5 px-5">Employee</th>
                    <th className="py-2.5 px-4">Department</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">IN / OUT</th>
                    <th className="py-2.5 px-5 text-right">Hours</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {todaySnapshot.slice(0, 8).map((emp) => (
                    <tr key={emp.id} className="hover:bg-slate-50/60">
                      <td className="py-2.5 px-5">
                        <span className="font-medium text-slate-900">
                          {emp.full_name}
                        </span>
                        <span className="ml-2 text-slate-400 tabular-nums">
                          {emp.employee_code}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">
                        {emp.department}
                      </td>
                      <td className="py-2.5 px-4">
                        <StatusBadge status={emp.status} size="xs" />
                      </td>
                      <td className="py-2.5 px-4 tabular-nums text-slate-600">
                        {emp.in_time || emp.out_time
                          ? `${emp.in_time || '—'} – ${emp.out_time || '—'}`
                          : '—'}
                      </td>
                      <td className="py-2.5 px-5 text-right tabular-nums text-slate-700 font-medium">
                        {formatMinutes(emp.worked_minutes)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="enterprise-card overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">
              Recent Activity
            </h2>
          </div>
          <div className="divide-y divide-slate-100">
            {recentAudits.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No audit activity yet.
              </div>
            ) : (
              recentAudits.slice(0, 6).map((a) => (
                <div
                  key={a.id}
                  className="px-5 py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-slate-800">
                      {a.employee_name}
                    </div>
                    <div className="text-[11px] text-slate-400 tabular-nums">
                      {a.attendance_date}
                    </div>
                  </div>
                  <StatusBadge status={a.new_status} size="xs" />
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
