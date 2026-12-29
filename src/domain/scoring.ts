import { addDays, addMonths, dayKey, isIsoDate, monthDays, monthOf, yearMonths, type IsoDate } from './dates';
import {
  inRange,
  LIMITS,
  type BonusTask,
  type Checkin,
  type Habit,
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

export function isEligible(h: Habit, date: IsoDate) {
  return isValidHabit(h) && h.startDate! <= date && (h.endDate === null || date <= h.endDate);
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
  if (!h || !isIsoDate(c.date) || c.date > today || !isEligible(h, c.date)) return false;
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
  /** Points kept aside until every core task for the day is done. */
  heldPoints: number;
}

export interface PeriodSummary {
  days: number;
  done: number;
  missed: number;
  eligible: number;
  habitPoints: number;
  perfectBonus: number;
  taskPoints: number;
  adjustments: number;
  earned: number;
  spent: number;
  debits: number;
  refunds: number;
  completion: number | null;
  untrackedDays: number;
  perfectDays: number;
  heldPoints: number;
}

export type CellState = 'done' | 'missed' | 'unmarked' | 'inactive' | 'future';

/** One bucket on a Progress chart. Empty and pre-tracking days stay blank. */
export type TrendKind = 'before' | 'future' | 'empty' | 'recorded';

export interface TrendPoint {
  key: string;
  date: IsoDate;
  kind: TrendKind;
  /** Day or month points, including reviewer adjustments. */
  points: number;
  adjustments: number;
  done: number;
  eligible: number;
  /** Null when the bucket has no recorded habit marks. */
  completion: number | null;
}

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
    heldPoints: number;
    blocked: Purchase[];
    usable: boolean;
  };

  constructor(
    readonly data: WorkspaceData,
    readonly today: IsoDate,
  ) {
    data.goals ??= [];
    data.projects ??= [];
    data.projectEvents ??= [];
    data.coreTasks ??= [];
    data.coreMarks ??= [];
    data.adjustments ??= [];
    this.habits = new Map(data.habits.map((h) => [h.id, h]));
    this.validHabits = data.habits.filter(isValidHabit);
    this.rewards = new Map(data.rewards.map((r) => [r.id, r]));
    for (const o of data.legacyOverrides) this.overrides.set(o.date + '|' + o.habitId, o.points);
    for (const d of data.days) this.storedRates.set(d.date, d.perfectRate);

    const counts = new Map<string, number>();
    for (const c of data.checkins) {
      if (c.status === null) continue;
      const k = c.date + '|' + c.habitId;
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    for (const c of data.checkins) {
      const k = c.date + '|' + c.habitId;
      this.entries.set(k, c);
      if (c.status === null) continue;
      if (counts.get(k)! > 1 || !isValidMark(c, this.habits.get(c.habitId), today)) {
        this.invalidMarks.push(c);
        continue;
      }
      this.marks.set(k, c);
      if (!this.openOn(c.date)) continue;
      const d = this.ensureDay(c.date);
      d.recorded = true;
      if (c.status === 'Done') {
        d.done++;
        d.habitPoints += c.capturedPoints!;
      } else d.missed++;
    }
    for (const t of data.bonusTasks) if (taskEarns(t, today)) this.ensureDay(t.date).taskPoints += t.points;
    for (const p of data.projects ?? []) {
      if (
        p.status === 'Done' &&
        p.approvedBy &&
        p.approvedDate &&
        isIsoDate(p.approvedDate) &&
        p.approvedDate <= today &&
        inRange(p.points, LIMITS.projectPoints)
      )
        this.ensureDay(p.approvedDate).taskPoints += p.points;
    }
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
      heldPoints: all.heldPoints,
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
      heldPoints: 0,
    };
  }

  coreOpen(date: IsoDate) {
    const due = (this.data.coreTasks ?? []).filter(
      (t) => t.startDate <= date && (t.endDate === null || date <= t.endDate),
    );
    if (!due.length || date > this.today) return [];
    const done = new Set(
      (this.data.coreMarks ?? []).filter((m) => m.date === date && m.status === 'Done').map((m) => m.coreId),
    );
    return due.filter((t) => !done.has(t.id));
  }

  private finish(d: DaySummary) {
    d.perfect = d.eligible > 0 && d.done === d.eligible;
    d.perfectBonus = d.perfect ? d.perfectRate : 0;
    d.earned = d.habitPoints + d.perfectBonus + d.taskPoints;
    d.heldPoints = 0;
    if (d.earned > 0 && this.coreOpen(d.date).length) {
      d.heldPoints = d.earned;
      d.earned = 0;
    }
  }

  countsOn(date: IsoDate) {
    if (this.data.settings.profile !== 'personal') return true;
    const start = this.data.settings.openingDate;
    return !start || date >= start;
  }

  private openOn(date: IsoDate) {
    return this.countsOn(date);
  }

  private eligibleCount(date: IsoDate) {
    if (!this.openOn(date)) return 0;
    let n = 0;
    for (const h of this.validHabits)
      if (h.startDate! <= date && (h.endDate === null || date <= h.endDate)) n++;
    return n;
  }

  day(date: IsoDate): DaySummary {
    return this.days.get(date) ?? this.blankDay(date);
  }

  eligibleHabits(date: IsoDate) {
    if (!this.openOn(date)) return [];
    return this.validHabits
      .filter((h) => isEligible(h, date))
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
    if (!this.openOn(date) || !isEligible(h, date)) return 'inactive';
    if (date > this.today) return 'future';
    const m = this.mark(date, h.id);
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
      adjustments: 0,
      earned: 0,
      spent: 0,
      debits: 0,
      refunds: 0,
      completion: null,
      untrackedDays: 0,
      perfectDays: 0,
      heldPoints: 0,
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
      s.heldPoints += d.heldPoints;
    }
    for (const a of this.data.adjustments ?? []) {
      if (a.date < from || a.date > to || a.date > this.today) continue;
      s.adjustments += a.points;
      s.earned += a.points;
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

  /**
   * Daily points and completion for Progress charts.
   * Days before tracking stay empty. Unmarked days are not treated as misses.
   */
  trend(from: IsoDate, to: IsoDate): TrendPoint[] {
    const adjustments = new Map<IsoDate, number>();
    for (const a of this.data.adjustments ?? []) {
      if (a.date < from || a.date > to || a.date > this.today) continue;
      adjustments.set(a.date, (adjustments.get(a.date) ?? 0) + a.points);
    }
    const out: TrendPoint[] = [];
    for (let date = from; date <= to; date = addDays(date, 1)) {
      const adj = adjustments.get(date) ?? 0;
      if (!this.openOn(date)) {
        out.push({
          key: date,
          date,
          kind: 'before',
          points: adj,
          adjustments: adj,
          done: 0,
          eligible: 0,
          completion: null,
        });
        continue;
      }
      if (date > this.today) {
        out.push({
          key: date,
          date,
          kind: 'future',
          points: 0,
          adjustments: 0,
          done: 0,
          eligible: this.eligibleCount(date),
          completion: null,
        });
        continue;
      }
      const day = this.day(date);
      const points = day.earned + adj;
      const recorded = day.recorded;
      out.push({
        key: date,
        date,
        kind: recorded || points !== 0 ? 'recorded' : 'empty',
        points,
        adjustments: adj,
        done: day.done,
        eligible: day.eligible,
        completion: recorded && day.eligible > 0 ? day.done / day.eligible : null,
      });
    }
    return out;
  }

  /** Monthly points and completion for the year Progress charts. */
  monthTrend(year: number): TrendPoint[] {
    return yearMonths(year).map((month) => {
      const days = monthDays(month);
      const summary = this.month(month);
      const start = days[0];
      const before = days.every((d) => !this.openOn(d));
      const future = start > this.today;
      const recorded = summary.days > 0 || summary.earned !== 0;
      return {
        key: month,
        date: start,
        kind: before ? 'before' : future ? 'future' : recorded ? 'recorded' : 'empty',
        points: summary.earned,
        adjustments: summary.adjustments,
        done: summary.done,
        eligible: summary.eligible,
        completion: summary.completion,
      };
    });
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

  /**
   * Per-habit marks and completion for Progress history.
   * Days before tracking stay inactive. Unmarked days stay empty and are not misses.
   */
  habitHistory(h: Habit, from: IsoDate, to: IsoDate) {
    const days: { date: IsoDate; state: CellState }[] = [];
    let done = 0,
      missed = 0,
      unmarked = 0,
      points = 0;
    for (let date = from; date <= to; date = addDays(date, 1)) {
      const state = this.cell(h, date);
      days.push({ date, state });
      if (state === 'done') {
        done++;
        points += this.mark(date, h.id)!.capturedPoints!;
      } else if (state === 'missed') missed++;
      else if (state === 'unmarked') unmarked++;
    }
    const marked = done + missed;
    return {
      days,
      done,
      missed,
      unmarked,
      marked,
      points,
      completion: marked > 0 ? done / marked : null,
      streak: this.habitStreak(h),
    };
  }

  /** Monthly completion chips for a habit’s year history. */
  habitMonthHistory(h: Habit, year: number) {
    return yearMonths(year).map((month) => {
      const days = monthDays(month);
      const history = this.habitHistory(h, days[0], days[days.length - 1]);
      return {
        month,
        done: history.done,
        marked: history.marked,
        completion: history.completion,
      };
    });
  }

  /** Consecutive practiced days. An unfinished today does not break the streak. */
  streaks() {
    return this.walkStreak(
      (date) => this.eligibleCount(date) > 0,
      (date) => this.day(date).done > 0,
    );
  }

  habitStreak(h: Habit) {
    return this.walkStreak(
      (date) => isEligible(h, date) && this.countsOn(date),
      (date) => this.cell(h, date) === 'done',
    );
  }

  /** Perfect, partial, and unmarked days in a period, through today. */
  dayMix(from: IsoDate, to: IsoDate) {
    let perfect = 0,
      partial = 0,
      none = 0;
    let m = monthOf(from);
    const endMonth = monthOf(to);
    while (m <= endMonth) {
      for (const date of monthDays(m)) {
        if (date < from || date > to || date > this.today) continue;
        if (!this.openOn(date) || this.eligibleCount(date) === 0) continue;
        const d = this.day(date);
        if (d.perfect) perfect++;
        else if (d.done > 0) partial++;
        else none++;
      }
      m = addMonths(m, 1);
    }
    return { perfect, partial, none };
  }

  practicedInLast(days: number, asOf = this.today) {
    let n = 0;
    for (let i = 0; i < days; i++) {
      const date = addDays(asOf, -i);
      if (this.openOn(date) && this.day(date).done > 0) n++;
    }
    return n;
  }

  /** Monday-through-Sunday totals for the week that starts on `start`. */
  week(start: IsoDate) {
    return this.period(start, addDays(start, 6));
  }

  /**
   * Habit completion on marked days only. Unmarked days stay out of the rate,
   * because an unmarked day is not a miss.
   */
  habitPeriod(h: Habit, dates: IsoDate[]) {
    const t = this.habitTotals(h, dates);
    const marked = t.done + t.missed;
    return {
      ...t,
      unmarked: Math.max(0, t.eligible - marked),
      completion: marked > 0 ? t.done / marked : null,
      streak: this.habitStreak(h),
    };
  }

  /** Core-task marks due in a period, through today. Future days are left out. */
  corePeriod(from: IsoDate, to: IsoDate) {
    let due = 0,
      done = 0;
    const end = to < this.today ? to : this.today;
    for (let date = from; date <= end; date = addDays(date, 1)) {
      if (!this.openOn(date) || date > this.today) continue;
      const tasks = (this.data.coreTasks ?? []).filter(
        (t) => t.startDate <= date && (t.endDate === null || date <= t.endDate),
      );
      if (!tasks.length) continue;
      due += tasks.length;
      const marked = new Set(
        (this.data.coreMarks ?? [])
          .filter((m) => m.date === date && m.status === 'Done')
          .map((m) => m.coreId),
      );
      done += tasks.filter((t) => marked.has(t.id)).length;
    }
    return { due, done, open: due - done };
  }

  bestDay(from: IsoDate, to: IsoDate) {
    let best: { date: IsoDate; earned: number } | null = null;
    for (const d of this.days.values()) {
      if (d.date < from || d.date > to || d.date > this.today) continue;
      if (!this.openOn(d.date)) continue;
      if (!best || d.earned > best.earned) best = { date: d.date, earned: d.earned };
    }
    return best && best.earned > 0 ? best : null;
  }

  planCounts(asOf = this.today) {
    const goals = this.data.goals ?? [];
    const projects = this.data.projects ?? [];
    const cores = this.data.coreTasks ?? [];
    return {
      goalsOpen: goals.filter((g) => g.status === 'Open').length,
      goalsDone: goals.filter((g) => g.status === 'Done').length,
      projectsOpen: projects.filter((p) => p.status === 'Open').length,
      projectsWaiting: projects.filter((p) => p.status === 'Waiting').length,
      projectsDone: projects.filter((p) => p.status === 'Done').length,
      coreActive: cores.filter((t) => t.startDate <= asOf && (t.endDate === null || asOf <= t.endDate))
        .length,
    };
  }

  rewardCounts() {
    const live = [...this.rewards.values()].filter((r) => r.availability === 'Available');
    const purchases = this.data.purchases;
    const usable = this.wallet.usable;
    return {
      ready: usable ? live.filter((r) => r.cost <= this.wallet.available).length : 0,
      saving: usable ? live.filter((r) => r.cost > this.wallet.available).length : live.length,
      waiting: purchases.filter((p) => p.status === 'Requested').length,
      approved: purchases.filter((p) => p.status === 'Approved').length,
      delivered: purchases.filter((p) => p.status === 'Fulfilled').length,
    };
  }

  reviewCounts() {
    return {
      requests: this.data.purchases.filter((p) => p.status === 'Requested').length,
      bonusWaiting: this.data.bonusTasks.filter((t) => t.status === 'Done').length,
      projectsWaiting: (this.data.projects ?? []).filter((p) => p.status === 'Waiting').length,
      repairs: this.wallet.blocked.length,
    };
  }

  private walkStreak(active: (date: IsoDate) => boolean, hit: (date: IsoDate) => boolean) {
    const from = this.firstTrackedDate();
    if (!from || from > this.today) return { current: 0, best: 0 };
    let run = 0,
      best = 0;
    for (let date = from; date <= this.today; date = addDays(date, 1)) {
      if (!this.openOn(date) || !active(date)) continue;
      if (hit(date)) {
        run++;
        if (run > best) best = run;
      } else if (date < this.today) run = 0;
    }
    return { current: run, best };
  }

  private firstTrackedDate(): IsoDate | null {
    let min: IsoDate | null = null;
    for (const h of this.validHabits) {
      if (!h.startDate) continue;
      if (!min || h.startDate < min) min = h.startDate;
    }
    const opening = this.data.settings.openingDate;
    if (this.data.settings.profile === 'personal' && opening && (!min || opening > min)) min = opening;
    return min;
  }

  taskTotals() {
    let approved = 0,
      pending = 0;
    for (const t of this.data.bonusTasks) {
      if (taskEarns(t, this.today)) approved += t.points;
      else if (t.status === 'Done') pending += t.points;
    }
    return { approved, pending };
  }
}

export function funding(cost: number, available: number) {
  const needed = Math.max(cost - available, 0);
  const ratio = Math.min(1, Math.max(0, available / cost));
  return { needed, ratio, affordable: available >= cost };
}

/** Neutral comparison used on Progress and Today. Empty periods stay quiet. */
export function pointsCompare(current: PeriodSummary, previous: PeriodSummary, previousLabel: string) {
  if (previous.days === 0 || current.days === 0) return undefined;
  const diff = current.earned - previous.earned;
  if (diff === 0) return `The same number of points as ${previousLabel}.`;
  return `${fmt(Math.abs(diff))} ${diff > 0 ? 'more' : 'fewer'} points than ${previousLabel}.`;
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
  kind: 'habit' | 'perfect' | 'task' | 'debit' | 'refund' | 'adjust';
  label: string;
  points: number;
  detail?: string;
  /** Why the points moved. */
  why?: string;
  /** Who marked, approved, or adjusted. */
  actor?: string;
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
  for (const c of marks) {
    if (!l.countsOn(c.date)) continue;
    const habitWhy = c.notes?.trim() || (c.status === 'Done' ? 'Marked done' : 'Marked missed');
    push(c.date, {
      kind: 'habit',
      label: l.habits.get(c.habitId)!.name,
      points: c.status === 'Done' ? c.capturedPoints! : 0,
      detail: c.notes ?? undefined,
      why: habitWhy,
      actor: l.data.settings.learnerName || undefined,
      habitId: c.habitId,
      status: c.status!,
    });
  }
  for (const d of l.days.values())
    if (d.perfect)
      push(d.date, {
        kind: 'perfect',
        label: 'Perfect-day bonus',
        points: d.perfectBonus,
        why: 'Every habit for the day was done',
      });
  for (const t of l.data.bonusTasks)
    if (taskEarns(t, l.today))
      push(t.date, {
        kind: 'task',
        label: t.name,
        points: t.points,
        detail: `Bonus task approved by ${t.approvedBy}`,
        why: t.notes?.trim() || 'Bonus task approved',
        actor: t.approvedBy ?? undefined,
      });
  for (const f of l.flows)
    push(f.date, {
      kind: f.kind,
      label: f.purchase.quotedName!,
      purchaseKey: f.purchase.key,
      points: -f.points,
      detail:
        f.kind === 'debit' ? `Reward approved by ${f.purchase.approvedBy}` : `Refund: ${f.purchase.reason}`,
      why:
        f.kind === 'debit'
          ? f.purchase.requestedBy
            ? `Requested by ${f.purchase.requestedBy}`
            : 'Reward approved'
          : (f.purchase.reason ?? 'Reward refunded'),
      actor: (f.kind === 'debit' ? f.purchase.approvedBy : f.purchase.refundedBy) ?? undefined,
    });
  for (const a of l.data.adjustments ?? []) {
    if (a.date > l.today) continue;
    push(a.date, {
      kind: 'adjust',
      label: a.points > 0 ? 'Points added' : 'Points removed',
      points: a.points,
      detail: `${a.reason} · ${a.actor}`,
      why: a.reason,
      actor: a.actor,
    });
  }
  let balance = 0;
  return [...byDate.keys()].sort().map((date) => {
    const entries = byDate.get(date)!;
    const day = l.day(date);
    const spent = entries
      .filter((e) => e.kind === 'debit' || e.kind === 'refund')
      .reduce((s, e) => s - e.points, 0);
    const adjusted = entries.filter((e) => e.kind === 'adjust').reduce((s, e) => s + e.points, 0);
    const earned = day.earned + adjusted;
    const net = earned - spent;
    balance += net;
    return { date, entries, earned, spent, net, balance, day };
  });
}
