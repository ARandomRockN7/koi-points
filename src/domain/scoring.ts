import {
  dayKey,
  isIsoDate,
  monthDays,
  monthOf,
  weekday,
  yearMonths,
  type IsoDate,
  type WeekStart,
} from './dates';
import { fallsOn, scheduledMembers, type Plan, type Schedule, type ScheduleVersion } from './routines';
import {
  inRange,
  LIMITS,
  type BonusTask,
  type CatalogKind,
  type Checkin,
  type Habit,
  type LearnerRef,
  type Purchase,
  type Reward,
  type WorkspaceData,
} from './types';

export const DEFAULT_PERFECT_RATE = 10;

const hasText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

export function isValidHabit(h: Habit) {
  return (
    !h.draft &&
    hasText(h.name) &&
    isIsoDate(h.startDate) &&
    (h.endDate === null || (isIsoDate(h.endDate) && h.endDate >= h.startDate)) &&
    h.rates.length > 0 &&
    h.rates.every((r) => inRange(r.points, LIMITS.habitPoints))
  );
}

export function inHabitWindow(h: Habit, date: IsoDate) {
  return isValidHabit(h) && h.startDate! <= date && (h.endDate === null || date <= h.endDate);
}

export function habitRepeatMode(h: Pick<Habit, 'repeatMode'>) {
  return h.repeatMode === 'weekdays' ||
    h.repeatMode === 'occasional' ||
    h.repeatMode === 'interval' ||
    h.repeatMode === 'dates'
    ? h.repeatMode
    : 'daily';
}

export function habitCatalogKind(
  h: Pick<Habit, 'kind' | 'category' | 'name' | 'definition' | 'type'>,
): CatalogKind {
  if (h.kind === 'habit' || h.kind === 'chore' || h.kind === 'task') return h.kind;
  const chore =
    /^(home|chore|chores)$/i.test((h.category ?? '').trim()) ||
    /\b(chore|pack|recycl|clean|dishes|laundry|tidy)\b/i.test(`${h.name} ${h.definition}`);
  if (chore) return 'chore';
  return h.type === 'Daily Task' ? 'task' : 'habit';
}

export function habitSchedule(h: Habit): Schedule {
  const start = h.startDate ?? '1900-01-01';
  const end = h.endDate;
  const mode = habitRepeatMode(h);
  if (mode === 'weekdays')
    return {
      start,
      end,
      cadence: {
        mode: 'weekly',
        weekdays: [...new Set(h.weekdays ?? [])].filter((d) => d >= 0 && d <= 6),
        every: h.everyWeeks && h.everyWeeks >= 1 ? h.everyWeeks : 1,
        weekStart: (h.weekAnchor ?? 0) as WeekStart,
      },
    };
  if (mode === 'interval')
    return {
      start,
      end,
      cadence: { mode: 'interval', days: h.intervalDays && h.intervalDays >= 1 ? h.intervalDays : 1 },
    };
  if (mode === 'dates') return { start, end, cadence: { mode: 'dates', dates: h.exactDates ?? [] } };
  return { start, end, cadence: { mode: 'daily' } };
}

export function habitPlans(h: Habit): Plan[] {
  const schedule = habitSchedule(h);
  const named = h.assignmentMode === 'named' || (!!h.assignedTo?.length && h.assignmentMode !== 'shared');
  if (named) return [{ schedule, assignment: { mode: 'selected', learnerIds: h.assignedTo ?? [] } }];
  return [{ schedule, assignment: { mode: 'everyone' } }];
}

export function habitVersions(h: Habit): ScheduleVersion[] {
  if (h.versions?.length)
    return [...h.versions]
      .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate))
      .map((v) => ({ effective: v.effectiveDate, plans: v.plans }));
  const start = h.startDate ?? '1900-01-01';
  return [{ effective: start, plans: habitPlans(h) }];
}

export function rosterIds(learners: LearnerRef[] | undefined) {
  return (learners ?? []).map((l) => l.id);
}

