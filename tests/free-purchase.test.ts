import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fixedClock } from '../src/domain/dates';
import { conversionLabel, conversionReady, Ledger, money, pointsToCents } from '../src/domain/scoring';
import { createApi } from '../src/server/api';
import { localBackend, type LocalBackend } from '../src/server/local-backend';
import { Workspace, type Actor } from '../src/server/workspace';

const clock = fixedClock('2027-01-01T20:00:00Z');
const reviewer: Actor = { name: 'Reviewer', role: 'reviewer' };
const learner: Actor = { name: 'Khoi', role: 'learner' };
const viewer: Actor = { name: 'Dad', role: 'viewer' };

function run(w: Workspace, type: string, args: Record<string, unknown> = {}, actor: Actor = reviewer) {
  return w.execute({ type, requestId: randomUUID(), confirmed: true, ...args }, actor);
}

function readyWorkspace() {
  const w = new Workspace('personal', clock);
  w.repo.updateSettings({ initialized: true });
  const habit = run(w, 'habit.create', {
    name: 'Reading',
    points: 2000,
    definition: 'Read for 15 minutes',
    startDate: '2027-01-01',
  }).id!;
  run(w, 'checkin.set', { date: '2027-01-01', habitId: habit, status: 'Done' }, learner);
  return w;
}

describe('conversion helpers', () => {
  it('turns the example factor into dollars', () => {
    expect(conversionLabel(1000, 1000)).toBe('1,000 points = $10.00');
    expect(pointsToCents(1000, 1000, 1000)).toBe(1000);
    expect(pointsToCents(500, 1000, 1000)).toBe(500);
    expect(money(500)).toBe('$5.00');
    expect(conversionReady({ conversionPoints: 1000, conversionCents: 1000 })).toBe(true);
    expect(conversionReady({ conversionPoints: null, conversionCents: null })).toBe(false);
  });
});

describe('free purchase commands', () => {
  it('lets a reviewer set the factor and a learner spend without approval', () => {
    const w = readyWorkspace();
    const before = w.ledger().wallet.available;
    expect(before).toBeGreaterThanOrEqual(1000);
    expect(() => run(w, 'conversion.set', { points: 1000, dollars: 10 }, learner)).toThrow(/reviewer/);
    expect(() => run(w, 'purchase.free', { points: 100 }, learner)).toThrow(/conversion/);
    run(w, 'conversion.set', { points: 1000, dollars: 10 });
    expect(w.repo.settings()).toMatchObject({ conversionPoints: 1000, conversionCents: 1000 });
    const spent = run(
      w,
      'purchase.free',
      { points: 1000, expectedPoints: 1000, expectedCents: 1000 },
      learner,
    );
    expect(spent.delta).toBe(-1000);
    expect(w.ledger().wallet.available).toBe(before - 1000);
    const purchase = w.repo.purchases().find((p) => p.key === spent.id)!;
    expect(purchase).toMatchObject({
      kind: 'free',
      quotedName: 'Free purchase',
      quotedPoints: 1000,
      quotedCents: 1000,
      status: 'Fulfilled',
      conversionPoints: 1000,
      conversionCents: 1000,
    });
    const assessed = new Ledger(w.repo.load(), w.today()).assessments.get(purchase.key)!;
    expect(assessed.blocking).toBeNull();
    expect(assessed.debit).toEqual({ date: '2027-01-01', points: 1000 });
    run(w, 'conversion.set', { points: 500, dollars: 10 });
    expect(w.repo.purchases().find((p) => p.key === spent.id)?.quotedCents).toBe(1000);
    expect(() =>
      run(w, 'purchase.free', { points: 100, expectedPoints: 1000, expectedCents: 1000 }, learner),
    ).toThrow(/conversion changed/i);
    const again = run(w, 'purchase.free', { points: 500 }, learner);
    expect(w.repo.purchases().find((p) => p.key === again.id)?.quotedCents).toBe(1000);
    expect(() => run(w, 'purchase.free', { points: 1_000_000 }, learner)).toThrow(/available/);
    expect(() => run(w, 'conversion.set', { points: 1000, dollars: 10 }, viewer)).toThrow(/look/);
    w.close();
  });

  it('keeps catalog requests working beside a free purchase', () => {
    const w = readyWorkspace();
    run(w, 'reward.save', { name: 'Park trip', cost: 50 });
    const rewardId = w.repo.rewards()[0]!.id;
    const requested = run(w, 'purchase.request', { rewardId }, learner);
    expect(w.repo.purchases().find((p) => p.key === requested.id)?.status).toBe('Requested');
    expect(w.ledger().wallet.available).toBeGreaterThan(0);
    run(w, 'conversion.set', { points: 1000, dollars: 10 });
    run(w, 'purchase.free', { points: 100 }, learner);
    expect(w.repo.purchases().some((p) => p.kind === 'free')).toBe(true);
    expect(w.repo.purchases().some((p) => p.status === 'Requested')).toBe(true);
    w.close();
  });
});

describe('free purchase storage', () => {
  let local: LocalBackend;
  beforeAll(async () => {
    local = await localBackend();
  });
  afterAll(() => local.close?.());

  it('applies the migration and keeps a learner from changing the factor', async () => {
    const cols = await local.pg.query<any>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_name = 'khoi_workspace' AND column_name IN ('conversion_points', 'conversion_cents')`,
    );
    expect(cols.rows.map((r) => r.column_name).sort()).toEqual(['conversion_cents', 'conversion_points']);
    const api = createApi({ backend: local, clock, setupCode: 'setup-code' });
    let cookie = '';
    const call = async (path: string, body?: unknown) => {
      const res = await api(
        new Request(`http://localhost/api/${path}`, {
          method: body === undefined ? 'GET' : 'POST',
          headers: { 'x-khoi': '1', cookie },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
      );
      const set = res.headers.getSetCookie();
      if (set.length) cookie = set.map((c) => c.split(';')[0]).join('; ');
      return { status: res.status, data: await res.json() };
    };
    expect(
      (
        await call('auth/setup', {
          code: 'setup-code',
          email: 'reviewer@example.com',
          name: 'Reviewer',
          password: 'long-password',
        })
      ).status,
    ).toBe(200);
    const invite = await call('members/invite', {
      email: 'khoi@example.com',
      name: 'Khoi',
      role: 'learner',
    });
    expect(invite.status).toBe(200);
    cookie = '';
    expect(
      (
        await call('auth/accept', {
          token: invite.data.token,
          password: 'long-password',
        })
      ).status,
    ).toBe(200);
    const denied = await call('workspaces/personal/command', {
      type: 'conversion.set',
      requestId: 'c1',
      points: 1000,
      dollars: 10,
    });
    expect(denied.status).toBe(403);
  });
});
