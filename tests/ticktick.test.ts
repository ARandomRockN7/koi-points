import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApi } from '../src/server/api';
import { uploadSeeds } from '../src/server/handoff';
import { tickTickFromEnv } from '../src/server/integrations';
import { TokenBox } from '../src/server/integrations/credentials';
import { parseTime, TickTickClient, toTask } from '../src/server/integrations/ticktick/client';
import { localBackend, type LocalBackend } from '../src/server/local-backend';
import { provision } from './accounts';
import { HANDOFF_DIR } from './helpers';

const PW = 'correct horse battery';
const TOKEN = 'mock-access-token-value';
const KEY = 'k'.repeat(40);
const TT = 'workspaces/personal/integrations/ticktick';

let now = Date.parse('2026-12-05T20:00:00Z');
const clock = () => new Date(now);
const advance = (ms = 60_000) => (now += ms);
const ttTime = (ms: number) => new Date(ms).toISOString().replace('Z', '+0000');

/** An in-memory stand-in for the TickTick Open API. */
class MockTickTick {
  tasks = new Map<string, any>();
  calls: { method: string; path: string; body?: any }[] = [];
  revoked: string[] = [];
  fail: number | null = null;
  token = TOKEN;

  add(id: string, extra: Record<string, unknown> = {}) {
    const t = { id, projectId: 'school', title: `Assignment ${id}`, status: 0, kind: 'TEXT', ...extra };
    this.tasks.set(id, t);
    return t;
  }
  complete(id: string, at = now) {
    Object.assign(this.tasks.get(id), { status: 2, completedTime: ttTime(at) });
  }

  fetch = (async (input: any, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    const path = url.pathname;
    const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status });
    if (url.host === 'ticktick.com' && path === '/oauth/token') {
      const form = new URLSearchParams(String(init.body));
      this.calls.push({ method, path, body: Object.fromEntries(form) });
      if (form.get('code') !== 'good-code') return json({ error: 'invalid_grant' }, 400);
      return json({ access_token: this.token, expires_in: 180 * 86400, scope: 'tasks:read' });
    }
    if (url.host !== 'api.ticktick.com') throw new Error(`Unexpected host ${url.host}`);
    if (path === '/oauth/revoke') {
      this.revoked.push(String((init.body as FormData).get('token')));
      return new Response('');
    }
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    this.calls.push({ method, path, body });
    if (this.fail) return json({}, this.fail);
    if ((init.headers as any).authorization !== `Bearer ${this.token}`) return json({}, 401);
    const all = [...this.tasks.values()];
    if (path === '/open/v1/project')
      return json([
        { id: 'school', name: 'School' },
        { id: 'math', name: 'Math' },
        { id: 'home', name: 'Home' },
        { id: 'old', name: 'Old', closed: true },
      ]);
    if (path === '/open/v1/task/completed' && method === 'POST') {
      const a = parseTime(body.startDate)!.getTime();
      const b = parseTime(body.endDate)!.getTime();
      return json(
        all
          .filter((t) => t.status === 2 && body.projectIds.includes(t.projectId))
          .filter((t) => {
            const c = parseTime(t.completedTime)!.getTime();
            return c >= a && c <= b;
          })
          .slice(0, 200),
      );
    }
    let m = path.match(/^\/open\/v1\/project\/(\w+)\/data$/);
    if (m) return json({ tasks: all.filter((t) => t.projectId === m![1] && t.status === 0) });
    m = path.match(/^\/open\/v1\/project\/(\w+)\/task\/(\w+)$/);
    if (m) {
      const t = this.tasks.get(m[2]);
      return t && t.projectId === m[1] ? json(t) : json({}, 404);
    }
    throw new Error(`Unexpected TickTick call ${method} ${path}`);
  }) as typeof fetch;
}

const mock = new MockTickTick();
const cfg = { clientId: 'client', clientSecret: 'secret', encryptionKey: KEY, fetch: mock.fetch };
let backend: LocalBackend;
let api: ReturnType<typeof createApi>;

