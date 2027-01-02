import { dayKey, isIsoDate, monthDays, monthOf, weekday, yearMonths, type IsoDate } from './dates';
import { checkinVerified } from './credit';
import {
  inRange,
  LIMITS,
  type BonusTask,
  type Checkin,
  type CreditGift,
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
  return h.repeatMode === 'weekdays' || h.repeatMode === 'occasional' ? h.repeatMode : 'daily';
}

/** Required on this date. Occasional habits are never required. */
export function isEligible(h: Habit, date: IsoDate) {
  if (!inHabitWindow(h, date)) return false;
  const mode = habitRepeatMode(h);
  if (mode === 'occasional') return false;
  if (mode === 'weekdays') return (h.weekdays ?? []).includes(weekday(date));
  return true;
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

export function scheduleLabel(h: Pick<Habit, 'repeatMode' | 'weekdays'>) {
  const mode = habitRepeatMode(h);
  if (mode === 'occasional') return 'Occasional';
  if (mode === 'weekdays') {
    const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const days = [...new Set(h.weekdays ?? [])].filter((d) => d >= 0 && d <= 6).sort((a, b) => a - b);
    return days.length ? days.map((d) => names[d]).join(', ') : 'Certain days';
  }
  return 'Daily';
}

/** Unassigned items stay shared with every current learner. */
export function habitIsShared(h: Pick<Habit, 'assignedTo'>) {
  return !h.assignedTo?.length;
}

export function habitForLearner(h: Pick<Habit, 'assignedTo'>, learnerId: string) {
  if (habitIsShared(h) || !learnerId) return true;
  return h.assignedTo.includes(learnerId);
}

export function taskForLearner(t: Pick<BonusTask, 'assignedTo'>, learnerId: string) {
  if (!t.assignedTo?.length || !learnerId) return true;
  return t.assignedTo.includes(learnerId);
}

export function defaultLearnerId(learners: LearnerRef[] | undefined, learnerName: string) {
  if (!learners?.length) return '';
  return learners.find((l) => l.name === learnerName)?.id ?? learners[0]!.id;
}

export function checkinOwner(c: Pick<Checkin, 'learnerId'>, defaultId: string) {
  return c.learnerId || defaultId;
}

export function assignmentLabel(h: Pick<Habit, 'assignedTo'>, learners: LearnerRef[] | undefined) {
  if (habitIsShared(h)) return 'Shared';
  const names = (learners ?? []).filter((l) => h.assignedTo.includes(l.id)).map((l) => l.name);
  return names.length ? names.join(', ') : 'Unique';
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
  if (!h || !isIsoDate(c.date) || c.date > today || !canCheckIn(h, c.date)) return false;
  if (c.status === 'Done') return c.capturedPoints == null || inRange(c.capturedPoints, LIMITS.habitPoints);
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
  giftPoints: number;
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
  giftPoints: number;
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
  readonly gifts: CreditGift[] = [];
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
    giftPoints: number;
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
    const visible = scoped ? data.habits.filter((h) => habitForLearner(h, this.learnerId)) : data.habits;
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
      const required = !!habit && isEligible(habit, c.date);
      if (c.status === 'Done') {
        if (checkinVerified(c) && c.capturedPoints != null) {
          if (required) d.done++;
          d.habitPoints += c.capturedPoints;
        }
      } else if (required && checkinVerified(c)) d.missed++;
    }
    for (const t of data.bonusTasks) {
      if (scoped && !taskForLearner(t, this.learnerId)) continue;
      if (taskEarns(t, today)) this.ensureDay(t.date).taskPoints += t.points;
    }
    for (const g of data.creditGifts ?? []) {
      if (scoped) {
        const owner = g.learnerId || this.defaultLearnerId;
        if (owner !== this.learnerId && g.learnerId !== this.learnerId) continue;
      }
      if (!isIsoDate(g.date) || g.date > today || !inRange(g.points, LIMITS.giftPoints)) continue;
      this.gifts.push(g);
      this.ensureDay(g.date).giftPoints += g.points;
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
      giftPoints: all.giftPoints,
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
      giftPoints: 0,
      earned: 0,
    };
  }

  private finish(d: DaySummary) {
    d.perfect = d.eligible > 0 && d.done === d.eligible;
    d.perfectBonus = d.perfect ? d.perfectRate : 0;
    d.earned = d.habitPoints + d.perfectBonus + d.taskPoints + d.giftPoints;
  }

  private eligibleCount(date: IsoDate) {
    let n = 0;
    for (const h of this.validHabits) if (isEligible(h, date)) n++;
    return n;
  }

  day(date: IsoDate): DaySummary {
    return this.days.get(date) ?? this.blankDay(date);
  }

  eligibleHabits(date: IsoDate) {
    return this.validHabits
      .filter((h) => showsOnDay(h, date))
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
    if (!showsOnDay(h, date)) {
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
      giftPoints: 0,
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
      s.giftPoints += d.giftPoints;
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
        const m = this.mark(date, h.id)!;
        if (checkinVerified(m) && m.capturedPoints != null) points += m.capturedPoints;
      } else if (c === 'missed') missed++;
    }
    return { done, missed, eligible, points };
  }

  taskTotals() {
    let approved = 0,
      pending = 0;
    for (const t of this.data.bonusTasks) {
      if (this.learnerId && !taskForLearner(t, this.learnerId)) continue;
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
  kind: 'habit' | 'perfect' | 'task' | 'gift' | 'debit' | 'refund';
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
      points: c.status === 'Done' && checkinVerified(c) ? (c.capturedPoints ?? 0) : 0,
      detail: !checkinVerified(c) ? 'Unverified check' : (c.notes ?? undefined),
      habitId: c.habitId,
      status: c.status!,
    });
  for (const d of l.days.values())
    if (d.perfect) push(d.date, { kind: 'perfect', label: 'Perfect-day bonus', points: d.perfectBonus });
  for (const t of l.data.bonusTasks)
    if (taskEarns(t, l.today))
      push(t.date, {
        kind: 'task',
        label: t.name,
        points: t.points,
        detail: `Task approved by ${t.approvedBy}`,
      });
  for (const g of l.gifts)
    push(g.date, {
      kind: 'gift',
      label: g.reason || 'Credit gift',
      points: g.points,
      detail: `Gift from ${g.givenBy}`,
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
