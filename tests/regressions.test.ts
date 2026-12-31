import { describe, expect, it } from 'vitest';
import { fixedClock, formatDate } from '../src/domain/dates';
import { checkinsCsv, purchasesCsv, unescapeCell } from '../src/server/csv';
import { balance, learner, makeWorkspace, mark, normalize, rawSnapshot, run } from './helpers';

const starters = ['G001', 'G002', 'G003', 'G004', 'G005', 'G006', 'G007', 'G008'];

describe('review fixes', () => {
  it('requires an overdraft acknowledgement for repairs', () => {
    const raw = rawSnapshot('personal');
    raw.purchases = [
      {
        id: 'X001',
        requestDate: '2026-12-01',
        rewardId: 'R001',
        quotedName: 'Choose dessert',
        quotedPoints: 75,
        status: 'Approved',
        requestedBy: 'Khoi',
        approvalDate: '2026-12-01',
      },
    ];
    const w = makeWorkspace('personal', { raw });
    const fields = { approvedBy: 'Reviewer' };
    expect(() => run(w, 'purchase.repair', { key: 'X001', fields })).toThrow(/overdraft/);
    expect(w.ledger().wallet.usable).toBe(false);
    run(w, 'purchase.repair', { key: 'X001', fields, acknowledgeOverdraft: true });
    expect(balance(w)).toBe(-75);
  });

  it('holds the wallet for unclear payment evidence', () => {
    for (const patch of [
      { status: 'Requested' },
      { status: 'Cancelled' },
      { status: 'Paid' },
      { status: 'Unreadable' },
      { status: 'Paid', approvedBy: null, approvalDate: 'not a date' },
      { quotedPoints: 10_000_000_000 },
    ]) {
      const raw = rawSnapshot('practice');
      Object.assign(raw.purchases[0], patch);
      const w = makeWorkspace('practice', { raw });
      expect(w.ledger().wallet.usable, JSON.stringify(patch).slice(0, 60)).toBe(false);
    }
    const long = rawSnapshot('practice');
    long.purchases[0].quotedName = 'x'.repeat(5000);
    expect(balance(makeWorkspace('practice', { raw: long }))).toBe(5424);
    const raw = rawSnapshot('practice');
    raw.purchases[0].status = 'Requested';
    const w = makeWorkspace('practice', { raw });
    run(w, 'purchase.repair', { key: 'X001', fields: { status: 'Cancelled' } });
    expect(w.ledger().wallet.usable).toBe(true);
    expect(w.repo.purchases().find((p) => p.key === 'X001')!.approvalDate).toBeNull();
  });

  it('warns before a new habit removes today’s perfect-day bonus', () => {
    const w = makeWorkspace('personal');
    for (const g of starters) mark(w, '2026-12-05', g, 'Done');
    expect(() => run(w, 'habit.create', { name: 'Piano', points: 5 })).toThrow(/perfect-day bonus/);
    const draft = run(w, 'habit.create', { name: 'Later', points: 5, draft: true }).id!;
    expect(() =>
      run(w, 'habit.update', { id: draft, activate: true, startDate: '2026-12-05', points: 5 }),
    ).toThrow(/perfect-day bonus/);
    run(w, 'habit.create', { name: 'Tomorrow', points: 5, startDate: '2026-12-06' });
    expect(run(w, 'habit.create', { name: 'Piano', points: 5, acknowledgeBonusLoss: true }).delta).toBe(-10);
  });

  it('never reuses IDs after a restore', () => {
    const w = makeWorkspace('personal');
    const b = JSON.parse(JSON.stringify(w.backup()));
    const first = run(w, 'purchase.request', { rewardId: 'R001' }, learner).id;
    w.restore(b, 'R');
    expect(run(w, 'purchase.request', { rewardId: 'R002' }, learner).id).not.toBe(first);
  });

  it('projects selected replacements and keeps the rollback point after a no-op', () => {
    const w = makeWorkspace('practice');
    const raw = rawSnapshot('practice');
    raw.checkins[0].capturedPoints = 20;
    const n = normalize(raw);
    const p = w.previewImport(n);
    expect(p.projectedBalance).toBe(5424);
    expect(w.previewImport(n, [p.conflicts[0].id]).projectedBalance).toBe(5434);
    w.applyImport(n, { actor: 'R', kind: 'json', replace: [p.conflicts[0].id] });
    const applied = w.imports()[0].id;
    expect(w.applyImport(normalize(rawSnapshot('practice')), { actor: 'R', kind: 'json' }).noop).toBe(true);
    expect(w.imports()[0].id).toBe(applied);
    w.rollbackImport(applied, 'R');
    expect(balance(w)).toBe(5424);
  });

  it('refuses a time zone change that would strand today’s records', () => {
    const w = makeWorkspace('personal', { clock: fixedClock('2026-12-05T09:00:00Z') });
    mark(w, '2026-12-05', 'G001', 'Done');
    expect(() => run(w, 'settings.update', { timeZone: 'Pacific/Honolulu' })).toThrow(/time zone/);
    run(w, 'settings.update', { timeZone: 'Asia/Tokyo' });
  });

  it('lets a reviewer set the calendar week start', () => {
    const w = makeWorkspace('personal');
    expect(w.repo.settings().weekStart).toBe(0);
    run(w, 'settings.update', { weekStart: 1 });
    expect(w.repo.settings().weekStart).toBe(1);
    run(w, 'settings.update', { weekStart: 6 });
    expect(w.repo.settings().weekStart).toBe(6);
    expect(() => run(w, 'settings.update', { weekStart: 2 })).toThrow(/week start/i);
    expect(() => run(w, 'settings.update', { weekStart: 1 }, learner)).toThrow(/reviewer/);
  });

  it('rejects oversized IDs and NUL characters', () => {
    const raw = rawSnapshot('practice');
    raw.habits.push({ ...raw.habits[0], id: 'G99999999999' });
    raw.checkins[0].notes = 'a\u0000b';
    const n = normalize(raw);
    expect(n.habits.some((h) => h.id === 'G99999999999')).toBe(false);
    expect(n.checkins[0].notes).toBe('ab');
    const w = makeWorkspace('personal');
    expect(() =>
      run(w, 'checkin.set', { date: '2026-12-05', habitId: 'G001', status: 'Done', notes: 'a\u0000b' }),
    ).toThrow(/unsupported/);
  });

  it('undoes changes to long imported notes', () => {
    const raw = rawSnapshot('practice');
    const long = 'n'.repeat(400);
    raw.checkins[0].notes = long;
    const w = makeWorkspace('practice', { raw });
    const at = { date: '2026-09-01', habitId: 'G001' };
    const flip = run(w, 'checkin.set', { ...at, status: 'Missed' }, learner);
    const { type, ...undo } = flip.undo as any;
    run(w, type, undo, learner);
    expect(w.repo.checkin(at.date, at.habitId)).toMatchObject({ status: 'Done', notes: long });
    const edit = run(w, 'checkin.set', { ...at, status: 'Done', notes: 'short' }, learner);
    const { type: t2, ...undo2 } = edit.undo as any;
    run(w, t2, undo2, learner);
    expect(w.repo.checkin(at.date, at.habitId)!.notes).toBe(long);
    expect(() =>
      run(w, 'checkin.set', { ...at, status: 'Done', notes: 'z'.repeat(400), restoreNote: true }, learner),
    ).toThrow(/too long/);
  });

  it('keeps later scheduled rates', () => {
    const w = makeWorkspace('personal');
    run(w, 'habit.rate', { id: 'G001', points: 30, effectiveDate: '2027-02-01' });
    expect(run(w, 'habit.rate', { id: 'G001', points: 20, effectiveDate: '2027-01-01' }).message).toMatch(
      /2027-02-01/,
    );
    const l = w.ledger();
    expect(l.pointsFor(l.habits.get('G001')!, '2027-01-15')).toBe(20);
    expect(l.pointsFor(l.habits.get('G001')!, '2027-02-01')).toBe(30);
    run(w, 'perfect.rate', { points: 30, effectiveDate: '2027-02-01' });
    run(w, 'perfect.rate', { points: 20, effectiveDate: '2027-01-01' });
    expect(w.ledger().day('2027-02-01').perfectRate).toBe(30);
  });

  it('applies an imported perfect-day rate to stored days', () => {
    const w = makeWorkspace('practice');
    const raw = rawSnapshot('practice');
    raw.perfectDayRates.push({ startDate: '2026-11-01', points: 50 });
    w.applyImport(normalize(raw), { actor: 'R', kind: 'json' });
    expect(w.ledger().day('2026-11-18').perfectRate).toBe(50);
    expect(w.ledger().day('2026-10-01').perfectRate).toBe(10);
  });

  it('drops a stray approver from an open bonus task', () => {
    const raw = rawSnapshot('practice');
    const t = raw.bonusTasks.find((x: any) => x.status !== 'Approved');
    t.approvedBy = 'Someone';
    const n = normalize(raw);
    expect(n.bonusTasks.find((x) => x.id === t.id)!.approvedBy).toBeNull();
    expect(n.rejected.some((r) => r.ref === t.id)).toBe(true);
  });

  it('exports notes on unmarked check-ins', () => {
    const w = makeWorkspace('personal');
    run(w, 'checkin.set', { date: '2026-12-05', habitId: 'G001', status: null, notes: 'sick day' }, learner);
    expect(checkinsCsv(w.ledger())).toContain('sick day');
  });
});

function parseCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && text[i + 1] === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i++;
    } else cell += ch;
  }
  return rows;
}

describe('re-review fixes', () => {
  it('flags unreadable approvers and refunders', () => {
    const raw = rawSnapshot('practice');
    const base = raw.purchases[2];
    raw.purchases.push({ ...base, id: 'X010', approvedBy: true });
    raw.purchases.push({
      ...base,
      id: 'X011',
      status: 'Refunded',
      refundDate: '2026-11-22',
      reason: 'Changed mind',
      refundedBy: {},
    });
    const w = makeWorkspace('practice', { raw });
    const l = w.ledger();
    expect(l.wallet.usable).toBe(false);
    expect(l.assessments.get('X010')).toMatchObject({
      blocking: 'Missing approver or approval date',
      debit: null,
    });
    expect(l.assessments.get('X011')!.credit).toBeNull();
    expect(l.assessments.get('X011')!.warning).toMatch(/Refund details/);
    run(w, 'purchase.repair', { key: 'X010', fields: { approvedBy: 'Reviewer' } });
    run(w, 'purchase.repair', { key: 'X011', fields: { refundedBy: 'Reviewer' } });
    expect(w.ledger().wallet.usable).toBe(true);
    expect(w.ledger().assessments.get('X011')!.credit).not.toBeNull();
  });

  it('formats unreadable dates without throwing', () => {
    expect(formatDate('invalid')).toBe('an unreadable date');
    expect(formatDate('2026-12-05', 'short')).toBe('Dec 5');
  });

  it('protects CSV text from formulas and restores it exactly', () => {
    const notes = [
      '=SUM(1,2)',
      '+1',
      '-5',
      '@home',
      ' =cmd',
      '\tTabbed',
      "'=already",
      "''-twice",
      "'quoted",
      'plain "note"',
      'a=b',
      'line\r\nbreak',
    ];
    const raw = rawSnapshot('practice');
    notes.forEach((n, i) => (raw.checkins[i].notes = n));
    const w = makeWorkspace('practice', { raw });
    const l = w.ledger();
    const rows = parseCsv(checkinsCsv(l));
    const byId = new Map(rows.slice(1).map((r) => [r[0], r]));
    for (const c of raw.checkins.slice(0, notes.length)) {
      const stored = l.data.checkins.find((x) => x.entryId === c.entryId)!.notes!;
      expect(stored).toBe(c.notes);
      const out = byId.get(c.entryId)!.at(-1)!;
      expect(out).not.toMatch(/^\s*[=+\-@]/);
      expect(out).not.toMatch(/^[\t\r\n]/);
      expect(unescapeCell(out)).toBe(stored);
    }
    expect(byId.get(raw.checkins[0].entryId)!.at(-1)).toBe("'=SUM(1,2)");
    expect(byId.get(raw.checkins[8].entryId)!.at(-1)).toBe("'quoted");
    const purchases = parseCsv(purchasesCsv(l));
    expect(purchases[1].at(-1)).toBe('75');
  });
});
