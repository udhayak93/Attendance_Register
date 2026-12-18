import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, X, History } from 'lucide-react';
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

  // Cell detail / quick edit modal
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

  // Audit drawer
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
    <div className="space-y-6">
      {/* Controls & Legend */}
      <div className="enterprise-card p-5 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => shiftMonth(-1)}
            className="btn-secondary p-2"
            title="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <select
            className="enterprise-input w-36 font-medium"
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
            className="enterprise-input w-28 font-medium tabular-nums"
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

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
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
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 ${st.cell}`}
              >
                <span>{short}</span>
                <span className="font-normal opacity-80">• {label}</span>
              </span>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Matrix Calendar */}
      <div className="enterprise-card overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Loading monthly attendance matrix...
          </div>
        ) : !data || data.rows.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">
            No employee records to display for {MONTH_NAMES[month - 1]} {year}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase text-slate-500">
                  <th className="sticky left-0 z-20 bg-slate-50 py-3 px-4 min-w-[190px] border-r border-slate-200">
                    Employee
                  </th>
                  {data.days.map((d) => (
                    <th
                      key={d.date}
                      className={`py-2 px-1 text-center min-w-[34px] tabular-nums border-r border-slate-100 ${
                        d.holiday
                          ? 'bg-indigo-50 text-indigo-700'
                          : d.isSunday
                            ? 'bg-slate-200/70 text-slate-600'
                            : ''
                      }`}
                      title={
                        d.holiday
                          ? `Holiday: ${d.holiday.title}`
                          : d.isSunday
                            ? 'Sunday Weekly Off'
                            : d.date
                      }
                    >
                      <div>{d.day}</div>
                      <div className="text-[9px] font-normal">
                        {d.holiday ? 'HOL' : d.isSunday ? 'SUN' : ''}
                      </div>
                    </th>
                  ))}
                  <th className="py-3 px-2.5 text-center bg-emerald-50/70 text-emerald-800 border-l border-slate-200">
                    P
                  </th>
                  <th className="py-3 px-2.5 text-center bg-rose-50/70 text-rose-800">
                    A
                  </th>
                  <th className="py-3 px-2.5 text-center bg-amber-50/70 text-amber-800">
                    L
                  </th>
                  <th className="py-3 px-2.5 text-center bg-sky-50/70 text-sky-800">
                    HD
                  </th>
                  <th className="py-3 px-3 text-right bg-slate-50">Hours</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {data.rows.map((row) => (
                  <tr key={row.employee_id} className="hover:bg-slate-50/50">
                    <td className="sticky left-0 z-10 bg-white py-2.5 px-4 border-r border-slate-200">
                      <div className="font-semibold text-slate-900 truncate max-w-[170px]">
                        {row.full_name}
                      </div>
                      <div className="text-[10px] text-slate-500 tabular-nums">
                        {row.employee_code} • {row.department}
                      </div>
                    </td>

                    {data.days.map((d) => {
                      const cell = row.cells[d.date];
                      const style = getStatusStyle(cell.status);
                      return (
                        <td
                          key={d.date}
                          className="p-0.5 text-center border-r border-slate-100"
                        >
                          <button
                            onClick={() => openCellModal(row, d)}
                            className={`w-full h-7 rounded border text-[10px] font-bold transition-transform hover:scale-105 cursor-pointer ${style.cell}`}
                            title={`${row.full_name} • ${d.date}: ${cell.status}${
                              cell.in_time
                                ? ` (${cell.in_time}–${cell.out_time || '—'})`
                                : ''
                            }`}
                          >
                            {style.short}
                          </button>
                        </td>
                      );
                    })}

                    <td className="py-2 px-2.5 text-center font-bold tabular-nums text-emerald-700 bg-emerald-50/30 border-l border-slate-200">
                      {row.summary.present}
                    </td>
                    <td className="py-2 px-2.5 text-center font-bold tabular-nums text-rose-700 bg-rose-50/30">
                      {row.summary.absent}
                    </td>
                    <td className="py-2 px-2.5 text-center font-bold tabular-nums text-amber-800 bg-amber-50/30">
                      {row.summary.leave}
                    </td>
                    <td className="py-2 px-2.5 text-center font-bold tabular-nums text-sky-700 bg-sky-50/30">
                      {row.summary.half_day}
                    </td>
                    <td className="py-2 px-3 text-right font-semibold tabular-nums text-slate-800 whitespace-nowrap">
                      {formatMinutes(row.summary.total_worked_minutes)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Cell Detail / Edit Modal */}
      {selectedCell && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md enterprise-card overflow-hidden">
            <div className="flex items-center justify-between bg-[#013220] px-5 py-4 text-white">
              <div>
                <h3 className="text-sm font-semibold">
                  {selectedCell.row.employee_code} — {selectedCell.row.full_name}
                </h3>
                <p className="text-xs text-slate-300 tabular-nums">
                  Date: {selectedCell.dayInfo.date}
                  {selectedCell.dayInfo.holiday
                    ? ` • Holiday (${selectedCell.dayInfo.holiday.title})`
                    : selectedCell.dayInfo.isSunday
                      ? ' • Sunday Weekly Off'
                      : ''}
                </p>
              </div>
              <button
                onClick={() => setSelectedCell(null)}
                className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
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
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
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
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        IN Time (IST)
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
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        OUT Time (IST)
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
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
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

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Audit Reason
                  </label>
                  <input
                    type="text"
                    className="enterprise-input"
                    placeholder="Reason for marking/correction"
                    value={cellForm.reason}
                    onChange={(e) =>
                      setCellForm({ ...cellForm, reason: e.target.value })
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
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#065236] hover:underline cursor-pointer"
                  >
                    <History className="h-3.5 w-3.5" />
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
              <div className="p-5 space-y-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Status</span>
                  <StatusBadge status={selectedCell.cell.status} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">IN / OUT (IST)</span>
                  <span className="font-medium tabular-nums">
                    {selectedCell.cell.in_time || '—'} –{' '}
                    {selectedCell.cell.out_time || '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Worked Duration</span>
                  <span className="font-semibold tabular-nums">
                    {formatMinutes(selectedCell.cell.worked_minutes)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Remarks</span>
                  <span className="text-slate-700">
                    {selectedCell.cell.remarks || '—'}
                  </span>
                </div>
                <div className="pt-3 border-t border-slate-100 flex justify-between items-center">
                  <button
                    onClick={() =>
                      setAuditTarget({
                        employeeId: selectedCell.row.employee_id,
                        date: selectedCell.dayInfo.date,
                        title: `${selectedCell.row.full_name} (${selectedCell.dayInfo.date})`,
                      })
                    }
                    className="btn-secondary text-xs"
                  >
                    <History className="h-3.5 w-3.5" />
                    View Audit Trail
                  </button>
                  <button
                    onClick={() => setSelectedCell(null)}
                    className="btn-primary text-xs"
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