class Client {
  jar = new Map<string, string>();
  constructor(private handler = () => api) {}
  async call(path: string, body?: unknown) {
    const res = await this.handler()(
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
    return {
      status: res.status,
      data: text ? JSON.parse(text) : null,
      location: res.headers.get('location'),
    };
  }
  cmd(type: string, args: any = {}) {
    return this.call('workspaces/personal/command', {
      type,
      requestId: randomUUID(),
      confirmed: true,
      ...args,
    });
  }
  async state() {
    return (await this.call('workspaces/personal/state')).data;
  }
}

const reviewer = new Client();
const khoi = new Client();
const viewer = new Client();
let habitId: string;

async function connect(c: Client) {
  const { data } = await c.call(`${TT}/connect`, {});
  const url = new URL(data.url);
  const state = url.searchParams.get('state')!;
  return {
    url,
    state,
    finish: (who = c, code = 'good-code') => who.call(`tt/cb?state=${state}&code=${code}`),
  };
}
const sync = async (c = khoi) => {
  advance();
  return c.call(`${TT}/sync`, {});
};
const markOn = async (date: string) =>
  (await reviewer.state()).data.checkins.find((c: any) => c.date === date && c.habitId === habitId)?.status ??
  null;

beforeAll(async () => {
  backend = await localBackend();
  await uploadSeeds(backend, HANDOFF_DIR);
  api = createApi({ backend, clock, setupCode: 'setup-code-for-tests', secureCookies: false, ticktick: cfg });
  await provision(backend, { email: 'r@example.com', password: PW, name: 'Rae', role: 'reviewer' });
  await provision(backend, { email: 'khoi@example.com', password: PW, name: 'Khoi', role: 'learner' });
  await provision(backend, { email: 'dad@example.com', password: PW, name: 'Dad', role: 'viewer' });
  await reviewer.call('auth/login', { email: 'r@example.com', password: PW, entry: 'observer' });
  await khoi.call('auth/login', { email: 'khoi@example.com', password: PW, entry: 'khoi' });
  await viewer.call('auth/login', { email: 'dad@example.com', password: PW, entry: 'observer' });
  await reviewer.call('workspaces/personal/setup', {});
  habitId = (await reviewer.cmd('habit.create', { name: 'Homework', points: 10, category: 'School' })).data
    .result.id;
});
afterAll(() => backend.close!());

describe('TickTick configuration', () => {
  it('stays off until every credential is present', async () => {
    expect(tickTickFromEnv({})).toBeNull();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(tickTickFromEnv({ TICKTICK_CLIENT_ID: 'a', TICKTICK_CLIENT_SECRET: 'b' })).toBeNull();
    warn.mockRestore();
    expect(
      tickTickFromEnv({ TICKTICK_CLIENT_ID: 'a', TICKTICK_CLIENT_SECRET: 'b', TICKTICK_ENCRYPTION_KEY: KEY }),
    ).toMatchObject({ clientId: 'a' });
    const off = createApi({ backend, clock });
    const c = new Client(() => off);
    c.jar = reviewer.jar;
    expect((await c.call('workspaces')).data.integrations).toEqual([]);
    expect((await c.call(TT)).status).toBe(404);
  });

  it('encrypts tokens and rejects tampering', () => {
    const box = new TokenBox(KEY, 'ticktick');
    const sealed = box.seal(TOKEN);
    expect(sealed).not.toContain(TOKEN);
    expect(box.open(sealed)).toBe(TOKEN);
    expect(new TokenBox('z'.repeat(40), 'ticktick').open(sealed)).toBeNull();
    expect(new TokenBox(KEY, 'other').open(sealed)).toBeNull();
    expect(box.open(sealed.slice(0, -4) + 'AAAA')).toBeNull();
  });

  it('normalizes tasks', () => {
    const base = { id: 't1', projectId: 'p1', title: 'Read', status: 0 };
    expect(toTask({ ...base, kind: 'NOTE' }, 'UTC')).toBeNull();
    expect(toTask({ ...base, parentId: 'x' }, 'UTC')).toBeNull();
    expect(toTask({ ...base, id: '../x' }, 'UTC')).toBeNull();
    const t = toTask(
      { ...base, dueDate: '2026-12-07T00:00:00.000+0000', isAllDay: true, timeZone: 'UTC' },
      'America/Los_Angeles',
    );
    expect(t?.dueDate).toBe('2026-12-07');
  });

  it('splits the range when 200 completions come back', async () => {
    const m = new MockTickTick();
    const start = Date.parse('2026-12-01T00:00:00Z');
    for (let i = 0; i < 250; i++) {
      m.add(`t${i}`);
      m.complete(`t${i}`, start + i * 60_000);
    }
    const client = new TickTickClient({ ...cfg, fetch: m.fetch });
    const out = await client.completed(TOKEN, ['school'], start, start + 86400_000, 'UTC');
    expect(out).toHaveLength(250);
  });
});

describe('TickTick sync', () => {
  it('is limited to Khoi and reviewers in the Family workspace', async () => {
    expect((await reviewer.call('workspaces')).data.integrations).toEqual(['ticktick']);
    expect((await viewer.call(TT)).status).toBe(403);
    expect((await viewer.call(`${TT}/connect`, {})).status).toBe(403);
    expect((await reviewer.call('workspaces/practice/integrations/ticktick')).status).toBe(404);
    expect((await khoi.call(`${TT}/lists`)).status).toBe(403);
  });

  it('connects with a one-time, user-bound OAuth state and stores the token encrypted', async () => {
    const c = await connect(khoi);
    expect(c.url.origin + c.url.pathname).toBe('https://ticktick.com/oauth/authorize');
    expect(c.url.searchParams.get('scope')).toBe('tasks:read');
    expect(c.url.searchParams.get('redirect_uri')).toBe('http://localhost/api/tt/cb');
    expect((await c.finish(reviewer)).location).toBe('/?ticktick=failed#family');
    expect((await c.finish()).location).toBe('/?ticktick=connected#family');
    expect((await c.finish()).location).toBe('/?ticktick=failed#family');
    const row = (await backend.pg.query<any>('SELECT token_cipher FROM khoi_private.integrations')).rows[0];
    expect(row.token_cipher).toMatch(/^v1\./);
    expect(row.token_cipher).not.toContain(TOKEN);
    const status = (await khoi.call(TT)).data;
    expect(status).toMatchObject({ connected: true, connectedBy: 'Khoi' });
    expect(JSON.stringify(status)).not.toContain(row.token_cipher);
    const id = (await reviewer.call('auth/session')).data.user.id;
    await expect(backend.asUser(id, 'SELECT * FROM khoi_private.integrations')).rejects.toThrow();
    await expect(
      backend.asUser(id, `SELECT public.khoi_integration('integration.get', '{"provider":"ticktick"}')`),
    ).rejects.toThrow();
  });

  it('lets only a reviewer configure syncing from today onward', async () => {
    expect((await sync()).status).toBe(409);
    expect((await reviewer.call(`${TT}/lists`)).data.lists.map((l: any) => l.id)).toEqual([
      'school',
      'math',
      'home',
    ]);
    const body = { listIds: ['school', 'math'], habitId, startDate: '2026-12-05' };
    expect((await khoi.call(`${TT}/configure`, body)).status).toBe(403);
    expect((await reviewer.call(`${TT}/configure`, { ...body, startDate: '2026-12-01' })).status).toBe(400);
    expect((await reviewer.call(`${TT}/configure`, { ...body, listIds: ['nope'] })).status).toBe(400);
    expect((await reviewer.call(`${TT}/configure`, body)).status).toBe(200);
  });

  it('marks the habit done once per day from Khoi’s sync', async () => {
    mock.add('a1');
    mock.add('a2');
    mock.add('h1', { projectId: 'home' });
    mock.add('n1', { kind: 'NOTE' });
    mock.add('before');
    mock.complete('before', Date.parse('2026-12-04T20:00:00Z'));
    mock.complete('h1');
    mock.complete('n1');
    expect((await sync()).data.result.marked).toBe(0);
    expect(await markOn('2026-12-05')).toBeNull();
    mock.complete('a1');
    mock.complete('a2');
    const r = await sync();
    expect(r.status).toBe(200);
    expect(r.data.result.marked).toBe(1);
    expect(await markOn('2026-12-05')).toBe('Done');
    const s = await reviewer.state();
    const action = s.actions.find((a: any) => a.entityId === `2026-12-05|${habitId}`);
    expect(action.detail).toMatchObject({ source: 'ticktick' });
    expect(action.summary).not.toContain('Assignment');
    expect((await khoi.call(`${TT}/sync`, {})).data.result.skipped).toBe(true);
  });

  it('leaves a cleared day cleared and keeps existing marks', async () => {
    await khoi.cmd('checkin.set', { date: '2026-12-05', habitId, status: null });
    mock.add('a3');
    mock.complete('a3');
    expect((await sync()).data.result.marked).toBe(0);
    expect(await markOn('2026-12-05')).toBeNull();

    advance(86400_000);
    await khoi.cmd('checkin.set', { date: '2026-12-06', habitId, status: 'Missed' });
    mock.add('b1');
    mock.complete('b1');
    expect((await sync()).data.result.marked).toBe(0);
    expect(await markOn('2026-12-06')).toBe('Missed');
  });

  it('leaves days without completions unrecorded', async () => {
    advance(2 * 86400_000);
    await sync();
    expect(await markOn('2026-12-07')).toBeNull();
    expect(await markOn('2026-12-08')).toBeNull();
  });

  it('sends linked assignments to bonus approval only', async () => {
    mock.add('essay', {
      dueDate: '2026-12-10T08:00:00.000+0000',
      isAllDay: true,
      timeZone: 'America/Los_Angeles',
    });
    mock.add('daily', { repeatFlag: 'RRULE:FREQ=DAILY' });
    const cands = (await reviewer.call(`${TT}/candidates`)).data.tasks.map((t: any) => t.id);
    expect(cands).toContain('essay');
    expect(cands).not.toContain('daily');
    const body = {
      listId: 'school',
      taskId: 'essay',
      name: 'History essay',
      points: 40,
      requestId: randomUUID(),
    };
    expect((await khoi.call(`${TT}/link`, body)).status).toBe(403);
    expect((await reviewer.call(`${TT}/link`, { ...body, taskId: 'daily' })).status).toBe(400);
    expect((await reviewer.call(`${TT}/link`, { ...body, listId: 'home', taskId: 'h1' })).status).toBe(400);
    const r = await reviewer.call(`${TT}/link`, body);
    expect(r.status).toBe(200);
    const id = r.data.result.id;
    expect((await reviewer.call(`${TT}/link`, body)).data.result.replayed).toBe(true);
    expect((await reviewer.call(`${TT}/link`, { ...body, requestId: randomUUID() })).status).toBe(409);

    mock.tasks.get('essay').projectId = 'math';
    expect((await sync()).status).toBe(200);
    mock.complete('essay');
    const done = await sync();
    expect(done.data.result).toMatchObject({ marked: 0, bonuses: 1 });
    const s = await reviewer.state();
    expect(s.data.bonusTasks.find((t: any) => t.id === id)).toMatchObject({
      status: 'Done',
      approvedBy: null,
    });
    expect(await markOn('2026-12-08')).toBeNull();
    expect(done.data.status.links[0]).toMatchObject({ id: 'essay', dueDate: '2026-12-10' });

    mock.tasks.get('essay').status = 0;
    const reopened = await sync();
    expect(reopened.data.result.flagged).toBe(1);
    expect(reopened.data.status.flags[0]).toMatchObject({ id: 'essay', flag: 'Reopened in TickTick' });
    expect((await reviewer.state()).data.bonusTasks.find((t: any) => t.id === id).status).toBe('Done');
    expect((await khoi.call(`${TT}/dismiss`, { id: 'essay' })).status).toBe(403);
    expect((await reviewer.call(`${TT}/dismiss`, { id: 'essay' })).data.status.flags).toEqual([]);
    mock.complete('essay');
    expect((await sync()).data.result).toMatchObject({ marked: 0, bonuses: 0, flagged: 0 });
  });

  it('counts repeating tasks toward the habit and flags deleted ones', async () => {
    mock.complete('daily');
    mock.add('c1');
    mock.complete('c1');
    expect((await sync()).data.result.marked).toBe(1);
    mock.tasks.get('daily').status = 0;
    mock.tasks.delete('c1');
    const r = await sync();
    expect(r.data.status.flags.map((f: any) => f.id)).toEqual(['c1']);
    expect(await markOn('2026-12-08')).toBe('Done');
  });

  it('keeps links in backups and the token out of them', async () => {
    const backup = (await reviewer.call('workspaces/personal/backup')).data;
    expect(backup.body.tables.integration_links.length).toBeGreaterThan(3);
    const text = JSON.stringify(backup);
    expect(text).not.toContain(TOKEN);
    expect(text).not.toContain('token_cipher');
    const vid = (await viewer.call('auth/session')).data.user.id;
    expect(await backend.asUser(vid, 'SELECT * FROM public.khoi_integration_links')).toEqual([]);
  });

  it('stops rechecking links whose bonus task was cancelled or finished', async () => {
    const link = async (taskId: string) => {
      mock.add(taskId);
      const r = await reviewer.call(`${TT}/link`, {
        listId: 'school',
        taskId,
        name: taskId,
        points: 10,
        requestId: randomUUID(),
      });
      expect(r.status).toBe(200);
      return r.data.result.id as string;
    };
    const checked = async () => {
      mock.calls.length = 0;
      expect((await sync()).status).toBe(200);
      return mock.calls.map((c) => c.path.split('/').at(-1));
    };
    const cancelled = await link('dropped');
    const finished = await link('early');
    expect(await checked()).toEqual(expect.arrayContaining(['dropped', 'early']));
    expect((await reviewer.cmd('task.cancel', { id: cancelled })).status).toBe(200);
    expect((await khoi.cmd('task.progress', { id: finished, status: 'Done' })).status).toBe(200);
    const after = await checked();
    expect(after).not.toContain('dropped');
    expect(after).not.toContain('early');
    await khoi.cmd('task.progress', { id: finished, status: 'In progress' });
    expect(await checked()).toContain('early');
  });

  it('counts changed sync settings only from the day of the change', async () => {
    advance(86400_000);
    const configure = async (body: object) => {
      const r = await reviewer.call(`${TT}/configure`, body);
      expect(r.status).toBe(200);
      return r.data.status.settings;
    };
    const listIds = ['school', 'math', 'home'];
    const added = await configure({ listIds, habitId, startDate: '2026-12-05' });
    expect(added.startDate).toBe('2026-12-05');
    expect(added.lists.find((l: any) => l.id === 'home').since).toBe('2026-12-09');
    expect(added.lists.find((l: any) => l.id === 'school').since).toBeUndefined();
    mock.add('h2', { projectId: 'home' });
    mock.complete('h2', Date.parse('2026-12-07T20:00:00Z'));
    expect((await sync()).data.result.marked).toBe(0);
    expect(await markOn('2026-12-07')).toBeNull();
    const kept = await configure({ listIds, habitId, startDate: '2026-12-05' });
    expect(kept.lists.find((l: any) => l.id === 'home').since).toBe('2026-12-09');

    const other = 'G001';
    const switched = await configure({ listIds, habitId: other, startDate: '2026-12-05' });
    expect(switched.startDate).toBe('2026-12-09');
    expect(switched.lists.every((l: any) => !l.since)).toBe(true);
    expect((await sync()).data.result.marked).toBe(0);
    const s = await reviewer.state();
    expect(s.data.checkins.filter((c: any) => c.habitId === other && c.status)).toEqual([]);

    await reviewer.call(`${TT}/pause`, {});
    advance(86400_000);
    const resumed = await configure({ listIds, habitId: other, startDate: '2026-12-09' });
    expect(resumed.startDate).toBe('2026-12-10');
  });

  it('only reads from TickTick', () => {
    for (const c of mock.calls)
      if (c.method !== 'GET') expect(['/oauth/token', '/open/v1/task/completed']).toContain(c.path);
  });

  it('reports outages and expired access, then disconnects', async () => {
    mock.fail = 429;
    const r = await sync();
    expect(r.status).toBe(502);
    expect((await khoi.call(TT)).data.lastError).toMatch(/slow down/);
    mock.fail = 401;
    expect((await sync()).data.code).toBe('integration_expired');
    expect((await khoi.call(TT)).data.needsReconnect).toBe(true);
    advance(10 * 60_000);
    expect((await khoi.call(`${TT}/sync`, { auto: true })).data.result.skipped).toBe(true);
    mock.fail = null;
    expect((await (await connect(khoi)).finish()).location).toContain('connected');
    expect((await sync()).status).toBe(200);
    expect((await reviewer.call(`${TT}/pause`, {})).data.status.settings.enabled).toBe(false);
    expect((await khoi.call(`${TT}/disconnect`, {})).status).toBe(409);
    expect((await khoi.call(`${TT}/disconnect`, { confirmed: true })).data.status.connected).toBe(false);
    expect(mock.revoked).toContain(TOKEN);
  });
});
