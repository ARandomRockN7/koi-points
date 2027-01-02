import { describe, expect, it } from 'vitest';
import { Ledger } from '../src/domain/scoring';
import { makeWorkspace, reviewer, run } from './helpers';

const khoi = { id: 'learner-khoi', name: 'Khoi' };
const mai = { id: 'learner-mai', name: 'Mai' };

function family() {
  const w = makeWorkspace('personal', {
    raw: {
      schemaVersion: 1,
      profile: 'personal',
      habits: [
        {
          id: 'G001',
          name: 'Imported reading',
          category: 'School',
          type: 'Habit',
          startDate: '2026-12-01',
          points: 10,
        },
      ],
      rewards: [],
      checkins: [],
      bonusTasks: [],
      purchases: [],
    },
  });
  w.setLearners([khoi, mai]);
  return w;
}

describe('habit sharing', () => {
  it('keeps unassigned habits visible to every learner', () => {
    const w = family();
    const habit = w.repo.habits().find((h) => h.id === 'G001')!;
    expect(habit.assignedTo).toEqual([]);
    expect(w.ledger(khoi.id).habits.has('G001')).toBe(true);
    expect(w.ledger(mai.id).habits.has('G001')).toBe(true);
  });

  it('hides a unique habit from the other learner and keeps points separate', () => {
    const w = family();
    const created = run(w, 'habit.create', {
      name: 'Mai piano',
      points: 12,
      startDate: '2026-12-05',
      assignedTo: [mai.id],
      acknowledgeBonusLoss: true,
    });
    const id = created.id!;
    expect(w.repo.habits().find((h) => h.id === id)!.assignedTo).toEqual([mai.id]);
    expect(w.ledger(mai.id).habits.has(id)).toBe(true);
    expect(w.ledger(khoi.id).habits.has(id)).toBe(false);

    const khoiBefore = w.ledger(khoi.id).wallet.available;
    const maiBefore = w.ledger(mai.id).wallet.available;
    run(w, 'checkin.set', { date: '2026-12-05', habitId: id, status: 'Done', learnerId: mai.id }, reviewer);
    expect(w.ledger(mai.id).wallet.available).toBe(maiBefore + 12);
    expect(w.ledger(khoi.id).wallet.available).toBe(khoiBefore);
    expect(() =>
      run(
        w,
        'checkin.set',
        { date: '2026-12-05', habitId: id, status: 'Done' },
        { name: 'Khoi', role: 'learner', id: khoi.id },
      ),
    ).toThrow(/not assigned/);
  });

  it('lets two learners check in the same shared chore independently', () => {
    const w = family();
    const created = run(w, 'habit.create', {
      name: 'Shared dishes',
      points: 8,
      startDate: '2026-12-05',
      habitType: 'Daily Task',
      category: 'Home',
      assignedTo: [khoi.id, mai.id],
      acknowledgeBonusLoss: true,
    });
    const id = created.id!;
    expect(w.repo.habits().find((h) => h.id === id)!.assignedTo).toEqual([]);
    run(
      w,
      'checkin.set',
      { date: '2026-12-05', habitId: id, status: 'Done' },
      { name: 'Khoi', role: 'learner', id: khoi.id },
    );
    expect(w.ledger(khoi.id).mark('2026-12-05', id)?.status).toBe('Done');
    expect(w.ledger(mai.id).mark('2026-12-05', id)).toBeUndefined();
    run(
      w,
      'checkin.set',
      { date: '2026-12-05', habitId: id, status: 'Missed' },
      { name: 'Mai', role: 'learner', id: mai.id },
    );
    expect(w.ledger(mai.id).mark('2026-12-05', id)?.status).toBe('Missed');
    expect(w.ledger(khoi.id).mark('2026-12-05', id)?.status).toBe('Done');
  });

  it('keeps a habit unique to one person', () => {
    const w = family();
    expect(() =>
      run(w, 'habit.create', {
        name: 'Shared reading',
        points: 8,
        startDate: '2026-12-05',
        assignedTo: [khoi.id, mai.id],
        acknowledgeBonusLoss: true,
      }),
    ).toThrow(/one person/);
    const created = run(w, 'habit.create', {
      name: 'Khoi reading',
      points: 8,
      startDate: '2026-12-05',
      assignedTo: [khoi.id],
      acknowledgeBonusLoss: true,
    });
    expect(w.repo.habits().find((h) => h.id === created.id)!.assignedTo).toEqual([khoi.id]);
    expect(w.ledger(mai.id).habits.has(created.id!)).toBe(false);
  });

  it('lets a chore be assigned to different people', () => {
    const w = family();
    const created = run(w, 'habit.create', {
      name: 'Dishes',
      points: 6,
      startDate: '2026-12-05',
      habitType: 'Daily Task',
      category: 'Home',
      assignedTo: [mai.id],
      acknowledgeBonusLoss: true,
    });
    expect(w.repo.habits().find((h) => h.id === created.id)!.assignedTo).toEqual([mai.id]);
    run(w, 'habit.update', { id: created.id, assignedTo: [khoi.id] });
    expect(w.repo.habits().find((h) => h.id === created.id)!.assignedTo).toEqual([khoi.id]);
  });

  it('lets a one-time task be assigned', () => {
    const w = family();
    const created = run(w, 'task.create', {
      name: 'Science fair poster',
      points: 20,
      date: '2026-12-05',
      assignedTo: [mai.id],
    });
    const task = w.repo.tasks().find((t) => t.id === created.id)!;
    expect(task.assignedTo).toEqual([mai.id]);
    expect(() =>
      run(
        w,
        'task.progress',
        { id: task.id, status: 'Done' },
        { name: 'Khoi', role: 'learner', id: khoi.id },
      ),
    ).toThrow(/not assigned/);
  });

  it('round-trips assignments in a backup', () => {
    const w = family();
    run(w, 'habit.create', {
      name: 'Khoi only',
      points: 5,
      startDate: '2026-12-05',
      assignedTo: [khoi.id],
      acknowledgeBonusLoss: true,
    });
    const b = JSON.parse(JSON.stringify(w.backup()));
    expect(b.body.tables.habit_assignments.length).toBe(1);
    const other = makeWorkspace('personal', {
      raw: {
        schemaVersion: 1,
        profile: 'personal',
        habits: [],
        rewards: [],
        checkins: [],
        bonusTasks: [],
        purchases: [],
      },
    });
    other.setLearners([khoi, mai]);
    other.restore(b, 'R');
    expect(other.repo.habits().some((h) => h.name === 'Khoi only' && h.assignedTo[0] === khoi.id)).toBe(true);
    const data = other.state().data;
    expect(
      new Ledger(data, other.today(), { learnerId: mai.id }).habits.has(
        other.repo.habits().find((h) => h.name === 'Khoi only')!.id,
      ),
    ).toBe(false);
  });
});
