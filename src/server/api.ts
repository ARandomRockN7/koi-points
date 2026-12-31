import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { localToday, systemClock, type Clock } from '../domain/dates';
import { checkinOwner, defaultLearnerId, habitForLearner } from '../domain/scoring';
import { DomainError, isProfile, PROFILES, type LearnerRef, type Profile } from '../domain/types';
import { ROLES, type Backend, type Member, type Role, type Session } from './backend';
import { checkinsCsv, purchasesCsv } from './csv';
import { pack, PRACTICE_OPENING_DATE, Seeds, unpack } from './handoff';
import { CALLBACK_PATH, tickTickIntegration, type TickTickConfig } from './integrations';
import { integrationCallback, integrationRoute } from './integrations/routes';
import { sha256 } from './repo';
import { Store } from './store';
import type { Workspace } from './workspace';

export interface ApiOptions {
  backend: Backend;
  clock?: Clock;
  setupCode?: string;
  secureCookies?: boolean;
  ticktick?: TickTickConfig | null;
}

const MAX_BODY = 4 * 1024 * 1024;
const MAX_INFLATED = 60 * 1024 * 1024;

const err = (msg: string, code = 'invalid', status = 400): never => {
  throw new DomainError(msg, code, status);
};

function email(v: unknown) {
  const e = typeof v === 'string' ? v.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 200) err('Enter a valid email address.');
  return e;
}
function password(v: unknown) {
  if (typeof v !== 'string' || v.length < 10) err('Use a password with at least 10 characters.');
  if (Buffer.byteLength(v as string) > 72) err('That password is too long. Use 72 characters or fewer.');
  return v as string;
}
function displayName(v: unknown) {
  const n = typeof v === 'string' ? v.trim() : '';
  if (!n || n.length > 60) err('Enter a name of up to 60 characters.');
  return n;
}
function role(v: unknown): Role {
  if (!ROLES.includes(v as Role)) err('Choose a role.');
  return v as Role;
}

