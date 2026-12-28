import { randomBytes } from 'node:crypto';
import type { Clock } from '../../domain/dates';
import { DomainError } from '../../domain/types';
import type { Backend, Member } from '../backend';
import { sha256 } from '../repo';
import type { Store } from '../store';
import type { Actor, Workspace } from '../workspace';
import { Credentials, TokenBox, type StoredConnection } from './credentials';
import { Expired } from './errors';
import type { PullContext, SyncModule } from './module';
import { IntegrationRecords } from './records';
import { TaskCompletions } from './task-completions';
import { validRef, type ExternalTask, type TaskSource } from './types';

const AUTO_SYNC_MS = 5 * 60 * 1000;
const MANUAL_SYNC_MS = 15 * 1000;

/** Owns a provider connection and runs its sync modules against the Family workspace. */
export class IntegrationSync {
  private box: TokenBox;
  private creds: Credentials;
  private running = false;
  private modules: SyncModule[];

  constructor(
    readonly client: TaskSource,
    backend: Backend,
    private store: Store,
    private clock: Clock,
    private opts: { encryptionKey: string; redirectUri?: string; callbackPath: string },
    modules: SyncModule[] = [new TaskCompletions(client)],
  ) {
    this.modules = modules;
    this.box = new TokenBox(opts.encryptionKey, client.provider);
    this.creds = new Credentials(backend, client.provider);
  }

  private admin<T = any>(op: string, args: Record<string, unknown> = {}) {
    return this.creds.call<T>(op, args);
  }
  private get label() {
    return this.client.label;
  }
  private records(w: Workspace) {
    return new IntegrationRecords(w.integrationHost(), this.client.provider, this.label);
  }
  private now() {
    return this.clock().toISOString();
  }
  private stored() {
    return this.creds.get();
  }

  redirectFor(origin: string) {
    return this.opts.redirectUri ?? `${origin}${this.opts.callbackPath}`;
  }

  async begin(user: Member, origin: string) {
    const state = randomBytes(24).toString('base64url');
    const redirect = this.redirectFor(origin);
    await this.admin('begin', { state: sha256(state), user: user.user_id, redirect });
    return { state, url: this.client.authorizeUrl(state, redirect) };
  }

  async finish(user: Member, state: string, code: string) {
    const ok = await this.admin<{ redirect: string } | null>('consume', {
      state: sha256(state),
      user: user.user_id,
    });
    if (!ok)
      throw new DomainError(`This ${this.label} connection request expired.`, 'integration_state', 400);
    const { token, ttl } = await this.client.exchange(code, ok.redirect);
    const old = await this.stored();
    const now = this.clock().getTime();
    await this.admin('connect', {
      token_cipher: this.box.seal(token),
      connected_by: user.display_name,
      connected_at: new Date(now).toISOString(),
      expires_at: ttl ? new Date(now + ttl * 1000).toISOString() : null,
    });
    const prev = old && this.box.open(old.token_cipher!);
    if (prev && prev !== token) await this.client.revoke(prev);
  }

  async disconnect() {
    const s = await this.stored();
    const token = s && this.box.open(s.token_cipher!);
    await this.admin('delete');
    if (token) await this.client.revoke(token);
  }

  private async use<T>(fn: (token: string, s: StoredConnection) => Promise<T>): Promise<T> {
    const s = await this.stored();
    if (!s) throw new DomainError(`Connect ${this.label} first.`, 'integration_off', 409);
    if (s.needs_reconnect) throw new Expired(this.label);
    const token = this.box.open(s.token_cipher!);
    try {
      if (!token) throw new Expired(this.label);
      return await fn(token, s);
    } catch (e) {
      if (e instanceof DomainError && e.code.startsWith('integration_'))
        await this.admin('status', {
          token_cipher: s.token_cipher,
          needs_reconnect: e instanceof Expired,
          last_sync_at: this.now(),
          last_error: e.message,
        });
      throw e;
    }
  }

  async status(at: string) {
    const s = await this.stored();
    const local = await this.store.read(at, 'personal', (w) => this.records(w).view());
    const expired = !!s && (s.needs_reconnect || (!!s.expires_at && s.expires_at <= this.now()));
    return {
      connected: !!s,
      needsReconnect: expired,
      connectedBy: s?.connected_by ?? null,
      connectedAt: s?.connected_at ?? null,
      expiresAt: s?.expires_at ?? null,
      lastSyncAt: s?.last_sync_at ?? null,
      lastError: s?.last_error ?? null,
      ...local,
    };
  }

  lists() {
    return this.use((t) => this.client.lists(t));
  }

  private local(at: string) {
    return this.store.read(at, 'personal', (w) => ({
      tz: w.repo.settings().timeZone,
      today: w.today(),
      settings: this.records(w).settings(),
      links: this.records(w).links(),
      bonusStatus: new Map(w.repo.tasks().map((t) => [t.id, t.status as string])),
    }));
  }

