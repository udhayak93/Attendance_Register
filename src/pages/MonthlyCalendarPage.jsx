import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { api } from '../api.js';
import { getStatusStyle, StatusBadge } from '../components/StatusBadge.jsx';
import { AuditDrawer } from '../components/AuditDrawer.jsx';
import { formatMinutes, getTodayIST } from '../utils/ist.js';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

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

export function MonthlyCalendarPage({ user }) {
  const isAdmin = user?.role === 'ADMIN';
  const today = getTodayIST();
  const [initYear, initMonth] = today.split('-').map(Number);

  const [year, setYear] = useState(initYear);
  const [month, setMonth] = useState(initMonth);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedCell, setSelectedCell] = useState(null);
  const [cellForm, setCellForm] = useState({
    status: 'Present',
    in_time: '09:30',
    out_time: '18:30',
    remarks: '',
    reason: '',
  });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [auditTarget, setAuditTarget] = useState(null);

  const loadMonthly = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getMonthlyAttendance(year, month);
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [year, month]);

  useEffect(() => {
    loadMonthly();
  }, [loadMonthly]);

  const shiftMonth = (delta) => {
    const dt = new Date(Date.UTC(year, month - 1 + delta, 1));
    setYear(dt.getUTCFullYear());
    setMonth(dt.getUTCMonth() + 1);
  };

  const openCellModal = (row, dayInfo) => {
    const cell = row.cells[dayInfo.date];
    const initialStatus =
      cell.status === 'Unmarked'
        ? dayInfo.holiday
          ? 'Holiday'
          : dayInfo.isSunday
            ? 'Weekly Off'
            : 'Present'
        : cell.status;
    setSelectedCell({ row, dayInfo, cell });
    setCellForm({
      status: initialStatus,
      in_time:
        cell.in_time || (WORKING_STATUSES.has(initialStatus) ? '09:30' : ''),
      out_time:
        cell.out_time || (WORKING_STATUSES.has(initialStatus) ? '18:30' : ''),
      remarks: cell.remarks || '',
      reason: '',
    });
    setSaveError('');
  };

  const handleSaveCell = async (e) => {
    e.preventDefault();
    if (!selectedCell) return;
    setSaveError('');
    setSaving(true);
    try {
      await api.markAttendance({
        employee_id: selectedCell.row.employee_id,
        attendance_date: selectedCell.dayInfo.date,
        status: cellForm.status,
        in_time: WORKING_STATUSES.has(cellForm.status)
          ? cellForm.in_time || null
          : null,
        out_time: WORKING_STATUSES.has(cellForm.status)
          ? cellForm.out_time || null
          : null,
        remarks: cellForm.remarks,
        reason: cellForm.reason || 'Updated via Monthly Calendar',
      });
      setSelectedCell(null);
      await loadMonthly();
    } catch (err) {
      setSaveError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            onClick={() => shiftMonth(-1)}
            className="btn-secondary p-2"
            title="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <select
            className="enterprise-input w-36"
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
          >
            {MONTH_NAMES.map((name, idx) => (
              <option key={name} value={idx + 1}>
                {name}
              </option>
            ))}
          </select>
          <select
            className="enterprise-input w-24 tabular-nums"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
          >
            {Array.from({ length: 7 }, (_, i) => initYear - 3 + i).map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <button
            onClick={() => shiftMonth(1)}
            className="btn-secondary p-2"
            title="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
          {[
            ['P', 'Present'],
            ['A', 'Absent'],
            ['L', 'Leave'],
            ['HD', 'Half Day'],
            ['WO', 'Weekly Off'],
            ['H', 'Holiday'],
          ].map(([short, label]) => {
            const st = getStatusStyle(label);
            return (
              <span
                key={label}
                className={`rounded border px-1.5 py-0.5 font-medium ${st.cell}`}
              >
                {short} {label}
              </span>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      <div className="enterprise-card overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Loading calendar...
          </div>
        ) : !data || data.rows.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No employee records for {MONTH_NAMES[month - 1]} {year}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-100 text-[10px] font-medium uppercase text-slate-400">
                  <th className="sticky left-0 z-20 bg-white py-2.5 px-4 min-w-[170px] border-r border-slate-100">
                    Employee
                  </th>
                  {data.days.map((d) => (
                    <th
                      key={d.date}
                      className={`py-2 px-1 text-center min-w-[32px] tabular-nums ${
                        d.holiday
                          ? 'bg-indigo-50/70 text-indigo-700'
                          : d.isSunday
                            ? 'bg-slate-100 text-slate-500'
                            : ''
                      }`}
                    >
                      {d.day}
                    </th>
                  ))}
                  <th className="py-2.5 px-2 text-center border-l border-slate-100">
                    P
                  </th>
                  <th className="py-2.5 px-2 text-center">A</th>
                  <th className="py-2.5 px-2 text-center">L</th>
                  <th className="py-2.5 px-2 text-center">HD</th>
                  <th className="py-2.5 px-3 text-right">Hours</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {data.rows.map((row) => (
                  <tr key={row.employee_id}>
                    <td className="sticky left-0 z-10 bg-white py-2 px-4 border-r border-slate-100">
                      <div className="font-medium text-slate-900 truncate max-w-[155px]">
                        {row.full_name}
                      </div>
                    </td>
                    {data.days.map((d) => {
                      const cell = row.cells[d.date];
                      const style = getStatusStyle(cell.status);
                      return (
                        <td key={d.date} className="p-0.5 text-center">
                          <button
                            onClick={() => openCellModal(row, d)}
                            className={`w-full h-7 rounded border text-[10px] font-semibold cursor-pointer ${style.cell}`}
                            title={`${row.full_name} • ${d.date}: ${cell.status}`}
                          >
                            {style.short}
                          </button>
                        </td>
                      );
                    })}
                    <td className="py-2 px-2 text-center font-semibold tabular-nums text-emerald-700 border-l border-slate-100">
                      {row.summary.present}
                    </td>
                    <td className="py-2 px-2 text-center font-semibold tabular-nums text-rose-700">
                      {row.summary.absent}
                    </td>
                    <td className="py-2 px-2 text-center font-semibold tabular-nums text-amber-700">
                      {row.summary.leave}
                    </td>
                    <td className="py-2 px-2 text-center font-semibold tabular-nums text-sky-700">
                      {row.summary.half_day}
                    </td>
                    <td className="py-2 px-3 text-right font-medium tabular-nums text-slate-700 whitespace-nowrap">
                      {formatMinutes(row.summary.total_worked_minutes)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedCell && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md enterprise-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {selectedCell.row.full_name}
                </h3>
                <p className="text-xs text-slate-500 tabular-nums">
                  {selectedCell.dayInfo.date}
                </p>
              </div>
              <button
                onClick={() => setSelectedCell(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isAdmin ? (
              <form onSubmit={handleSaveCell} className="p-5 space-y-4">
                {saveError && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                    {saveError}
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Status
                  </label>
                  <select
                    className="enterprise-input"
                    value={cellForm.status}
                    onChange={(e) =>
                      setCellForm({ ...cellForm, status: e.target.value })
                    }
                  >
                    {ATTENDANCE_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                {WORKING_STATUSES.has(cellForm.status) && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        IN Time
                      </label>
                      <input
                        type="time"
                        className="enterprise-input tabular-nums"
                        value={cellForm.in_time}
                        onChange={(e) =>
                          setCellForm({ ...cellForm, in_time: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        OUT Time
                      </label>
                      <input
                        type="time"
                        className="enterprise-input tabular-nums"
                        value={cellForm.out_time}
                        onChange={(e) =>
                          setCellForm({ ...cellForm, out_time: e.target.value })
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
                    value={cellForm.remarks}
                    onChange={(e) =>
                      setCellForm({ ...cellForm, remarks: e.target.value })
                    }
                  />
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() =>
                      setAuditTarget({
                        employeeId: selectedCell.row.employee_id,
                        date: selectedCell.dayInfo.date,
                        title: `${selectedCell.row.full_name} (${selectedCell.dayInfo.date})`,
                      })
                    }
                    className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    Audit History
                  </button>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedCell(null)}
                      className="btn-secondary"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="btn-primary"
                    >
                      {saving ? 'Saving...' : 'Save'}
                    </button>
                  </div>
                </div>
              </form>
            ) : (
              <div className="p-5 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Status</span>
                  <StatusBadge status={selectedCell.cell.status} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">IN / OUT</span>
                  <span className="tabular-nums font-medium">
                    {selectedCell.cell.in_time || '—'} –{' '}
                    {selectedCell.cell.out_time || '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Hours</span>
                  <span className="tabular-nums font-medium">
                    {formatMinutes(selectedCell.cell.worked_minutes)}
                  </span>
                </div>
                <div className="pt-3 border-t border-slate-100 flex justify-between">
                  <button
                    onClick={() =>
                      setAuditTarget({
                        employeeId: selectedCell.row.employee_id,
                        date: selectedCell.dayInfo.date,
                        title: `${selectedCell.row.full_name} (${selectedCell.dayInfo.date})`,
                      })
                    }
                    className="btn-secondary"
                  >
                    Audit History
                  </button>
                  <button
                    onClick={() => setSelectedCell(null)}
                    className="btn-primary"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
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
