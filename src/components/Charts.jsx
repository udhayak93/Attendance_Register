import React from 'react';

export function AttendanceTrendChart({ trend = [], totalActive = 0 }) {
  const maxVal = Math.max(totalActive, 5);
  const chartHeight = 160;
  const barWidth = 24;
  const gap = 16;
  const leftPad = 30;
  const totalWidth = leftPad + trend.length * (barWidth + gap) + 12;

  return (
    <div className="w-full overflow-x-auto">
      <div className="min-w-[540px]">
        <svg
          viewBox={`0 0 ${totalWidth} ${chartHeight + 36}`}
          className="w-full h-52"
          role="img"
          aria-label="14-day attendance trend chart"
        >
          {/* Horizontal grid lines */}
          {[0, 0.25, 0.5, 0.75, 1].map((frac, idx) => {
            const y = chartHeight - frac * (chartHeight - 16);
            const label = Math.round(frac * maxVal);
            return (
              <g key={idx}>
                <line
                  x1={leftPad}
                  x2={totalWidth - 8}
                  y1={y}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeDasharray={idx === 0 ? undefined : '3 3'}
                  strokeWidth="1"
                />
                <text
                  x={leftPad - 6}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px] tabular-nums"
                >
                  {label}
                </text>
              </g>
            );
          })}

          {trend.map((day, idx) => {
            const x = leftPad + idx * (barWidth + gap);
            const scale = (v) => (v / maxVal) * (chartHeight - 16);
            const hPresent = scale(day.Present);
            const hHalf = scale(day['Half Day']);
            const hLeave = scale(day.Leave);
            const hAbsent = scale(day.Absent);

            let currentY = chartHeight;
            const segments = [
              { h: hPresent, color: '#10B981', label: 'Present' },
              { h: hHalf, color: '#0EA5E9', label: 'Half Day' },
              { h: hLeave, color: '#F59E0B', label: 'Leave' },
              { h: hAbsent, color: '#F43F5E', label: 'Absent' },
            ];

            const shortDate = day.date.slice(8, 10);
            const isOff = day.isSunday || day.isHoliday;

            return (
              <g key={day.date}>
                {isOff && (
                  <rect
                    x={x - 3}
                    y={12}
                    width={barWidth + 6}
                    height={chartHeight - 12}
                    rx={4}
                    fill="#F1F5F9"
                  />
                )}
                {segments.map((seg, sIdx) => {
                  if (seg.h <= 0) return null;
                  currentY -= seg.h;
                  return (
                    <rect
                      key={sIdx}
                      x={x}
                      y={currentY}
                      width={barWidth}
                      height={Math.max(seg.h, 2)}
                      rx={2}
                      fill={seg.color}
                    >
                      <title>{`${day.date} — ${seg.label}`}</title>
                    </rect>
                  );
                })}
                <text
                  x={x + barWidth / 2}
                  y={chartHeight + 16}
                  textAnchor="middle"
                  className={`text-[10px] tabular-nums ${
                    day.isSunday ? 'fill-slate-400 font-semibold' : 'fill-slate-500'
                  }`}
                >
                  {shortDate}
                </text>
                {day.isSunday && (
                  <text
                    x={x + barWidth / 2}
                    y={chartHeight + 28}
                    textAnchor="middle"
                    className="fill-slate-400 text-[8.5px] font-medium"
                  >
                    SUN
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Present
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-sky-500" /> Half Day
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" /> Leave
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" /> Absent
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-slate-200" /> Sunday / Holiday
          </span>
        </div>
      </div>
    </div>
  );
}

export function StatusDistributionBar({ counts = {}, total = 0 }) {
  const items = [
    { key: 'Present', color: 'bg-emerald-500', text: 'text-emerald-700' },
    { key: 'Half Day', color: 'bg-sky-500', text: 'text-sky-700' },
    { key: 'Leave', color: 'bg-amber-500', text: 'text-amber-700' },
    { key: 'Absent', color: 'bg-rose-500', text: 'text-rose-700' },
    { key: 'Weekly Off', color: 'bg-slate-400', text: 'text-slate-600' },
    { key: 'Holiday', color: 'bg-indigo-500', text: 'text-indigo-700' },
    { key: 'Unmarked', color: 'bg-slate-200', text: 'text-slate-500' },
  ];

  const safeTotal = total || 1;

  return (
    <div className="space-y-4">
      <div className="h-3.5 w-full overflow-hidden rounded-full bg-slate-100 flex">
        {items.map((item) => {
          const val = counts[item.key] || 0;
          if (val === 0) return null;
          const pct = (val / safeTotal) * 100;
          return (
            <div
              key={item.key}
              className={`${item.color} transition-all duration-300`}
              style={{ width: `${pct}%` }}
              title={`${item.key}: ${val}`}
            />
          );
        })}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
        {items.map((item) => {
          const val = counts[item.key] || 0;
          const pct = total > 0 ? Math.round((val / total) * 100) : 0;
          return (
            <div
              key={item.key}
              className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-1.5"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${item.color}`} />
                <span className="truncate text-xs font-medium text-slate-700">
                  {item.key}
                </span>
              </div>
              <div className="shrink-0 whitespace-nowrap text-xs font-semibold tabular-nums text-slate-900">
                {val}{' '}
                <span className="text-[11px] font-normal text-slate-400">
                  ({pct}%)
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