/** People responsible on this date, using stored versions and date overrides. */
export function ownersOnDate(h: Habit, date: IsoDate, members: readonly string[]) {
  const override = h.dateOverrides?.find((o) => o.date === date);
  if (override) return override.learnerIds.filter((id) => !members.length || members.includes(id) || !id);
  const versions = habitVersions(h);
  try {
    return scheduledMembers(
      versions,
      date,
      members.length
        ? members
        : versions.flatMap((v) =>
            v.plans.flatMap((p) => (p.assignment.mode === 'selected' ? p.assignment.learnerIds : [])),
          ),
    );
  } catch {
    return habitForLearner(h, members[0] ?? '') ? [...members] : [];
  }
}

export function learnerOwnsOn(h: Habit, date: IsoDate, learnerId: string, members: readonly string[]) {
  if (!learnerId) return true;
  if (habitIsShared(h) && h.assignmentMode !== 'named') {
    const override = h.dateOverrides?.find((o) => o.date === date);
    if (override) return override.learnerIds.includes(learnerId);
    if (!h.versions?.length) return true;
  }
  return ownersOnDate(h, date, members.length ? members : [learnerId]).includes(learnerId);
}

export function habitVisibleToLearner(
  h: Habit,
  learnerId: string,
  members: readonly string[],
  checkins: Checkin[] = [],
) {
  if (!learnerId) return true;
  if (habitForLearner(h, learnerId)) return true;
  if (checkins.some((c) => c.habitId === h.id && (c.learnerId === learnerId || (!c.learnerId && learnerId))))
    return true;
  for (const version of h.versions ?? []) {
    for (const plan of version.plans) {
      if (plan.assignment.mode === 'everyone') return true;
      if (plan.assignment.learnerIds.includes(learnerId)) return true;
    }
  }
  return (h.dateOverrides ?? []).some((o) => o.learnerIds.includes(learnerId));
}

/** Required on this date. Occasional habits are never required. */
export function isEligible(h: Habit, date: IsoDate) {
  if (!inHabitWindow(h, date)) return false;
  const mode = habitRepeatMode(h);
  if (mode === 'occasional') return false;
  try {
    return fallsOn(habitSchedule(h), date);
  } catch {
    if (mode === 'weekdays') return (h.weekdays ?? []).includes(weekday(date));
    return mode === 'daily';
  }
}

export function isEligibleForLearner(h: Habit, date: IsoDate, learnerId: string, members: readonly string[]) {
  return isEligible(h, date) && learnerOwnsOn(h, date, learnerId, members);
}

/** Shown on Today, including occasional habits inside their date window. */
export function showsOnDay(h: Habit, date: IsoDate) {
  if (!inHabitWindow(h, date)) return false;
  if (habitRepeatMode(h) === 'occasional') return true;
  return isEligible(h, date);
}

export function canCheckIn(h: Habit, date: IsoDate) {
  return showsOnDay(h, date);
}

export function scheduleLabel(
  h: Pick<Habit, 'repeatMode' | 'weekdays' | 'everyWeeks' | 'intervalDays' | 'exactDates'>,
) {
  const mode = habitRepeatMode(h);
  if (mode === 'occasional') return 'Occasional';
  if (mode === 'interval') return `Every ${h.intervalDays ?? 1} days`;
  if (mode === 'dates') {
    const dates = h.exactDates ?? [];
    return dates.length ? dates.join(', ') : 'Exact dates';
  }
  if (mode === 'weekdays') {
    const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const days = [...new Set(h.weekdays ?? [])].filter((d) => d >= 0 && d <= 6).sort((a, b) => a - b);
    const label = days.length ? days.map((d) => names[d]).join(', ') : 'Certain days';
    return (h.everyWeeks ?? 1) > 1 ? `${label} every ${h.everyWeeks} weeks` : label;
  }
  return 'Daily';
}

/** Unassigned items stay shared with every current learner. */
export function habitIsShared(h: Pick<Habit, 'assignedTo' | 'assignmentMode'>) {
  if (h.assignmentMode === 'named') return false;
  if (h.assignmentMode === 'shared') return true;
  return !h.assignedTo?.length;
}

export function habitForLearner(h: Pick<Habit, 'assignedTo' | 'assignmentMode'>, learnerId: string) {
  if (habitIsShared(h) || !learnerId) return true;
  return h.assignedTo.includes(learnerId);
}

export function defaultLearnerId(learners: LearnerRef[] | undefined, learnerName: string) {
  if (!learners?.length) return '';
  return learners.find((l) => l.name === learnerName)?.id ?? learners[0]!.id;
}

