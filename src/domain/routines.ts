import { diffDays, isIsoDate, isWeekStart, startOfWeek, weekday, type WeekStart } from './dates';

type CellState = 'done' | 'missed' | 'unmarked' | 'inactive' | 'future';

// Civil dates are workspace dates. An occurrence is always per person, per local date.
// Validate the rule at the command boundary before calling fallsOn inside a ledger loop.
export type Cadence =
  | { mode: 'daily' }
  | { mode: 'weekly'; weekdays: number[]; every: number; weekStart: WeekStart }
  | { mode: 'interval'; days: number }
  | { mode: 'dates'; dates: string[] };
export type Schedule = { start: string; end: string | null; cadence: Cadence };
export type Assignment = { mode: 'everyone' } | { mode: 'selected'; learnerIds: string[] };
export type Plan = { schedule: Schedule; assignment: Assignment };

function whole(n: number, low: number, high: number) {
  return Number.isInteger(n) && n >= low && n <= high;
}
export function validateSchedule(s: Schedule) {
  if (!isIsoDate(s.start) || (s.end !== null && (!isIsoDate(s.end) || s.end < s.start)))
    throw new Error('Choose a valid start and an end on or after it.');
  const rule = s.cadence;
  switch (rule.mode) {
    case 'daily':
      return;
    case 'weekly':
      if (
        !isWeekStart(rule.weekStart) ||
        !whole(rule.every, 1, 52) ||
        !Array.isArray(rule.weekdays) ||
        !rule.weekdays.length ||
        rule.weekdays.some((d) => !whole(d, 0, 6)) ||
        new Set(rule.weekdays).size !== rule.weekdays.length
      )
        throw new Error('Pick distinct weekdays and a repeat period of 1–52 weeks.');
      return;
    case 'interval':
      if (!whole(rule.days, 1, 365)) throw new Error('Use a whole number from 1 to 365 days.');
      return;
    case 'dates':
      if (
        !Array.isArray(rule.dates) ||
        !rule.dates.length ||
        rule.dates.some((d) => !isIsoDate(d) || d < s.start || (s.end && d > s.end)) ||
        new Set(rule.dates).size !== rule.dates.length
      )
        throw new Error('Pick distinct calendar dates inside the active range.');
      return;
    default:
      throw new Error('Unknown schedule.');
  }
}

export function fallsOn(s: Schedule, date: string): boolean {
  if (!isIsoDate(date) || date < s.start || (s.end && date > s.end)) return false;
  const rule = s.cadence;
  switch (rule.mode) {
    case 'daily':
      return true;
    case 'weekly':
      return (
        rule.weekdays.includes(weekday(date)) &&
        diffDays(startOfWeek(s.start, rule.weekStart), startOfWeek(date, rule.weekStart)) %
          (7 * rule.every) ===
          0
      );
    case 'interval':
      return diffDays(s.start, date) % rule.days === 0;
    case 'dates':
      return rule.dates.includes(date);
    default:
      return false;
  }
}

// Use the membership snapshot valid on this date, not the present-day roster for history.
export function ownersOn(plans: Plan[], date: string, members: readonly string[]) {
  const result = new Set<string>();
  for (const { schedule, assignment } of plans) {
    if (!fallsOn(schedule, date)) continue;
    const ids = assignment.mode === 'everyone' ? members : assignment.learnerIds;
    for (const id of ids) if (id && members.includes(id)) result.add(id);
  }
  return [...result];
}

// Validate newly authored plans against the current roster. Do not revalidate old
// versions against a later roster. Never compress a full list to "everyone".
export function validatePlan(p: Plan, members: readonly string[], kind: 'habit' | 'chore' | 'task') {
  validateSchedule(p.schedule);
  const a = p.assignment;
  if (a.mode === 'everyone' && kind !== 'chore') return;
  if (
    a.mode !== 'selected' ||
    !Array.isArray(a.learnerIds) ||
    !a.learnerIds.length ||
    a.learnerIds.some((id) => !id || !members.includes(id)) ||
    new Set(a.learnerIds).size !== a.learnerIds.length
  )
    throw new Error('Choose the people responsible, even when only one person is listed.');
}

export type Reminders =
  | { mode: 'off' }
  | { mode: 'times'; times: string[] }
  | { mode: 'repeat'; from: string; through: string; everyMinutes: number };
export function clockMinute(time: string) {
  if (!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(time)) throw new Error('Choose a valid local time.');
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
}
export function formatMinute(n: number) {
  return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
}
export function reminderSlots(r: Reminders, silent?: { from: string; until: string }) {
  if (r.mode === 'off') return [];
  let slots: number[];
  if (r.mode === 'times') {
    if (!Array.isArray(r.times) || !r.times.length || r.times.length > 12)
      throw new Error('Choose 1–12 times or turn reminders off.');
    slots = [...new Set(r.times.map(clockMinute))].sort((a, b) => a - b);
  } else if (r.mode === 'repeat') {
    const a = clockMinute(r.from),
      b = clockMinute(r.through);
    if (a > b || !whole(r.everyMinutes, 15, 720))
      throw new Error('Choose a same-day window and a 15–720 minute interval.');
    const count = Math.floor((b - a) / r.everyMinutes) + 1;
    if (count > 12) throw new Error('Use a longer interval or shorter window for at most 12 reminders.');
    slots = Array.from({ length: count }, (_, i) => a + i * r.everyMinutes);
  } else throw new Error('Unknown reminder option.');
  if (silent) {
    const a = clockMinute(silent.from),
      b = clockMinute(silent.until);
    if (a === b) throw new Error('Quiet hours must have different start and end times.');
    slots = slots.filter((t) => (a < b ? t < a || t >= b : t >= b && t < a));
  }
  return slots.map(formatMinute);
}

export function dueReminders(r: Reminders, state: CellState, silent?: { from: string; until: string }) {
  return state === 'unmarked' ? reminderSlots(r, silent) : [];
}

// An ascending calendar slice for one learner and one habit. Off days are neutral.
// Today counts as an opportunity, but its open check-in does not end a run early.
export function checkinStats(rows: { date: string; state: CellState }[], today: string) {
  let done = 0,
    missed = 0,
    unmarked = 0,
    run = 0,
    best = 0;
  let lastDone: string | null = null;
  let prior = '';
  for (const { date, state } of rows) {
    if (!isIsoDate(date) || date <= prior) throw new Error('Expected unique dates in ascending order.');
    prior = date;
    if (date > today || state === 'inactive' || state === 'future') continue;
    if (state === 'done') {
      done++;
      run++;
      best = Math.max(best, run);
      lastDone = date;
    } else {
      if (state === 'missed') missed++;
      else unmarked++;
      if (state === 'missed' || date < today) run = 0;
    }
  }
  const due = done + missed + unmarked;
  return {
    done,
    missed,
    unmarked,
    due,
    checkins: done + missed,
    lastDone,
    completion: due ? done / due : null,
    run,
    best,
  };
}

// A revision replaces the entire plan from its local effective date. An empty
// revision retires the series. Load authoritative revisions sorted by effective date.
export type ScheduleVersion = { effective: string; plans: Plan[] };
export function scheduledMembers(
  versions: readonly ScheduleVersion[],
  date: string,
  rosterOnDate: readonly string[],
) {
  let current: ScheduleVersion | undefined;
  let previous = '';
  for (const version of versions) {
    if (!isIsoDate(version.effective) || version.effective <= previous)
      throw new Error('One effective version per date, sorted oldest first.');
    previous = version.effective;
    if (version.effective <= date) current = version;
  }
  return current ? ownersOn(current.plans, date, rosterOnDate) : [];
}
