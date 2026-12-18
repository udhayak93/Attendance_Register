import React, { useCallback, useEffect, useState } from 'react';
import { FileDown, FileSpreadsheet } from 'lucide-react';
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
    window.location.assign(api.getReportExportUrl(format, filters));
  };

  return (
    <div className="space-y-5">
      {/* Filters & Exports */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 flex-1">
          <input
            type="date"
            className="enterprise-input text-xs tabular-nums"
            value={filters.startDate}
            onChange={(e) =>
              setFilters({ ...filters, startDate: e.target.value })
            }
          />
          <input
            type="date"
            className="enterprise-input text-xs tabular-nums"
            value={filters.endDate}
            onChange={(e) =>
              setFilters({ ...filters, endDate: e.target.value })
            }
          />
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
                {e.full_name}
              </option>
            ))}
          </select>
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
          <select
            className="enterprise-input text-xs"
            value={filters.status}
            onChange={(e) => setFilters({ ...filters, status: e.target.value })}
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

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => triggerDownload('pdf')}
            disabled={loading || Boolean(error)}
            className="btn-primary"
          >
            <FileDown className="h-3.5 w-3.5" />
            PDF
          </button>
          <button
            onClick={() => triggerDownload('excel')}
            disabled={loading || Boolean(error)}
            className="btn-secondary"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
            Excel
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* Report Tabs */}
      <div className="enterprise-card overflow-hidden">
        <div className="flex border-b border-slate-100 px-4 gap-4 overflow-x-auto">
          {[
            { id: 'summary', label: 'Summary' },
            { id: 'detail', label: 'Detailed Register' },
            { id: 'audit', label: 'Audit History' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`py-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === tab.id
                  ? 'border-[#013220] text-[#013220]'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Loading report...
          </div>
        ) : activeTab === 'summary' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] font-medium uppercase text-slate-400">
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-3 text-right">P</th>
                  <th className="py-3 px-3 text-right">A</th>
                  <th className="py-3 px-3 text-right">L</th>
                  <th className="py-3 px-3 text-right">HD</th>
                  <th className="py-3 px-3 text-right">WO</th>
                  <th className="py-3 px-3 text-right">H</th>
                  <th className="py-3 px-4 text-right">Hours</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {(report?.summaryRows || []).length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-10 text-center text-slate-500">
                      No data for selected filters.
                    </td>
                  </tr>
                ) : (
                  report.summaryRows.map((r) => (
                    <tr key={r.employee_id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-semibold text-[#013220] tabular-nums">
                        {r.employee_code}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        {r.full_name}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">
                        {r.department}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-emerald-700 font-medium">
                        {r.present}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-rose-700 font-medium">
                        {r.absent}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-amber-700 font-medium">
                        {r.leave}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-sky-700 font-medium">
                        {r.half_day}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-slate-600">
                        {r.weekly_off}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-indigo-700">
                        {r.holiday}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums font-semibold text-slate-900">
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
                <tr className="border-b border-slate-100 text-[11px] font-medium uppercase text-slate-400">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">IN</th>
                  <th className="py-3 px-4">OUT</th>
                  <th className="py-3 px-4 text-right">Hours</th>
                  <th className="py-3 px-4">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {(report?.detailRows || []).length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-500">
                      No entries in this range.
                    </td>
                  </tr>
                ) : (
                  report.detailRows.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 tabular-nums text-slate-600">
                        {r.attendance_date}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        {r.full_name}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">
                        {r.department}
                      </td>
                      <td className="py-2.5 px-4">
                        <StatusBadge status={r.status} size="xs" />
                      </td>
                      <td className="py-2.5 px-4 tabular-nums text-slate-600">
                        {r.in_time || '—'}
                      </td>
                      <td className="py-2.5 px-4 tabular-nums text-slate-600">
                        {r.out_time || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums font-medium text-slate-800">
                        {formatMinutes(r.worked_minutes)}
                      </td>
                      <td className="py-2.5 px-4 text-slate-500 max-w-[200px] truncate">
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
                <tr className="border-b border-slate-100 text-[11px] font-medium uppercase text-slate-400">
                  <th className="py-3 px-4">Timestamp (IST)</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Change</th>
                  <th className="py-3 px-4">By</th>
                  <th className="py-3 px-4">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {(report?.auditRows || []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      No audit events in this range.
                    </td>
                  </tr>
                ) : (
                  report.auditRows.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 tabular-nums text-slate-500 whitespace-nowrap">
                        {formatISTTimestamp(a.changed_at)}
                      </td>
                      <td className="py-2.5 px-4 tabular-nums text-slate-700">
                        {a.attendance_date}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        {a.employee_name}
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="text-slate-400">
                          {a.old_status || 'New'} →{' '}
                        </span>
                        <StatusBadge status={a.new_status} size="xs" />
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">
                        {a.changed_by_name}
                      </td>
                      <td className="py-2.5 px-4 text-slate-500">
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
