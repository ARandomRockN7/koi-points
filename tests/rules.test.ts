import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  excelSerialToDate,
  fixedClock,
  isIsoDate,
  localToday,
  monthDays,
} from '../src/domain/dates';
import {
  enterMeeting,
  exitMeeting,
  initialReview,
  meetingAvailable,
  resolveReview,
  weekStart,
} from '../src/domain/review';
import { dailyLog, funding, Ledger } from '../src/domain/scoring';
import { Workspace } from '../src/server/workspace';
import {
  balance,
  learner,
  makeWorkspace,
  mark,
  normalize,
  rawSnapshot,
  reviewer,
  run,
  TEST_CLOCK,
} from './helpers';

const starters = ['G001', 'G002', 'G003', 'G004', 'G005', 'G006', 'G007', 'G008'];
const clockAt = (d: string) => fixedClock(`${d}T20:00:00Z`);

describe('habits', () => {
  it('handles the ninth habit, rate changes and retirement', () => {
    let now = new Date('2026-12-05T20:00:00Z');
    const w = makeWorkspace('personal', { clock: () => now });
    for (const g of starters) mark(w, '2026-12-05', g, 'Done');
    expect(w.ledger().day('2026-12-05').earned).toBe(88);
    expect(w.repo.checkin('2026-12-05', 'G001')!.entryId).toBe(
      w.repo.legacySlot('2026-12-05', 'G001')!.entryId,
    );

    now = new Date('2026-12-06T20:00:00Z');
    const id = run(w, 'habit.create', {
      name: 'Piano',
      points: 12,
      category: 'Music',
      picture: 'art:piano',
    }).id!;
    expect(id).toBe('G009');
    expect(w.repo.habits().find((h) => h.id === id)?.picture).toBe('art:piano');
    for (const g of starters) mark(w, '2026-12-06', g, 'Done');
    expect(w.ledger().day('2026-12-06').earned).toBe(78);
    mark(w, '2026-12-06', id, 'Done');
    expect(w.ledger().day('2026-12-06').earned).toBe(100);
    run(w, 'habit.rate', { id, points: 20, effectiveDate: '2026-12-07' });
    expect(w.ledger().day('2026-12-06').earned).toBe(100);
    expect(w.ledger().pointsFor(w.ledger().habits.get(id)!, '2026-12-07')).toBe(20);
    expect(() => run(w, 'habit.end', { id, endDate: '2026-12-05' })).toThrow(/before the start/);
    run(w, 'habit.end', { id, endDate: '2026-12-07' });
    const l = w.ledger();
    expect(l.day('2026-12-07').eligible).toBe(9);
    expect(l.day('2026-12-08').eligible).toBe(8);
    run(w, 'habit.create', { name: 'Someday', draft: true });
    expect(w.ledger().day('2026-12-08').eligible).toBe(8);
    expect(() => run(w, 'habit.create', { name: 'Past', points: 5, startDate: '2026-12-01' })).toThrow(
      /today or later/,
    );
    expect(() => run(w, 'habit.create', { name: 'Zero', points: 0 })).toThrow();
    expect(() => run(w, 'habit.rate', { id: 'G001', points: 5, effectiveDate: '2026-12-01' })).toThrow(
      /today or later/,
    );
  });

  it('rejects future and out-of-window edits and supports zero bonus', () => {
    const w = makeWorkspace('personal');
    expect(() => mark(w, '2026-12-06', 'G001', 'Done')).toThrow(/future/);
    expect(() => mark(w, '2026-08-19', 'G001', 'Done')).toThrow(/not active/);
    expect(() => mark(w, '2026-12-01', 'G999', 'Done')).toThrow(/does not exist/);
    run(w, 'perfect.rate', { points: 0, effectiveDate: '2026-12-05' });
    for (const g of starters) mark(w, '2026-12-05', g, 'Done');
    const d = w.ledger().day('2026-12-05');
    expect(d.perfect).toBe(true);
    expect(d.earned).toBe(78);
    for (const g of starters) mark(w, '2026-12-04', g, 'Done');
    expect(w.ledger().day('2026-12-04').earned).toBe(88);
  });

  it('reports empty months, fully missed days and missing check-ins', () => {
    const w = makeWorkspace('practice');
    const l = w.ledger();
    const empty = l.month('2026-07');
    expect(empty.completion).toBeNull();
    expect(empty.earned).toBe(0);
    expect(l.month('2026-12').untrackedDays).toBe(4);
    for (const h of l.eligibleHabits('2026-12-02')) mark(w, '2026-12-02', h.id, 'Missed');
    mark(w, '2026-12-03', 'G001', 'Done');
    const after = w.ledger();
    expect(after.day('2026-12-02')).toMatchObject({ recorded: true, done: 0, missed: 9, earned: 0 });
    expect(after.cell(after.habits.get('G002')!, '2026-12-03')).toBe('unmarked');
    expect(after.cell(after.habits.get('G002')!, '2026-12-06')).toBe('future');
    expect(after.month('2026-12').eligible).toBe(27);
  });

  it('supports many habits', () => {
    const w = makeWorkspace('personal');
    for (let i = 0; i < 95; i++) run(w, 'habit.create', { name: `Skill ${i}`, points: 1 });
    expect(w.ledger().day('2026-12-05').eligible).toBe(103);
  });
});

