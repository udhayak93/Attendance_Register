import React from 'react';

const STATUS_STYLES = {
  Present: {
    pill: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20',
    dot: 'bg-emerald-500',
    short: 'P',
    cell: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  Absent: {
    pill: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/20',
    dot: 'bg-rose-500',
    short: 'A',
    cell: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  Leave: {
    pill: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/20',
    dot: 'bg-amber-500',
    short: 'L',
    cell: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  'Half Day': {
    pill: 'bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-600/20',
    dot: 'bg-sky-500',
    short: 'HD',
    cell: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  'Weekly Off': {
    pill: 'bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-500/20',
    dot: 'bg-slate-400',
    short: 'WO',
    cell: 'bg-slate-100 text-slate-500 border-slate-200',
  },
  Holiday: {
    pill: 'bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-600/20',
    dot: 'bg-indigo-500',
    short: 'H',
    cell: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  Unmarked: {
    pill: 'bg-slate-50 text-slate-500 ring-1 ring-inset ring-slate-300',
    dot: 'bg-slate-300',
    short: '—',
    cell: 'bg-white text-slate-400 border-slate-200',
  },
  Pending: {
    pill: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/20',
    dot: 'bg-amber-500',
    short: 'PEN',
    cell: '',
  },
  Approved: {
    pill: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20',
    dot: 'bg-emerald-500',
    short: 'APP',
    cell: '',
  },
  Rejected: {
    pill: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/20',
    dot: 'bg-rose-500',
    short: 'REJ',
    cell: '',
  },
  Cancelled: {
    pill: 'bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-400/20',
    dot: 'bg-slate-400',
    short: 'CAN',
    cell: '',
  },
};

export function getStatusStyle(status) {
  return STATUS_STYLES[status] || STATUS_STYLES.Unmarked;
}

export function StatusBadge({ status, size = 'sm' }) {
  const style = getStatusStyle(status);
  const pad = size === 'xs' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-xs';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-medium whitespace-nowrap ${pad} ${style.pill}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      {status}
    </span>
  );
}
