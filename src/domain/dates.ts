export type IsoDate = string;
export type Clock = () => Date;

export const DEFAULT_TIME_ZONE = 'America/Los_Angeles';
export const systemClock: Clock = () => new Date();
export const fixedClock = (instant: string | Date): Clock => {
  const t = new Date(instant).getTime();
  return () => new Date(t);
};

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export function isLeap(y: number) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function daysInMonth(y: number, m: number) {
  return [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}

export function makeDate(y: number, m: number, d: number): IsoDate {
  return `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
}

export function isIsoDate(v: unknown): v is IsoDate {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  return y >= 1900 && y <= 9999 && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

export function parts(date: IsoDate) {
  const [y, m, d] = date.split('-').map(Number);
  return { y, m, d };
}

// Civil-day arithmetic on a UTC epoch; never interpreted in a local zone.
function toEpochDay(date: IsoDate) {
  const { y, m, d } = parts(date);
  const t = new Date(0);
  t.setUTCFullYear(y, m - 1, d);
  return Math.round(t.getTime() / 86400000);
}

function fromEpochDay(n: number): IsoDate {
  const t = new Date(n * 86400000);
  return makeDate(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

export const addDays = (date: IsoDate, n: number) => fromEpochDay(toEpochDay(date) + n);
export const diffDays = (a: IsoDate, b: IsoDate) => toEpochDay(b) - toEpochDay(a);
export const weekday = (date: IsoDate) => (((toEpochDay(date) + 4) % 7) + 7) % 7;

export const monthOf = (date: IsoDate) => date.slice(0, 7);
export const yearOf = (date: IsoDate) => parts(date).y;

export function monthDays(month: string): IsoDate[] {
  const [y, m] = month.split('-').map(Number);
  return Array.from({ length: daysInMonth(y, m) }, (_, i) => makeDate(y, m, i + 1));
}

export function addMonths(month: string, n: number) {
  const [y, m] = month.split('-').map(Number);
  const idx = y * 12 + (m - 1) + n;
  return `${pad(Math.floor(idx / 12), 4)}-${pad((idx % 12) + 1)}`;
}

export const yearMonths = (y: number) => Array.from({ length: 12 }, (_, i) => `${pad(y, 4)}-${pad(i + 1)}`);

export const dayKey = (date: IsoDate) => 'D' + date.replaceAll('-', '');

export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || !tz) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function resolvedDayTimeZone(
  saved: string | null | undefined,
  household: string,
  device = household,
): string {
  if (isValidTimeZone(saved)) return saved;
  if (isValidTimeZone(household)) return household;
  return isValidTimeZone(device) ? device : DEFAULT_TIME_ZONE;
}

export function deviceTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isValidTimeZone(tz) ? tz : DEFAULT_TIME_ZONE;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

export function localToday(clock: Clock, timeZone = DEFAULT_TIME_ZONE): IsoDate {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const p = Object.fromEntries(f.formatToParts(clock()).map((x) => [x.type, x.value]));
  return makeDate(Number(p.year), Number(p.month), Number(p.day));
}

export function excelSerialToDate(serial: unknown, date1904 = false): IsoDate | null {
  if (typeof serial !== 'number' || !Number.isInteger(serial)) return null;
  if (date1904) {
    if (serial < 0 || serial > 2957003) return null;
    return fromEpochDay(toEpochDay('1904-01-01') + serial);
  }
  // Excel's 1900 system has a phantom 1900-02-29 at serial 60.
  if (serial < 61 || serial > 2958465) return null;
  return fromEpochDay(toEpochDay('1899-12-30') + serial);
}

export const MONTHS = [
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
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Sunday, Monday, or Saturday. Stored as the weekday index of the first day. */
export type WeekStart = 0 | 1 | 6;
export const WEEK_STARTS: { value: WeekStart; label: string }[] = [
  { value: 0, label: 'Sunday' },
  { value: 1, label: 'Monday' },
  { value: 6, label: 'Saturday' },
];
export const isWeekStart = (v: unknown): v is WeekStart => v === 0 || v === 1 || v === 6;
export const asWeekStart = (v: unknown): WeekStart => {
  if (isWeekStart(v)) return v;
  const n = Number(v);
  return isWeekStart(n) ? n : 0;
};

export const daysFromWeekStart = (date: IsoDate, weekStart: WeekStart = 0) =>
  (weekday(date) - weekStart + 7) % 7;

export const startOfWeek = (date: IsoDate, weekStart: WeekStart = 0) =>
  addDays(date, -daysFromWeekStart(date, weekStart));

export const weekDates = (date: IsoDate, weekStart: WeekStart = 0) => {
  const start = startOfWeek(date, weekStart);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
};

export const weekdayOrder = (weekStart: WeekStart = 0) =>
  Array.from({ length: 7 }, (_, i) => WEEKDAYS[(weekStart + i) % 7]);

export function formatDate(date: IsoDate, style: 'long' | 'short' | 'medium' = 'medium') {
  if (!isIsoDate(date)) return 'an unreadable date';
  const { y, m, d } = parts(date);
  if (style === 'short') return `${MONTHS[m - 1].slice(0, 3)} ${d}`;
  if (style === 'long') return `${WEEKDAYS[weekday(date)]}, ${MONTHS[m - 1]} ${d}, ${y}`;
  return `${MONTHS[m - 1].slice(0, 3)} ${d}, ${y}`;
}

export function formatMonth(month: string) {
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}