describe('purchases', () => {
  it('runs the purchase lifecycle once per step', () => {
    const w = makeWorkspace('practice');
    run(w, 'reward.save', { id: 'R004', name: 'Renamed', cost: 500 });
    expect(w.repo.purchases().find((p) => p.key === 'X004')).toMatchObject({
      quotedPoints: 200,
      quotedName: 'Choose a shared activity',
    });
    expect(() => run(w, 'purchase.approve', { key: 'X004' }, learner)).toThrow(/reviewer/);
    expect(() => run(w, 'purchase.approve', { key: 'X004', confirmed: false })).toThrow(/confirm/);
    run(w, 'purchase.approve', { key: 'X004' });
    run(w, 'purchase.approve', { key: 'X004' });
    expect(balance(w)).toBe(7715);
    expect(() => run(w, 'purchase.cancel', { key: 'X004' })).toThrow(/pending/);
    run(w, 'purchase.fulfill', { key: 'X004' });
    run(w, 'purchase.fulfill', { key: 'X004' });
    expect(balance(w)).toBe(7715);
    expect(() => run(w, 'purchase.refund', { key: 'X004' })).toThrow(/Reason/);
    run(w, 'purchase.refund', { key: 'X004', reason: 'Changed plans' });
    run(w, 'purchase.refund', { key: 'X004', reason: 'Changed plans' });
    expect(balance(w)).toBe(7915);
    expect(w.repo.purchases().find((p) => p.key === 'X004')).toMatchObject({
      approvedBy: 'Reviewer',
      fulfilledDate: '2026-12-05',
      refundedBy: 'Reviewer',
    });
    const history = w.repo
      .actions()
      .filter((a) => a.entity === 'purchase' && a.entityId === 'X004')
      .map((a) => a.kind);
    expect(history).toEqual([
      'purchase.requested',
      'purchase.approve',
      'purchase.fulfill',
      'purchase.refund',
    ]);
  });

  it('cancels, validates dates and warns on overdraft', () => {
    const w = makeWorkspace('personal');
    const id = run(w, 'purchase.request', { rewardId: 'R001' }, learner).id!;
    expect(() => run(w, 'purchase.approve', { key: id, date: '2026-12-04' })).toThrow(/before the request/);
    expect(() => run(w, 'purchase.approve', { key: id, date: '2026-12-06' })).toThrow(/future/);
    expect(() => run(w, 'purchase.approve', { key: id })).toThrow(/-75/);
    run(w, 'purchase.approve', { key: id, acknowledgeOverdraft: true });
    expect(balance(w)).toBe(-75);
    const id2 = run(w, 'purchase.request', { rewardId: 'R002' }, learner).id!;
    run(w, 'purchase.cancel', { key: id2 }, learner);
    expect(() => run(w, 'purchase.approve', { key: id2 })).toThrow(/pending/);
    run(w, 'reward.availability', { id: 'R003', availability: 'Paused' });
    expect(() => run(w, 'purchase.request', { rewardId: 'R003' }, learner)).toThrow(/paused/);
  });

  it('allocates a later refund to its own month', () => {
    const w = makeWorkspace('practice', { clock: clockAt('2027-01-10') });
    run(w, 'purchase.refund', { key: 'X003', reason: 'Swap', date: '2027-01-02' });
    const l = w.ledger();
    expect(l.month('2026-11').spent).toBe(150);
    expect(l.month('2027-01').spent).toBe(-150);
  });

  it('handles malformed imported purchases', () => {
    const raw = rawSnapshot('practice');
    raw.purchases[2].approvedBy = null;
    raw.purchases[1].status = 'Refunded';
    raw.purchases[1].refundDate = '2026-10-26';
    raw.purchases[1].refundedBy = null;
    raw.purchases[0].fulfilledDate = null;
    const w = makeWorkspace('practice', { raw });
    let l = w.ledger();
    expect(l.wallet.usable).toBe(false);
    expect(l.wallet.blocked.map((p) => p.id)).toEqual(['X003']);
    expect(l.assessments.get('X002')).toMatchObject({ debit: { points: 100 } });
    expect(l.assessments.get('X001')!.warning).toMatch(/Delivery/);
    expect(() => run(w, 'purchase.approve', { key: 'X004' })).toThrow(/Repair/);
    run(w, 'purchase.repair', { key: 'X003', fields: { approvedBy: 'Reviewer' } });
    l = w.ledger();
    expect(l.wallet.usable).toBe(true);
    expect(l.wallet.available).toBe(7815);
    run(w, 'purchase.repair', {
      key: 'X002',
      fields: { reason: 'Returned', refundedBy: 'Reviewer', quotedPoints: 999 },
    });
    expect(balance(w)).toBe(7915);
  });

  it('computes funding', () => {
    expect(funding(100, 40)).toEqual({ needed: 60, ratio: 0.4, affordable: false });
    expect(funding(100, 500).ratio).toBe(1);
    expect(funding(100, -20)).toEqual({ needed: 120, ratio: 0, affordable: false });
  });
});