export function checkinOwner(c: Pick<Checkin, 'learnerId'>, defaultId: string) {
  return c.learnerId || defaultId;
}

export function assignmentLabel(
  h: Pick<Habit, 'assignedTo' | 'assignmentMode'>,
  learners: LearnerRef[] | undefined,
) {
  if (habitIsShared(h)) return 'Shared';
  const names = (learners ?? []).filter((l) => h.assignedTo.includes(l.id)).map((l) => l.name);
  return names.length ? names.join(', ') : 'Choose a person';
}

export interface LedgerScope {
  learnerId: string;
}

export function habitLifecycle(h: Habit, today: IsoDate) {
  if (!isValidHabit(h)) return 'draft' as const;
  if (h.startDate! > today) return 'upcoming' as const;
  if (h.endDate !== null && h.endDate < today) return 'archived' as const;
  return 'active' as const;
}

export function rateOn(h: Habit, date: IsoDate) {
  let found = h.rates[0];
  for (const r of h.rates) if (r.effectiveDate <= date) found = r;
  return found;
}

export function perfectRateOn(data: Pick<WorkspaceData, 'perfectRates'>, date: IsoDate) {
  let rate: number | null = null;
  for (const r of data.perfectRates) if (r.startDate <= date) rate = r.points;
  return rate ?? data.perfectRates[0]?.points ?? DEFAULT_PERFECT_RATE;
}

export function isValidMark(c: Checkin, h: Habit | undefined, today: IsoDate) {
  if (!h || !isIsoDate(c.date) || c.date > today) return false;
  // Keep a recorded outcome even if a later schedule edit would hide the date.
  if (c.status === 'Done') return inRange(c.capturedPoints, LIMITS.habitPoints);
  return c.status === 'Missed';
}

export function taskEarns(t: BonusTask, today: IsoDate) {
  return (
    t.status === 'Approved' &&
    hasText(t.approvedBy) &&
    isIsoDate(t.date) &&
    t.date <= today &&
    inRange(t.points, LIMITS.taskPoints)
  );
}

export function taskForLearner(t: Pick<BonusTask, 'learnerId'>, learnerId: string) {
  if (!t.learnerId) return true;
  if (!learnerId) return true;
  return t.learnerId === learnerId;
}

export interface PurchaseAssessment {
  blocking: string | null;
  warning: string | null;
  debit: { date: IsoDate; points: number } | null;
  credit: { date: IsoDate; points: number } | null;
}

export const UNREADABLE_STATUS = 'Unreadable';
/** Stored in place of a payment date or person that could not be read, so the evidence is not lost. */
export const UNREADABLE_DATE = 'invalid';
const hasPerson = (v: string | null) => hasText(v) && v !== UNREADABLE_DATE;

export const hasPaymentEvidence = (p: Purchase) =>
  [p.approvalDate, p.approvedBy, p.fulfilledDate, p.refundDate, p.refundedBy].some(hasText);

