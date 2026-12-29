import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApi } from '../src/server/api';
import { uploadSeeds } from '../src/server/handoff';
import { localBackend, type LocalBackend } from '../src/server/local-backend';
import { Ledger } from '../src/domain/scoring';
import { provision } from './accounts';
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
  await provision(backend, { email: 'r@example.com', password: PW, name: 'Rae', role: 'reviewer' });
  await provision(backend, { email: 'khoi@example.com', password: PW, name: 'Khoi', role: 'learner' });
  await provision(backend, { email: 'dad@example.com', password: PW, name: 'Dad', role: 'viewer' });
  expect(
    (await reviewer.call('auth/login', { email: 'r@example.com', password: PW, entry: 'observer' })).status,
  ).toBe(200);
  expect(
    (await khoi.call('auth/login', { email: 'khoi@example.com', password: PW, entry: 'khoi' })).status,
  ).toBe(200);
  expect(
    (await viewer.call('auth/login', { email: 'dad@example.com', password: PW, entry: 'observer' })).status,
  ).toBe(200);
  for (const [k, c] of Object.entries({ reviewer, khoi, viewer }))
    ids[k] = (await c.call('auth/session')).data.user.id;
  for (const p of ['personal', 'practice'])
    expect((await reviewer.call(`workspaces/${p}/setup`, {})).status).toBe(200);
});
afterAll(() => backend.close!());