describe('dates and reviews', () => {
  it('handles calendars and time zones', () => {
    expect(monthDays('2028-02')).toHaveLength(29);
    expect(isIsoDate('2027-02-29')).toBe(false);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(monthDays('2031-04')).toHaveLength(30);
    expect(localToday(fixedClock('2026-12-01T07:59:00Z'))).toBe('2026-11-30');
    expect(localToday(fixedClock('2026-12-01T08:00:00Z'))).toBe('2026-12-01');
    expect(localToday(fixedClock('2026-12-01T07:59:00Z'), 'Asia/Tokyo')).toBe('2026-12-01');
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09');
    expect(addDays('2026-11-01', 1)).toBe('2026-11-02');
    expect(excelSerialToDate(46254)).toBe('2026-08-20');
    expect(excelSerialToDate(0, true)).toBe('1904-01-01');
    expect(excelSerialToDate(46254.5)).toBeNull();
  });

  it('records leap days and 2031', () => {
    const w = makeWorkspace('personal', { clock: clockAt('2031-01-01') });
    mark(w, '2028-02-29', 'G001', 'Done');
    mark(w, '2030-12-31', 'G001', 'Done');
    mark(w, '2031-01-01', 'G001', 'Done');
    const l = w.ledger();
    expect(l.month('2028-02').earned).toBe(10);
    expect(l.year(2031).months).toHaveLength(12);
    expect(l.year(2031).total.earned).toBe(10);
    expect(w.repo.checkin('2031-01-01', 'G001')!.entryId).toBe('L12761');
  });

  it('starts each week on Monday', () => {
    expect(weekStart('2026-12-28')).toBe('2026-12-28');
    expect(weekStart('2027-01-01')).toBe('2026-12-28');
    expect(weekStart('2027-01-03')).toBe('2026-12-28');
    expect(resolveReview(initialReview, '2027-01-01').week).toBe('2026-12-28');
  });

  it('keeps the December meeting one-time', () => {
    const s = { ...initialReview, month: '2026-10' };
    const m = enterMeeting(s, '2026-12-15');
    expect(resolveReview(m, '2026-12-15')).toMatchObject({ month: '2026-12', meeting: true });
    expect(resolveReview(exitMeeting(m), '2026-12-15').month).toBe('2026-10');
    expect(resolveReview(m, '2027-01-01')).toMatchObject({ month: '2026-10', meeting: false });
    expect(meetingAvailable('2027-12-10')).toBe(false);
    expect(resolveReview(initialReview, '2027-03-04').month).toBe('2027-03');
  });

  it('records reviewer point adjustments in the balance, log, and period totals', () => {
    const w = makeWorkspace('personal');
    const before = balance(w);
    expect(() => run(w, 'points.adjust', { direction: 'add', amount: 15, reason: '' })).toThrow(/Reason/);
    expect(() =>
      run(w, 'points.adjust', { direction: 'add', amount: 15, reason: 'Helped' }, learner),
    ).toThrow(/reviewer/);
    run(w, 'points.adjust', { direction: 'add', amount: 15, reason: 'Helped with dinner' });
    expect(balance(w)).toBe(before + 15);
    expect(() =>
      w.execute(
        {
          type: 'points.adjust',
          requestId: 'sub-1',
          direction: 'subtract',
          amount: 5,
          reason: 'Missed expectation',
        },
        reviewer,
      ),
    ).toThrow(/Confirm/);
    run(w, 'points.adjust', { direction: 'subtract', amount: 5, reason: 'Missed expectation' });
    expect(balance(w)).toBe(before + 10);
    const log = dailyLog(w.ledger());
    const day = log.find((d) => d.date === w.today())!;
    expect(
      day.entries.some((e) => e.kind === 'adjust' && e.points === 15 && e.detail?.includes('Helped')),
    ).toBe(true);
    expect(
      day.entries.some((e) => e.kind === 'adjust' && e.points === -5 && e.detail?.includes('Reviewer')),
    ).toBe(true);
    expect(day.balance).toBe(balance(w));
    expect(w.ledger().month(w.today().slice(0, 7)).adjustments).toBe(10);
  });

  it('builds a daily log that ends at the balance', () => {
    const l = makeWorkspace('practice').ledger();
    const log = dailyLog(l);
    expect(log.at(-1)!.balance).toBe(7915);
    const d = log.find((x) => x.date === '2026-09-17')!;
    expect(d.spent).toBe(75);
    expect(d.net).toBe(d.earned - 75);
  });
});

