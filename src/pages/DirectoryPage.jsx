import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Search, Trash2, UserCheck, UserX, X } from 'lucide-react';
import { api } from '../api.js';
import { getTodayIST } from '../utils/ist.js';

const EMPTY_FORM = {
  employee_code: '',
  full_name: '',
  department: '',
  email: '',
  phone: '',
  join_date: getTodayIST(),
};

export function DirectoryPage({ user }) {
  const isAdmin = user?.role === 'ADMIN';
  const [employees, setEmployees] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [activeCount, setActiveCount] = useState(0);
  const [maxAllowed, setMaxAllowed] = useState(24);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [includeInactive, setIncludeInactive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteHasHistory, setDeleteHasHistory] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getEmployees({
        includeInactive,
        search,
        department: deptFilter,
      });
      setEmployees(res.employees || []);
      setActiveCount(res.activeCount ?? 0);
      setMaxAllowed(res.maxAllowed ?? 24);
      setDepartments(res.departments || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [includeInactive, search, deptFilter]);

  useEffect(() => {
    loadEmployees();
  }, [loadEmployees]);

  const openAddModal = () => {
    setEditingEmployee(null);
    setForm({ ...EMPTY_FORM, join_date: getTodayIST() });
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (emp) => {
    setEditingEmployee(emp);
    setForm({
      employee_code: emp.employee_code,
      full_name: emp.full_name,
      department: emp.department,
      email: emp.email || '',
      phone: emp.phone || '',
      join_date: emp.join_date,
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      if (editingEmployee) {
        await api.updateEmployee(editingEmployee.id, form);
      } else {
        await api.createEmployee(form);
      }
      setModalOpen(false);
      await loadEmployees();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (emp) => {
    setError('');
    try {
      await api.toggleEmployeeStatus(emp.id, emp.is_active === 1 ? 0 : 1);
      await loadEmployees();
    } catch (err) {
      setError(err.message);
    }
  };

  const openDeleteModal = (emp) => {
    setDeleteTarget(emp);
    setDeleteHasHistory(false);
    setDeleteError('');
  };

  const handleConfirmDelete = async (force = false) => {
    if (!deleteTarget) return;
    setDeleteError('');
    setDeleting(true);
    try {
      await api.deleteEmployee(deleteTarget.id, force);
      setDeleteTarget(null);
      await loadEmployees();
    } catch (err) {
      if (err.status === 409) {
        setDeleteHasHistory(true);
        setDeleteError(err.message);
      } else {
        setDeleteError(err.message);
      }
    } finally {
      setDeleting(false);
    }
  };

  const handleDeactivateInstead = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.toggleEmployeeStatus(deleteTarget.id, 0);
      setDeleteTarget(null);
      await loadEmployees();
    } catch (err) {
      setDeleteError(err.message);
    } finally {
      setDeleting(false);
    }
  };

  const atLimit = activeCount >= maxAllowed;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="text-xs text-slate-500">
          <span className="font-semibold text-slate-900 tabular-nums">
            {activeCount} / {maxAllowed}
          </span>{' '}
          active employees (below 25 limit)
        </div>
        {isAdmin && (
          <button
            onClick={openAddModal}
            disabled={atLimit}
            className="btn-primary self-start sm:self-auto"
          >
            <Plus className="h-4 w-4" />
            Add Employee
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
          <input
            type="text"
            className="enterprise-input pl-10"
            placeholder="Search name, code, or department..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <select
          className="enterprise-input sm:w-44"
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
        >
          <option value="">All Departments</option>
          {departments.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>

        <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none whitespace-nowrap">
          <input
            type="checkbox"
            checked={includeInactive}
            onChange={(e) => setIncludeInactive(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-[#013220]"
          />
          Show inactive
        </label>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* Table */}
      <div className="enterprise-card overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Loading employees...
          </div>
        ) : employees.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No employees found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] font-medium uppercase text-slate-400">
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Join Date</th>
                  <th className="py-3 px-4">Status</th>
                  {isAdmin && <th className="py-3 px-4 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {employees.map((emp) => {
                  const active = emp.is_active === 1;
                  return (
                    <tr
                      key={emp.id}
                      className={`hover:bg-slate-50/70 ${
                        !active ? 'opacity-65' : ''
                      }`}
                    >
                      <td className="py-3 px-4 font-semibold text-[#013220] tabular-nums">
                        {emp.employee_code}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {emp.full_name}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {emp.department}
                      </td>
                      <td className="py-3 px-4 text-slate-500">
                        {emp.email || emp.phone || '—'}
                      </td>
                      <td className="py-3 px-4 tabular-nums text-slate-500">
                        {emp.join_date}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            active
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      {isAdmin && (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              onClick={() => openEditModal(emp)}
                              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                              title={`Edit ${emp.full_name}`}
                              aria-label={`Edit ${emp.full_name}`}
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              onClick={() => handleToggleStatus(emp)}
                              className={`rounded-md p-1.5 cursor-pointer ${
                                active
                                  ? 'text-amber-600 hover:bg-amber-50 hover:text-amber-800'
                                  : 'text-emerald-600 hover:bg-emerald-50 hover:text-emerald-800'
                              }`}
                              title={
                                active
                                  ? `Deactivate ${emp.full_name}`
                                  : `Activate ${emp.full_name}`
                              }
                              aria-label={
                                active
                                  ? `Deactivate ${emp.full_name}`
                                  : `Activate ${emp.full_name}`
                              }
                            >
                              {active ? (
                                <UserX className="h-4 w-4" />
                              ) : (
                                <UserCheck className="h-4 w-4" />
                              )}
                            </button>
                            <button
                              onClick={() => openDeleteModal(emp)}
                              className="rounded-md p-1.5 text-rose-600 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                              title={`Delete ${emp.full_name}`}
                              aria-label={`Delete ${emp.full_name}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md enterprise-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900">
                {editingEmployee
                  ? `Edit ${editingEmployee.full_name}`
                  : 'Add Employee'}
              </h3>
              <button
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4">
              {formError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  className="enterprise-input"
                  placeholder="Employee full name"
                  value={form.full_name}
                  onChange={(e) =>
                    setForm({ ...form, full_name: e.target.value })
                  }
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Department (Optional)
                  </label>
                  <input
                    type="text"
                    className="enterprise-input"
                    placeholder="Defaults to General"
                    value={form.department}
                    onChange={(e) =>
                      setForm({ ...form, department: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Code (Optional)
                  </label>
                  <input
                    type="text"
                    className="enterprise-input uppercase"
                    placeholder="Auto if blank"
                    value={form.employee_code}
                    onChange={(e) =>
                      setForm({ ...form, employee_code: e.target.value })
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Join Date
                  </label>
                  <input
                    type="date"
                    className="enterprise-input"
                    value={form.join_date}
                    onChange={(e) =>
                      setForm({ ...form, join_date: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    className="enterprise-input"
                    placeholder="Optional"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Phone
                  </label>
                  <input
                    type="text"
                    className="enterprise-input"
                    placeholder="Optional"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="btn-primary">
                  {saving
                    ? 'Saving...'
                    : editingEmployee
                      ? 'Save'
                      : 'Add Employee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-sm enterprise-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Delete Employee
              </h3>
              <button
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs text-slate-600">
              <p>
                Remove{' '}
                <strong className="text-slate-900">
                  {deleteTarget.full_name}
                </strong>{' '}
                ({deleteTarget.employee_code})?
              </p>

              {deleteError && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  {deleteError}
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                {deleteHasHistory && deleteTarget.is_active === 1 && (
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleDeactivateInstead}
                    className="btn-primary"
                  >
                    Deactivate (Keep History)
                  </button>
                )}
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => handleConfirmDelete(deleteHasHistory)}
                  className="inline-flex items-center justify-center rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-55 cursor-pointer"
                >
                  {deleting
                    ? 'Deleting...'
                    : deleteHasHistory
                      ? 'Delete Permanently'
                      : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
