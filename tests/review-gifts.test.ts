import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { fixedClock } from '../src/domain/dates';
import { Workspace, type Actor } from '../src/server/workspace';

const clock = fixedClock('2027-01-01T20:00:00Z');
const reviewer: Actor = { name: 'Parent', role: 'reviewer' };
const thienkoi: Actor = { name: 'Thienkoi', role: 'learner', id: 'learner-thienkoi' };
const minhthu: Actor = { name: 'Minhthu', role: 'learner', id: 'learner-minhthu' };

function family() {
  const w = new Workspace('personal', clock);
  w.repo.updateSettings({ initialized: true, learnerName: 'Thienkoi', timeZone: 'America/Los_Angeles' });
  w.setLearners([
    { id: thienkoi.id!, name: 'Thienkoi' },
    { id: minhthu.id!, name: 'Minhthu' },
  ]);
  return w;
}

function run(w: Workspace, type: string, args: Record<string, unknown> = {}, actor: Actor = reviewer) {
  return w.execute({ type, requestId: randomUUID(), confirmed: true, ...args }, actor);
}

describe('review, accept, and credit gifts', () => {
  it('credits a parent mark immediately and keeps a learner check unverified until accepted', () => {
    const w = family();
    const habit = run(w, 'habit.create', {
      name: 'Reading',
      points: 10,
      startDate: '2027-01-01',
    }).id!;
    const chore = run(w, 'habit.create', {
      name: 'Dishes',
      points: 6,
      startDate: '2027-01-01',
      habitType: 'Daily Task',
      category: 'Home',
      acknowledgeBonusLoss: true,
    }).id!;
    run(
      w,
      'checkin.set',
      { date: '2027-01-01', habitId: habit, status: 'Done', learnerId: thienkoi.id },
      reviewer,
    );
    expect(w.repo.checkin('2027-01-01', habit, '')?.verified).toBe(true);
    expect(w.ledger(thienkoi.id).wallet.habitPoints).toBe(10);

    run(w, 'checkin.set', { date: '2027-01-01', habitId: chore, status: 'Done' }, thienkoi);
    const pending = w.repo.checkin('2027-01-01', chore, '');
    expect(pending?.status).toBe('Done');
    expect(pending?.verified).toBe(false);
    expect(w.ledger(thienkoi.id).wallet.habitPoints).toBe(10);

    run(w, 'checkin.accept', { date: '2027-01-01', habitId: chore, learnerId: thienkoi.id }, reviewer);
    expect(w.repo.checkin('2027-01-01', chore, '')?.verified).toBe(true);
    expect(w.ledger(thienkoi.id).wallet.habitPoints).toBe(16);
  });

  it('lets an observer turn review off and on for habits and one-time tasks', () => {
    const w = family();
    const habit = run(w, 'habit.create', {
      name: 'Math practice',
      points: 12,
      startDate: '2027-01-01',
    }).id!;
    run(w, 'habit.review', { id: habit, needsReview: false });
    run(w, 'checkin.set', { date: '2027-01-01', habitId: habit, status: 'Done' }, thienkoi);
    expect(w.repo.checkin('2027-01-01', habit, '')?.verified).toBe(true);
    expect(w.ledger(thienkoi.id).wallet.habitPoints).toBe(12);

    run(w, 'habit.review', { id: habit, needsReview: true });
    run(w, 'checkin.set', { date: '2027-01-01', habitId: habit, status: null }, thienkoi);
    run(w, 'checkin.set', { date: '2027-01-01', habitId: habit, status: 'Done' }, thienkoi);
    expect(w.repo.checkin('2027-01-01', habit, '')?.verified).toBe(false);
    expect(w.ledger(thienkoi.id).wallet.habitPoints).toBe(0);

    const open = run(w, 'task.create', {
      name: 'Poster',
      points: 20,
      date: '2027-01-01',
    }).id!;
    run(w, 'task.progress', { id: open, status: 'Done' }, thienkoi);
    expect(w.repo.tasks().find((t) => t.id === open)?.status).toBe('Done');
    expect(w.ledger(thienkoi.id).wallet.taskPoints).toBe(0);

    const free = run(w, 'task.create', {
      name: 'Pack bag',
      points: 8,
      date: '2027-01-01',
      needsReview: false,
    }).id!;
    run(w, 'task.progress', { id: free, status: 'Done' }, thienkoi);
    expect(w.repo.tasks().find((t) => t.id === free)?.status).toBe('Approved');
    expect(w.ledger(thienkoi.id).wallet.taskPoints).toBe(8);
  });

  it('credits one-time gifts, including starting points for each learner', () => {
    const w = family();
    run(w, 'credit.gift', {
      learnerId: thienkoi.id,
      points: 5000,
      reason: 'Starting points',
    });
    run(w, 'credit.gift', {
      learnerId: minhthu.id,
      points: 1000,
      reason: 'Starting points',
    });
    expect(w.ledger(thienkoi.id).wallet.available).toBe(5000);
    expect(w.ledger(thienkoi.id).wallet.giftPoints).toBe(5000);
    expect(w.ledger(minhthu.id).wallet.available).toBe(1000);
    expect(w.repo.gifts().find((g) => g.points === 5000)?.learnerId).toBe(thienkoi.id);
    expect(w.repo.gifts().find((g) => g.points === 1000)?.learnerId).toBe(minhthu.id);
    expect(() => run(w, 'credit.gift', { learnerId: thienkoi.id, points: 5 }, thienkoi)).toThrow(/reviewer/);
    expect(w.ledger(thienkoi.id).wallet.available).toBe(5000);
  });
});
