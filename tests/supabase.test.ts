import { PGlite } from '@electric-sql/pglite';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApi } from '../src/server/api';
import { storageError, supabaseBackend, type Session } from '../src/server/backend';
import { supabaseFromEnv } from '../src/server/config';
import { uploadSeeds } from '../src/server/handoff';
import { localBackend, type LocalBackend } from '../src/server/local-backend';
import { HANDOFF_DIR, TEST_CLOCK } from './helpers';

const KEY = 'k'.repeat(40);
let local: LocalBackend;

const session = (s: Session) => ({
  access_token: s.accessToken,
  refresh_token: s.refreshToken,
  expires_at: Math.floor(s.expiresAt / 1000),
  user: { id: s.userId },
});

/** Stands in for Supabase's HTTP endpoints and forwards to the local Postgres. */
const fakeSupabase = (async (input: string, init: RequestInit) => {
  const url = new URL(input);
  const h = init.headers as Record<string, string>;
  const body = init.body ? JSON.parse(init.body as string) : {};
  const bearer = h.authorization?.slice(7);
  const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status });
  const as = (role: string, uid: string | null, sql: string, params: unknown[]) =>
    local.pg.transaction(async (tx) => {
      await tx.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [uid ?? '']);
      await tx.exec(`SET LOCAL ROLE ${role}`);
      return (await tx.query<any>(sql, params)).rows[0].r;
    });
  try {
    switch (url.pathname) {
      case '/rest/v1/rpc/khoi_rpc': {
        expect(h.apikey).toBe('anon');
        const uid = await local.verify(bearer!);
        if (!uid) return json({}, 401);
        return json(
          await as('authenticated', uid, 'SELECT public.khoi_rpc($1,$2,$3::jsonb) AS r', [
            body.p_key,
            body.p_op,
            JSON.stringify(body.p_args),
          ]),
        );
      }
      case '/rest/v1/rpc/khoi_admin':
        expect(h.apikey).toBe('service');
        return json(
          await as('service_role', null, 'SELECT public.khoi_admin($1,$2::jsonb) AS r', [
            body.p_op,
            JSON.stringify(body.p_args),
          ]),
        );
      case '/auth/v1/admin/users':
        expect(h.apikey).toBe('service');
        return json({ id: await local.createUser(body.email, body.password) });
      case '/auth/v1/token': {
        const s =
          url.searchParams.get('grant_type') === 'password'
            ? await local.signIn(body.email, body.password)
            : await local.refresh(body.refresh_token);
        return s ? json(session(s)) : json({}, 400);
      }
      case '/auth/v1/user': {
        const id = await local.verify(bearer!);
        return id ? json({ id }) : json({}, 401);
      }
    }
  } catch (e: any) {
    return json({ code: e.code, message: e.message }, 403);
  }
  return json({}, 404);
}) as typeof fetch;

beforeAll(async () => {
  local = await localBackend();
  await local.pg.query('UPDATE khoi_private.server_keys SET key_hash=$1', [
    createHash('sha256').update(KEY).digest('hex'),
  ]);
});
afterAll(() => local.close!());

