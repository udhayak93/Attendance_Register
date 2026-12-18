import React, { useEffect, useState } from 'react';
import { X, History, ArrowRight } from 'lucide-react';
import { api } from '../api.js';
import { StatusBadge } from './StatusBadge.jsx';
import { formatISTTimestamp } from '../utils/ist.js';

export function AuditDrawer({ open, onClose, employeeId, date, title }) {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError('');
    api
      .getAuditLogs({ employeeId, date, limit: 100 })
      .then((res) => {
        if (active) setLogs(res.logs || []);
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
  }, [open, employeeId, date]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl border-l border-slate-200">
        <div className="flex items-center justify-between border-b border-slate-200 bg-[#013220] px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <History className="h-5 w-5 text-emerald-300" />
            <div>
              <h3 className="text-sm font-semibold">Attendance Audit History</h3>
              <p className="text-xs text-slate-300">{title || 'All recent changes'}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
            aria-label="Close audit history"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {loading && (
            <div className="py-10 text-center text-sm text-slate-500">
              Loading audit trail...
            </div>
          )}
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
              {error}
            </div>
          )}
          {!loading && !error && logs.length === 0 && (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-500">
              No audit events recorded for this selection yet.
            </div>
          )}
          {!loading && !error && logs.length > 0 && (
            <div className="space-y-3">
              {logs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-slate-900">
                      {log.employee_code} — {log.employee_name}
                    </div>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                      {log.action}
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                    {log.old_status ? (
                      <>
                        <StatusBadge status={log.old_status} size="xs" />
                        <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                      </>
                    ) : (
                      <span className="text-slate-400">New:</span>
                    )}
                    <StatusBadge status={log.new_status} size="xs" />
                    <span className="ml-auto font-medium tabular-nums text-slate-600">
                      {log.attendance_date}
                    </span>
                  </div>

                  {(log.new_in_time ||
                    log.new_out_time ||
                    log.old_in_time ||
                    log.old_out_time) && (
                    <div className="mt-2 rounded-md bg-slate-50 px-2.5 py-1.5 text-[11px] tabular-nums text-slate-600">
                      Time:{' '}
                      {log.old_in_time || log.old_out_time
                        ? `${log.old_in_time || '—'}–${log.old_out_time || '—'} → `
                        : ''}
                      <span className="font-semibold text-slate-800">
                        {log.new_in_time || '—'} – {log.new_out_time || '—'}
                      </span>
                    </div>
                  )}

                  {log.reason && (
                    <p className="mt-1.5 text-xs text-slate-600">
                      <span className="font-medium text-slate-700">Note:</span>{' '}
                      {log.reason}
                    </p>
                  )}

                  <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] text-slate-400">
                    <span>By {log.changed_by_name}</span>
                    <span className="tabular-nums">
                      {formatISTTimestamp(log.changed_at)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