function cookies(req: Request) {
  const out: Record<string, string> = {};
  for (const part of (req.headers.get('cookie') ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    try {
      out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      // Ignore a malformed cookie.
    }
  }
  return out;
}

async function readJson(req: Request): Promise<any> {
  const buf = Buffer.from(await req.arrayBuffer());
  if (buf.length > MAX_BODY) err('This upload is too large.', 'too_large', 413);
  if (!buf.length) return {};
  try {
    const raw =
      req.headers.get('x-khoi-encoding') === 'gzip'
        ? gunzipSync(buf, { maxOutputLength: MAX_INFLATED })
        : buf;
    const body = JSON.parse(raw.toString('utf8'));
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('shape');
    return body;
  } catch {
    return err('The request could not be read.');
  }
}

export function createApi(opts: ApiOptions) {
  const { backend } = opts;
  const clock = opts.clock ?? systemClock;
  const store = new Store(backend, clock);
  const seeds = new Seeds(backend);
  const ticktick = opts.ticktick ? tickTickIntegration(opts.ticktick, store, clock) : null;
  const secure = opts.secureCookies ?? true;
  const opening = (p: Profile) => (p === 'practice' ? PRACTICE_OPENING_DATE : null);

  const cookie = (name: string, value: string, maxAge: number) =>
    `${name}=${encodeURIComponent(value)}; Path=/api; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
  const sessionCookies = (s: Session) => [
    cookie('khoi_at', s.accessToken, Math.max(60, Math.floor((s.expiresAt - Date.now()) / 1000))),
    cookie('khoi_rt', s.refreshToken, 30 * 86400),
  ];
  const clearCookies = () => [cookie('khoi_at', '', 0), cookie('khoi_rt', '', 0)];

  async function throttle(key: string, limit = 10) {
    if ((await backend.admin<number>('attempt.check', { key })) >= limit)
      err('Too many attempts. Wait 15 minutes and try again.', 'rate_limited', 429);
  }

  async function createAccount(mail: string, pw: string, link: (id: string) => Promise<boolean>) {
    const id = await backend.createUser(mail, pw);
    let ok = false;
    try {
      ok = await link(id);
    } finally {
      if (!ok) await backend.deleteUser(id);
    }
    if (!ok) err('This link is no longer valid.', 'conflict', 409);
    return id;
  }

  async function familyLearners(): Promise<LearnerRef[]> {
    const members = await backend.admin<Member[]>('member.list');
    return members
      .filter((m) => m.role === 'learner' && !m.disabled)
      .map((m) => ({ id: m.user_id, name: m.display_name }));
  }

  function view(w: Workspace, m: Member) {
    const s = w.state();
    if (m.role === 'reviewer') return s;
    const learnerId =
      m.role === 'learner' ? m.user_id : defaultLearnerId(s.data.learners, s.data.settings.learnerName);
    const habits =
      m.role === 'learner' ? s.data.habits.filter((h) => habitForLearner(h, learnerId)) : s.data.habits;
    const habitIds = new Set(habits.map((h) => h.id));
    const checkins =
      m.role === 'learner'
        ? s.data.checkins.filter(
            (c) =>
              habitIds.has(c.habitId) &&
              checkinOwner(c, defaultLearnerId(s.data.learners, s.data.settings.learnerName)) === learnerId,
          )
        : s.data.checkins;
    const actions = s.actions.filter((a) =>
      ['checkin', 'purchase', 'bonusTask', 'habit', 'reward'].includes(a.entity),
    );
    return {
      ...s,
      data: { ...s.data, habits, checkins },
      actions:
        m.role === 'viewer'
          ? actions.filter((a) => a.delta !== null).map((a) => ({ ...a, detail: null, requestId: null }))
          : actions,
      purchaseActions:
        m.role === 'viewer'
          ? s.purchaseActions.map((a) => ({ ...a, detail: null, requestId: null }))
          : s.purchaseActions,
      quarantine: [],
      imports: [],
    };
  }

  return async function handle(req: Request): Promise<Response> {
    const setCookies: string[] = [];
    const respond = (status: number, data: unknown, headers: Record<string, string> = {}) => {
      const h = new Headers({ 'content-type': 'application/json', 'cache-control': 'no-store', ...headers });
      for (const c of setCookies) h.append('set-cookie', c);
      let body: string | Uint8Array = typeof data === 'string' ? data : JSON.stringify(data);
      if (body.length > 512 * 1024 && req.headers.get('x-khoi-accept') === 'gzip') {
        body = new Uint8Array(gzipSync(body));
        h.set('x-khoi-encoding', 'gzip');
        h.set('content-type', 'application/octet-stream');
      }
      return new Response(body as BodyInit, { status, headers: h });
    };

    try {
      const url = new URL(req.url);
      const path = url.searchParams.get('__path') ?? url.pathname.replace(/^\/api\/?/, '');
      const parts = path.split('/').filter(Boolean);
      const method = req.method;
      if (method !== 'GET' && method !== 'POST') err('Method not allowed.', 'method', 405);
      if (method === 'POST') {
        if (req.headers.get('x-khoi') !== '1') err('Missing app header.', 'forbidden', 403);
        const origin = req.headers.get('origin');
        const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? url.host;
        if (origin && (!URL.canParse(origin) || new URL(origin).host !== host))
          err('Cross-site request blocked.', 'forbidden', 403);
      }
      const route = parts.join('/');
      const ip = (req.headers.get('x-forwarded-for') ?? 'local').split(',')[0].trim();

      if (route === 'health') return respond(200, { ok: true, storage: backend.kind });

      // Resolve the session, refreshing an expired access token.
      const jar = cookies(req);
      let token: string | null = jar.khoi_at ?? null;
      let userId = token ? await backend.verify(token) : null;
      if (!userId && jar.khoi_rt && route !== 'auth/login') {
        const s = await backend.refresh(jar.khoi_rt);
        if (s) {
          token = s.accessToken;
          userId = s.userId;
          setCookies.push(...sessionCookies(s));
        } else setCookies.push(...clearCookies());
      }
      const member = userId ? await backend.admin<Member | null>('member.get', { user_id: userId }) : null;
      const me = member && !member.disabled ? member : null;

      if (route === 'auth/session' && method === 'GET') {
        const needsSetup = (await backend.admin<number>('member.count')) === 0;
        return respond(200, {
          user: me && {
            id: me.user_id,
            email: me.email,
            name: me.display_name,
            role: me.role,
            photo: me.avatar ?? null,
          },
          needsSetup,
          setupEnabled: needsSetup && !!opts.setupCode,
          storage: backend.kind,
        });
      }
      if (route === 'auth/login' && method === 'POST') {
        const b = await readJson(req);
        const mail = email(b.email);
        const key = `login:${sha256(mail)}`;
        await throttle(key);
        await throttle(`ip:${sha256(ip)}`, 40);
        const s = typeof b.password === 'string' ? await backend.signIn(mail, b.password) : null;
        const m = s ? await backend.admin<Member | null>('member.get', { user_id: s.userId }) : null;
        if (!s || !m || m.disabled) {
          if (s) await backend.signOut(s.accessToken);
          await backend.admin('attempt.fail', { key });
          await backend.admin('attempt.fail', { key: `ip:${sha256(ip)}` });
          err('That email and password did not match a family account.', 'bad_login', 401);
        }
        await backend.admin('attempt.clear', { key });
        setCookies.push(...sessionCookies(s!));
        return respond(200, {
          user: {
            id: m!.user_id,
            email: m!.email,
            name: m!.display_name,
            role: m!.role,
            photo: m!.avatar ?? null,
          },
        });
      }
      if (route === 'auth/logout' && method === 'POST') {
        if (token && userId) await backend.signOut(token);
        setCookies.splice(0, setCookies.length, ...clearCookies());
        return respond(200, { ok: true });
      }
      if (route === 'auth/setup' && method === 'POST') {
        const b = await readJson(req);
        await throttle('setup');
        if (!opts.setupCode) err('Setup is not enabled on this server.', 'forbidden', 403);
        const given = Buffer.from(sha256(String(b.code ?? '')));
        if (!timingSafeEqual(given, Buffer.from(sha256(opts.setupCode!)))) {
          await backend.admin('attempt.fail', { key: 'setup' });
          err('That setup code is not correct.', 'forbidden', 403);
        }
        if ((await backend.admin<number>('member.count')) > 0)
          err('Setup is already complete.', 'conflict', 409);
        const mail = email(b.email),
          pw = password(b.password),
          name = displayName(b.name);
        await createAccount(mail, pw, (id) =>
          backend.admin('member.bootstrap', { user_id: id, email: mail, display_name: name }),
        );
        setCookies.push(...sessionCookies((await backend.signIn(mail, pw))!));
        return respond(200, { ok: true });
      }
      if (route === 'auth/invite' && method === 'POST') {
        const b = await readJson(req);
        await throttle(`invite:${sha256(ip)}`);
        const inv = await backend.admin('invite.get', { token_hash: sha256(String(b.token ?? '')) });
        if (!inv) {
          await backend.admin('attempt.fail', { key: `invite:${sha256(ip)}` });
          err('This invitation is invalid or has expired.', 'not_found', 404);
        }
        return respond(200, { email: inv.email, name: inv.display_name, role: inv.role });
      }
      if (route === 'auth/accept' && method === 'POST') {
        const b = await readJson(req);
        await throttle(`invite:${sha256(ip)}`);
        const token_hash = sha256(String(b.token ?? ''));
        const inv = await backend.admin('invite.get', { token_hash });
        if (!inv) {
          await backend.admin('attempt.fail', { key: `invite:${sha256(ip)}` });
          err('This invitation is invalid or has expired.', 'not_found', 404);
        }
        const pw = password(b.password);
        await createAccount(inv.email, pw, (id) =>
          backend.admin('invite.accept', { token_hash, user_id: id }),
        );
        setCookies.push(...sessionCookies((await backend.signIn(inv.email, pw))!));
        return respond(200, { ok: true });
      }

      if (ticktick && `/api/${route}` === CALLBACK_PATH && method === 'GET') {
        const outcome = await integrationCallback(ticktick, me, url.searchParams);
        return respond(302, '', { location: `/?ticktick=${outcome}#family` });
      }

      if (!me || !token) err('Please sign in.', 'unauthenticated', 401);
      const user = me!;
      const at = token!;
      const reviewer = () => {
        if (user.role !== 'reviewer') err('Only a reviewer can do this.', 'review_required', 403);
      };
      const confirmed = (b: any) => {
        if (b.confirmed !== true) err('Please confirm this action.', 'confirm_required', 409);
      };

      if (route === 'auth/avatar' && method === 'POST') {
        const b = await readJson(req);
        const photo = b.photo == null || b.photo === '' ? null : String(b.photo);
        if (photo && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo))
          err('Use a JPEG, PNG, or WebP photo.');
        if (photo && photo.length > 300000) err('That photo is too large. Choose a smaller image.');
        await backend.admin('member.avatar', { user_id: user.user_id, avatar: photo });
        return respond(200, {
          user: {
            id: user.user_id,
            email: user.email,
            name: user.display_name,
            role: user.role,
            photo,
          },
        });
      }

      if (route === 'auth/password' && method === 'POST') {
        const b = await readJson(req);
        const key = `password:${user.user_id}`;
        await throttle(key);
        const pw = password(b.password);
        const s = await backend.signIn(user.email, String(b.current ?? ''));
        if (!s) {
          await backend.admin('attempt.fail', { key });
          err('Your current password is not correct.', 'bad_login', 403);
        }
        await backend.admin('attempt.clear', { key });
        await backend.signOut(s!.accessToken);
        await backend.setPassword(user.user_id, pw);
        setCookies.splice(0, setCookies.length, ...sessionCookies((await backend.signIn(user.email, pw))!));
        return respond(200, { ok: true });
      }

      if (parts[0] === 'members') {
        reviewer();
        if (route === 'members' && method === 'GET')
          return respond(200, {
            members: await backend.admin('member.list'),
            invites: await backend.admin('invite.list'),
          });
        const b = await readJson(req);
        if (route === 'members/invite') {
          const mail = email(b.email);
          const members = await backend.admin<Member[]>('member.list');
          if (members.some((m) => m.email === mail))
            err('That person already has an account.', 'conflict', 409);
          const invite = randomBytes(24).toString('base64url');
          await backend.admin('invite.create', {
            id: randomUUID(),
            email: mail,
            display_name: displayName(b.name),
            role: role(b.role),
            token_hash: sha256(invite),
            invited_by: user.user_id,
          });
          return respond(200, { token: invite });
        }
        if (route === 'members/revoke') {
          await backend.admin('invite.revoke', { id: String(b.id) });
          return respond(200, { ok: true });
        }
        if (route === 'members/update') {
          confirmed(b);
          const args: any = { user_id: String(b.id) };
          if (b.role !== undefined) args.role = role(b.role);
          if (b.disabled !== undefined) args.disabled = b.disabled === true;
          await backend.admin('member.update', args);
          return respond(200, { ok: true });
        }
        err('Not found.', 'not_found', 404);
      }

      if (route === 'workspaces' && method === 'GET') {
        const available = new Set(await seeds.list(at));
        const workspaces = [];
        for (const p of PROFILES) {
          const r = await store.revision(at, p);
          workspaces.push({ profile: p, initialized: !!r.initialized, handoff: available.has(p) });
        }
        return respond(200, { workspaces, integrations: ticktick ? ['ticktick'] : [] });
      }
      if (parts[0] !== 'workspaces' || !isProfile(parts[1])) err('Not found.', 'not_found', 404);
      const p = parts[1] as Profile;
      const sub = parts.slice(2).join('/');
      const learners = await familyLearners();
      const state = () =>
        store.read(at, p, (w) => {
          w.setLearners(learners);
          return view(w, user);
        });
      const today = async () => localToday(clock, (await store.revision(at, p)).time_zone);
      const stage = async (kind: string, payload: unknown) => {
        const id = randomBytes(12).toString('hex');
        await backend.rpc(at, 'stage.put', {
          id,
          workspace: p,
          kind,
          payload: pack(JSON.stringify(payload)),
        });
        return id;
      };
      const take = async (id: unknown) => {
        const s = await backend.rpc(at, 'stage.get', { id: String(id) });
        if (!s || s.workspace !== p) err('This preview expired. Choose the file again.', 'stale', 409);
        return { id: s.id as string, kind: s.kind as string, payload: JSON.parse(unpack(s.payload)) };
      };

      if (parts[2] === 'integrations' && parts[3] === 'ticktick') {
        if (!ticktick || p !== 'personal') err('TickTick is not set up on this server.', 'not_found', 404);
        const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? url.host;
        return respond(
          200,
          await integrationRoute(ticktick!, {
            user,
            token: at,
            method,
            action: parts.slice(4).join('/'),
            origin: `${secure ? 'https' : 'http'}://${host}`,
            body: () => readJson(req),
            state,
          }),
        );
      }

      if (method === 'GET') {
        if (sub === 'state') return respond(200, await state());
        if (sub === 'revision') {
          const r = await store.revision(at, p);
          return respond(200, { revision: r.revision, today: localToday(clock, r.time_zone) });
        }
        if (sub === 'backup') {
          reviewer();
          return respond(
            200,
            await store.read(at, p, (w) => {
              w.setLearners(learners);
              return w.backup();
            }),
          );
        }
        if (sub === 'export/checkins.csv' || sub === 'export/purchases.csv') {
          reviewer();
          const csv = await store.read(at, p, (w) => {
            w.setLearners(learners);
            return sub.includes('checkins') ? checkinsCsv(w.ledger()) : purchasesCsv(w.ledger());
          });
          return respond(200, csv, { 'content-type': 'text/csv; charset=utf-8' });
        }
        err('Not found.', 'not_found', 404);
      }

      const b = await readJson(req);
      switch (sub) {
        case 'command': {
          const result = await store.write(at, p, (w) => {
            w.setLearners(learners);
            return w.execute(b, { name: user.display_name, role: user.role, id: user.user_id });
          });
          return respond(200, { result, state: await state() });
        }
        case 'setup': {
          reviewer();
          const n = await seeds.snapshot(at, p, await today());
          await store.write(at, p, (w) => {
            w.setLearners(learners);
            if (w.repo.settings().initialized) err('This workspace is already set up.', 'state', 409);
            w.applyImport(n, { actor: user.display_name, kind: 'setup', openingDate: opening(p) });
          });
          return respond(200, await state());
        }
        case 'import/preview': {
          reviewer();
          const parsed = await seeds.parse(at, b, await today());
          const preview = await store.read(at, p, (w) => {
            w.setLearners(learners);
            return w.previewImport(parsed.normalized, [], parsed.kind);
          });
          return respond(200, { stageId: await stage(parsed.kind, parsed.normalized), preview });
        }
        case 'import/project': {
          reviewer();
          const s = await take(b.stageId);
          if (s.kind === 'restore') err('Wrong preview.');
          const replace = Array.isArray(b.replace) ? b.replace.map(String) : [];
          const preview = await store.read(at, p, (w) => {
            w.setLearners(learners);
            return w.previewImport(s.payload, replace, s.kind);
          });
          return respond(200, { projectedBalance: preview.projectedBalance });
        }
        case 'import/apply': {
          reviewer();
          confirmed(b);
          const s = await take(b.stageId);
          if (s.kind === 'restore') err('Wrong preview.');
          const fresh = !(await store.revision(at, p)).initialized;
          const out = await store.write(at, p, (w) => {
            w.setLearners(learners);
            return w.applyImport(s.payload, {
              actor: user.display_name,
              kind: s.kind,
              replace: Array.isArray(b.replace) ? b.replace : [],
              revision: b.revision,
              openingDate: opening(p),
            });
          });
          if (fresh && p === 'practice') await seeds.rememberPractice(s.payload);
          await backend.rpc(at, 'stage.delete', { id: s.id });
          return respond(200, { ...out, state: await state() });
        }
        case 'import/rollback': {
          reviewer();
          confirmed(b);
          await store.write(at, p, (w) => {
            w.setLearners(learners);
            w.rollbackImport(Number(b.id), user.display_name);
          });
          return respond(200, await state());
        }
        case 'restore/preview': {
          reviewer();
          const preview = await store.read(at, p, (w) => {
            w.setLearners(learners);
            return w.previewRestore(b);
          });
          return respond(200, { stageId: await stage('restore', b), preview });
        }
        case 'restore/apply': {
          reviewer();
          confirmed(b);
          const s = await take(b.stageId);
          if (s.kind !== 'restore') err('Wrong preview.');
          await store.write(at, p, (w) => {
            w.setLearners(learners);
            w.restore(s.payload, user.display_name, b.revision);
          });
          await backend.rpc(at, 'stage.delete', { id: s.id });
          return respond(200, await state());
        }
        case 'reset': {
          reviewer();
          confirmed(b);
          if (p !== 'practice') err('Only the practice workspace can be reset.', 'forbidden', 403);
          const n = await seeds.snapshot(at, 'practice', await today());
          await store.write(at, p, (w) => {
            w.setLearners(learners);
            w.resetPractice(n, user.display_name, PRACTICE_OPENING_DATE);
          });
          return respond(200, await state());
        }
      }
      return err('Not found.', 'not_found', 404);
    } catch (e) {
      if (e instanceof DomainError) return respond(e.status, { error: e.message, code: e.code, ...e.extra });
      console.error('Request failed:', (e as Error).message);
      return respond(500, { error: 'Something went wrong. Please try again.', code: 'server' });
    }
  };
}
