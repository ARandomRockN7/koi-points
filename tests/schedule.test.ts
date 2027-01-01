import { describe, expect, it } from 'vitest';
import { canCheckIn, isEligible, Ledger, scheduleLabel, showsOnDay } from '../src/domain/scoring';
import type { Habit, WorkspaceData } from '../src/domain/types';

const today = '2026-12-31'; // Thursday

function habit(partial: Partial<Habit> & Pick<Habit, 'id' | 'name'>): Habit {
  return {
    category: 'Health',
    type: 'Habit',
    definition: '',
    startDate: '2026-12-01',
    endDate: null,
    notes: null,
    draft: false,
    sortOrder: 1,
    rates: [{ effectiveDate: '2026-12-01', points: 10, origin: 'app' }],
    assignedTo: [],
    repeatMode: 'daily',
    weekdays: [],
    icon: null,
    photo: null,
    ...partial,
  };
}

function data(habits: Habit[]): WorkspaceData {
  return {
    settings: {
      profile: 'personal',
      timeZone: 'America/Los_Angeles',
      selectedRewardId: null,
      learnerName: 'Khoi',
      weekStart: 0,
      initialized: true,
      openingDate: null,
      revision: 1,
      conversionPoints: null,
      conversionCents: null,
    },
    habits,
    checkins: [],
    days: [],
    perfectRates: [],
    legacyOverrides: [],
    legacyNotes: [],
    learners: [],
    rewards: [],
    purchases: [],
    rewardProposals: [],
    projects: [],
    bonusTasks: [],
  };
}

describe('habit schedules', () => {
  it('keeps daily habits eligible every day', () => {
    const h = habit({ id: 'G1', name: 'Move' });
    expect(isEligible(h, '2026-12-31')).toBe(true);
    expect(isEligible(h, '2027-01-01')).toBe(true);
  });

  it('honors selected weekdays such as Friday only', () => {
    const h = habit({ id: 'G2', name: 'Piano', repeatMode: 'weekdays', weekdays: [5] });
    expect(isEligible(h, '2026-12-31')).toBe(false); // Thursday
    expect(isEligible(h, '2027-01-01')).toBe(true); // Friday
    expect(showsOnDay(h, '2026-12-31')).toBe(false);
    expect(scheduleLabel(h)).toBe('Fri');
  });

  it('shows occasional habits without requiring them', () => {
    const h = habit({ id: 'G3', name: 'Library', repeatMode: 'occasional' });
    expect(isEligible(h, today)).toBe(false);
    expect(showsOnDay(h, today)).toBe(true);
    expect(canCheckIn(h, today)).toBe(true);
    const ledger = new Ledger(data([h]), today);
    expect(ledger.eligibleHabits(today).map((x) => x.id)).toEqual(['G3']);
    expect(ledger.day(today).eligible).toBe(0);
  });
});
