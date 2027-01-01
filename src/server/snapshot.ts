import { dayKey, isIsoDate, type IsoDate } from '../domain/dates';
import {
  AVAILABILITIES,
  DomainError,
  HABIT_TYPES,
  inRange,
  isProfile,
  LIMITS,
  TASK_STATUSES,
  type BonusTask,
  type Checkin,
  type Habit,
  type LegacySlot,
  type PerfectRate,
  type Profile,
  type Purchase,
  type Reward,
} from '../domain/types';

import type { RawSnapshot, Rejected } from '../shared/import-types';
import { UNREADABLE_DATE, UNREADABLE_STATUS } from '../domain/scoring';
export type { RawSnapshot, Rejected };

export interface NormalizedImport {
  profile: Profile;
  sourceName: string;
  sourceHash: string;
  selectedRewardId: string | null;
  perfectRates: PerfectRate[];
  habits: Habit[];
  rewards: Reward[];
  checkins: Checkin[];
  bonusTasks: BonusTask[];
  purchases: Purchase[];
  legacy: LegacySlot[];
  rejected: Rejected[];
}

const MAX_TEXT = 5000;
const MAX_ROWS = 200000;

export const text = (v: unknown): string | null => {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return String(v);
  if (typeof v !== 'string') return null;
  return v.replaceAll('\u0000', '') || null;
};

/** Numeric IDs feed integer counters, so very large numbers are refused. */
export const validId = (v: unknown): v is string =>
  typeof v === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(v) && !/^[A-Z]\d{9,}$/.test(v);

function tooLong(r: any) {
  return Object.values(r).some((v) => typeof v === 'string' && v.length > MAX_TEXT);
}

export function parseLegacyCsv(csv: string): LegacySlot[] {
  const lines = csv
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter(Boolean);
  if (lines[0]?.trim() !== 'entryId,date,habitId,capturedPoints')
    throw new DomainError('The starter schedule has unexpected columns.');
  return lines.slice(1).map((line) => {
    const [entryId, date, habitId, pts] = line.split(',');
    const points = pts ? Number(pts) : null;
    if (
      !validId(entryId) ||
      (date && !isIsoDate(date)) ||
      (points !== null && !inRange(points, LIMITS.habitPoints))
    )
      throw new DomainError(`Invalid starter schedule row ${entryId}.`);
    return { entryId, date: date || null, habitId: habitId || null, capturedPoints: points, notes: null };
  });
}

