import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Check, X as XIcon, Ban } from 'lucide-react';
import { api } from '../api.js';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { getTodayIST } from '../utils/ist.js';

const LEAVE_TYPES = [
  'Casual Leave',
  'Sick Leave',
  'Earned Leave',
  'Compensatory Off',
  'Special Leave',
];

export function LeaveManagementPage({ user }) {
  const isAdmin = user?.role === 'ADMIN';
  const [leaves, setLeaves] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [empFilter, setEmpFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    employee_id: '',
    leave_type: 'Casual Leave',
    start_date: getTodayIST(),
    end_date: getTodayIST(),
    reason: '',
    initial_status: 'Approved',
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [leavesRes, empRes] = await Promise.all([
        api.getLeaves({ status: statusFilter, employeeId: empFilter }),
        api.getEmployees({ includeInactive: false }),
      ]);
      setLeaves(leavesRes.leaves || []);
      setEmployees(empRes.employees || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, empFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openModal = () => {
    setForm({
      employee_id: employees[0]?.id ? String(employees[0].id) : '',
      leave_type: 'Casual Leave',
      start_date: getTodayIST(),
      end_date: getTodayIST(),
      reason: '',
      initial_status: 'Approved',
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      await api.createLeave({
        ...form,
        employee_id: Number(form.employee_id),
      });
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (id, nextStatus) => {
    setError('');
    try {
      await api.updateLeaveStatus(id, nextStatus);
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header card */}
      <div className="enterprise-card p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Leave Register &amp; Approvals
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Approved leaves automatically mark working days as &quot;Leave&quot;
            in the Daily Attendance Register (excluding Sundays &amp; Holidays)
            with audit logging. No salary deduction calculations.
          </p>
        </div>

        {isAdmin && (
          <button
            onClick={openModal}
            disabled={employees.length === 0}
            className="btn-primary shrink-0"
          >
            <Plus className="h-4 w-4" />
            Record Leave
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="enterprise-card p-4 flex flex-col sm:flex-row gap-3">
        <select
          className="enterprise-input sm:w-56"
          value={empFilter}
          onChange={(e) => setEmpFilter(e.target.value)}
        >
          <option value="">All Employees</option>
          {employees.map((emp) => (
            <option key={emp.id} value={emp.id}>
              {emp.employee_code} — {emp.full_name}
            </option>
          ))}
        </select>

        <select
          className="enterprise-input sm:w-44"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">All Statuses</option>
          <option value="Pending">Pending</option>
          <option value="Approved">Approved</option>
          <option value="Rejected">Rejected</option>
          <option value="Cancelled">Cancelled</option>
        </select>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Leaves Table */}
      <div className="enterprise-card overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Loading leave records...
          </div>
        ) : leaves.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">
            No leave records found for the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Leave Type</th>
                  <th className="py-3 px-4">Date Range</th>
                  <th className="py-3 px-4 text-center">Working Days</th>
                  <th className="py-3 px-4">Reason</th>
                  <th className="py-3 px-4">Status</th>
                  {isAdmin && <th className="py-3 px-4 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {leaves.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">
                        {l.employee_name}
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {l.employee_code} • {l.department}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-slate-700">
                      {l.leave_type}
                    </td>
                    <td className="py-3 px-4 text-xs tabular-nums text-slate-700">
                      {l.start_date === l.end_date
                        ? l.start_date
                        : `${l.start_date} → ${l.end_date}`}
                    </td>
                    <td className="py-3 px-4 text-center text-xs font-bold tabular-nums text-slate-800">
                      {l.total_days}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 max-w-[240px]">
                      {l.reason}
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={l.status} size="xs" />
                    </td>
                    {isAdmin && (
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {l.status === 'Pending' && (
                            <>
                              <button
                                onClick={() =>
                                  handleStatusChange(l.id, 'Approved')
                                }
                                className="rounded-lg border border-emerald-200 bg-emerald-50 p-1.5 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                                title="Approve & sync to attendance"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={() =>
                                  handleStatusChange(l.id, 'Rejected')
                                }
                                className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-700 hover:bg-rose-100 cursor-pointer"
                                title="Reject"
                              >
                                <XIcon className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                          {(l.status === 'Pending' ||
                            l.status === 'Approved') && (
                            <button
                              onClick={() =>
                                handleStatusChange(l.id, 'Cancelled')
                              }
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                              title="Cancel leave"
                            >
                              <Ban className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Leave Modal */}
      {modalOpen && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md enterprise-card overflow-hidden">
            <div className="flex items-center justify-between bg-[#013220] px-5 py-4 text-white">
              <h3 className="text-sm font-semibold">Record Employee Leave</h3>
              <button
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <XIcon className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="p-5 space-y-4">
              {formError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Employee *
                </label>
                <select
                  required
                  className="enterprise-input"
                  value={form.employee_id}
                  onChange={(e) =>
                    setForm({ ...form, employee_id: e.target.value })
                  }
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.employee_code} — {emp.full_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Leave Type *
                  </label>
                  <select
                    className="enterprise-input"
                    value={form.leave_type}
                    onChange={(e) =>
                      setForm({ ...form, leave_type: e.target.value })
                    }
                  >
                    {LEAVE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Initial Status
                  </label>
                  <select
                    className="enterprise-input"
                    value={form.initial_status}
                    onChange={(e) =>
                      setForm({ ...form, initial_status: e.target.value })
                    }
                  >
                    <option value="Approved">Approved (Sync Register)</option>
                    <option value="Pending">Pending Review</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Start Date *
                  </label>
                  <input
                    type="date"
                    required
                    className="enterprise-input"
                    value={form.start_date}
                    onChange={(e) =>
                      setForm({ ...form, start_date: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    End Date *
                  </label>
                  <input
                    type="date"
                    required
                    className="enterprise-input"
                    value={form.end_date}
                    onChange={(e) =>
                      setForm({ ...form, end_date: e.target.value })
                    }
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Reason *
                </label>
                <textarea
                  rows={3}
                  required
                  className="enterprise-input"
                  placeholder="Enter reason for leave..."
                  value={form.reason}
                  onChange={(e) => setForm({ ...form, reason: e.target.value })}
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="btn-primary">
                  {saving ? 'Saving...' : 'Save Leave'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