describe('accounts and roles', () => {
  it('requires sign-in', async () => {
    const anon = new Client();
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
    ).toBe(403);
  });

  it('blocks public account creation and checks the sign-in choice', async () => {
    const before = await backend.admin<number>('member.count');
    for (const path of ['auth/join', 'auth/setup', 'auth/accept']) {
      expect(
        (
          await new Client().call(path, {
            entry: 'observer',
            code: 'setup-code-for-tests',
            token: 'nope',
            name: 'Visitor',
            email: 'visitor@example.com',
            password: PW,
          })
        ).status,
      ).toBe(403);
    }
    expect(await backend.admin<number>('member.count')).toBe(before);
    expect(
      (await new Client().call('auth/login', { email: 'khoi@example.com', password: PW, entry: 'observer' }))
        .status,
    ).toBe(403);
    expect(
      (await new Client().call('auth/login', { email: 'r@example.com', password: PW, entry: 'khoi' })).status,
    ).toBe(403);
  });

  it('lets Khoi check in and request, but not approve', async () => {
    const r = await khoi.cmd('practice', 'checkin.set', {
      date: '2026-11-18',
      habitId: 'G001',
      status: 'Missed',
    });
    expect(r.status).toBe(200);
    expect(r.data.result.delta).toBe(-20);
    await khoi.cmd('practice', 'checkin.set', { date: '2026-11-18', habitId: 'G001', status: 'Done' });
    expect(
      (await khoi.cmd('practice', 'checkin.set', { date: '2026-12-02', habitId: 'G009', status: 'Done' }))
        .status,
    ).toBe(200);
    await khoi.cmd('practice', 'checkin.set', { date: '2026-12-02', habitId: 'G009', status: null });
    expect((await khoi.cmd('practice', 'purchase.approve', { key: 'X004' })).status).toBe(403);
    expect((await khoi.cmd('practice', 'task.approve', { id: 'T004' })).status).toBe(403);
    expect((await khoi.cmd('practice', 'habit.create', { name: 'x', points: 5 })).status).toBe(403);
    const req = await khoi.cmd('practice', 'purchase.request', { rewardId: 'R001' });
    expect(req.status).toBe(200);
    expect((await khoi.cmd('practice', 'purchase.cancel', { key: req.data.result.id })).status).toBe(200);
    expect((await khoi.cmd('practice', 'goal.select', { rewardId: 'R002' })).status).toBe(200);
    await khoi.cmd('practice', 'goal.select', { rewardId: 'R001' });
    expect((await khoi.call('members')).status).toBe(403);
    expect((await khoi.call('workspaces/practice/backup')).status).toBe(403);
  });

  it('keeps viewers read-only', async () => {
    const s = await viewer.call('workspaces/practice/state');
    expect(s.status).toBe(200);
    expect(s.data.imports).toEqual([]);
    expect(
      (await viewer.cmd('practice', 'checkin.set', { date: '2026-12-02', habitId: 'G001', status: 'Done' }))
        .status,
    ).toBe(403);
    expect((await viewer.call('workspaces/practice/reset', { confirmed: true })).status).toBe(403);
  });

  it('enforces row-level security in Postgres', async () => {
    const count = async (u: string | null, t: string) =>
      Number((await backend.asUser(u, `SELECT count(*) AS c FROM public.${t}`))[0].c);
    expect(await count(ids.viewer, 'khoi_checkins')).toBeGreaterThan(700);
    expect(await count(ids.viewer, 'khoi_imports')).toBe(0);
    expect(await count(ids.khoi, 'khoi_legacy_schedule')).toBe(0);
    expect(await count(ids.reviewer, 'khoi_legacy_schedule')).toBe(26520);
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
      workspace: 'practice',
      tables: ['purchases', 'bonus_tasks'],
    });
    const x4 = snap.purchases.find((p: any) => p.key === 'X004');
    const commit = (t: string, changes: any, settings = snap.workspace) =>
      backend.rpc(t, 'commit', {
        workspace: 'practice',
        expected: snap.workspace.revision,
        settings,
        changes,
      });
    await expect(
      commit(token, {
        purchases: {
          upserts: [{ ...x4, status: 'Approved', approved_by: 'Khoi', approval_date: '2026-12-05' }],
          deletes: [],
        },
      }),
    ).rejects.toMatchObject({ code: 'forbidden' });
    const t4 = snap.bonus_tasks.find((t: any) => t.id === 'T004');
    await expect(
      commit(token, { bonus_tasks: { upserts: [{ ...t4, points: 9999 }], deletes: [] } }),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(commit(token, {}, { ...snap.workspace, time_zone: 'UTC' })).rejects.toMatchObject({
      code: 'forbidden',
    });
    const vt = decodeURIComponent(viewer.jar.get('khoi_at')!);
    await expect(commit(vt, {})).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('applies concurrent approvals once', async () => {
    const [a, b] = await Promise.all([
      reviewer.cmd('practice', 'purchase.approve', { key: 'X004' }),
      reviewer.cmd('practice', 'purchase.approve', { key: 'X004' }),
    ]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect((await reviewer.ledger('practice')).wallet.available).toBe(5224);
    const requestId = randomUUID();
    const body = { type: 'purchase.refund', requestId, confirmed: true, key: 'X004', reason: 'Test' };
    await reviewer.call('workspaces/practice/command', body);
    const again = await reviewer.call('workspaces/practice/command', body);
    expect(again.data.result.replayed).toBe(true);
    expect((await reviewer.ledger('practice')).wallet.available).toBe(5424);
  });

  it('backs up, restores, imports and resets with isolation', async () => {
    await khoi.cmd('personal', 'checkin.set', {
      date: '2026-12-05',
      habitId: 'G001',
      status: 'Done',
      notes: '=SUM(1), "quoted" <b>',
    });
    const backup = (await reviewer.call('workspaces/practice/backup')).data;
    await reviewer.call('workspaces/practice/reset', { confirmed: true });
    expect((await reviewer.ledger('practice')).wallet.available).toBe(5424);
    expect((await reviewer.ledger('personal')).wallet.available).toBe(10);
    const prev = await reviewer.call('workspaces/practice/restore/preview', backup);
    expect(prev.data.preview.counts.purchases).toBe(5);
    expect(
      (
        await reviewer.call('workspaces/practice/restore/apply', {
          stageId: prev.data.stageId,
          revision: prev.data.preview.revision,
          confirmed: true,
        })
      ).status,
    ).toBe(200);
    expect((await reviewer.ledger('practice')).data.purchases).toHaveLength(5);
    expect((await reviewer.call('workspaces/personal/restore/preview', backup)).status).toBe(409);

    const cross = await reviewer.call('workspaces/personal/import/preview', {
      kind: 'json',
      name: 'p.json',
      snapshot: rawSnapshot('practice'),
    });
    expect(cross.data.code).toBe('cross_profile');
    const csv = (await reviewer.call('workspaces/personal/export/checkins.csv')).data as string;
    expect(csv).toContain('"\'=SUM(1), ""quoted"" <b>"');
  });

  it('exports workspace records and keeps testing writes off the live record', async () => {
    expect((await khoi.call('workspaces/personal/export')).status).toBe(403);
    const liveBefore = (await reviewer.call('workspaces/personal/export')).data;
    expect(liveBefore.format).toBe('khoi-points-export');
    expect(liveBefore.workspace).toBe('live');
    expect(Array.isArray(liveBefore.habits)).toBe(true);
    expect(liveBefore.points).toHaveProperty('available');
    const testingBefore = (await reviewer.ledger('practice')).data.habits.length;
    const created = await reviewer.cmd('practice', 'habit.create', {
      name: 'Testing only habit',
      points: 5,
      startDate: '2026-12-05',
    });
    expect(created.status).toBe(200);
    expect((await reviewer.ledger('practice')).data.habits.length).toBe(testingBefore + 1);
    const liveAfter = (await reviewer.call('workspaces/personal/export')).data;
    expect(liveAfter.habits.some((h: { name: string }) => h.name === 'Testing only habit')).toBe(false);
    expect(liveAfter.habits.length).toBe(liveBefore.habits.length);
    const testingExport = (await reviewer.call('workspaces/practice/export')).data;
    expect(testingExport.workspace).toBe('testing');
    expect(testingExport.habits.some((h: { name: string }) => h.name === 'Testing only habit')).toBe(true);
  });

  it('hardens sessions, input and direct reads', async () => {
    const odd = await api(
      new Request('http://localhost/api/auth/session', { headers: { cookie: 'x=%E0%A4%A' } }),
    );
    expect(odd.status).toBe(200);
    expect((await reviewer.call('workspaces/practice/import/apply', null)).status).toBe(400);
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

    const token = decodeURIComponent(khoi.jar.get('khoi_at')!);
    const snap = await backend.rpc(token, 'load', {
      workspace: 'practice',
      tables: ['purchases', 'checkins', 'days'],
    });
    const commit = (changes: any) =>
      backend.rpc(token, 'commit', {
        workspace: 'practice',
        expected: snap.workspace.revision,
        settings: snap.workspace,
        changes,
      });
    const x = snap.purchases.find((p: any) => p.status === 'Cancelled');
    await expect(
      commit({
        purchases: {
          upserts: [
            { ...x, key: 'X900', id: 'X900', status: 'Requested', cancelled_date: null, quoted_points: 1 },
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
          await khoi.cmd('practice', 'checkin.set', {
            date: '2026-12-03',
            habitId: 'G002',
            status,
            notes: 'n',
          })
        ).status,
      ).toBe(200);
    await khoi.cmd('practice', 'checkin.set', { date: '2026-12-03', habitId: 'G002', status: null });

    const raw = rawSnapshot('practice');
    raw.checkins[0].capturedPoints = 20;
    const prev = await reviewer.call('workspaces/practice/import/preview', {
      kind: 'json',
      name: 'p.json',
      snapshot: raw,
    });
    const proj = await reviewer.call('workspaces/practice/import/project', {
      stageId: prev.data.stageId,
      replace: [prev.data.preview.conflicts[0].id],
    });
    expect(proj.data.projectedBalance).toBe(prev.data.preview.projectedBalance + 10);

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
    expect((await viewer.call('workspaces/practice/state')).status).toBe(401);
    await reviewer.call('members/update', { id: ids.viewer, disabled: false, confirmed: true });
    expect((await khoi.call('auth/logout', {})).status).toBe(200);
    expect((await khoi.call('workspaces')).status).toBe(401);
  });
});

describe('practice without handoff data', () => {
  it('resets to the first imported file', async () => {
    const saved = { api, backend };
    backend = await localBackend();
    api = createApi({ backend, clock: TEST_CLOCK, setupCode: 'setup-code-for-tests' });
    try {
      const c = new Client();
      await provision(backend, { email: 'r@example.com', password: PW, name: 'Rae', role: 'reviewer' });
      await c.call('auth/login', { email: 'r@example.com', password: PW, entry: 'observer' });
      const prev = await c.call('workspaces/practice/import/preview', {
        kind: 'json',
        name: 'p.json',
        snapshot: rawSnapshot('practice'),
      });
      const applied = await c.call('workspaces/practice/import/apply', {
        stageId: prev.data.stageId,
        revision: prev.data.preview.revision,
        confirmed: true,
      });
      expect(applied.status).toBe(200);
      const list = (await c.call('workspaces')).data.workspaces;
      expect(list.find((w: any) => w.profile === 'practice').handoff).toBe(true);
      await c.cmd('practice', 'checkin.set', { date: '2026-11-18', habitId: 'G001', status: 'Missed' });
      expect((await c.call('workspaces/practice/reset', { confirmed: true })).status).toBe(200);
      expect((await c.ledger('practice')).wallet.available).toBe(5424);
    } finally {
      await backend.close!();
      ({ api, backend } = saved);
    }
  });
});