describe('Supabase connection', () => {
  it('validates configuration', () => {
    expect(supabaseFromEnv({})).toBeNull();
    expect(() => supabaseFromEnv({ SUPABASE_URL: 'https://x.supabase.co' })).toThrow(/KHOI_SERVER_KEY/);
  });

  it('runs the API through the Supabase endpoints', async () => {
    const backend = supabaseBackend(
      { url: 'https://x.supabase.co/', anonKey: 'anon', serviceKey: 'service', serverKey: KEY },
      fakeSupabase,
    );
    await uploadSeeds(backend, HANDOFF_DIR);
    const api = createApi({ backend, clock: TEST_CLOCK, setupCode: 'code' });
    let cookie = '';
    const call = async (path: string, body?: unknown) => {
      const res = await api(
        new Request(`https://app.example/api/index?__path=${path}`, {
          method: body === undefined ? 'GET' : 'POST',
          headers: { 'x-khoi': '1', cookie },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
      );
      const set = res.headers.getSetCookie();
      if (set.length) {
        expect(set[0]).toContain('Secure');
        cookie = set.map((c) => c.split(';')[0]).join('; ');
      }
      return { status: res.status, data: await res.json() };
    };
    expect(
      (
        await call('auth/setup', {
          code: 'code',
          email: 'a@example.com',
          name: 'A',
          password: 'long-password',
        })
      ).status,
    ).toBe(200);
    expect((await call('workspaces/personal/setup', {})).status).toBe(200);
    const r = await call('workspaces/personal/command', {
      type: 'checkin.set',
      requestId: 'r1',
      date: '2026-12-05',
      habitId: 'G001',
      status: 'Done',
    });
    expect(r.data.result.delta).toBeGreaterThan(0);
    // An expired access token is refreshed.
    cookie = cookie.replace(/khoi_at=[^;]*/, 'khoi_at=expired');
    expect((await call('workspaces/personal/state')).status).toBe(200);
    expect(cookie).not.toContain('expired');
  });

  it('separates outages from rejected credentials', async () => {
    const cfg = { url: 'https://x.supabase.co', anonKey: 'anon', serviceKey: 'service', serverKey: KEY };
    const reply = (status: number, body: unknown = {}) =>
      supabaseBackend(cfg, (async () => new Response(JSON.stringify(body), { status })) as typeof fetch);
    await expect(reply(503).verify('t')).rejects.toMatchObject({ code: 'storage' });
    await expect(reply(429).refresh('t')).rejects.toMatchObject({ code: 'storage' });
    await expect(reply(500).signIn('a@b.c', 'p')).rejects.toMatchObject({ code: 'storage' });
    expect(await reply(401).verify('t')).toBeNull();
    await expect(reply(422, { error_code: 'weak_password' }).createUser('a@b.c', 'p')).rejects.toMatchObject({
      code: 'invalid',
    });
    await expect(reply(422, { error_code: 'email_exists' }).createUser('a@b.c', 'p')).rejects.toMatchObject({
      code: 'conflict',
    });
    let url = '';
    await supabaseBackend(cfg, (async (u: string) => {
      url = u;
      return new Response(null, { status: 204 });
    }) as typeof fetch).signOut('t');
    expect(url).toContain('scope=local');
    expect(storageError('22003').status).toBe(400);
  });

  it('applies the migrations as a non-superuser owner', async () => {
    const pg = new PGlite();
    await pg.exec(`
      CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
      CREATE ROLE sb_owner LOGIN CREATEROLE BYPASSRLS;
      CREATE SCHEMA auth;
      CREATE TABLE auth.users (id UUID PRIMARY KEY);
      CREATE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      GRANT USAGE ON SCHEMA auth TO sb_owner;
      GRANT REFERENCES ON auth.users TO sb_owner;
      ALTER SCHEMA public OWNER TO sb_owner;
      GRANT CREATE ON DATABASE postgres TO sb_owner;
      SET ROLE sb_owner;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
    `);
    for (const f of readdirSync('supabase/migrations').sort())
      await pg.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
    const owner = await pg.query<any>(
      `SELECT proowner::regrole::text AS o FROM pg_proc WHERE proname='khoi_rpc'`,
    );
    expect(owner.rows[0].o).toBe('khoi_writer');
    const grants = await pg.query<any>(
      `SELECT has_function_privilege('anon','public.khoi_rpc(text,text,jsonb)','EXECUTE') AS a,
              has_function_privilege('authenticated','public.khoi_admin(text,jsonb)','EXECUTE') AS b,
              has_function_privilege('authenticated','public.khoi_rpc(text,text,jsonb)','EXECUTE') AS c,
              has_table_privilege('authenticated','public.khoi_checkins','UPDATE') AS d`,
    );
    expect(grants.rows[0]).toEqual({ a: false, b: false, c: true, d: false });
    await pg.close();
  });
});

describe('local persistence', () => {
  it('keeps data after reopening and survives a failed commit', async () => {
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const { Store } = await import('../src/server/store');
    const { handoff } = await import('./helpers');
    const dir = mkdtempSync(join(tmpdir(), 'khoi-pg-'));
    let db = await localBackend(dir);
    const id = await db.createUser('p@example.com', 'long-password');
    await db.admin('member.bootstrap', { user_id: id, email: 'p@example.com', display_name: 'P' });
    let token = (await db.signIn('p@example.com', 'long-password'))!.accessToken;
    let store = new Store(db, TEST_CLOCK);
    await store.write(token, 'personal', (w) =>
      w.applyImport(handoff.snapshot('personal', w.today()), { actor: 'P', kind: 'setup' }),
    );
    const before = await store.read(token, 'personal', (w) => w.ledger().wallet.available);
    const cmd = {
      type: 'checkin.set',
      requestId: 'x',
      date: '2026-12-05',
      habitId: 'G001',
      status: 'Done',
    };
    store.failNextCommit = true;
    await expect(
      store.write(token, 'personal', (w) => w.execute(cmd, { name: 'P', role: 'reviewer' })),
    ).rejects.toThrow();
    expect(await store.read(token, 'personal', (w) => w.ledger().wallet.available)).toBe(before);
    await store.write(token, 'personal', (w) => w.execute(cmd, { name: 'P', role: 'reviewer' }));
    const after = await store.read(token, 'personal', (w) => w.ledger().wallet.available);
    expect(after).toBeGreaterThan(before!);
    await db.close!();
    db = await localBackend(dir);
    token = (await db.signIn('p@example.com', 'long-password'))!.accessToken;
    store = new Store(db, TEST_CLOCK);
    expect(await store.read(token, 'personal', (w) => w.ledger().wallet.available)).toBe(after);
    await db.close!();
    rmSync(dir, { recursive: true, force: true });
  });
});
