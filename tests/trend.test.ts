import { describe, expect, it } from 'vitest';
import { weekIndex } from '../src/domain/dates';
import { weekStart } from '../src/domain/review';
import { Ledger } from '../src/domain/scoring';
import type { WorkspaceData } from '../src/domain/types';

function sample(openingDate: string | null = '2027-01-01'): WorkspaceData {
  return {
    settings: {
      profile: 'personal',
      timeZone: 'America/Los_Angeles',
      selectedRewardId: null,
      learnerName: 'Khoi',
      initialized: true,
      openingDate,
      revision: 1,
    },
    habits: [
      {
        id: 'G001',
        name: 'Reading',
        category: 'Reading',
        type: 'Habit',
        definition: 'Read for 20 minutes',
        startDate: '2026-12-01',
        endDate: null,
        notes: null,
        draft: false,
        sortOrder: 1,
        rates: [{ effectiveDate: '2026-12-01', points: 10, origin: 'app' }],
        picture: null,
      },
    ],
    checkins: [
      {
        date: '2026-12-20',
        habitId: 'G001',
        dayId: 'D20261220',
        entryId: null,
        status: 'Done',
        capturedPoints: 10,
        notes: null,
        sourceCell: null,
        updatedAt: null,
      },
      {
        date: '2027-01-02',
        habitId: 'G001',
        dayId: 'D20270102',
        entryId: null,
        status: 'Done',
        capturedPoints: 10,
        notes: null,
        sourceCell: null,
        updatedAt: null,
      },
    ],
    perfectRates: [{ startDate: '2026-12-01', points: 10 }],
    days: [],
    rewards: [],
    bonusTasks: [],
    purchases: [],
    goals: [],
    projects: [],
    projectEvents: [],
    coreTasks: [],
    coreMarks: [],
    adjustments: [
      {
        id: 'A001',
        date: '2027-01-02',
        points: 5,
        reason: 'Helped at home',
        actor: 'Reviewer',
        createdAt: '2027-01-02T20:00:00Z',
      },
    ],
    legacyOverrides: [],
    legacyNotes: [],
  };
}

describe('progress trend', () => {
  it('leaves days before tracking empty and does not treat them as misses', () => {
    const ledger = new Ledger(sample(), '2027-01-03');
    const days = ledger.trend('2026-12-30', '2027-01-03');
    expect(days.map((d) => d.kind)).toEqual(['before', 'before', 'empty', 'recorded', 'empty']);
    expect(days[0].completion).toBeNull();
    expect(days[1].completion).toBeNull();
    expect(days[2].completion).toBeNull();
    expect(days[3].completion).toBe(1);
    expect(days[3].points).toBe(25);
    expect(days[3].adjustments).toBe(5);
    expect(ledger.period('2026-12-30', '2027-01-03').earned).toBe(25);
    expect(ledger.period('2026-12-30', '2027-01-03').completion).toBe(1);
  });

  it('keeps unmarked days after tracking starts blank instead of zero completion', () => {
    const ledger = new Ledger(sample(), '2027-01-03');
    const jan1 = ledger.trend('2027-01-01', '2027-01-01')[0];
    expect(jan1.kind).toBe('empty');
    expect(jan1.completion).toBeNull();
    expect(jan1.points).toBe(0);
  });

  it('rolls monthly charts from the same period totals, including adjustments', () => {
    const ledger = new Ledger(sample(), '2027-01-03');
    const months = ledger.monthTrend(2027);
    expect(months[0].points).toBe(25);
    expect(months[0].adjustments).toBe(5);
    expect(months[0].completion).toBe(1);
    expect(ledger.monthTrend(2026).every((m) => m.kind === 'before' && m.completion === null)).toBe(true);
  });

  it('starts weeks on Monday and ends them on Sunday', () => {
    expect(weekIndex('2027-01-04')).toBe(0);
    expect(weekStart('2027-01-01')).toBe('2026-12-28');
    expect(weekStart('2027-01-03')).toBe('2026-12-28');
    expect(weekStart('2027-01-04')).toBe('2027-01-04');
  });

  it('keeps habit history empty before tracking and ignores unmarked days in completion', () => {
    const ledger = new Ledger(sample(), '2027-01-03');
    const habit = ledger.habits.get('G001')!;
    const history = ledger.habitHistory(habit, '2026-12-30', '2027-01-03');
    expect(history.days.map((d) => d.state)).toEqual([
      'inactive',
      'inactive',
      'unmarked',
      'done',
      'unmarked',
    ]);
    expect(history.completion).toBe(1);
    expect(history.done).toBe(1);
    expect(history.marked).toBe(1);
    expect(ledger.streaks()).toEqual({ current: 1, best: 1 });
    expect(ledger.habitMonthHistory(habit, 2026).every((m) => m.completion === null)).toBe(true);
    expect(ledger.habitMonthHistory(habit, 2027)[0].completion).toBe(1);
  });
});
