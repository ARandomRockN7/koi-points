import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApi } from '../src/server/api';
import { uploadSeeds } from '../src/server/handoff';
import { localBackend, type LocalBackend } from '../src/server/local-backend';
import { Ledger } from '../src/domain/scoring';
import { HANDOFF_DIR, rawSnapshot, TEST_CLOCK } from './helpers';

let backend: LocalBackend;
let api: ReturnType<typeof createApi>;
const PW = 'correct horse battery';

class Client {
  jar = new Map<string, string>();
  async call(path: string, body?: unknown) {
    const res = await api(
      new Request(`http://localhost/api/${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { 'x-khoi': '1', cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ') },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );
    for (const c of res.headers.getSetCookie()) {
      const [kv] = c.split(';');
      const i = kv.indexOf('=');
      this.jar.set(kv.slice(0, i), kv.slice(i + 1));
    }
    const text = await res.text();
    let data: any = text;
    try {
      data = JSON.parse(text);
    } catch {}
    return { status: res.status, data };
  }
  cmd(p: string, type: string, args: any = {}) {
    return this.call(`workspaces/${p}/command`, { type, requestId: randomUUID(), confirmed: true, ...args });
  }
  async ledger(p: string) {
    const { data } = await this.call(`workspaces/${p}/state`);
    return new Ledger(data.data, data.today);
  }
}

const reviewer = new Client();
const khoi = new Client();
const viewer = new Client();
const ids: Record<string, string> = {};

beforeAll(async () => {
  backend = await localBackend();
  await uploadSeeds(backend, HANDOFF_DIR);
  api = createApi({ backend, clock: TEST_CLOCK, setupCode: 'setup-code-for-tests' });
  expect(
    (await reviewer.call('auth/setup', { code: 'wrong', email: 'r@example.com', name: 'Rae', password: PW }))
      .status,
  ).toBe(403);
  expect(
    (
      await reviewer.call('auth/setup', {
        code: 'setup-code-for-tests',
        email: 'r@example.com',
        name: 'Rae',
        password: PW,
      })
    ).status,
  ).toBe(200);
  for (const [c, name, role] of [
    [khoi, 'Khoi', 'learner'],
    [viewer, 'Dad', 'viewer'],
  ] as const) {
    const inv = await reviewer.call('members/invite', {
      email: `${name.toLowerCase()}@example.com`,
      name,
      role,
    });
    expect((await c.call('auth/invite', { token: inv.data.token })).data.role).toBe(role);
    expect((await c.call('auth/accept', { token: inv.data.token, password: PW })).status).toBe(200);
    expect((await new Client().call('auth/accept', { token: inv.data.token, password: PW })).status).toBe(
      404,
    );
  }
  for (const [k, c] of Object.entries({ reviewer, khoi, viewer }))
    ids[k] = (await c.call('auth/session')).data.user.id;
  expect((await reviewer.call('workspaces/personal/setup', {})).status).toBe(200);
  expect((await reviewer.call('workspaces/practice/setup', {})).status).toBe(404);
});
afterAll(() => backend.close!());

describe('accounts and roles', () => {
  it('switches among accounts already signed in on this browser', async () => {
    const browser = new Client();
    expect((await browser.call('auth/login', { email: 'r@example.com', password: PW })).status).toBe(200);
    expect((await browser.call('auth/session')).data.user.role).toBe('reviewer');
    expect((await browser.call('auth/switch', { userId: ids.khoi })).status).toBe(403);
    expect((await browser.call('auth/login', { email: 'khoi@example.com', password: PW })).status).toBe(200);
    const asLearner = await browser.call('auth/session');
    expect(asLearner.data.user.role).toBe('learner');
    expect(asLearner.data.accounts.map((a: { role: string }) => a.role).sort()).toEqual([
      'learner',
      'reviewer',
    ]);
    expect((await browser.call('auth/switch', { userId: ids.reviewer })).status).toBe(403);
    expect((await browser.call('auth/login', { email: 'r@example.com', password: PW })).status).toBe(200);
    expect((await browser.call('auth/session')).data.user.role).toBe('reviewer');
    expect((await browser.call('auth/switch', { userId: ids.khoi })).status).toBe(200);
    expect((await browser.call('auth/session')).data.user).toMatchObject({
      id: ids.khoi,
      role: 'learner',
    });
    const stranger = new Client();
    expect((await stranger.call('auth/switch', { userId: ids.reviewer })).status).toBe(403);
    expect((await browser.call('auth/logout', {})).status).toBe(200);
    const after = await browser.call('auth/session');
    expect(after.data.user).toBeFalsy();
    expect(after.data.accounts.map((a: { id: string }) => a.id)).toEqual([ids.reviewer]);
    expect((await browser.call('auth/switch', { userId: ids.reviewer })).status).toBe(200);
    expect((await browser.call('auth/session')).data.user.role).toBe('reviewer');
  });

  it('requires sign-in', async () => {
    const anon = new Client();
    expect((await anon.call('workspaces/personal/state')).status).toBe(401);
    expect((await anon.call('workspaces/practice/state')).status).toBe(401);
    expect((await anon.call('auth/login', { email: 'khoi@example.com', password: 'nope' })).status).toBe(401);
    expect(
      (
        await anon.call('auth/setup', {
          code: 'setup-code-for-tests',
          email: 'x@example.com',
          name: 'X',
          password: PW,
        })
      ).status,
    ).toBe(409);
  });

  it('lets Khoi check in and request, but not approve', async () => {
    const before = (await khoi.ledger('personal')).wallet.available;
    const r = await khoi.cmd('personal', 'checkin.set', {
      date: '2026-12-05',
      habitId: 'G001',
      status: 'Done',
    });
    expect(r.status).toBe(200);
    expect(r.data.result.delta).toBeGreaterThan(0);
    await khoi.cmd('personal', 'checkin.set', { date: '2026-12-05', habitId: 'G001', status: null });
    expect((await khoi.ledger('personal')).wallet.available).toBe(before);
    const pending = await khoi.cmd('personal', 'purchase.request', { rewardId: 'R001' });
    expect(pending.status).toBe(200);
    expect((await khoi.cmd('personal', 'purchase.approve', { key: pending.data.result.id })).status).toBe(
      403,
    );
    expect((await khoi.cmd('personal', 'purchase.cancel', { key: pending.data.result.id })).status).toBe(200);
    expect(
      (await khoi.cmd('personal', 'purchase.decline', { key: pending.data.result.id, reason: 'No' })).status,
    ).toBe(403);
    expect((await khoi.cmd('personal', 'habit.create', { name: 'x', points: 5 })).status).toBe(403);
    expect((await khoi.cmd('personal', 'goal.select', { rewardId: 'R001' })).status).toBe(200);
    expect((await khoi.call('members')).status).toBe(403);
    expect((await khoi.call('workspaces/personal/backup')).status).toBe(403);
    expect((await khoi.call('workspaces/practice/state')).status).toBe(404);
  });

  it('keeps viewers read-only', async () => {
    const s = await viewer.call('workspaces/personal/state');
    expect(s.status).toBe(200);
    expect(s.data.imports).toEqual([]);
    expect(
      (await viewer.cmd('personal', 'checkin.set', { date: '2026-12-05', habitId: 'G001', status: 'Done' }))
        .status,
    ).toBe(403);
    expect((await viewer.call('workspaces/practice/state')).status).toBe(404);
  });

  it('enforces row-level security in Postgres', async () => {
    const count = async (u: string | null, t: string) =>
      Number((await backend.asUser(u, `SELECT count(*) AS c FROM public.${t}`))[0].c);
    expect(await count(ids.viewer, 'khoi_checkins')).toBeGreaterThan(0);
    expect(await count(ids.viewer, 'khoi_imports')).toBe(0);
    expect(await count(ids.khoi, 'khoi_legacy_schedule')).toBe(0);
    expect(await count(ids.reviewer, 'khoi_legacy_schedule')).toBeGreaterThanOrEqual(0);
    expect(await count(ids.viewer, 'khoi_members')).toBe(1);
    const stranger = await backend.createUser('stranger@example.com', PW);
    expect(await count(stranger, 'khoi_checkins')).toBe(0);
    await expect(count(null, 'khoi_checkins')).rejects.toThrow();
    await expect(
      backend.asUser(ids.reviewer, `UPDATE public.khoi_checkins SET status='Done'`),
    ).rejects.toThrow();
    await expect(backend.asUser(ids.khoi, `SELECT public.khoi_admin('member.list')`)).rejects.toThrow();
    await expect(
      backend.asUser(ids.khoi, `SELECT public.khoi_rpc($1, 'me')`, ['x'.repeat(40)]),
    ).rejects.toThrow();

    // Even through the server gateway, Postgres refuses writes outside a role.
    const token = decodeURIComponent(khoi.jar.get('khoi_at')!);
    const snap = await backend.rpc(token, 'load', {
      workspace: 'personal',
      tables: ['purchases', 'bonus_tasks', 'rewards'],
    });
    const reward = snap.rewards[0];
    const commit = (t: string, changes: any, settings = snap.workspace) =>
      backend.rpc(t, 'commit', {
        workspace: 'personal',
        expected: snap.workspace.revision,
        settings,
        changes,
      });
    await expect(
      commit(token, {
        purchases: {
          upserts: [
            {
              key: 'X900',
              id: 'X900',
              reward_id: reward.id,
              quoted_name: reward.name,
              quoted_points: reward.cost,
              status: 'Approved',
              requested_by: 'Khoi',
              request_date: '2026-12-05',
              approved_by: 'Khoi',
              approval_date: '2026-12-05',
            },
          ],
          deletes: [],
        },
      }),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      commit(token, {
        bonus_tasks: {
          upserts: [
            {
              id: 'T900',
              date: '2026-12-05',
              name: 'Nope',
              points: 9999,
              category: '',
              definition: '',
              status: 'Approved',
              approved_by: 'Khoi',
            },
          ],
          deletes: [],
        },
      }),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(commit(token, {}, { ...snap.workspace, time_zone: 'UTC' })).rejects.toMatchObject({
      code: 'forbidden',
    });
    const vt = decodeURIComponent(viewer.jar.get('khoi_at')!);
    await expect(commit(vt, {})).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('applies concurrent approvals once', async () => {
    await khoi.cmd('personal', 'checkin.set', { date: '2026-12-05', habitId: 'G001', status: 'Done' });
    const created = await reviewer.cmd('personal', 'reward.save', {
      name: 'Sticker',
      cost: 5,
      category: 'Treat',
      availability: 'Available',
    });
    expect(created.status).toBe(200);
    const rewardId = created.data.result.id;
    const start = (await reviewer.ledger('personal')).wallet.available;
    const req = await khoi.cmd('personal', 'purchase.request', { rewardId });
    expect(req.status).toBe(200);
    const key = req.data.result.id;
    const cost = 5;
    const [a, b] = await Promise.all([
      reviewer.cmd('personal', 'purchase.approve', { key }),
      reviewer.cmd('personal', 'purchase.approve', { key }),
    ]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect((await reviewer.ledger('personal')).wallet.available).toBe(start - cost);
    const requestId = randomUUID();
    const body = { type: 'purchase.refund', requestId, confirmed: true, key, reason: 'Test' };
    await reviewer.call('workspaces/personal/command', body);
    const again = await reviewer.call('workspaces/personal/command', body);
    expect(again.data.result.replayed).toBe(true);
    expect((await reviewer.ledger('personal')).wallet.available).toBe(start);
  });

  it('backs up, restores and keeps family history', async () => {
    await khoi.cmd('personal', 'checkin.set', {
      date: '2026-12-05',
      habitId: 'G001',
      status: 'Done',
      notes: '=SUM(1), "quoted" <b>',
    });
    const before = (await reviewer.ledger('personal')).wallet.available;
    const backup = (await reviewer.call('workspaces/personal/backup')).data;
    await khoi.cmd('personal', 'checkin.set', { date: '2026-12-05', habitId: 'G001', status: null });
    expect((await reviewer.ledger('personal')).wallet.available).not.toBe(before);
    const prev = await reviewer.call('workspaces/personal/restore/preview', backup);
    expect(
      (
        await reviewer.call('workspaces/personal/restore/apply', {
          stageId: prev.data.stageId,
          revision: prev.data.preview.revision,
          confirmed: true,
        })
      ).status,
    ).toBe(200);
    expect((await reviewer.ledger('personal')).wallet.available).toBe(before);
    expect((await reviewer.call('workspaces/practice/backup')).status).toBe(404);
    expect((await reviewer.call('workspaces/practice/reset', { confirmed: true })).status).toBe(404);

    const cross = await reviewer.call('workspaces/personal/import/preview', {
      kind: 'json',
      name: 'p.json',
      snapshot: rawSnapshot('practice'),
    });
    expect(cross.data.code).toBe('cross_profile');
    expect(
      (
        await reviewer.call('workspaces/personal/import/preview', {
          kind: 'xlsx',
          name: 'old.xlsx',
          snapshot: rawSnapshot('personal'),
        })
      ).status,
    ).toBe(400);
    const csv = (await reviewer.call('workspaces/personal/export/checkins.csv')).data as string;
    expect(csv).toContain('"\'=SUM(1), ""quoted"" <b>"');
  });

  it('hardens sessions, input and direct reads', async () => {
    const odd = await api(
      new Request('http://localhost/api/auth/session', { headers: { cookie: 'x=%E0%A4%A' } }),
    );
    expect(odd.status).toBe(200);
    expect((await reviewer.call('workspaces/personal/import/apply', null)).status).toBe(400);
    const badOrigin = await api(
      new Request('http://localhost/api/auth/login', {
        method: 'POST',
        headers: { 'x-khoi': '1', origin: 'null' },
        body: '{}',
      }),
    );
    expect(badOrigin.status).toBeLessThan(500);

    await expect(backend.asUser(ids.viewer, 'SELECT detail FROM public.khoi_actions')).rejects.toThrow();
    await expect(backend.asUser(ids.viewer, 'SELECT request_id FROM public.khoi_actions')).rejects.toThrow();
    expect(
      (await backend.asUser(ids.viewer, 'SELECT summary FROM public.khoi_actions')).length,
    ).toBeGreaterThan(0);

    await khoi.cmd('personal', 'checkin.set', { date: '2026-12-05', habitId: 'G001', status: 'Done' });
    const token = decodeURIComponent(khoi.jar.get('khoi_at')!);
    const snap = await backend.rpc(token, 'load', {
      workspace: 'personal',
      tables: ['purchases', 'checkins', 'days'],
    });
    const commit = (changes: any) =>
      backend.rpc(token, 'commit', {
        workspace: 'personal',
        expected: snap.workspace.revision,
        settings: snap.workspace,
        changes,
      });
    await expect(
      commit({
        purchases: {
          upserts: [
            {
              key: 'X901',
              id: 'X901',
              reward_id: 'R001',
              quoted_name: 'Test',
              quoted_points: 1,
              status: 'Requested',
              requested_by: 'Khoi',
              request_date: '2026-12-05',
            },
          ],
          deletes: [],
        },
      }),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      commit({
        checkins: {
          upserts: [
            {
              ...snap.checkins[0],
              date: '2026-12-04',
              day_id: 'D20261204',
              entry_id: 'L99999',
              captured_points: 999,
            },
          ],
          deletes: [],
        },
      }),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      commit({
        days: {
          upserts: [{ ...snap.days[0], date: '2026-12-04', day_id: 'D20261204', perfect_rate: 999 }],
          deletes: [],
        },
      }),
    ).rejects.toMatchObject({ code: 'forbidden' });

    // A note on an unmarked day, then a mark, passes the learner checks.
    for (const status of [null, 'Done'])
      expect(
        (
          await khoi.cmd('personal', 'checkin.set', {
            date: '2026-12-05',
            habitId: 'G002',
            status,
            notes: 'n',
          })
        ).status,
      ).toBe(200);
    await khoi.cmd('personal', 'checkin.set', { date: '2026-12-05', habitId: 'G002', status: null });

    const raw = rawSnapshot('personal');
    const prev = await reviewer.call('workspaces/personal/import/preview', {
      kind: 'json',
      name: 'p.json',
      snapshot: raw,
    });
    expect(prev.status).toBe(200);

    const s = (await backend.signIn('khoi@example.com', PW))!;
    const [a, b] = await Promise.all([backend.refresh(s.refreshToken), backend.refresh(s.refreshToken)]);
    expect(a && b).toBeTruthy();

    for (let i = 0; i < 10; i++)
      expect(
        (await viewer.call('auth/password', { current: 'wrong', password: 'another-password' })).status,
      ).toBe(403);
    expect((await viewer.call('auth/password', { current: PW, password: 'another-password' })).status).toBe(
      429,
    );
  });

  it('manages members', async () => {
    expect(
      (await reviewer.call('members/update', { id: ids.reviewer, role: 'viewer', confirmed: true })).status,
    ).toBe(409);
    expect(
      (await reviewer.call('members/update', { id: ids.viewer, disabled: true, confirmed: true })).status,
    ).toBe(200);
    expect((await viewer.call('workspaces/personal/state')).status).toBe(401);
    await reviewer.call('members/update', { id: ids.viewer, disabled: false, confirmed: true });
    expect((await khoi.call('auth/logout', {})).status).toBe(200);
    expect((await khoi.call('workspaces')).status).toBe(401);
  });
});

describe('family workspace listing', () => {
  it('offers only the family workspace', async () => {
    const list = (await reviewer.call('workspaces')).data.workspaces;
    expect(list).toHaveLength(1);
    expect(list[0].profile).toBe('personal');
    expect((await reviewer.call('workspaces/practice/state')).status).toBe(404);
  });
});
