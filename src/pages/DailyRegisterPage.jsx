import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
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
  'Unmarked',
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

  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkStatus, setBulkStatus] = useState('Present');
  const [bulkIn, setBulkIn] = useState('09:30');
  const [bulkOut, setBulkOut] = useState('18:30');
  const [bulkRemarks, setBulkRemarks] = useState('');
  const [bulkSaving, setBulkSaving] = useState(false);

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

  const [auditTarget, setAuditTarget] = useState(null);
  const [unmarkAllOpen, setUnmarkAllOpen] = useState(false);
  const [unmarkAllSaving, setUnmarkAllSaving] = useState(false);
  const [markAllOpen, setMarkAllOpen] = useState(false);
  const [markAllForm, setMarkAllForm] = useState({
    status: 'Present',
    in_time: '09:30',
    out_time: '18:30',
    remarks: '',
  });
  const [markAllSaving, setMarkAllSaving] = useState(false);
  const [markAllError, setMarkAllError] = useState('');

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
  const markedRows = rows.filter((r) => r.is_marked);

  const toggleSelectAll = () => {
    if (selectedIds.length === rows.length) setSelectedIds([]);
    else setSelectedIds(rows.map((r) => r.employee_id));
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
      setBannerMsg(`Updated ${res.updatedCount} employee(s) on ${date}.`);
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
      setBannerMsg(`Saved ${editRow.full_name} (${date}).`);
      await loadDaily();
    } catch (err) {
      setEditError(err.message);
    } finally {
      setEditSaving(false);
    }
  };

  const handleQuickUnmark = async (row) => {
    setError('');
    setBannerMsg('');
    try {
      await api.markAttendance({
        employee_id: row.employee_id,
        attendance_date: date,
        status: 'Unmarked',
        reason: 'Unmarked from Daily Register',
      });
      setBannerMsg(`Unmarked ${row.full_name} (${date}).`);
      await loadDaily();
    } catch (err) {
      setError(err.message);
    }
  };

  const openMarkAllModal = () => {
    const defaultStatus = data?.holiday
      ? 'Holiday'
      : data?.isSunday
        ? 'Weekly Off'
        : 'Present';
    setMarkAllForm({
      status: defaultStatus,
      in_time: WORKING_STATUSES.has(defaultStatus) ? '09:30' : '',
      out_time: WORKING_STATUSES.has(defaultStatus) ? '18:30' : '',
      remarks: '',
    });
    setMarkAllError('');
    setMarkAllOpen(true);
  };

  const handleMarkAll = async (e) => {
    e.preventDefault();
    if (rows.length === 0) return;
    setMarkAllError('');
    setBannerMsg('');
    setMarkAllSaving(true);
    try {
      const res = await api.bulkMarkAttendance({
        employee_ids: rows.map((r) => r.employee_id),
        attendance_date: date,
        status: markAllForm.status,
        in_time: WORKING_STATUSES.has(markAllForm.status)
          ? markAllForm.in_time || null
          : null,
        out_time: WORKING_STATUSES.has(markAllForm.status)
          ? markAllForm.out_time || null
          : null,
        remarks: markAllForm.remarks,
        reason: `Mark all (${rows.length}) as ${markAllForm.status}`,
      });
      setMarkAllOpen(false);
      setBannerMsg(
        `Marked all ${res.updatedCount} employee(s) as ${markAllForm.status} for ${date}.`
      );
      await loadDaily();
    } catch (err) {
      setMarkAllError(err.message);
    } finally {
      setMarkAllSaving(false);
    }
  };

  const handleUnmarkAll = async () => {
    if (markedRows.length === 0) return;
    setError('');
    setBannerMsg('');
    setUnmarkAllSaving(true);
    try {
      const res = await api.bulkMarkAttendance({
        employee_ids: markedRows.map((r) => r.employee_id),
        attendance_date: date,
        status: 'Unmarked',
        reason: `Unmarked all (${markedRows.length}) for ${date}`,
      });
      setUnmarkAllOpen(false);
      setBannerMsg(
        `Unmarked all ${res.updatedCount} employee(s) for ${date}.`
      );
      await loadDaily();
    } catch (err) {
      setError(err.message);
    } finally {
      setUnmarkAllSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Date Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setDate(shiftDate(date, -1))}
            className="btn-secondary p-2"
            title="Previous day"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <input
            type="date"
            className="enterprise-input w-40 tabular-nums"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
          />
          <button
            onClick={() => setDate(shiftDate(date, 1))}
            className="btn-secondary p-2"
            title="Next day"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            onClick={() => setDate(getTodayIST())}
            className="btn-secondary"
          >
            Today
          </button>
          <span className="ml-1 text-xs font-medium text-slate-600">
            {formatDateDisplay(date)}
            {data?.holiday
              ? ` · Holiday: ${data.holiday.title}`
              : data?.isSunday
                ? ' · Sunday Weekly Off'
                : ''}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
          {isAdmin && rows.length > 0 && (
            <button onClick={openMarkAllModal} className="btn-primary">
              Mark All ({rows.length})
            </button>
          )}
          {isAdmin && markedRows.length > 0 && (
            <button
              onClick={() => setUnmarkAllOpen(true)}
              className="inline-flex items-center justify-center rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 cursor-pointer"
            >
              Unmark All ({markedRows.length})
            </button>
          )}
          <button
            onClick={() =>
              setAuditTarget({
                date,
                title: `Audit Log — ${date}`,
              })
            }
            className="btn-secondary"
          >
            Audit Log
          </button>
        </div>
      </div>

      {/* Compact Summary Strip */}
      {data?.summary && (
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <span>
            Present:{' '}
            <strong className="text-emerald-700 tabular-nums">
              {data.summary.Present || 0}
            </strong>
          </span>
          <span className="text-slate-300">•</span>
          <span>
            Half Day:{' '}
            <strong className="text-sky-700 tabular-nums">
              {data.summary['Half Day'] || 0}
            </strong>
          </span>
          <span className="text-slate-300">•</span>
          <span>
            Leave:{' '}
            <strong className="text-amber-700 tabular-nums">
              {data.summary.Leave || 0}
            </strong>
          </span>
          <span className="text-slate-300">•</span>
          <span>
            Absent:{' '}
            <strong className="text-rose-700 tabular-nums">
              {data.summary.Absent || 0}
            </strong>
          </span>
          <span className="text-slate-300">•</span>
          <span>
            Unmarked:{' '}
            <strong className="text-slate-800 tabular-nums">
              {data.summary.Unmarked || 0}
            </strong>
          </span>
        </div>
      )}

      {/* Contextual Bulk Action Bar (appears when rows are selected) */}
      {isAdmin && selectedIds.length > 0 && (
        <form
          onSubmit={handleBulkApply}
          className="enterprise-card p-3.5 bg-emerald-50/50 border-[#013220]/20 flex flex-wrap items-end gap-3"
        >
          <span className="text-xs font-semibold text-[#013220] self-center mr-1">
            {selectedIds.length} selected
          </span>
          <select
            className="enterprise-input w-32 py-1.5 text-xs"
            value={bulkStatus}
            onChange={(e) => setBulkStatus(e.target.value)}
          >
            {ATTENDANCE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          {WORKING_STATUSES.has(bulkStatus) && (
            <>
              <input
                type="time"
                className="enterprise-input w-28 py-1.5 text-xs tabular-nums"
                value={bulkIn}
                onChange={(e) => setBulkIn(e.target.value)}
              />
              <input
                type="time"
                className="enterprise-input w-28 py-1.5 text-xs tabular-nums"
                value={bulkOut}
                onChange={(e) => setBulkOut(e.target.value)}
              />
            </>
          )}
          <input
            type="text"
            className="enterprise-input flex-1 min-w-[140px] py-1.5 text-xs"
            placeholder="Remarks (optional)"
            value={bulkRemarks}
            onChange={(e) => setBulkRemarks(e.target.value)}
          />
          <button
            type="submit"
            disabled={bulkSaving}
            className="btn-primary py-1.5"
          >
            {bulkSaving ? 'Applying...' : 'Apply'}
          </button>
        </form>
      )}

      {bannerMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-800">
          {bannerMsg}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* Attendance Table */}
      <div className="enterprise-card overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Loading register...
          </div>
        ) : rows.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No active employees found. Add employees in Employees first.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] font-medium uppercase text-slate-400">
                  {isAdmin && (
                    <th className="py-3 px-4 w-10">
                      <input
                        type="checkbox"
                        checked={
                          rows.length > 0 && selectedIds.length === rows.length
                        }
                        onChange={toggleSelectAll}
                        className="h-4 w-4 rounded border-slate-300 text-[#013220]"
                        aria-label="Select all"
                      />
                    </th>
                  )}
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">IN</th>
                  <th className="py-3 px-4">OUT</th>
                  <th className="py-3 px-4">Hours</th>
                  <th className="py-3 px-4">Remarks</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {rows.map((row) => {
                  const checked = selectedIds.includes(row.employee_id);
                  return (
                    <tr
                      key={row.employee_id}
                      className={`hover:bg-slate-50/70 ${
                        checked ? 'bg-emerald-50/30' : ''
                      }`}
                    >
                      {isAdmin && (
                        <td className="py-2.5 px-4">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRow(row.employee_id)}
                            className="h-4 w-4 rounded border-slate-300 text-[#013220]"
                            aria-label={`Select ${row.full_name}`}
                          />
                        </td>
                      )}
                      <td className="py-2.5 px-4">
                        <span className="font-medium text-slate-900">
                          {row.full_name}
                        </span>
                        <span className="ml-2 text-slate-400 tabular-nums">
                          {row.employee_code}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">
                        {row.department}
                      </td>
                      <td className="py-2.5 px-4">
                        <StatusBadge status={row.status} size="xs" />
                      </td>
                      <td className="py-2.5 px-4 tabular-nums text-slate-700">
                        {row.in_time || '—'}
                      </td>
                      <td className="py-2.5 px-4 tabular-nums text-slate-700">
                        {row.out_time || '—'}
                      </td>
                      <td className="py-2.5 px-4 font-medium tabular-nums text-slate-800">
                        {formatMinutes(row.worked_minutes)}
                      </td>
                      <td className="py-2.5 px-4 text-slate-500 max-w-[180px] truncate">
                        {row.remarks || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right space-x-3 whitespace-nowrap">
                        {isAdmin && (
                          <button
                            onClick={() => openEditModal(row)}
                            className="font-medium text-[#013220] hover:underline cursor-pointer"
                          >
                            Mark
                          </button>
                        )}
                        {isAdmin && row.is_marked && (
                          <button
                            onClick={() => handleQuickUnmark(row)}
                            className="font-medium text-rose-600 hover:underline cursor-pointer"
                          >
                            Unmark
                          </button>
                        )}
                        <button
                          onClick={() =>
                            setAuditTarget({
                              employeeId: row.employee_id,
                              date,
                              title: `${row.full_name} (${date})`,
                            })
                          }
                          className="font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          History
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Mark / Edit Modal */}
      {editRow && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md enterprise-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {editRow.full_name}
                </h3>
                <p className="text-xs text-slate-500 tabular-nums">{date}</p>
              </div>
              <button
                onClick={() => setEditRow(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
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
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Status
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
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      IN Time (IST)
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
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      OUT Time (IST)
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
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Remarks
                </label>
                <input
                  type="text"
                  className="enterprise-input"
                  placeholder="Optional note"
                  value={editForm.remarks}
                  onChange={(e) =>
                    setEditForm({ ...editForm, remarks: e.target.value })
                  }
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Audit Reason
                </label>
                <input
                  type="text"
                  className="enterprise-input"
                  placeholder="Optional reason for audit trail"
                  value={editForm.reason}
                  onChange={(e) =>
                    setEditForm({ ...editForm, reason: e.target.value })
                  }
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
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
                  {editSaving ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mark All Modal */}
      {markAllOpen && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md enterprise-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Mark All ({rows.length} Employees)
                </h3>
                <p className="text-xs text-slate-500 tabular-nums">{date}</p>
              </div>
              <button
                onClick={() => setMarkAllOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleMarkAll} className="p-5 space-y-4">
              {markAllError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {markAllError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Status
                </label>
                <select
                  className="enterprise-input"
                  value={markAllForm.status}
                  onChange={(e) => {
                    const nextStatus = e.target.value;
                    setMarkAllForm({
                      ...markAllForm,
                      status: nextStatus,
                      in_time: WORKING_STATUSES.has(nextStatus)
                        ? markAllForm.in_time || '09:30'
                        : '',
                      out_time: WORKING_STATUSES.has(nextStatus)
                        ? markAllForm.out_time || '18:30'
                        : '',
                    });
                  }}
                >
                  {ATTENDANCE_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              {WORKING_STATUSES.has(markAllForm.status) && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      IN Time (IST)
                    </label>
                    <input
                      type="time"
                      className="enterprise-input tabular-nums"
                      value={markAllForm.in_time}
                      onChange={(e) =>
                        setMarkAllForm({
                          ...markAllForm,
                          in_time: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      OUT Time (IST)
                    </label>
                    <input
                      type="time"
                      className="enterprise-input tabular-nums"
                      value={markAllForm.out_time}
                      onChange={(e) =>
                        setMarkAllForm({
                          ...markAllForm,
                          out_time: e.target.value,
                        })
                      }
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Remarks (Optional)
                </label>
                <input
                  type="text"
                  className="enterprise-input"
                  placeholder="Optional note for all employees"
                  value={markAllForm.remarks}
                  onChange={(e) =>
                    setMarkAllForm({ ...markAllForm, remarks: e.target.value })
                  }
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setMarkAllOpen(false)}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={markAllSaving}
                  className="btn-primary"
                >
                  {markAllSaving ? 'Applying...' : 'Apply to All'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Unmark All Confirmation Modal */}
      {unmarkAllOpen && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-sm enterprise-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Unmark All Attendance
              </h3>
              <button
                onClick={() => setUnmarkAllOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs text-slate-600">
              <p>
                Clear marked attendance for all{' '}
                <strong className="text-slate-900">
                  {markedRows.length} employee(s)
                </strong>{' '}
                on <strong className="tabular-nums">{date}</strong>? All changes
                will be recorded in the audit log.
              </p>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setUnmarkAllOpen(false)}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={unmarkAllSaving}
                  onClick={handleUnmarkAll}
                  className="inline-flex items-center justify-center rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-55 cursor-pointer"
                >
                  {unmarkAllSaving ? 'Unmarking...' : 'Unmark All'}
                </button>
              </div>
            </div>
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
