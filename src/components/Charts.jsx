import React from 'react';

export function AttendanceTrendChart({ trend = [], totalActive = 0 }) {
  const maxVal = Math.max(totalActive, 5);
  const chartHeight = 148;
  const barWidth = 22;
  const gap = 16;
  const leftPad = 28;
  const totalWidth = leftPad + trend.length * (barWidth + gap) + 10;

  return (
    <div className="w-full overflow-x-auto">
      <div className="min-w-[500px]">
        <svg
          viewBox={`0 0 ${totalWidth} ${chartHeight + 28}`}
          className="w-full h-44"
          role="img"
          aria-label="14-day attendance trend"
        >
          {[0, 0.5, 1].map((frac, idx) => {
            const y = chartHeight - frac * (chartHeight - 12);
            const label = Math.round(frac * maxVal);
            return (
              <g key={idx}>
                <line
                  x1={leftPad}
                  x2={totalWidth - 6}
                  y1={y}
                  y2={y}
                  stroke="#E5E7EB"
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
            const scale = (v) => (v / maxVal) * (chartHeight - 12);
            const segments = [
              { h: scale(day.Present), color: '#10B981', label: 'Present' },
              { h: scale(day['Half Day']), color: '#0EA5E9', label: 'Half Day' },
              { h: scale(day.Leave), color: '#F59E0B', label: 'Leave' },
              { h: scale(day.Absent), color: '#F43F5E', label: 'Absent' },
            ];

            let currentY = chartHeight;
            const shortDate = day.date.slice(8, 10);

            return (
              <g key={day.date}>
                {(day.isSunday || day.isHoliday) && (
                  <rect
                    x={x - 2}
                    y={12}
                    width={barWidth + 4}
                    height={chartHeight - 12}
                    rx={3}
                    fill="#F3F4F6"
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
                    day.isSunday ? 'fill-slate-400' : 'fill-slate-500'
                  }`}
                >
                  {shortDate}
                </text>
              </g>
            );
          })}
        </svg>

        <div className="mt-2 flex flex-wrap items-center gap-4 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-500" /> Present
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-sky-500" /> Half Day
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-amber-500" /> Leave
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-rose-500" /> Absent
          </span>
        </div>
      </div>
    </div>
  );
}