export function assessPurchase(
  p: Purchase,
  today: IsoDate,
  rewardIds: Set<string>,
  duplicateIds: Set<string> = new Set(),
): PurchaseAssessment {
  const none = { blocking: null, warning: null, debit: null, credit: null };
  const paid = p.status === 'Approved' || p.status === 'Fulfilled' || p.status === 'Refunded';
  const identity = !hasText(p.id)
    ? 'Missing purchase ID'
    : duplicateIds.has(p.id)
      ? 'Duplicate purchase ID'
      : !isIsoDate(p.requestDate)
        ? 'Missing request date'
        : !hasText(p.rewardId) || !rewardIds.has(p.rewardId)
          ? 'Unknown reward'
          : !hasText(p.requestedBy)
            ? 'Missing requester'
            : null;
  const quote =
    !hasText(p.quotedName) || !inRange(p.quotedPoints, LIMITS.rewardCost)
      ? 'Missing or invalid quoted price'
      : null;
  if (!paid) {
    if (p.status === UNREADABLE_STATUS) return { ...none, blocking: 'This record could not be read' };
    const evidence = hasPaymentEvidence(p);
    if (p.status === 'Requested' || p.status === 'Cancelled') {
      if (evidence) return { ...none, blocking: `${p.status} record has payment details` };
      const warning = identity ?? quote ?? (p.requestDate! > today ? 'Request date is in the future' : null);
      return { ...none, warning };
    }
    // An unknown status that carries payment evidence cannot be trusted.
    if (evidence) return { ...none, blocking: 'Unknown status on a record with payment details' };
    return { ...none, warning: 'Unknown status' };
  }
  const approval =
    !hasPerson(p.approvedBy) || !isIsoDate(p.approvalDate)
      ? 'Missing approver or approval date'
      : p.requestDate && p.approvalDate < p.requestDate
        ? 'Approval date is before the request date'
        : p.approvalDate > today
          ? 'Approval date is in the future'
          : null;
  const blocking = identity ?? quote ?? approval;
  if (blocking) return { ...none, blocking };
  const points = p.quotedPoints!;
  const debit = { date: p.approvalDate!, points };
  let warning: string | null = null;
  let credit: PurchaseAssessment['credit'] = null;
  const deliveryOk = isIsoDate(p.fulfilledDate) && p.fulfilledDate >= debit.date && p.fulfilledDate <= today;
  if (p.status === 'Fulfilled' && !deliveryOk) warning = 'Delivery date is missing or invalid';
  if (p.status === 'Refunded') {
    if (
      isIsoDate(p.refundDate) &&
      p.refundDate >= debit.date &&
      p.refundDate <= today &&
      hasText(p.reason) &&
      hasPerson(p.refundedBy)
    )
      credit = { date: p.refundDate, points };
    else warning = 'Refund details are incomplete, so no points were returned';
    if (!warning && p.fulfilledDate && !deliveryOk) warning = 'Delivery date is invalid';
  }
  return { blocking: null, warning, debit, credit };
}

export interface DaySummary {
  date: IsoDate;
  dayId: string;
  eligible: number;
  done: number;
  missed: number;
  recorded: boolean;
  perfect: boolean;
  perfectRate: number;
  habitPoints: number;
  perfectBonus: number;
  taskPoints: number;
  earned: number;
}

export interface PeriodSummary {
  days: number;
  done: number;
  missed: number;
  eligible: number;
  habitPoints: number;
  perfectBonus: number;
  taskPoints: number;
  earned: number;
  spent: number;
  debits: number;
  refunds: number;
  completion: number | null;
  untrackedDays: number;
  perfectDays: number;
}

export type CellState = 'done' | 'missed' | 'unmarked' | 'inactive' | 'future';

export class Ledger {
  readonly habits: Map<string, Habit>;
  readonly rewards: Map<string, Reward>;
  readonly marks = new Map<string, Checkin>();
  readonly entries = new Map<string, Checkin>();
  readonly invalidMarks: Checkin[] = [];
  readonly days = new Map<IsoDate, DaySummary>();
  readonly assessments = new Map<string, PurchaseAssessment>();
  readonly flows: { date: IsoDate; points: number; purchase: Purchase; kind: 'debit' | 'refund' }[] = [];
  private overrides = new Map<string, number>();
  private storedRates = new Map<IsoDate, number>();
  private validHabits: Habit[];
  readonly wallet: {
    available: number;
    earned: number;
    spent: number;
    debits: number;
    refunds: number;
    habitPoints: number;
    perfectBonus: number;
    taskPoints: number;
    daysMarked: number;
    blocked: Purchase[];
    usable: boolean;
  };

  readonly learnerId: string;
  readonly defaultLearnerId: string;

