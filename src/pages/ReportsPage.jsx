import React, { useCallback, useEffect, useState } from 'react';
import { FileDown, FileSpreadsheet, Filter, History } from 'lucide-react';
import { api } from '../api.js';
import { StatusBadge } from '../components/StatusBadge.jsx';
import {
  formatISTTimestamp,
  formatMinutes,
  getFirstOfMonthIST,
  getTodayIST,
} from '../utils/ist.js';

export function ReportsPage() {
  const [filters, setFilters] = useState({
    startDate: getFirstOfMonthIST(),
    endDate: getTodayIST(),
    employeeId: '',
    department: '',
    status: '',
  });

  const [employees, setEmployees] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [report, setReport] = useState(null);
  const [activeTab, setActiveTab] = useState('summary');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .getEmployees({ includeInactive: true })
      .then((res) => {
        setEmployees(res.employees || []);
        setDepartments(res.departments || []);
      })
      .catch(() => {});
  }, []);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getReportPreview(filters);
      setReport(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const triggerDownload = (format) => {
    const url = api.getReportExportUrl(format, filters);
    window.location.assign(url);
  };

  return (
    <div className="space-y-6">
      {/* Export & Policy Header */}
      <div className="enterprise-card p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Attendance &amp; Audit Reports
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Generate official PDF and Excel attendance reports in Asia/Kolkata
            (IST). Working hours only — zero salary calculations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => triggerDownload('pdf')}
            disabled={loading || Boolean(error)}
            className="btn-primary text-xs"
          >
            <FileDown className="h-4 w-4" />
            Export PDF
          </button>
          <button
            onClick={() => triggerDownload('excel')}
            disabled={loading || Boolean(error)}
            className="btn-secondary text-xs"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
            Export Excel (.xlsx)
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="enterprise-card p-4">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500 mb-3">
          <Filter className="h-3.5 w-3.5" />
          Report Scope &amp; Filters
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              From Date
            </label>
            <input
              type="date"
              className="enterprise-input text-xs tabular-nums"
              value={filters.startDate}
              onChange={(e) =>
                setFilters({ ...filters, startDate: e.target.value })
              }
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              To Date
            </label>
            <input
              type="date"
              className="enterprise-input text-xs tabular-nums"
              value={filters.endDate}
              onChange={(e) =>
                setFilters({ ...filters, endDate: e.target.value })
              }
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Employee
            </label>
            <select
              className="enterprise-input text-xs"
              value={filters.employeeId}
              onChange={(e) =>
                setFilters({ ...filters, employeeId: e.target.value })
              }
            >
              <option value="">All Employees</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.employee_code} — {e.full_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Department
            </label>
            <select
              className="enterprise-input text-xs"
              value={filters.department}
              onChange={(e) =>
                setFilters({ ...filters, department: e.target.value })
              }
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Status (Detail View)
            </label>
            <select
              className="enterprise-input text-xs"
              value={filters.status}
              onChange={(e) =>
                setFilters({ ...filters, status: e.target.value })
              }
            >
              <option value="">All Statuses</option>
              <option value="Present">Present</option>
              <option value="Absent">Absent</option>
              <option value="Leave">Leave</option>
              <option value="Half Day">Half Day</option>
              <option value="Weekly Off">Weekly Off</option>
              <option value="Holiday">Holiday</option>
            </select>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Tabs + Preview Table */}
      <div className="enterprise-card overflow-hidden">
        <div className="flex border-b border-slate-200 bg-slate-50 px-4 pt-2 gap-1 overflow-x-auto">
          {[
            {
              id: 'summary',
              label: `Summary (${report?.summaryRows?.length || 0})`,
            },
            {
              id: 'detail',
              label: `Detailed Register (${report?.detailRows?.length || 0})`,
            },
            {
              id: 'audit',
              label: `Audit History (${report?.auditRows?.length || 0})`,
            },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === tab.id
                  ? 'border-[#013220] text-[#013220] bg-white rounded-t-lg'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Generating report preview...
          </div>
        ) : activeTab === 'summary' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4 text-right">Present</th>
                  <th className="py-3 px-4 text-right">Absent</th>
                  <th className="py-3 px-4 text-right">Leave</th>
                  <th className="py-3 px-4 text-right">Half Day</th>
                  <th className="py-3 px-4 text-right">Weekly Off</th>
                  <th className="py-3 px-4 text-right">Holiday</th>
                  <th className="py-3 px-4 text-right">Worked Hours</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {(report?.summaryRows || []).length === 0 ? (
                  <tr>
                    <td
                      colSpan={10}
                      className="py-10 text-center text-slate-500 text-xs"
                    >
                      No employee summary data for the selected filters.
                    </td>
                  </tr>
                ) : (
                  report.summaryRows.map((r) => (
                    <tr key={r.employee_id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 text-xs font-semibold text-[#013220] tabular-nums">
                        {r.employee_code}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">
                          {r.full_name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {r.designation}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {r.department}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold tabular-nums text-emerald-700">
                        {r.present}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold tabular-nums text-rose-700">
                        {r.absent}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold tabular-nums text-amber-800">
                        {r.leave}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold tabular-nums text-sky-700">
                        {r.half_day}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold tabular-nums text-slate-600">
                        {r.weekly_off}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold tabular-nums text-indigo-700">
                        {r.holiday}
                      </td>
                      <td className="py-3 px-4 text-right font-bold tabular-nums text-slate-900">
                        {formatMinutes(r.total_worked_minutes)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : activeTab === 'detail' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">IN (IST)</th>
                  <th className="py-3 px-4">OUT (IST)</th>
                  <th className="py-3 px-4 text-right">Duration</th>
                  <th className="py-3 px-4">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {(report?.detailRows || []).length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="py-10 text-center text-slate-500 text-xs"
                    >
                      No attendance entries recorded in this range.
                    </td>
                  </tr>
                ) : (
                  report.detailRows.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 text-xs font-medium tabular-nums text-slate-700">
                        {r.attendance_date}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-slate-900 text-xs sm:text-sm">
                          {r.full_name}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {r.employee_code}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">
                        {r.department}
                      </td>
                      <td className="py-2.5 px-4">
                        <StatusBadge status={r.status} size="xs" />
                      </td>
                      <td className="py-2.5 px-4 text-xs tabular-nums text-slate-700">
                        {r.in_time || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-xs tabular-nums text-slate-700">
                        {r.out_time || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right text-xs font-semibold tabular-nums text-slate-800">
                        {formatMinutes(r.worked_minutes)}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 max-w-[220px] truncate">
                        {r.remarks || '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Timestamp (IST)</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Transition</th>
                  <th className="py-3 px-4">Changed By</th>
                  <th className="py-3 px-4">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {(report?.auditRows || []).length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-10 text-center text-slate-500"
                    >
                      <History className="h-5 w-5 mx-auto mb-1 text-slate-300" />
                      No audit events recorded in this period.
                    </td>
                  </tr>
                ) : (
                  report.auditRows.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 tabular-nums text-slate-600 whitespace-nowrap">
                        {formatISTTimestamp(a.changed_at)}
                      </td>
                      <td className="py-2.5 px-4 font-medium tabular-nums text-slate-800">
                        {a.attendance_date}
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="font-semibold text-slate-900">
                          {a.employee_code}
                        </span>{' '}
                        — {a.employee_name}
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                          {a.action}
                        </span>
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="text-slate-500">
                          {a.old_status || 'Unmarked'} →{' '}
                        </span>
                        <StatusBadge status={a.new_status} size="xs" />
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">
                        {a.changed_by_name}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">
                        {a.reason || '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
