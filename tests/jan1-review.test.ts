import { describe, expect, it } from 'vitest';
import { isDeveloperEmail, sessionHasDeveloper } from '../src/domain/developer';
import { habitProof, pendingProof, proofReady } from '../src/domain/proof';
import { isValidMark, Ledger } from '../src/domain/scoring';
import type { Habit, WorkspaceData } from '../src/domain/types';
import { parseSchedule } from '../src/server/look';

const today = '2027-01-01';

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
    proof: 'none',
    ...partial,
  };
}

function data(habits: Habit[], checkins: WorkspaceData['checkins'] = []): WorkspaceData {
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
    },
    habits,
    checkins,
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

describe('January 1 review rules', () => {
  it('limits Developer Mode to the reviewer email', () => {
    expect(isDeveloperEmail('thienandangbui@hotmail.com')).toBe(true);
    expect(isDeveloperEmail('ThienAnDangBui@hotmail.com')).toBe(true);
    expect(isDeveloperEmail('khoi@example.com')).toBe(false);
    expect(sessionHasDeveloper(['learner@example.com', 'thienandangbui@hotmail.com'])).toBe(true);
    expect(sessionHasDeveloper(['viewer@example.com'])).toBe(false);
  });

  it('keeps occasional habits working until they are edited', () => {
    const kept = parseSchedule({}, { repeatMode: 'occasional', weekdays: [] });
    expect(kept.repeatMode).toBe('occasional');
    expect(() => parseSchedule({ repeatMode: 'occasional' })).toThrow(/daily or certain days/);
    expect(parseSchedule({ repeatMode: 'daily' }).repeatMode).toBe('daily');
  });

  it('holds points until required proof is attached', () => {
    expect(proofReady('photo', null, null)).toBe(false);
    expect(proofReady('note', 'done', null)).toBe(true);
    expect(proofReady('both', 'done', 'data:image/jpeg;base64,xx')).toBe(true);
    const h = habit({ id: 'G9', name: 'Proof habit', proof: 'note' });
    expect(habitProof(h)).toBe('note');
    const pending = {
      date: today,
      habitId: 'G9',
      dayId: '2027-01-01',
      entryId: 'L1',
      status: 'Done' as const,
      capturedPoints: null,
      notes: null,
      sourceCell: null,
      updatedAt: null,
      learnerId: '',
      proofPhoto: null,
    };
    expect(isValidMark(pending, h, today)).toBe(true);
    expect(pendingProof(h, pending)).toBe(true);
    const ledger = new Ledger(data([h], [pending]), today);
    expect(ledger.wallet.available).toBe(0);
    expect(ledger.day(today).habitPoints).toBe(0);
    const earned = new Ledger(
      data([h], [{ ...pending, notes: 'Finished the page', capturedPoints: 10 }]),
      today,
    );
    expect(earned.day(today).habitPoints).toBe(10);
    expect(earned.wallet.available).toBeGreaterThan(0);
  });
});