  async configure(at: string, actor: Actor, b: any) {
    const available = await this.lists();
    const ids: unknown[] = Array.isArray(b.listIds) ? b.listIds : [];
    const lists = available.filter((l) => ids.includes(l.id));
    if (lists.length !== new Set(ids).size)
      throw new DomainError(`One of those ${this.label} lists is no longer available.`);
    return this.store.write(at, 'personal', (w) =>
      this.records(w).configure(
        { enabled: b.enabled !== false, habitId: b.habitId || null, lists, startDate: b.startDate },
        actor,
      ),
    );
  }

  pause(at: string, actor: Actor) {
    return this.store.write(at, 'personal', (w) => this.records(w).pause(actor));
  }

  dismiss(at: string, actor: Actor, id: unknown) {
    return this.store.write(at, 'personal', (w) => this.records(w).dismiss(id, actor));
  }

  async candidates(at: string) {
    const { tz, settings, links } = await this.local(at);
    if (!settings?.lists.length)
      throw new DomainError(`Choose the ${this.label} lists first.`, 'integration_setup', 409);
    const taken = new Set(links.filter((l) => l.kind === 'task').map((l) => l.externalId));
    return this.use(async (token) => {
      const out: ExternalTask[] = [];
      for (const l of settings.lists)
        for (const t of await this.client.openTasks(token, l.id, tz))
          if (!t.repeating && !taken.has(t.id)) out.push(t);
      return out;
    });
  }

  async link(at: string, actor: Actor, b: any) {
    const { tz, settings } = await this.local(at);
    if (!validRef(b.listId) || !validRef(b.taskId) || !settings?.lists.some((l) => l.id === b.listId))
      throw new DomainError(`Choose a task from one of the selected ${this.label} lists.`);
    const t = await this.use((token) => this.client.task(token, b.listId, b.taskId, tz));
    if (!t || t.id !== b.taskId || t.listId !== b.listId)
      throw new DomainError(`That ${this.label} task could not be found.`, 'not_found', 404);
    if (t.status !== 'open') throw new DomainError(`Only open ${this.label} tasks can be linked.`);
    if (t.repeating) throw new DomainError('Repeating tasks count toward the daily habit instead.');
    return this.store.write(at, 'personal', (w) =>
      this.records(w).linkBonus(
        t,
        { name: b.name || t.title, points: b.points, requestId: b.requestId },
        actor,
      ),
    );
  }

  async sync(at: string, actor: Actor, auto: boolean) {
    const s = await this.stored();
    if (!s) {
      if (auto) return { skipped: true, message: '' };
      throw new DomainError(`Connect ${this.label} first.`, 'integration_off', 409);
    }
    const since = s.last_sync_at ? this.clock().getTime() - Date.parse(s.last_sync_at) : Infinity;
    if (auto && (s.needs_reconnect || since < AUTO_SYNC_MS)) return { skipped: true, message: '' };
    if (!auto && since < MANUAL_SYNC_MS) return { skipped: true, message: `${this.label} was just synced.` };
    if (this.running) return { skipped: true, message: `A ${this.label} sync is already running.` };
    const job = this.runSync(at, actor, auto);
    this.running = true;
    try {
      return await job;
    } finally {
      this.running = false;
    }
  }

  private async runSync(at: string, actor: Actor, auto: boolean) {
    const local = await this.local(at);
    const { settings } = local;
    if (!settings?.enabled || !settings.lists.length) {
      if (auto) return { skipped: true, message: '' };
      throw new DomainError(
        `A family reviewer needs to turn on ${this.label} syncing first.`,
        'integration_setup',
        409,
      );
    }
    return this.use(async (token, s) => {
      const ctx: PullContext = { ...local, settings, token, now: this.clock().getTime() };
      const pulled: unknown[] = [];
      for (const m of this.modules) pulled.push(await m.pull(ctx));
      const counts = await this.store.write(at, 'personal', (w) => {
        const session = this.records(w).session(actor);
        this.modules.forEach((m, i) => m.apply(pulled[i], session));
        if (session.changed) w.repo.bump();
        return session.counts;
      });
      for (const [i, m] of this.modules.entries()) await m.push?.(ctx, pulled[i]);
      await this.admin('status', {
        token_cipher: s.token_cipher,
        last_sync_at: this.now(),
        last_error: null,
      });
      const n = (c: number, one: string, many = `${one}s`) => `${c} ${c === 1 ? one : many}`;
      const parts = [
        counts.marked && `marked ${n(counts.marked, 'day')} done`,
        counts.bonuses && `moved ${n(counts.bonuses, 'bonus task')} to approval`,
        counts.flagged && `found ${n(counts.flagged, 'change')} to review`,
      ].filter(Boolean);
      return {
        skipped: false,
        ...counts,
        message: parts.length ? `${this.label} ${parts.join(', ')}.` : `${this.label} is up to date.`,
      };
    });
  }
}
