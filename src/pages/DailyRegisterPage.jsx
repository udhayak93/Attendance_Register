import React, { useCallback, useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CheckSquare,
  History,
  Edit2,
  X,
  Calendar as CalendarIcon,
} from 'lucide-react';
import { api } from '../api.js';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { AuditDrawer } from '../components/AuditDrawer.jsx';
import {
  formatDateDisplay,
  formatMinutes,
  getTodayIST,
} from '../utils/ist.js';

const ATTENDANCE_STATUSES = [
  'Present',
  'Absent',
  'Leave',
  'Half Day',
  'Weekly Off',
  'Holiday',
];

const WORKING_STATUSES = new Set(['Present', 'Half Day']);

function shiftDate(dateStr, delta) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(
    2,
    '0'
  )}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export function DailyRegisterPage({ user }) {
  const isAdmin = user?.role === 'ADMIN';
  const [date, setDate] = useState(getTodayIST);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [bannerMsg, setBannerMsg] = useState('');

  // Bulk marking state
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkStatus, setBulkStatus] = useState('Present');
  const [bulkIn, setBulkIn] = useState('09:30');
  const [bulkOut, setBulkOut] = useState('18:30');
  const [bulkRemarks, setBulkRemarks] = useState('');
  const [bulkSaving, setBulkSaving] = useState(false);

  // Individual edit modal state
  const [editRow, setEditRow] = useState(null);
  const [editForm, setEditForm] = useState({
    status: 'Present',
    in_time: '',
    out_time: '',
    remarks: '',
    reason: '',
  });
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');

  // Audit drawer state
  const [auditTarget, setAuditTarget] = useState(null);

  const loadDaily = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getDailyAttendance(date);
      setData(res);
      setSelectedIds([]);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    loadDaily();
  }, [loadDaily]);

  const rows = data?.rows || [];

  const toggleSelectAll = () => {
    if (selectedIds.length === rows.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(rows.map((r) => r.employee_id));
    }
  };

  const toggleRow = (empId) => {
    setSelectedIds((prev) =>
      prev.includes(empId) ? prev.filter((id) => id !== empId) : [...prev, empId]
    );
  };

  const handleBulkApply = async (e) => {
    e.preventDefault();
    if (selectedIds.length === 0) return;
    setError('');
    setBannerMsg('');
    setBulkSaving(true);
    try {
      const res = await api.bulkMarkAttendance({
        employee_ids: selectedIds,
        attendance_date: date,
        status: bulkStatus,
        in_time: WORKING_STATUSES.has(bulkStatus) ? bulkIn || null : null,
        out_time: WORKING_STATUSES.has(bulkStatus) ? bulkOut || null : null,
        remarks: bulkRemarks,
        reason: `Bulk marked as ${bulkStatus}`,
      });
      setBannerMsg(
        `Updated attendance for ${res.updatedCount} employee(s) on ${date}.`
      );
      setBulkRemarks('');
      await loadDaily();
    } catch (err) {
      setError(err.message);
    } finally {
      setBulkSaving(false);
    }
  };

  const openEditModal = (row) => {
    const initialStatus =
      row.status === 'Unmarked'
        ? data?.holiday
          ? 'Holiday'
          : data?.isSunday
            ? 'Weekly Off'
            : 'Present'
        : row.status;
    setEditRow(row);
    setEditForm({
      status: initialStatus,
      in_time:
        row.in_time || (WORKING_STATUSES.has(initialStatus) ? '09:30' : ''),
      out_time:
        row.out_time || (WORKING_STATUSES.has(initialStatus) ? '18:30' : ''),
      remarks: row.remarks || '',
      reason: '',
    });
    setEditError('');
  };

  const handleSaveSingle = async (e) => {
    e.preventDefault();
    if (!editRow) return;
    setEditError('');
    setEditSaving(true);
    try {
      await api.markAttendance({
        employee_id: editRow.employee_id,
        attendance_date: date,
        status: editForm.status,
        in_time: WORKING_STATUSES.has(editForm.status)
          ? editForm.in_time || null
          : null,
        out_time: WORKING_STATUSES.has(editForm.status)
          ? editForm.out_time || null
          : null,
        remarks: editForm.remarks,
        reason: editForm.reason || 'Manual register update',
      });
      setEditRow(null);
      setBannerMsg(`Saved attendance for ${editRow.full_name} (${date}).`);
      await loadDaily();
    } catch (err) {
      setEditError(err.message);
    } finally {
      setEditSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Date Navigation & Summary Strip */}
      <div className="enterprise-card p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => setDate(shiftDate(date, -1))}
            className="btn-secondary p-2"
            title="Previous day"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div className="relative">
            <CalendarIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
            <input
              type="date"
              className="enterprise-input pl-9 w-44 font-medium tabular-nums"
              value={date}
              onChange={(e) => e.target.value && setDate(e.target.value)}
            />
          </div>
          <button
            onClick={() => setDate(shiftDate(date, 1))}
            className="btn-secondary p-2"
            title="Next day"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            onClick={() => setDate(getTodayIST())}
            className="btn-secondary text-xs"
          >
            Today (IST)
          </button>
          <div className="ml-1 text-sm font-semibold text-slate-800">
            {formatDateDisplay(date)}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data?.isSunday && (
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-300">
              Sunday Weekly Holiday
            </span>
          )}
          {data?.holiday && (
            <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-200">
              Holiday: {data.holiday.title}
            </span>
          )}
          <button
            onClick={() =>
              setAuditTarget({
                date,
                title: `Daily Register Audit — ${date}`,
              })
            }
            className="btn-secondary text-xs"
          >
            <History className="h-3.5 w-3.5" />
            Day Audit Log
          </button>
        </div>
      </div>

      {/* Summary Chips */}
      {data?.summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {[
            ['Present', 'text-emerald-700 bg-emerald-50 border-emerald-200'],
            ['Half Day', 'text-sky-700 bg-sky-50 border-sky-200'],
            ['Leave', 'text-amber-800 bg-amber-50 border-amber-200'],
            ['Absent', 'text-rose-700 bg-rose-50 border-rose-200'],
            ['Weekly Off', 'text-slate-700 bg-slate-100 border-slate-200'],
            ['Holiday', 'text-indigo-700 bg-indigo-50 border-indigo-200'],
            ['Unmarked', 'text-slate-600 bg-white border-slate-200'],
          ].map(([label, cls]) => (
            <div
              key={label}
              className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between ${cls}`}
            >
              <span className="text-xs font-medium">{label}</span>
              <span className="text-sm font-bold tabular-nums">
                {data.summary[label] || 0}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Bulk Marking Bar (Admin Only) */}
      {isAdmin && rows.length > 0 && (
        <form
          onSubmit={handleBulkApply}
          className="enterprise-card p-4 bg-slate-50/70 border-slate-200"
        >
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex items-center gap-2 mr-2 self-center">
              <CheckSquare className="h-4 w-4 text-[#013220]" />
              <span className="text-xs font-bold uppercase tracking-wide text-slate-700">
                Bulk Action ({selectedIds.length} selected)
              </span>
            </div>

            <div className="w-36">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Status
              </label>
              <select
                className="enterprise-input py-1.5 text-xs"
                value={bulkStatus}
                onChange={(e) => setBulkStatus(e.target.value)}
              >
                {ATTENDANCE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            {WORKING_STATUSES.has(bulkStatus) && (
              <>
                <div className="w-28">
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    IN (IST)
                  </label>
                  <input
                    type="time"
                    className="enterprise-input py-1.5 text-xs tabular-nums"
                    value={bulkIn}
                    onChange={(e) => setBulkIn(e.target.value)}
                  />
                </div>
                <div className="w-28">
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    OUT (IST)
                  </label>
                  <input
                    type="time"
                    className="enterprise-input py-1.5 text-xs tabular-nums"
                    value={bulkOut}
                    onChange={(e) => setBulkOut(e.target.value)}
                  />
                </div>
              </>
            )}

            <div className="flex-1 min-w-[160px]">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Remarks (Optional)
              </label>
              <input
                type="text"
                className="enterprise-input py-1.5 text-xs"
                placeholder="e.g. Regular office attendance"
                value={bulkRemarks}
                onChange={(e) => setBulkRemarks(e.target.value)}
              />
            </div>

            <button
              type="submit"
              disabled={selectedIds.length === 0 || bulkSaving}
              className="btn-primary text-xs py-2"
            >
              {bulkSaving ? 'Applying...' : 'Apply to Selected'}
            </button>
          </div>
        </form>
      )}

      {bannerMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {bannerMsg}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      {/* Attendance Table */}
      <div className="enterprise-card overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Loading daily register...
          </div>
        ) : rows.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">
            No active employees found for this date. Add employees in Employee
            Directory first.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  {isAdmin && (
                    <th className="py-3 px-4 w-10">
                      <input
                        type="checkbox"
                        checked={
                          rows.length > 0 && selectedIds.length === rows.length
                        }
                        onChange={toggleSelectAll}
                        className="h-4 w-4 rounded border-slate-300 text-[#013220]"
                        aria-label="Select all employees"
                      />
                    </th>
                  )}
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">IN (IST)</th>
                  <th className="py-3 px-4">OUT (IST)</th>
                  <th className="py-3 px-4">Worked Hours</th>
                  <th className="py-3 px-4">Remarks</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {rows.map((row) => {
                  const checked = selectedIds.includes(row.employee_id);
                  return (
                    <tr
                      key={row.employee_id}
                      className={`hover:bg-slate-50/80 ${
                        checked ? 'bg-sky-50/40' : ''
                      }`}
                    >
                      {isAdmin && (
                        <td className="py-3 px-4">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRow(row.employee_id)}
                            className="h-4 w-4 rounded border-slate-300 text-[#013220]"
                            aria-label={`Select ${row.full_name}`}
                          />
                        </td>
                      )}
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">
                          {row.full_name}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {row.employee_code} • {row.designation}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {row.department}
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge status={row.status} size="xs" />
                      </td>
                      <td className="py-3 px-4 text-xs font-medium tabular-nums text-slate-700">
                        {row.in_time || '—'}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium tabular-nums text-slate-700">
                        {row.out_time || '—'}
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold tabular-nums text-slate-800">
                        {formatMinutes(row.worked_minutes)}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 max-w-[200px] truncate">
                        {row.remarks || '—'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {isAdmin && (
                            <button
                              onClick={() => openEditModal(row)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                            >
                              <Edit2 className="h-3 w-3" />
                              Mark
                            </button>
                          )}
                          <button
                            onClick={() =>
                              setAuditTarget({
                                employeeId: row.employee_id,
                                date,
                                title: `${row.employee_code} ${row.full_name} (${date})`,
                              })
                            }
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
                            title="View audit history"
                          >
                            <History className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Individual Mark / Edit Modal */}
      {editRow && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md enterprise-card overflow-hidden">
            <div className="flex items-center justify-between bg-[#013220] px-5 py-4 text-white">
              <div>
                <h3 className="text-sm font-semibold">
                  Mark / Correct Attendance
                </h3>
                <p className="text-xs text-slate-300">
                  {editRow.employee_code} — {editRow.full_name} • {date}
                </p>
              </div>
              <button
                onClick={() => setEditRow(null)}
                className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSingle} className="p-5 space-y-4">
              {editError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {editError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Attendance Status *
                </label>
                <select
                  className="enterprise-input"
                  value={editForm.status}
                  onChange={(e) =>
                    setEditForm({ ...editForm, status: e.target.value })
                  }
                >
                  {ATTENDANCE_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              {WORKING_STATUSES.has(editForm.status) && (
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Manual IN Time (IST)
                    </label>
                    <input
                      type="time"
                      className="enterprise-input tabular-nums"
                      value={editForm.in_time}
                      onChange={(e) =>
                        setEditForm({ ...editForm, in_time: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Manual OUT Time (IST)
                    </label>
                    <input
                      type="time"
                      className="enterprise-input tabular-nums"
                      value={editForm.out_time}
                      onChange={(e) =>
                        setEditForm({ ...editForm, out_time: e.target.value })
                      }
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Remarks
                </label>
                <input
                  type="text"
                  className="enterprise-input"
                  placeholder="Optional daily note"
                  value={editForm.remarks}
                  onChange={(e) =>
                    setEditForm({ ...editForm, remarks: e.target.value })
                  }
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Audit Reason (Logged in History)
                </label>
                <input
                  type="text"
                  className="enterprise-input"
                  placeholder="e.g. Verified manual sign-in sheet"
                  value={editForm.reason}
                  onChange={(e) =>
                    setEditForm({ ...editForm, reason: e.target.value })
                  }
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditRow(null)}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="btn-primary"
                >
                  {editSaving ? 'Saving...' : 'Save Attendance'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <AuditDrawer
        open={Boolean(auditTarget)}
        onClose={() => setAuditTarget(null)}
        employeeId={auditTarget?.employeeId}
        date={auditTarget?.date}
        title={auditTarget?.title}
      />
    </div>
  );
}
