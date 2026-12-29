import { describe, expect, it } from 'vitest';
import { Ledger, pointsCompare } from '../src/domain/scoring';
import type { WorkspaceData } from '../src/domain/types';

function data(over: Partial<WorkspaceData> = {}): WorkspaceData {
  return {
    settings: {
      profile: 'practice',
      timeZone: 'America/Los_Angeles',
      selectedRewardId: 'R001',
      learnerName: 'Khoi',
      initialized: true,
      openingDate: '2026-11-18',
      revision: 1,
    },
    habits: [
      {
        id: 'G001',
        name: 'Reading',
        category: 'Reading',
        type: 'Habit',
        definition: 'Read',
        startDate: '2026-11-18',
        endDate: null,
        notes: null,
        draft: false,
        sortOrder: 1,
        picture: null,
        rates: [{ effectiveDate: '2026-11-18', points: 10, origin: 'app' }],
      },
    ],
    checkins: [
      {
        date: '2026-12-01',
        habitId: 'G001',
        dayId: 'D20261201',
        entryId: null,
        status: 'Done',
        capturedPoints: 10,
        notes: null,
        sourceCell: null,
        updatedAt: null,
      },
      {
        date: '2026-12-02',
        habitId: 'G001',
        dayId: 'D20261202',
        entryId: null,
        status: 'Missed',
        capturedPoints: 0,
        notes: null,
        sourceCell: null,
        updatedAt: null,
      },
    ],
    perfectRates: [{ startDate: '2026-11-18', points: 10 }],
    days: [],
    rewards: [
      {
        id: 'R001',
        name: 'Choose dessert',
        category: 'Treat',
        cost: 50,
        availability: 'Available',
        notes: null,
        picture: null,
      },
      {
        id: 'R002',
        name: 'Movie night',
        category: 'Treat',
        cost: 500,
        availability: 'Available',
        notes: null,
        picture: null,
      },
    ],
    bonusTasks: [],
    purchases: [
      {
        key: 'p1',
        id: 'X001',
        requestDate: '2026-12-03',
        rewardId: 'R001',
        quotedName: 'Choose dessert',
        quotedPoints: 50,
        status: 'Requested',
        approvedBy: null,
        approvalDate: null,
        fulfilledDate: null,
        refundDate: null,
        requestedBy: 'Khoi',
        reason: null,
        notes: null,
        refundedBy: null,
        cancelledDate: null,
      },
    ],
    goals: [
      { id: 'L001', name: 'Read more', detail: '', status: 'Open', createdBy: 'Observer', picture: null },
      { id: 'L002', name: 'Old goal', detail: '', status: 'Done', createdBy: 'Observer', picture: null },
    ],
    projects: [
      {
        id: 'P001',
        name: 'Bird feeder',
        goal: '',
        status: 'Open',
        createdBy: 'Khoi',
        points: 20,
        approvedBy: null,
        approvedDate: null,
        picture: null,
      },
    ],
    projectEvents: [],
    coreTasks: [
      {
        id: 'C001',
        name: 'Journal',
        definition: 'Write',
        startDate: '2026-12-01',
        endDate: null,
        picture: null,
      },
    ],
    coreMarks: [{ date: '2026-12-01', coreId: 'C001', status: 'Done', updatedAt: '2026-12-01T12:00:00Z' }],
    adjustments: [],
    legacyOverrides: [],
    legacyNotes: [],
    ...over,
  };
}

describe('statistics from real workspace records', () => {
  it('counts week totals, marked-day habit completion, and leaves unmarked days out of misses', () => {
    const ledger = new Ledger(data(), '2026-12-05');
    const week = ledger.week('2026-11-30');
    expect(week.days).toBe(2);
    expect(week.done).toBe(1);
    expect(week.missed).toBe(1);
    expect(week.completion).toBe(0.5);
    const habit = ledger.habitPeriod(ledger.habits.get('G001')!, [
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ]);
    expect(habit.done).toBe(1);
    expect(habit.missed).toBe(1);
    expect(habit.unmarked).toBeGreaterThan(0);
    expect(habit.completion).toBe(0.5);
  });

  it('keeps family numbers at zero before January 1, 2027', () => {
    const family = data({
      settings: {
        profile: 'personal',
        timeZone: 'America/Los_Angeles',
        selectedRewardId: 'R001',
        learnerName: 'Khoi',
        initialized: true,
        openingDate: '2027-01-01',
        revision: 1,
      },
    });
    const ledger = new Ledger(family, '2026-12-29');
    expect(ledger.week('2026-12-28').days).toBe(0);
    expect(ledger.week('2026-12-28').earned).toBe(0);
    expect(ledger.wallet.available).toBe(0);
    expect(ledger.corePeriod('2026-12-01', '2026-12-29').due).toBe(0);
  });

  it('reports plans, rewards, core tasks, and review counts from stored records', () => {
    const ledger = new Ledger(data(), '2026-12-05');
    expect(ledger.planCounts()).toMatchObject({
      goalsOpen: 1,
      goalsDone: 1,
      projectsOpen: 1,
      coreActive: 1,
    });
    expect(ledger.corePeriod('2026-12-01', '2026-12-02')).toEqual({ due: 2, done: 1, open: 1 });
    expect(ledger.rewardCounts()).toMatchObject({ waiting: 1, delivered: 0 });
    expect(ledger.reviewCounts().requests).toBe(1);
    expect(ledger.bestDay('2026-12-01', '2026-12-05')?.date).toBe('2026-12-01');
  });

  it('compares earned points only when both periods have marked days', () => {
    const ledger = new Ledger(data(), '2026-12-05');
    const current = ledger.week('2026-11-30');
    const empty = ledger.week('2026-11-23');
    expect(pointsCompare(current, empty, 'last week')).toBeUndefined();
    expect(pointsCompare(current, current, 'last week')).toBe('The same number of points as last week.');
  });
});
