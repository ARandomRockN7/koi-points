import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { fallsOn, reminderSlots, checkinStats } from '../src/domain/routines';
import { Ledger } from '../src/domain/scoring';
import { checkinsCsv } from '../src/server/csv';
import { dispatchDue, MemorySender } from '../src/server/reminders';
import { Workspace, type Actor } from '../src/server/workspace';
import { fixedClock } from '../src/domain/dates';

const khoi = { id: 'learner-khoi', name: 'Khoi' };
const mai = { id: 'learner-mai', name: 'Mai' };
const reviewer: Actor = { name: 'Reviewer', role: 'reviewer' };

function family() {
  const w = new Workspace('practice', fixedClock('2026-12-31T20:00:00Z'));
  w.repo.updateSettings({ initialized: true, learnerName: 'Khoi', openingDate: '2026-12-01' });
  w.setLearners([khoi, mai]);
  return w;
}

function run(w: Workspace, type: string, args: Record<string, unknown> = {}, actor: Actor = reviewer) {
  return w.execute({ type, requestId: randomUUID(), confirmed: true, ...args }, actor);
}

describe('V4 schedules and ownership', () => {
  it('keeps Friday-only weekday repeats', () => {
    expect(
      fallsOn(
        {
          start: '2026-12-01',
          end: null,
          cadence: { mode: 'weekly', weekdays: [5], every: 1, weekStart: 0 },
        },
        '2027-01-01',
      ),
    ).toBe(true);
    expect(
      fallsOn(
        {
          start: '2026-12-01',
          end: null,
          cadence: { mode: 'weekly', weekdays: [5], every: 1, weekStart: 0 },
        },
        '2026-12-31',
      ),
    ).toBe(false);
  });

  it('blocks a chore until a named person is chosen', () => {
    const w = family();
    expect(() =>
      run(w, 'habit.create', {
        name: 'Dishes',
        points: 8,
        startDate: '2026-12-31',
        kind: 'chore',
        assignedTo: [],
        acknowledgeBonusLoss: true,
      }),
    ).toThrow(/Choose who this chore is for/);
  });

  it('keeps a named assignment after a second learner is present', () => {
    const w = family();
    const created = run(w, 'habit.create', {
      name: 'Khoi piano',
      points: 8,
      startDate: '2026-12-31',
      kind: 'habit',
      assignedTo: [khoi.id],
      acknowledgeBonusLoss: true,
    });
    const habit = w.repo.habits().find((h) => h.id === created.id)!;
    expect(habit.assignedTo).toEqual([khoi.id]);
    expect(habit.assignmentMode).toBe('named');
    expect(w.ledger(mai.id).habits.has(habit.id)).toBe(false);
  });

  it('does not collapse selecting every current learner into shared', () => {
    const w = family();
    const created = run(w, 'habit.create', {
      name: 'Shared reading',
      points: 8,
      startDate: '2026-12-31',
      assignedTo: [khoi.id, mai.id],
      acknowledgeBonusLoss: true,
    });
    expect(
      w.repo
        .habits()
        .find((h) => h.id === created.id)!
        .assignedTo.sort(),
    ).toEqual([khoi.id, mai.id].sort());
  });

  it('exports Missed as zero earned points for that learner', () => {
    const w = family();
    const created = run(w, 'habit.create', {
      name: 'Shared reading',
      points: 8,
      startDate: '2026-12-31',
      shared: true,
      acknowledgeBonusLoss: true,
    });
    run(w, 'checkin.set', { date: '2026-12-31', habitId: created.id, status: 'Done', learnerId: khoi.id });
    run(w, 'checkin.set', { date: '2026-12-31', habitId: created.id, status: 'Missed', learnerId: mai.id });
    const csv = checkinsCsv(w.ledger(khoi.id));
    expect(csv).toContain('learnerId');
    const khoiRow = csv.split('\r\n').find((line) => line.includes(khoi.id) && line.includes('Done'));
    const maiRow = csv.split('\r\n').find((line) => line.includes(mai.id) && line.includes('Missed'));
    expect(khoiRow).toMatch(/,8,8,/);
    expect(maiRow).toMatch(/,8,0,/);
    expect(w.ledger(khoi.id).wallet.habitPoints).toBe(8);
    expect(w.ledger(mai.id).wallet.habitPoints).toBe(0);
  });

  it('keeps earned points after a later reassignment', () => {
    const w = family();
    const created = run(w, 'habit.create', {
      name: 'Khoi reading',
      points: 8,
      startDate: '2026-12-31',
      assignedTo: [khoi.id],
      acknowledgeBonusLoss: true,
    });
    run(w, 'checkin.set', { date: '2026-12-31', habitId: created.id, status: 'Done', learnerId: khoi.id });
    expect(w.ledger(khoi.id).wallet.habitPoints).toBe(8);
    run(w, 'habit.update', {
      id: created.id,
      assignedTo: [mai.id],
      shared: false,
      effectiveDate: '2027-01-01',
    });
    expect(w.ledger(khoi.id).wallet.habitPoints).toBe(8);
    expect(w.ledger(khoi.id).mark('2026-12-31', created.id!)?.status).toBe('Done');
  });

  it('credits a one-time task only to the assigned learner after approval', () => {
    const w = family();
    const created = run(w, 'task.create', {
      name: 'Bonus poster',
      points: 17,
      dueDate: '2027-01-07',
      learnerId: khoi.id,
    });
    expect(w.ledger(khoi.id).wallet.taskPoints).toBe(0);
    run(w, 'task.progress', { id: created.id, status: 'Done' });
    run(w, 'task.approve', { id: created.id });
    expect(w.ledger(khoi.id).wallet.taskPoints).toBe(17);
    expect(w.ledger(mai.id).wallet.taskPoints).toBe(0);
    run(w, 'task.approve', { id: created.id });
    expect(w.ledger(khoi.id).wallet.taskPoints).toBe(17);
  });

  it('labels scheduled completion separately from marked days', () => {
    const stats = checkinStats(
      [
        { date: '2026-12-28', state: 'done' },
        { date: '2026-12-29', state: 'unmarked' },
        { date: '2026-12-30', state: 'unmarked' },
      ],
      '2026-12-31',
    );
    expect(stats.due).toBe(3);
    expect(stats.completion).toBeCloseTo(1 / 3);
    expect(stats.checkins).toBe(1);
  });

  it('sends in-app reminder slots once and skips after Done', async () => {
    const w = family();
    const created = run(w, 'habit.create', {
      name: 'Reading',
      points: 5,
      startDate: '2026-12-31',
      assignedTo: [khoi.id],
      reminders: { mode: 'times', times: ['09:00', '12:00', '18:00'] },
      acknowledgeBonusLoss: true,
    });
    expect(reminderSlots({ mode: 'repeat', from: '09:00', through: '18:00', everyMinutes: 180 })).toEqual([
      '09:00',
      '12:00',
      '15:00',
      '18:00',
    ]);
    const sender = new MemorySender();
    const first = await dispatchDue({
      ledger: w.ledger(khoi.id),
      date: '2026-12-31',
      learnerId: khoi.id,
      sender,
    });
    expect(first).toHaveLength(3);
    run(w, 'checkin.set', { date: '2026-12-31', habitId: created.id, status: 'Done', learnerId: khoi.id });
    const after = await dispatchDue({
      ledger: w.ledger(khoi.id),
      date: '2026-12-31',
      learnerId: khoi.id,
      sender: new MemorySender(),
    });
    expect(after).toHaveLength(0);
  });

  it('round-trips a named habit through backup restore', () => {
    const w = family();
    run(w, 'habit.create', {
      name: 'Khoi only',
      points: 5,
      startDate: '2026-12-31',
      assignedTo: [khoi.id],
      acknowledgeBonusLoss: true,
    });
    const backup = JSON.parse(JSON.stringify(w.backup()));
    const other = family();
    other.restore(backup, 'R');
    const restored = other.repo.habits().find((h) => h.name === 'Khoi only')!;
    expect(restored.assignedTo).toEqual([khoi.id]);
    expect(new Ledger(other.state().data, other.today(), { learnerId: mai.id }).habits.has(restored.id)).toBe(
      false,
    );
  });
});