describe('import and persistence', () => {
  it('is idempotent and rolls back', () => {
    const w = makeWorkspace('practice');
    const n = handoffNorm(w);
    expect(w.previewImport(n).noop).toBe(true);
    mark(w, '2026-11-18', 'G001', 'Missed');
    expect(w.applyImport(n, { actor: 'R', kind: 'json' }).noop).toBe(true);
    expect(balance(w)).toBe(7895);

    const raw = rawSnapshot('practice');
    raw.rewards[0].cost = 80;
    raw.checkins.push({ ...raw.checkins[0] });
    raw.checkins.push({ date: '2026-12-01', habitId: 'G404', status: 'Done', capturedPoints: 5 });
    raw.checkins.push({ date: '2026-12-01', habitId: 'G001', status: 'Done', capturedPoints: 10 });
    const m = normalize(raw);
    const p = w.previewImport(m);
    expect(p.rejected.map((r) => r.reason)).toEqual(
      expect.arrayContaining(['Duplicate mark for the same day and habit', 'Unknown habit ID']),
    );
    expect(p.conflicts.map((c) => c.id)).toEqual(['reward:R001']);
    expect(p.projectedBalance).toBe(7895);
    expect(balance(w)).toBe(7895);
    w.db.failNextCommit = true;
    expect(() => w.applyImport(m, { actor: 'R', kind: 'json' })).toThrow();
    expect(balance(w)).toBe(7895);
    w.applyImport(m, { actor: 'R', kind: 'json', replace: ['reward:R001'], revision: p.revision });
    expect(balance(w)).toBe(7895);
    expect(w.repo.rewards()[0].cost).toBe(80);
    w.rollbackImport(w.imports()[0].id, 'R');
    expect(balance(w)).toBe(7895);
    expect(w.repo.rewards()[0].cost).toBe(75);
  });

  it('round-trips a backup into an empty workspace', () => {
    const w = makeWorkspace('practice');
    run(w, 'perfect.rate', { points: 15, effectiveDate: '2026-12-06' });
    mark(w, '2026-12-02', 'G001', 'Done');
    const b = JSON.parse(JSON.stringify(w.backup()));
    const other = new Workspace('practice', TEST_CLOCK);
    other.restore(b, 'R');
    const a = w.ledger(),
      c = other.ledger();
    expect(c.wallet.available).toBe(a.wallet.available);
    expect(c.data.checkins).toEqual(a.data.checkins);
    expect(c.data.purchases).toEqual(a.data.purchases);
    expect(c.data.perfectRates).toEqual(a.data.perfectRates);
    expect(c.data.days).toEqual(a.data.days);
    expect(() => other.restore({ ...b, checksum: 'x' }, 'R')).toThrow(/checksum/);
    expect(() => new Workspace('personal', TEST_CLOCK).restore(b, 'R')).toThrow(/practice/);
  });

  it('ignores duplicate and future marks in scoring', () => {
    const d = makeWorkspace('practice').repo.load();
    d.checkins.push({ ...d.checkins[0] });
    d.checkins.push({ ...d.checkins[1], date: '2026-12-20', dayId: 'D20261220' });
    const l = new Ledger(d, '2026-12-05');
    expect(l.invalidMarks).toHaveLength(3);
  });

  it('leaves family marks before the opening date out of the wallet', () => {
    const d = makeWorkspace('personal').repo.load();
    d.checkins.push({
      date: '2026-12-05',
      habitId: 'G001',
      status: 'Done',
      capturedPoints: 10,
      dayId: 'D20261205',
      entryId: null,
      notes: null,
      sourceCell: null,
      updatedAt: null,
    });
    const before = new Ledger(d, '2026-12-05').wallet.available;
    d.settings.openingDate = '2027-01-01';
    const practice = makeWorkspace('practice').repo.load();
    const practiceBefore = new Ledger(practice, '2026-12-05').wallet.available;
    practice.settings.openingDate = '2027-01-01';
    expect(new Ledger(d, '2026-12-05').wallet.available).toBe(before - 10);
    expect(new Ledger(practice, '2026-12-05').wallet.available).toBe(practiceBefore);
  });

  it('counts a practiced-day streak and leaves an unfinished today open', () => {
    const w = makeWorkspace('practice');
    const today = w.today();
    const before = w.ledger().streaks();
    expect(before.best).toBeGreaterThanOrEqual(before.current);
    for (const h of w.ledger().eligibleHabits(today)) mark(w, today, h.id, 'Done');
    const after = w.ledger().streaks();
    expect(after.current).toBeGreaterThanOrEqual(1);
    expect(after.best).toBeGreaterThanOrEqual(after.current);
    const mix = w.ledger().dayMix(today, today);
    expect(mix.perfect).toBe(1);
    expect(w.ledger().practicedInLast(7)).toBeGreaterThan(0);
    const reading = w.ledger().habits.get('G001')!;
    expect(w.ledger().habitStreak(reading).current).toBeGreaterThanOrEqual(1);
  });

  it('holds a day’s points until its core tasks are done', () => {
    const w = makeWorkspace('practice');
    const id = run(w, 'core.save', {
      name: 'Journal',
      definition: 'Write the day',
      startDate: '2026-12-05',
    }).id!;
    for (const g of starters) mark(w, '2026-12-05', g, 'Done');
    const held = w.ledger().day('2026-12-05');
    expect(held.heldPoints).toBeGreaterThan(0);
    expect(held.earned).toBe(0);
    const projectId = run(w, 'project.save', { name: 'Bird feeder', goal: 'Build it together' }).id!;
    run(w, 'project.log', { id: projectId, body: 'Cut the first piece.', date: '2026-12-05' }, learner);
    expect(w.repo.projectEvents()).toHaveLength(1);
    run(w, 'core.mark', { id, date: '2026-12-05', status: 'Done' }, learner);
    const released = w.ledger().day('2026-12-05');
    expect(released.heldPoints).toBe(0);
    expect(released.earned).toBe(held.heldPoints);
    expect(() => run(w, 'core.save', { name: 'Nope', startDate: '2026-12-05' }, learner)).toThrow(/reviewer/);
  });

  it('lets Khoi add a project, check it, and ask for points', () => {
    const w = makeWorkspace('personal');
    const id = run(w, 'project.save', { name: 'Bird feeder', goal: 'Build it', points: 40 }, learner).id!;
    expect(() => run(w, 'project.request', { id }, learner)).toThrow(/photo or video/);
    run(
      w,
      'project.log',
      { id, body: 'Cut the first piece.', date: '2026-12-05', proofId: 'abc123', proofKind: 'photo' },
      learner,
    );
    run(w, 'project.request', { id }, learner);
    expect(w.repo.projects().find((p) => p.id === id)?.status).toBe('Waiting');
    const before = w.ledger().wallet.available;
    run(w, 'project.approve', { id, confirmed: true });
    expect(w.ledger().wallet.available).toBe(before + 40);
    expect(w.repo.projects().find((p) => p.id === id)?.status).toBe('Done');
  });
});

function handoffNorm(w: Workspace) {
  return normalize(rawSnapshot('practice'), w.today());
}
