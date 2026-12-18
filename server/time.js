const IST_TZ = 'Asia/Kolkata';

/**
 * Returns current timestamp formatted in Asia/Kolkata ISO-like string with +05:30 offset.
 */
export function getNowIST(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = map.hour === '24' ? '00' : map.hour;
  return `${map.year}-${map.month}-${map.day}T${hour}:${map.minute}:${map.second}+05:30`;
}

/**
 * Returns today's date in YYYY-MM-DD in Asia/Kolkata timezone.
 */
export function getTodayIST(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/**
 * Validates YYYY-MM-DD calendar date.
 */
export function isValidDateStr(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * Returns day of week (0 = Sunday ... 6 = Saturday) for a YYYY-MM-DD date in IST.
 * Since IST is a fixed +05:30 offset with no DST, noon UTC maps unambiguously to the same date in IST.
 */
export function getDayOfWeekIST(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 6, 30, 0));
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: IST_TZ,
    weekday: 'short',
  }).format(dt);
  const map = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return map[weekday];
}

export function isSundayIST(dateStr) {
  return getDayOfWeekIST(dateStr) === 0;
}

/**
 * Enumerates YYYY-MM-DD strings between startDate and endDate inclusive.
 */
export function enumerateDates(startDate, endDate) {
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  const cur = new Date(Date.UTC(sy, sm - 1, sd));
  const end = new Date(Date.UTC(ey, em - 1, ed));
  const dates = [];
  while (cur <= end) {
    const y = cur.getUTCFullYear();
    const m = String(cur.getUTCMonth() + 1).padStart(2, '0');
    const d = String(cur.getUTCDate()).padStart(2, '0');
    dates.push(`${y}-${m}-${d}`);
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return dates;
}

/**
 * Returns all YYYY-MM-DD dates in a given year and 1-based month.
 */
export function getMonthDates(year, month) {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const ym = `${year}-${String(month).padStart(2, '0')}`;
  const dates = [];
  for (let d = 1; d <= daysInMonth; d++) {
    dates.push(`${ym}-${String(d).padStart(2, '0')}`);
  }
  return dates;
}

/**
 * Validates HH:MM (24-hour) time format.
 */
export function isValidTimeStr(timeStr) {
  if (timeStr === null || timeStr === undefined || timeStr === '') return true;
  return typeof timeStr === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(timeStr);
}

/**
 * Computes worked minutes between HH:MM inTime and HH:MM outTime.
 * Returns null if either is absent. Rejects negative duration if out < in.
 */
export function computeWorkedMinutes(inTime, outTime) {
  if (!inTime || !outTime) return null;
  const [ih, im] = inTime.split(':').map(Number);
  const [oh, om] = outTime.split(':').map(Number);
  const diff = oh * 60 + om - (ih * 60 + im);
  if (diff < 0) return -1;
  return diff;
}

export function formatMinutes(minutes) {
  if (minutes === null || minutes === undefined || minutes < 0) return '—';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}