export function normalizeSnapshot(
  raw: any,
  opts: {
    today: IsoDate;
    sourceName: string;
    sourceHash: string;
    legacy?: LegacySlot[];
    rejected?: Rejected[];
  },
): NormalizedImport {
  if (!raw || typeof raw !== 'object') throw new DomainError('This file is not a snapshot.');
  if (raw.schemaVersion !== 1)
    throw new DomainError(`Unsupported snapshot version ${String(raw.schemaVersion)}.`);
  if (!isProfile(raw.profile)) throw new DomainError('The snapshot does not name a supported workspace.');
  for (const k of ['habits', 'rewards', 'checkins', 'bonusTasks', 'purchases']) {
    if (!Array.isArray(raw[k])) throw new DomainError(`The snapshot is missing ${k}.`);
    if (raw[k].length > MAX_ROWS) throw new DomainError(`Too many ${k} records.`);
  }
  const rejected: Rejected[] = [...(opts.rejected ?? [])];
  const reject = (kind: string, ref: unknown, reason: string, record: unknown) =>
    rejected.push({ kind, ref: String(ref ?? '?').slice(0, 80), reason, record });

  function unique<T extends { id: string }>(
    kind: string,
    list: any[],
    fn: (r: any, i: number) => T | string,
  ) {
    const counts = new Map<string, number>();
    for (const r of list) if (r && validId(r.id)) counts.set(r.id, (counts.get(r.id) ?? 0) + 1);
    const out: T[] = [];
    list.forEach((r, i) => {
      if (!r || typeof r !== 'object') return reject(kind, i, 'Not a record', r);
      if (!validId(r.id)) return reject(kind, r.id, 'Missing or invalid ID', r);
      if (counts.get(r.id)! > 1) return reject(kind, r.id, 'Duplicate ID', r);
      if (tooLong(r)) return reject(kind, r.id, 'Text is too long', { id: r.id });
      const v = fn(r, i);
      if (typeof v === 'string') reject(kind, r.id, v, r);
      else out.push(v);
    });
    return out;
  }

  const habits = unique<Habit>('habit', raw.habits, (r, i) => {
    const name = text(r.name);
    if (!name?.trim()) return 'Missing name';
    const type = r.type ?? 'Habit';
    if (!HABIT_TYPES.includes(type)) return 'Unknown habit type';
    const startDate = isIsoDate(r.startDate) ? r.startDate : null;
    const endDate = isIsoDate(r.endDate) ? r.endDate : null;
    if (r.endDate != null && r.endDate !== '' && !endDate) return 'Invalid end date';
    if (startDate && endDate && endDate < startDate) return 'End date is before start date';
    const pointsOk = inRange(r.points, LIMITS.habitPoints);
    const draft = !startDate || !pointsOk;
    if (draft) reject('habit-draft', r.id, 'Incomplete habit kept as a draft and excluded from scoring', r);
    return {
      id: r.id,
      name,
      category: text(r.category) ?? '',
      type,
      definition: text(r.definition) ?? '',
      startDate,
      endDate,
      notes: text(r.notes),
      draft,
      sortOrder: /^G\d+$/.test(r.id) ? Number(r.id.slice(1)) : 100000 + i,
      rates: pointsOk
        ? [{ effectiveDate: startDate ?? '1900-01-01', points: r.points, origin: 'import' }]
        : [],
      assignedTo: [],
      repeatMode: 'daily',
      weekdays: [],
      icon: null,
      photo: null,
    };
  });

  const rewards = unique<Reward>('reward', raw.rewards, (r) => {
    const name = text(r.name);
    if (!name?.trim()) return 'Missing name';
    if (!inRange(r.cost, LIMITS.rewardCost)) return 'Invalid cost';
    if (!AVAILABILITIES.includes(r.availability)) return 'Unknown availability';
    return {
      id: r.id,
      name,
      category: text(r.category) ?? '',
      cost: r.cost,
      availability: r.availability,
      notes: text(r.notes),
      icon: null,
      photo: null,
    };
  });

  const bonusTasks = unique<BonusTask>('bonusTask', raw.bonusTasks, (r) => {
    const name = text(r.name);
    if (!name?.trim()) return 'Missing name';
    if (!isIsoDate(r.date)) return 'Invalid date';
    if (r.date > opts.today) return 'Date is in the future';
    if (!inRange(r.points, LIMITS.taskPoints)) return 'Invalid points';
    if (!TASK_STATUSES.includes(r.status)) return 'Unknown status';
    const approvedBy = text(r.approvedBy);
    if (r.status === 'Approved' && !approvedBy?.trim()) return 'Approved task has no approver';
    const strayApprover = r.status !== 'Approved' && !!approvedBy;
    if (strayApprover)
      reject('bonusTask-approver', r.id, 'Approver removed from a task that is not approved', r);
    return {
      id: r.id,
      date: r.date,
      name,
      category: text(r.category) ?? '',
      definition: text(r.definition) ?? '',
      points: r.points,
      status: r.status,
      approvedBy: strayApprover ? null : approvedBy,
      notes: text(r.notes),
      person: text(r.person) ?? '',
      icon: null,
      photo: null,
    };
  });

  const legacy = opts.legacy ?? [];
  const legacyById = new Map(legacy.map((l) => [l.entryId, l]));
  const legacyByDay = new Map(legacy.filter((l) => l.date).map((l) => [l.date + '|' + l.habitId, l]));
  const habitMap = new Map(habits.map((h) => [h.id, h]));

  const keyCount = new Map<string, number>();
  const entryCount = new Map<string, number>();
  for (const c of raw.checkins) {
    if (!c || typeof c !== 'object' || c.status == null || c.status === '') continue;
    const k = `${c.date}|${c.habitId}`;
    keyCount.set(k, (keyCount.get(k) ?? 0) + 1);
    if (c.entryId) entryCount.set(c.entryId, (entryCount.get(c.entryId) ?? 0) + 1);
  }
  const checkins: Checkin[] = [];
  for (const c of raw.checkins) {
    if (!c || typeof c !== 'object') {
      reject('checkin', '?', 'Not a record', c);
      continue;
    }
    if (c.status == null || c.status === '') continue;
    const ref = `${c.date} ${c.habitId}`;
    const fail = (reason: string) => reject('checkin', ref, reason, c);
    if (tooLong(c)) {
      reject('checkin', ref, 'Text is too long', { date: c.date });
      continue;
    }
    if (!isIsoDate(c.date)) {
      fail('Invalid date');
      continue;
    }
    if (keyCount.get(`${c.date}|${c.habitId}`)! > 1) {
      fail('Duplicate mark for the same day and habit');
      continue;
    }
    if (c.entryId && entryCount.get(c.entryId)! > 1) {
      fail('Duplicate entry ID');
      continue;
    }
    if (c.entryId != null && !validId(c.entryId)) {
      fail('Invalid entry ID');
      continue;
    }
    if (c.dayId != null && c.dayId !== dayKey(c.date)) {
      fail('Day ID does not match the date');
      continue;
    }
    const h = habitMap.get(c.habitId);
    if (!h) {
      fail('Unknown habit ID');
      continue;
    }
    if (h.draft) {
      fail('Habit is an incomplete draft');
      continue;
    }
    if (c.date < h.startDate! || (h.endDate && c.date > h.endDate)) {
      fail('Habit was not active on this date');
      continue;
    }
    if (c.date > opts.today) {
      fail('Date is in the future');
      continue;
    }
    if (c.status !== 'Done' && c.status !== 'Missed') {
      fail('Unknown outcome');
      continue;
    }
    const byId = c.entryId ? legacyById.get(c.entryId) : undefined;
    if (byId?.date && (byId.date !== c.date || byId.habitId !== c.habitId)) {
      fail('Entry ID belongs to a different day or habit');
      continue;
    }
    const slot = byId ?? legacyByDay.get(`${c.date}|${c.habitId}`);
    let captured = c.capturedPoints ?? null;
    if (captured === null && c.status === 'Done' && slot?.capturedPoints) captured = slot.capturedPoints;
    if (captured !== null && !inRange(captured, LIMITS.habitPoints)) {
      fail('Invalid captured points');
      continue;
    }
    if (c.status === 'Done' && captured === null) {
      fail('Done mark has no captured points');
      continue;
    }
    checkins.push({
      date: c.date,
      habitId: c.habitId,
      dayId: dayKey(c.date),
      entryId: c.entryId ?? slot?.entryId ?? null,
      status: c.status,
      capturedPoints: captured,
      notes: text(c.notes),
      sourceCell: text(c.sourceCell),
      updatedAt: null,
      learnerId: '',
    });
  }

  const purchases: Purchase[] = [];
  const seen = new Map<string, number>();
  raw.purchases.forEach((p: any, i: number) => {
    if (!p || typeof p !== 'object') return reject('purchase', i, 'Not a record', p);
    const has = (v: unknown) =>
      v !== null && v !== undefined && v !== '' && !(typeof v === 'string' && !v.trim());
    const evidence = ['approvalDate', 'approvedBy', 'fulfilledDate', 'refundDate', 'refundedBy'].some((k) =>
      has(p[k]),
    );
    if (tooLong(p)) {
      if (!evidence && !['Approved', 'Fulfilled', 'Refunded', UNREADABLE_STATUS].includes(p.status))
        return reject('purchase', p.id, 'Text is too long', { id: p.id });
      p = Object.fromEntries(
        Object.entries(p).map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, MAX_TEXT) : v]),
      );
    }
    const id = validId(p.id) ? p.id : null;
    const d = (v: unknown) => (isIsoDate(v) ? v : null);
    const paidDate = (v: unknown) => (isIsoDate(v) ? v : has(v) ? UNREADABLE_DATE : null);
    const paidText = (v: unknown) => text(v) ?? (has(v) ? UNREADABLE_DATE : null);
    const n = (seen.get(id ?? '') ?? 0) + 1;
    seen.set(id ?? '', n);
    const key = id ? (n === 1 ? id : `${id}~${n}`) : `unknown-${i + 1}`;
    const status = text(p.status);
    const paid = status === 'Approved' || status === 'Fulfilled' || status === 'Refunded';
    const purchase: Purchase = {
      key,
      id,
      requestDate: d(p.requestDate),
      rewardId: text(p.rewardId),
      quotedName: text(p.quotedName),
      quotedPoints: inRange(p.quotedPoints, LIMITS.rewardCost) ? p.quotedPoints : null,
      status,
      approvedBy: paidText(p.approvedBy),
      approvalDate: paidDate(p.approvalDate),
      fulfilledDate: paidDate(p.fulfilledDate),
      refundDate: paidDate(p.refundDate),
      requestedBy: text(p.requestedBy),
      reason: text(p.reason),
      notes: text(p.notes),
      refundedBy: paidText(p.refundedBy),
      cancelledDate: null,
      declineReason: text(p.declineReason),
      declineMedia: null,
      kind: p.kind === 'free' ? 'free' : 'reward',
      quotedCents: inRange(p.quotedCents, LIMITS.conversionCents) ? p.quotedCents : null,
      conversionPoints: inRange(p.conversionPoints, LIMITS.conversionPoints) ? p.conversionPoints : null,
      conversionCents: inRange(p.conversionCents, LIMITS.conversionCents) ? p.conversionCents : null,
    };
    if (!paid && !evidence && status !== UNREADABLE_STATUS) {
      const problem = !id
        ? 'Missing or invalid ID'
        : n > 1
          ? 'Duplicate ID'
          : status !== 'Requested' && status !== 'Cancelled'
            ? 'Unknown status'
            : !purchase.requestDate
              ? 'Invalid request date'
              : purchase.requestDate > opts.today
                ? 'Request date is in the future'
                : !rewards.some((r) => r.id === purchase.rewardId)
                  ? 'Unknown reward ID'
                  : !purchase.quotedName || !inRange(purchase.quotedPoints, LIMITS.rewardCost)
                    ? 'Invalid quote'
                    : !purchase.requestedBy
                      ? 'Missing requester'
                      : null;
      if (problem) return reject('purchase', id ?? i, problem, p);
    }
    // Paid records with problems are kept so the wallet stays blocked until repaired.
    purchases.push(purchase);
  });

  const perfectRates: PerfectRate[] = [];
  const rates = Array.isArray(raw.perfectDayRates) ? raw.perfectDayRates : [];
  for (const r of rates) {
    if (!r || !isIsoDate(r.startDate) || !inRange(r.points, LIMITS.perfectRate)) {
      reject('perfectRate', r?.startDate, 'Invalid perfect-day rate', r);
      continue;
    }
    if (perfectRates.some((x) => x.startDate === r.startDate)) {
      reject('perfectRate', r.startDate, 'Duplicate perfect-day rate', r);
      continue;
    }
    perfectRates.push({ startDate: r.startDate, points: r.points });
  }
  perfectRates.sort((a, b) => a.startDate.localeCompare(b.startDate));

  const selected = rewards.some((r) => r.id === raw.selectedRewardId) ? raw.selectedRewardId : null;
  return {
    profile: raw.profile,
    sourceName: opts.sourceName,
    sourceHash: opts.sourceHash,
    selectedRewardId: selected,
    perfectRates,
    habits,
    rewards,
    checkins,
    bonusTasks,
    purchases,
    legacy,
    rejected,
  };
}
