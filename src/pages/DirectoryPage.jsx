import React, { useCallback, useEffect, useState } from 'react';
import {
  UserPlus,
  Search,
  Edit3,
  UserCheck,
  UserMinus,
  X,
  ShieldAlert,
} from 'lucide-react';
import { api } from '../api.js';
import { getTodayIST } from '../utils/ist.js';

const EMPTY_FORM = {
  employee_code: '',
  full_name: '',
  designation: '',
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
      designation: emp.designation,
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

  const atLimit = activeCount >= maxAllowed;

  return (
    <div className="space-y-6">
      {/* Header & Capacity Strip */}
      <div className="enterprise-card p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-bold text-slate-900">
              Workforce Roster
            </h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${
                atLimit
                  ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-600/20'
                  : 'bg-slate-100 text-slate-700'
              }`}
            >
              {activeCount} / {maxAllowed} Active (&lt; 25 policy)
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Employees are deactivated rather than deleted so historical
            attendance records remain intact.
          </p>
        </div>

        {isAdmin && (
          <button
            onClick={openAddModal}
            disabled={atLimit}
            className="btn-primary shrink-0"
            title={
              atLimit
                ? `Maximum ${maxAllowed} active employees allowed`
                : 'Add new employee'
            }
          >
            <UserPlus className="h-4 w-4" />
            Add Employee
          </button>
        )}
      </div>

      {atLimit && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700" />
          <span>
            Active employee capacity ({maxAllowed}) reached. Business rules
            require strictly below 25 active employees.
          </span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Filter Bar */}
      <div className="enterprise-card p-4 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            className="enterprise-input pl-9"
            placeholder="Search by code, name, designation, or department..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <select
          className="enterprise-input sm:w-48"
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

        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 whitespace-nowrap cursor-pointer select-none px-1">
          <input
            type="checkbox"
            checked={includeInactive}
            onChange={(e) => setIncludeInactive(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-[#013220]"
          />
          Show inactive
        </label>
      </div>

      {/* Directory Table */}
      <div className="enterprise-card overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Loading employee directory...
          </div>
        ) : employees.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-semibold text-slate-700">
              No employees match your criteria
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {isAdmin
                ? 'Click "Add Employee" to onboard your team members.'
                : 'No employee profiles have been added yet.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Join Date</th>
                  <th className="py-3 px-4">Status</th>
                  {isAdmin && <th className="py-3 px-4 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {employees.map((emp) => {
                  const active = emp.is_active === 1;
                  return (
                    <tr
                      key={emp.id}
                      className={`hover:bg-slate-50/80 ${
                        !active ? 'bg-slate-50/50 opacity-75' : ''
                      }`}
                    >
                      <td className="py-3 px-4 font-semibold text-xs text-[#013220] tabular-nums">
                        {emp.employee_code}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">
                          {emp.full_name}
                        </div>
                        <div className="text-xs text-slate-500">
                          {emp.designation}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-700">
                        {emp.department}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <div>{emp.email || '—'}</div>
                        <div className="text-[11px] text-slate-400 tabular-nums">
                          {emp.phone || ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs tabular-nums text-slate-600">
                        {emp.join_date}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            active
                              ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20'
                              : 'bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-400/20'
                          }`}
                        >
                          {active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      {isAdmin && (
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => openEditModal(emp)}
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                              title="Edit employee"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => handleToggleStatus(emp)}
                              className={`rounded-lg border p-1.5 cursor-pointer ${
                                active
                                  ? 'border-rose-200 text-rose-600 hover:bg-rose-50'
                                  : 'border-emerald-200 text-emerald-600 hover:bg-emerald-50'
                              }`}
                              title={
                                active
                                  ? 'Deactivate (preserves history)'
                                  : 'Reactivate employee'
                              }
                            >
                              {active ? (
                                <UserMinus className="h-3.5 w-3.5" />
                              ) : (
                                <UserCheck className="h-3.5 w-3.5" />
                              )}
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

      {/* Add / Edit Modal (Admin only) */}
      {modalOpen && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-lg enterprise-card overflow-hidden">
            <div className="flex items-center justify-between bg-[#013220] px-5 py-4 text-white">
              <h3 className="text-sm font-semibold">
                {editingEmployee
                  ? `Edit Employee (${editingEmployee.employee_code})`
                  : 'Add New Employee'}
              </h3>
              <button
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Employee Code *
                  </label>
                  <input
                    type="text"
                    required
                    className="enterprise-input uppercase"
                    placeholder="VPL-001"
                    value={form.employee_code}
                    onChange={(e) =>
                      setForm({ ...form, employee_code: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Join Date *
                  </label>
                  <input
                    type="date"
                    required
                    className="enterprise-input"
                    value={form.join_date}
                    onChange={(e) =>
                      setForm({ ...form, join_date: e.target.value })
                    }
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Department *
                  </label>
                  <input
                    type="text"
                    required
                    className="enterprise-input"
                    placeholder="Operations / Engineering"
                    value={form.department}
                    onChange={(e) =>
                      setForm({ ...form, department: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Designation *
                  </label>
                  <input
                    type="text"
                    required
                    className="enterprise-input"
                    placeholder="Executive / Analyst"
                    value={form.designation}
                    onChange={(e) =>
                      setForm({ ...form, designation: e.target.value })
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    className="enterprise-input"
                    placeholder="name@vaikunthan.com"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Phone
                  </label>
                  <input
                    type="text"
                    className="enterprise-input"
                    placeholder="+91 98..."
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  />
                </div>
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
                  {saving
                    ? 'Saving...'
                    : editingEmployee
                      ? 'Save Changes'
                      : 'Add Employee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
