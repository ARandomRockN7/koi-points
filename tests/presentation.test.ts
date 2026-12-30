import { describe, expect, it } from 'vitest';
import { dayActivityLabel, dayHint, openOrders, reviewQueue } from '../src/client/presentation';

const orders = [
  { key: 'X02', status: 'Requested', rewardId: 'A', requestDate: '2026-12-02' },
  { key: 'X03', status: 'Approved', rewardId: 'A', requestDate: '2026-12-02' },
  { key: 'X01', status: 'Requested', rewardId: 'A', requestDate: '2026-11-29' },
  { key: 'X04', status: 'Fulfilled', rewardId: 'A', requestDate: '2026-12-01' },
  { key: 'X05', status: 'Requested', rewardId: 'B', requestDate: null },
];

describe('reviewQueue', () => {
  it('counts a warned request once as a repair until fixed', () => {
    const assessments = new Map(
      orders.map((p) => [p.key, { warning: null as string | null, blocking: null as string | null }]),
    );
    assessments.get('X02')!.warning = 'Missing requester';
    assessments.get('X03')!.blocking = 'Approval date';
    const data = { purchases: orders, bonusTasks: [{ status: 'Done' }, { status: 'Approved' }] };
    const q = reviewQueue(data, assessments, [{ id: 'expired' }]);
    expect(q.count).toBe(6);
    expect(q.requests.map((x) => x.key)).toEqual(['X01', 'X05']);
    expect(q.repairs.map((x) => x.key)).toEqual(['X02', 'X03']);
    expect(q.tasks).toHaveLength(1);
    assessments.get('X02')!.warning = null;
    const fixed = reviewQueue(data, assessments, []);
    expect(fixed.count).toBe(5);
    expect(fixed.requests).toHaveLength(3);
  });

  it('excludes delivered items and in-progress tasks', () => {
    expect(
      reviewQueue({ purchases: [orders[3]], bonusTasks: [{ status: 'In progress' }] }, new Map(), []).count,
    ).toBe(0);
  });
});

describe('openOrders', () => {
  it('uses the reward id, keeps multiple records, and does not mutate', () => {
    const original = JSON.stringify(orders);
    expect(openOrders(orders, 'A').map((x) => x.key)).toEqual(['X03', 'X02', 'X01']);
    expect(openOrders(orders, 'C')).toHaveLength(0);
    expect(JSON.stringify(orders)).toBe(original);
  });
});

describe('dayHint', () => {
  const day = { eligible: 5, done: 2, missed: 0, perfect: false, perfectRate: 10, perfectBonus: 0 };
  it('keeps a missed mark separate from an unmarked habit', () => {
    expect(dayHint(day, false)).toMatch(/^3 still to mark/);
    expect(dayHint({ ...day, missed: 1 }, false)).toBe('2 still to mark · 1 missed');
    expect(dayHint({ ...day, missed: 3 }, false)).toBe('All marked · 3 missed');
  });
  it('avoids a points promise for future, empty, and zero-rate states', () => {
    expect(dayHint(day, true)).toMatch(/^Planning/);
    expect(dayHint({ ...day, done: 0, eligible: 0 }, false)).toMatch(/^Nothing/);
    expect(dayHint({ ...day, perfectRate: 0 }, false)).toBe('3 still to mark');
  });
  it('uses the recorded perfect-day bonus, including zero', () => {
    const perfect = { ...day, done: 5, perfect: true, perfectBonus: 12 };
    expect(dayHint(perfect, false)).toBe('Perfect day! +12 bonus included.');
    expect(dayHint({ ...perfect, perfectBonus: 0 }, false)).toBe('Perfect day! All habits done.');
  });
});

describe('dayActivityLabel', () => {
  const day = {
    eligible: 5,
    done: 3,
    recorded: true,
    perfect: false,
    taskPoints: 0,
    earned: 30,
  };
  it('names a task-only day without calling it untracked', () => {
    expect(
      dayActivityLabel({ ...day, eligible: 0, done: 0, recorded: false, taskPoints: 8, earned: 8 }, false),
    ).toBe('No habit marks · +8 task points');
    expect(dayActivityLabel({ ...day, done: 0, recorded: false, taskPoints: 8, earned: 8 }, false)).toBe(
      'No habit marks · +8 task points',
    );
  });
  it('keeps an unmarked habit day as not tracked', () => {
    expect(dayActivityLabel({ ...day, done: 0, recorded: false, earned: 0 }, false)).toBe('Not tracked');
  });
});
