import { describe, expect, it } from 'vitest';
import { percent } from '../src/domain/scoring';
import { balance, makeWorkspace, mark, run } from './helpers';

const expected: [string, number[]][] = [
  ['2026-09', [30, 182, 240, 1736, 20, 20, 1776, 75]],
  ['2026-10', [31, 193, 248, 1834, 40, 35, 1909, 100]],
  ['2026-11', [30, 198, 256, 1939, 30, 25, 1994, 150]],
  ['2026-12', [1, 7, 9, 70, 0, 0, 70, 0]],
];
const row = (s: any) => [
  s.days,
  s.done,
  s.eligible,
  s.habitPoints,
  s.perfectBonus,
  s.taskPoints,
  s.earned,
  s.spent,
];

describe('practice fixture parity', () => {
  it('reproduces every period', () => {
    const w = makeWorkspace('practice');
    const l = w.ledger();
    for (const [m, v] of expected) expect(row(l.month(m))).toEqual(v);
    expect(row(l.period('2026-09-01', '2026-12-01'))).toEqual([92, 580, 753, 5579, 90, 80, 5749, 325]);
    expect(l.wallet.available).toBe(5424);
    expect(l.wallet.earned).toBe(5749);
    expect(l.wallet.daysMarked).toBe(92);
    const marks = l.data.checkins;
    expect(marks.filter((c) => c.habitId !== 'G009')).toHaveLength(736);
    expect(marks.filter((c) => c.habitId === 'G009')).toHaveLength(17);
    expect(marks.filter((c) => c.status === 'Missed')).toHaveLength(173);
    expect(percent(l.month('2026-11').completion!)).toBe('77%');
    const g9 = l.habits.get('G009')!;
    expect(l.cell(g9, '2026-11-14')).toBe('inactive');
    expect(l.cell(g9, '2026-11-15')).toBe('done');
    expect(l.mark('2026-11-18', 'G001')!.entryId).toBe('L00385');
    expect(w.repo.legacy()).toHaveLength(13260);
    expect(l.data.settings.selectedRewardId).toBe('R001');
    expect(l.invalidMarks).toHaveLength(0);
  });

  it('reverses and restores the November 18 correction', () => {
    const w = makeWorkspace('practice');
    const personal = makeWorkspace('personal');
    const before = w.ledger();
    const r = mark(w, '2026-11-18', 'G001', 'Missed');
    expect(r.delta).toBe(-20);
    expect(r.message).toContain('perfect-day bonus removed');
    let l = w.ledger();
    expect(l.month('2026-11').earned).toBe(1974);
    expect(l.wallet.earned).toBe(5729);
    expect(l.wallet.available).toBe(5404);
    for (const [d, s] of before.days) if (d !== '2026-11-18') expect(l.day(d)).toEqual(s);
    mark(w, '2026-11-18', 'G001', 'Done');
    expect(balance(w)).toBe(5424);
    expect(mark(w, '2026-11-18', 'G001', 'Done').unchanged).toBe(true);
    expect(balance(w)).toBe(5424);
    mark(w, '2026-11-18', 'G001', null);
    l = w.ledger();
    expect(l.wallet.available).toBe(5404);
    expect(l.cell(l.habits.get('G001')!, '2026-11-18')).toBe('unmarked');
    mark(w, '2026-11-18', 'G001', 'Done');
    expect(balance(w)).toBe(5424);
    expect(w.repo.checkin('2026-11-18', 'G001')!.entryId).toBe('L00385');
    expect(personal.ledger().data.checkins).toHaveLength(0);
    expect(balance(personal)).toBe(0);
  });

  it('approves bonus tasks once', () => {
    const w = makeWorkspace('practice');
    expect(w.ledger().taskTotals()).toEqual({ approved: 80, pending: 15 });
    run(w, 'task.approve', { id: 'T004' });
    run(w, 'task.approve', { id: 'T004' });
    expect(balance(w)).toBe(5439);
    run(w, 'task.reverse', { id: 'T004', reason: 'Mistake' });
    expect(balance(w)).toBe(5424);
    const id = run(w, 'task.create', { name: 'Extra', points: 9, date: '2026-12-03' }).id!;
    run(w, 'task.progress', { id, status: 'Done' });
    run(w, 'task.approve', { id });
    const d = w.ledger().day('2026-12-03');
    expect(d.earned).toBe(9);
    expect(d.recorded).toBe(false);
    expect(d.perfect).toBe(false);
    expect(w.ledger().wallet.daysMarked).toBe(92);
  });

  it('starts the personal profile empty', () => {
    const l = makeWorkspace('personal').ledger();
    expect(l.data.habits).toHaveLength(8);
    expect(l.data.rewards).toHaveLength(6);
    expect(l.data.checkins).toHaveLength(0);
    expect(l.data.bonusTasks).toHaveLength(0);
    expect(l.data.purchases).toHaveLength(0);
  });
});
