import { PGlite } from '@electric-sql/pglite';
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import m1 from '../../supabase/migrations/20261228000000_khoi_schema.sql';
import m2 from '../../supabase/migrations/20261228000100_khoi_gateway.sql';
import m3 from '../../supabase/migrations/20261228000200_khoi_hardening.sql';
import m4 from '../../supabase/migrations/20261228000300_khoi_integrations.sql';
import m5 from '../../supabase/migrations/20261230000000_khoi_avatar.sql';
import m6 from '../../supabase/migrations/20261230120000_khoi_reward_requests.sql';
import m7 from '../../supabase/migrations/20261231020000_khoi_projects.sql';
import m8 from '../../supabase/migrations/20261231030000_khoi_week_start.sql';
import m9 from '../../supabase/migrations/20261231040000_khoi_habit_sharing.sql';
import m10 from '../../supabase/migrations/20261231120000_khoi_decline_reason.sql';
import m11 from '../../supabase/migrations/20261231180000_khoi_schedule_look.sql';
import m12 from '../../supabase/migrations/20270101120000_khoi_habit_proof.sql';
import m13 from '../../supabase/migrations/20270101180000_khoi_review_gifts.sql';
import m14 from '../../supabase/migrations/20270101200000_khoi_task_assign.sql';
import { DomainError } from '../domain/types';
import { adminFn, storageError, type Backend, type Session } from './backend';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const hashPassword = (pw: string) => {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(pw, salt, 32).toString('hex')}`;
};
const checkPassword = (pw: string, stored: string) => {
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(scryptSync(pw, salt, 32), Buffer.from(hash, 'hex'));
};

/** Minimal stand-in for the Supabase platform objects the migrations rely on. */
const PLATFORM = `
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
CREATE SCHEMA auth;
CREATE TABLE auth.users (id UUID PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL);
CREATE TABLE auth.local_sessions (token_hash TEXT PRIMARY KEY, refresh_hash TEXT UNIQUE NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE, expires_at TIMESTAMPTZ NOT NULL);
CREATE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
CREATE TABLE public.local_migrations (name TEXT PRIMARY KEY);
`;

export interface LocalBackend extends Backend {
  pg: PGlite;
  asUser<T = any>(userId: string | null, sql: string, params?: unknown[]): Promise<T[]>;
}

export async function localBackend(dir?: string): Promise<LocalBackend> {
  if (dir) mkdirSync(dir, { recursive: true });
  const pg = new PGlite(dir);
  await pg.waitReady;
  const ready = await pg.query(`SELECT to_regclass('public.local_migrations') AS t`);
  if (!(ready.rows[0] as any).t) await pg.exec(PLATFORM);
  for (const [name, sql] of [
    ['20261228000000', m1],
    ['20261228000100', m2],
    ['20261228000200', m3],
    ['20261228000300', m4],
    ['20261230000000', m5],
    ['20261230120000', m6],
    ['20261231020000', m7],
    ['20261231030000', m8],
    ['20261231040000', m9],
    ['20261231120000', m10],
    ['20261231180000', m11],
    ['20270101120000', m12],
    ['20270101180000', m13],
    ['20270101200000', m14],
  ]) {
    const done = await pg.query('SELECT 1 FROM public.local_migrations WHERE name=$1', [name]);
    if (done.rows.length) continue;
    await pg.transaction(async (tx) => {
      await tx.exec(sql);
      await tx.query('INSERT INTO public.local_migrations VALUES ($1)', [name]);
    });
  }
  const serverKey = randomBytes(32).toString('hex');
  await pg.query(
    'INSERT INTO khoi_private.server_keys (id, key_hash) VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET key_hash = EXCLUDED.key_hash',
    [sha(serverKey)],
  );

  const q = async <T = any>(sql: string, params: unknown[] = []) => (await pg.query<T>(sql, params)).rows;

  async function asRole<T>(role: string, userId: string | null, sql: string, params: unknown[] = []) {
    return pg.transaction(async (tx) => {
      await tx.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [userId ?? '']);
      await tx.exec(`SET LOCAL ROLE ${role}`);
      return (await tx.query<T>(sql, params)).rows;
    });
  }
  const wrap = async <T>(fn: () => Promise<T>) => {
    try {
      return await fn();
    } catch (e: any) {
      if (e instanceof DomainError) throw e;
      if (e.code !== '42501') console.error('Local storage error', e.code, e.message);
      throw storageError(e.code, e.message);
    }
  };
  const verify = async (token: string) =>
    (
      await q('SELECT user_id FROM auth.local_sessions WHERE token_hash=$1 AND expires_at > now()', [
        sha(token),
      ])
    )[0]?.user_id ?? null;
  const issue = async (userId: string): Promise<Session> => {
    const accessToken = randomBytes(32).toString('hex');
    const refreshToken = randomBytes(32).toString('hex');
    const expiresAt = Date.now() + 12 * 3600 * 1000;
    await q('INSERT INTO auth.local_sessions VALUES ($1,$2,$3,$4)', [
      sha(accessToken),
      sha(refreshToken),
      userId,
      new Date(expiresAt).toISOString(),
    ]);
    return { accessToken, refreshToken, expiresAt, userId };
  };

  // Concurrent requests may present the same refresh token; share one result briefly.
  const refreshed = new Map<string, { until: number; session: Promise<Session | null> }>();

  return {
    kind: 'local',
    pg,
    asUser: (userId, sql, params = []) => asRole(userId ? 'authenticated' : 'anon', userId, sql, params),
    async rpc(token, op, args = {}) {
      const uid = await verify(token);
      if (!uid) throw new DomainError('Please sign in again.', 'unauthenticated', 401);
      return wrap(
        async () =>
          (
            await asRole<any>('authenticated', uid, 'SELECT public.khoi_rpc($1,$2,$3::jsonb) AS r', [
              serverKey,
              op,
              JSON.stringify(args),
            ])
          )[0].r,
      );
    },
    admin: (op, args = {}) =>
      wrap(
        async () =>
          (
            await asRole<any>('service_role', null, `SELECT public.${adminFn(op)}($1,$2::jsonb) AS r`, [
              op,
              JSON.stringify(args),
            ])
          )[0].r,
      ),
    async signIn(email, password) {
      const u = (await q('SELECT id, password_hash FROM auth.users WHERE email=$1', [email]))[0];
      return u && checkPassword(password, u.password_hash) ? issue(u.id) : null;
    },
    async refresh(refreshToken) {
      const key = sha(refreshToken);
      const recent = refreshed.get(key);
      if (recent && recent.until > Date.now()) return recent.session;
      const session = (async () => {
        const s = (
          await q('DELETE FROM auth.local_sessions WHERE refresh_hash=$1 RETURNING user_id', [key])
        )[0];
        return s ? issue(s.user_id) : null;
      })();
      for (const [k, v] of refreshed) if (v.until <= Date.now()) refreshed.delete(k);
      refreshed.set(key, { until: Date.now() + 10_000, session });
      return session;
    },
    verify,
    async signOut(token) {
      refreshed.clear();
      await q('DELETE FROM auth.local_sessions WHERE token_hash=$1', [sha(token)]);
    },
    async createUser(email, password) {
      if ((await q('SELECT 1 FROM auth.users WHERE email=$1', [email])).length)
        throw new DomainError('An account with this email already exists.', 'conflict', 409);
      const id = randomUUID();
      await q('INSERT INTO auth.users VALUES ($1,$2,$3)', [id, email, hashPassword(password)]);
      return id;
    },
    async deleteUser(id) {
      await q('DELETE FROM auth.users WHERE id=$1', [id]);
    },
    async setPassword(id, password) {
      await q('UPDATE auth.users SET password_hash=$2 WHERE id=$1', [id, hashPassword(password)]);
      refreshed.clear();
      await q('DELETE FROM auth.local_sessions WHERE user_id=$1', [id]);
    },
    close: () => pg.close(),
  };
}