  constructor(
    readonly data: WorkspaceData,
    readonly today: IsoDate,
    scope?: LedgerScope,
  ) {
    const learners = data.learners ?? [];
    this.defaultLearnerId = defaultLearnerId(learners, data.settings.learnerName);
    this.learnerId = scope?.learnerId ?? (learners.length ? this.defaultLearnerId : '');
    const scoped = !!this.learnerId;
    const members = rosterIds(learners);
    const visible = scoped
      ? data.habits.filter((h) => habitVisibleToLearner(h, this.learnerId, members, data.checkins))
      : data.habits;
    this.habits = new Map(visible.map((h) => [h.id, h]));
    this.validHabits = visible.filter(isValidHabit);
    this.rewards = new Map(data.rewards.map((r) => [r.id, r]));
    for (const o of data.legacyOverrides) this.overrides.set(o.date + '|' + o.habitId, o.points);
    for (const d of data.days) this.storedRates.set(d.date, d.perfectRate);

    const owned = data.checkins.filter((c) => {
      if (!this.habits.has(c.habitId)) return false;
      if (!scoped) return true;
      const owner = checkinOwner(c, this.defaultLearnerId);
      return owner === this.learnerId || (c.learnerId === this.learnerId && !!c.learnerId);
    });
    const counts = new Map<string, number>();
    for (const c of owned) {
      if (c.status === null) continue;
      const k = c.date + '|' + c.habitId;
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    for (const c of owned) {
      const k = c.date + '|' + c.habitId;
      this.entries.set(k, c);
      if (c.status === null) continue;
      if (counts.get(k)! > 1 || !isValidMark(c, this.habits.get(c.habitId), today)) {
        this.invalidMarks.push(c);
        continue;
      }
      this.marks.set(k, c);
      const d = this.ensureDay(c.date);
      d.recorded = true;
      const habit = this.habits.get(c.habitId);
      const required =
        !!habit &&
        isEligible(habit, c.date) &&
        (!scoped || learnerOwnsOn(habit, c.date, this.learnerId, rosterIds(this.data.learners)));
      if (c.status === 'Done') {
        if (required) d.done++;
        d.habitPoints += c.capturedPoints!;
      } else if (required) d.missed++;
    }
    for (const t of data.bonusTasks)
      if (taskEarns(t, today) && taskForLearner(t, this.learnerId))
        this.ensureDay(t.date).taskPoints += t.points;
    for (const d of this.days.values()) this.finish(d);

    const ids = new Map<string, number>();
    for (const p of data.purchases) if (p.id) ids.set(p.id, (ids.get(p.id) ?? 0) + 1);
    const dupes = new Set([...ids].filter(([, n]) => n > 1).map(([id]) => id));
    const rewardIds = new Set(this.rewards.keys());
    const blocked: Purchase[] = [];
    for (const p of data.purchases) {
      const a = assessPurchase(p, today, rewardIds, dupes);
      this.assessments.set(p.key, a);
      if (a.blocking) blocked.push(p);
      if (a.debit) this.flows.push({ ...a.debit, purchase: p, kind: 'debit' });
      if (a.credit)
        this.flows.push({ date: a.credit.date, points: -a.credit.points, purchase: p, kind: 'refund' });
    }
    const all = this.period('0000-01-01', '9999-12-31', false);
    this.wallet = {
      available: all.earned - all.spent,
      earned: all.earned,
      spent: all.spent,
      debits: all.debits,
      refunds: all.refunds,
      habitPoints: all.habitPoints,
      perfectBonus: all.perfectBonus,
      taskPoints: all.taskPoints,
      daysMarked: all.days,
      blocked,
      usable: blocked.length === 0,
    };
  }

  private ensureDay(date: IsoDate) {
    let d = this.days.get(date);
    if (!d) {
      d = this.blankDay(date);
      this.days.set(date, d);
    }
    return d;
  }

  private blankDay(date: IsoDate): DaySummary {
    return {
      date,
      dayId: dayKey(date),
      eligible: this.eligibleCount(date),
      done: 0,
      missed: 0,
      recorded: false,
      perfect: false,
      perfectRate: this.storedRates.get(date) ?? perfectRateOn(this.data, date),
      habitPoints: 0,
      perfectBonus: 0,
      taskPoints: 0,
      earned: 0,
    };
  }

  private finish(d: DaySummary) {
    d.perfect = d.eligible > 0 && d.done === d.eligible;
    d.perfectBonus = d.perfect ? d.perfectRate : 0;
    d.earned = d.habitPoints + d.perfectBonus + d.taskPoints;
  }

  private eligibleCount(date: IsoDate) {
    let n = 0;
    const members = rosterIds(this.data.learners);
    for (const h of this.validHabits)
      if (isEligible(h, date) && (!this.learnerId || learnerOwnsOn(h, date, this.learnerId, members))) n++;
    return n;
  }

  day(date: IsoDate): DaySummary {
    return this.days.get(date) ?? this.blankDay(date);
  }

  eligibleHabits(date: IsoDate) {
    const members = rosterIds(this.data.learners);
    return this.validHabits
      .filter(
        (h) => showsOnDay(h, date) && (!this.learnerId || learnerOwnsOn(h, date, this.learnerId, members)),
      )
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id, 'en', { numeric: true }));
  }

  mark(date: IsoDate, habitId: string) {
    return this.marks.get(date + '|' + habitId);
  }

  entry(date: IsoDate, habitId: string) {
    return this.entries.get(date + '|' + habitId);
  }

  /** Points a new mark on this date would capture. */
  scheduledPoints(h: Habit, date: IsoDate) {
    const r = rateOn(h, date);
    if (r.origin === 'import') return this.overrides.get(date + '|' + h.id) ?? r.points;
    return r.points;
  }

  pointsFor(h: Habit, date: IsoDate) {
    const e = this.entry(date, h.id);
    if (e && inRange(e.capturedPoints, LIMITS.habitPoints)) return e.capturedPoints;
    return this.scheduledPoints(h, date);
  }

  cell(h: Habit, date: IsoDate): CellState {
    const m = this.mark(date, h.id);
    const members = rosterIds(this.data.learners);
    const owned = !this.learnerId || learnerOwnsOn(h, date, this.learnerId, members);
    if (!showsOnDay(h, date) || !owned) {
      if (!m) return 'inactive';
      return m.status === 'Done' ? 'done' : 'missed';
    }
    if (date > this.today) return 'future';
    if (!m) return 'unmarked';
    return m.status === 'Done' ? 'done' : 'missed';
  }

  period(from: IsoDate, to: IsoDate, countUntracked = true): PeriodSummary {
    const s: PeriodSummary = {
      days: 0,
      done: 0,
      missed: 0,
      eligible: 0,
      habitPoints: 0,
      perfectBonus: 0,
      taskPoints: 0,
      earned: 0,
      spent: 0,
      debits: 0,
      refunds: 0,
      completion: null,
      untrackedDays: 0,
      perfectDays: 0,
    };
    for (const d of this.days.values()) {
      if (d.date < from || d.date > to) continue;
      if (d.recorded) {
        s.days++;
        s.done += d.done;
        s.missed += d.missed;
        s.eligible += d.eligible;
      }
      if (d.perfect) s.perfectDays++;
      s.habitPoints += d.habitPoints;
      s.perfectBonus += d.perfectBonus;
      s.taskPoints += d.taskPoints;
      s.earned += d.earned;
    }
    for (const f of this.flows) {
      if (f.date < from || f.date > to) continue;
      s.spent += f.points;
      if (f.kind === 'debit') s.debits += f.points;
      else s.refunds -= f.points;
    }
    s.completion = s.eligible > 0 ? s.done / s.eligible : null;
    if (countUntracked) {
      let m = monthOf(from);
      while (m <= monthOf(to)) {
        for (const date of monthDays(m)) {
          if (date < from || date > to || date > this.today) continue;
          if (!this.days.get(date)?.recorded && this.eligibleCount(date) > 0) s.untrackedDays++;
        }
        const [y, mm] = m.split('-').map(Number);
        m = mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, '0')}`;
      }
    }
    return s;
  }

  month(month: string) {
    const days = monthDays(month);
    return this.period(days[0], days[days.length - 1]);
  }

  year(y: number) {
    const months = yearMonths(y).map((month) => ({ month, ...this.month(month) }));
    return { months, total: this.period(`${y}-01-01`, `${y}-12-31`) };
  }

  habitTotals(h: Habit, dates: IsoDate[]) {
    let done = 0,
      missed = 0,
      eligible = 0,
      points = 0;
    for (const date of dates) {
      const c = this.cell(h, date);
      if (c === 'inactive' || c === 'future') continue;
      eligible++;
      if (c === 'done') {
        done++;
        points += this.mark(date, h.id)!.capturedPoints!;
      } else if (c === 'missed') missed++;
    }
    return { done, missed, eligible, points };
  }

  taskTotals() {
    let approved = 0,
      pending = 0;
    for (const t of this.data.bonusTasks) {
      if (!taskForLearner(t, this.learnerId)) continue;
      if (taskEarns(t, this.today)) approved += t.points;
      else if (t.status === 'Done') pending += t.points;
    }
    return { approved, pending };
  }

  habitStats(h: Habit, dates: IsoDate[]) {
    const rows = dates
      .filter((date) => date <= this.today || this.cell(h, date) === 'future')
      .map((date) => ({ date, state: this.cell(h, date) }));
    const unique = [...new Map(rows.map((r) => [r.date, r])).values()].sort((a, b) =>
      a.date.localeCompare(b.date),
    );
    return unique;
  }
}

export function funding(cost: number, available: number) {
  const needed = Math.max(cost - available, 0);
  const ratio = Math.min(1, Math.max(0, available / cost));
  return { needed, ratio, affordable: available >= cost };
}

export function goalReward(data: WorkspaceData): Reward | undefined {
  return data.rewards.find((r) => r.id === data.settings.selectedRewardId);
}

export const percent = (ratio: number) => `${Math.round(ratio * 100)}%`;
export const fmt = (n: number) => n.toLocaleString('en-US');
export const signed = (n: number) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `−${fmt(-n)}` : '0');

export function describeChange(
  before: DaySummary,
  after: DaySummary,
  habitName: string,
  status: string | null,
) {
  const delta = after.earned - before.earned;
  const what =
    status === 'Done'
      ? `${habitName} marked Done`
      : status === 'Missed'
        ? `${habitName} marked Missed`
        : `${habitName} cleared`;
  let text = `${what}. ${delta === 0 ? 'No change in points' : `${signed(delta)} points`}`;
  if (!before.perfect && after.perfect)
    text += `, including the ${fmt(after.perfectBonus)}-point perfect-day bonus`;
  if (before.perfect && !after.perfect)
    text += `, including the ${fmt(before.perfectBonus)}-point perfect-day bonus removed`;
  return text + '.';
}

export interface LogEntry {
  kind: 'habit' | 'perfect' | 'task' | 'debit' | 'refund';
  label: string;
  points: number;
  detail?: string;
  habitId?: string;
  purchaseKey?: string;
  status?: string;
}

export interface LogDay {
  date: IsoDate;
  entries: LogEntry[];
  earned: number;
  spent: number;
  net: number;
  balance: number;
  day: DaySummary;
}

/** Chronological activity per day with a running balance. */
export function dailyLog(l: Ledger): LogDay[] {
  const byDate = new Map<IsoDate, LogEntry[]>();
  const push = (d: IsoDate, e: LogEntry) => {
    const list = byDate.get(d) ?? [];
    list.push(e);
    byDate.set(d, list);
  };
  const marks = [...l.marks.values()].sort(
    (a, b) =>
      a.date.localeCompare(b.date) || l.habits.get(a.habitId)!.sortOrder - l.habits.get(b.habitId)!.sortOrder,
  );
  for (const c of marks)
    push(c.date, {
      kind: 'habit',
      label: l.habits.get(c.habitId)!.name,
      points: c.status === 'Done' ? c.capturedPoints! : 0,
      detail: c.notes ?? undefined,
      habitId: c.habitId,
      status: c.status!,
    });
  for (const d of l.days.values())
    if (d.perfect) push(d.date, { kind: 'perfect', label: 'Perfect-day bonus', points: d.perfectBonus });
  for (const t of l.data.bonusTasks)
    if (taskEarns(t, l.today) && taskForLearner(t, l.learnerId))
      push(t.date, {
        kind: 'task',
        label: t.name,
        points: t.points,
        detail: `Bonus task approved by ${t.approvedBy}`,
      });
  for (const f of l.flows)
    push(f.date, {
      kind: f.kind,
      label: f.purchase.quotedName!,
      purchaseKey: f.purchase.key,
      points: -f.points,
      detail:
        f.kind === 'debit' ? `Reward approved by ${f.purchase.approvedBy}` : `Refund: ${f.purchase.reason}`,
    });
  let balance = 0;
  return [...byDate.keys()].sort().map((date) => {
    const entries = byDate.get(date)!;
    const day = l.day(date);
    const spent = entries
      .filter((e) => e.kind === 'debit' || e.kind === 'refund')
      .reduce((s, e) => s - e.points, 0);
    const net = day.earned - spent;
    balance += net;
    return { date, entries, earned: day.earned, spent, net, balance, day };
  });
}
