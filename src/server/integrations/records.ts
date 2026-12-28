import { randomUUID } from 'node:crypto';
import { isIsoDate, type IsoDate } from '../../domain/dates';
import { isEligible, isValidHabit } from '../../domain/scoring';
import { DomainError, type Profile } from '../../domain/types';
import type { Db } from '../db';
import type { Repo } from '../repo';
import type { Actor, Command, CommandResult } from '../workspace';
import type { ExternalTask, IntegrationLink, IntegrationSettings } from './types';

export interface IntegrationHost {
  profile: Profile;
  db: Db;
  repo: Repo;
  today(): IsoDate;
  now(): string;
  command(cmd: Command, actor: Actor, source: Record<string, string>): CommandResult;
  log(kind: string, actor: Actor, entityId: string, summary: string, detail?: unknown): void;
}

const fail = (msg: string, code = 'invalid', status = 400): never => {
  throw new DomainError(msg, code, status);
};

/** Settings and link records for one provider inside a workspace. */
export class IntegrationRecords {
  constructor(
    readonly host: IntegrationHost,
    readonly provider: string,
    readonly label = provider,
  ) {}

  private get db() {
    return this.host.db;
  }
  private get ws() {
    return this.host.profile;
  }

  settings(): IntegrationSettings | null {
    const r = this.db.get(
      'SELECT * FROM integration_settings WHERE workspace=? AND provider=?',
      this.ws,
      this.provider,
    );
    if (!r) return null;
    let lists = [];
    try {
      const parsed = JSON.parse(r.lists);
      if (Array.isArray(parsed))
        lists = parsed
          .filter((l) => typeof l?.id === 'string')
          .map(({ since, ...l }) => (isIsoDate(since) ? { ...l, since } : l));
    } catch {
      /* A damaged backup row reads as no lists. */
    }
    return { enabled: !!r.enabled, habitId: r.habit_id, lists, startDate: r.start_date };
  }

  links(kind?: string): IntegrationLink[] {
    return this.db
      .all(
        'SELECT * FROM integration_links WHERE workspace=? AND provider=? ORDER BY updated_at, external_id',
        this.ws,
        this.provider,
      )
      .filter((r) => !kind || r.kind === kind)
      .map((r) => ({
        kind: r.kind,
        externalId: r.external_id,
        target: r.target,
        listId: r.list_id,
        title: r.title,
        dueDate: r.due_date,
        completedAt: r.completed_at,
        status: r.status,
        habitId: r.habit_id,
        bonusTaskId: r.bonus_task_id,
        day: r.day,
        handled: !!r.handled,
        flag: r.flag,
        updatedAt: r.updated_at,
      }));
  }

  saveLink(l: IntegrationLink) {
    this.db.insert(
      'integration_links',
      {
        workspace: this.ws,
        provider: this.provider,
        kind: l.kind,
        external_id: l.externalId,
        target: l.target,
        list_id: l.listId,
        title: l.title,
        due_date: l.dueDate,
        completed_at: l.completedAt,
        status: l.status,
        habit_id: l.habitId,
        bonus_task_id: l.bonusTaskId,
        day: l.day,
        handled: l.handled ? 1 : 0,
        flag: l.flag,
        updated_at: l.updatedAt,
      },
      'INSERT OR REPLACE',
    );
  }

  private saveSettings(s: IntegrationSettings) {
    this.db.insert(
      'integration_settings',
      {
        workspace: this.ws,
        provider: this.provider,
        enabled: s.enabled ? 1 : 0,
        habit_id: s.habitId,
        lists: JSON.stringify(s.lists),
        start_date: s.startDate,
      },
      'INSERT OR REPLACE',
    );
  }

  view() {
    const links = this.links('task');
    const bonus = new Map(this.host.repo.tasks().map((t) => [t.id, t]));
    return {
      settings: this.settings(),
      links: links
        .filter((l) => l.target === 'bonus')
        .reverse()
        .map((l) => ({
          id: l.externalId,
          title: l.title,
          dueDate: l.dueDate,
          status: l.status,
          bonusTaskId: l.bonusTaskId,
          bonusName: bonus.get(l.bonusTaskId!)?.name ?? null,
          bonusStatus: bonus.get(l.bonusTaskId!)?.status ?? null,
        })),
      flags: links
        .filter((l) => l.flag)
        .map((l) => ({ id: l.externalId, title: l.title, flag: l.flag, day: l.day, target: l.target })),
      recent: links
        .filter((l) => l.target === 'habit')
        .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''))
        .slice(0, 10)
        .map((l) => ({ id: l.externalId, title: l.title, day: l.day })),
    };
  }

  private reviewer(actor: Actor) {
    if (this.ws !== 'personal')
      fail('Integrations are only available in the Family workspace.', 'forbidden', 403);
    if (actor.role !== 'reviewer') fail('Only a family reviewer can do this.', 'review_required', 403);
    if (!this.host.repo.settings().initialized) fail('Set up this workspace first.', 'not_initialized', 409);
  }

  private changed(actor: Actor, summary: string, detail?: unknown) {
    this.host.log(`${this.provider}.settings`, actor, this.provider, summary, detail);
    this.host.repo.bump();
    return { message: summary };
  }

  configure(s: IntegrationSettings, actor: Actor) {
    this.reviewer(actor);
    return this.db.tx(() => {
      const prev = this.settings();
      if (!s.lists.length) fail('Choose at least one list.');
      if (s.lists.length > 10) fail('Choose up to 10 lists.');
      if (s.habitId !== null) {
        const h = this.host.repo.habits().find((x) => x.id === s.habitId);
        if (!h || !isValidHabit(h)) fail('Choose an active habit.');
      }
      const today = this.host.today();
      let startDate = s.startDate ?? prev?.startDate ?? today;
      if (!isIsoDate(startDate)) fail('Start date must be a valid date.');
      if (startDate !== prev?.startDate && startDate < today)
        fail('The start date must be today or later, so past points stay as they were.', 'retroactive');
      // A new habit or resuming after a pause only counts from today.
      const restarted = !!prev && (prev.habitId !== s.habitId || (!prev.enabled && s.enabled));
      if (restarted && startDate < today) startDate = today;
      const lists = s.lists.map(({ id, name }) => {
        const old = prev?.lists.find((l) => l.id === id);
        const since = !prev || restarted ? undefined : old ? old.since : today;
        return since && since > startDate ? { id, name, since } : { id, name };
      });
      const next = { enabled: s.enabled, habitId: s.habitId, lists, startDate };
      this.saveSettings(next);
      return this.changed(actor, `Saved ${this.label} sync settings.`, next);
    });
  }

  pause(actor: Actor) {
    this.reviewer(actor);
    return this.db.tx(() => {
      const prev = this.settings() ?? fail('Syncing is not set up.', 'state', 409);
      this.saveSettings({ ...prev, enabled: false });
      return this.changed(actor, `Paused ${this.label} syncing.`);
    });
  }

  dismiss(id: unknown, actor: Actor) {
    this.reviewer(actor);
    return this.db.tx(() => {
      const l = this.links('task').find((x) => x.externalId === id);
      if (!l?.flag) return fail('That notice was already cleared.', 'state', 409);
      this.saveLink({ ...l, flag: null, updatedAt: this.host.now() });
      return this.changed(actor, `Cleared a ${this.label} notice.`, { taskId: l.externalId });
    });
  }

  linkBonus(t: ExternalTask, b: { name: unknown; points: unknown; requestId: unknown }, actor: Actor) {
    this.reviewer(actor);
    return this.db.tx(() => {
      const cmd = {
        type: 'task.create',
        requestId: b.requestId as string,
        name: b.name,
        points: b.points,
        category: 'School',
      };
      const source = { source: this.provider, taskId: t.id };
      const prior = this.db.get(
        'SELECT 1 FROM requests WHERE workspace=? AND request_id=?',
        this.ws,
        String(b.requestId),
      );
      if (prior) return this.host.command(cmd, actor, source);
      if (this.links('task').some((l) => l.externalId === t.id))
        fail(`That ${this.label} task is already linked or counted.`, 'conflict', 409);
      const r = this.host.command(cmd, actor, source);
      this.saveLink({
        kind: 'task',
        externalId: t.id,
        target: 'bonus',
        listId: t.listId,
        title: t.title,
        dueDate: t.dueDate,
        completedAt: null,
        status: 'open',
        habitId: null,
        bonusTaskId: r.id!,
        day: null,
        handled: false,
        flag: null,
        updatedAt: this.host.now(),
      });
      return r;
    });
  }

  /** Opens a sync session that applies changes as `actor`. */
  session(actor: Actor) {
    if (this.ws !== 'personal' || actor.role === 'viewer')
      fail('This account cannot sync.', 'forbidden', 403);
    const settings = this.settings();
    if (!settings?.enabled) return fail('Syncing is turned off.', 'integration_setup', 409);
    return new SyncSession(this, settings, actor);
  }
}

/** The operations sync modules may perform on the workspace. */
export class SyncSession {
  readonly today: IsoDate;
  readonly tz: string;
  readonly now: string;
  readonly counts = { marked: 0, bonuses: 0, flagged: 0 };
  changed = false;
  private habits;
  private days: Set<string>;

  constructor(
    readonly records: IntegrationRecords,
    readonly settings: IntegrationSettings,
    private actor: Actor,
  ) {
    const h = records.host;
    this.today = h.today();
    this.tz = h.repo.settings().timeZone;
    this.now = h.now();
    this.habits = new Map(h.repo.habits().map((x) => [x.id, x]));
    this.days = new Set(records.links('day').map((l) => l.externalId));
  }

  save(l: IntegrationLink) {
    this.changed = true;
    this.records.saveLink({ ...l, updatedAt: this.now });
  }

  private run(ref: string, cmd: Omit<Command, 'requestId'>) {
    this.records.host.command({ ...cmd, requestId: randomUUID() } as Command, this.actor, {
      source: this.records.provider,
      taskId: ref,
    });
  }

  habitActive(habitId: string, day: IsoDate) {
    const h = this.habits.get(habitId);
    return !!h && isEligible(h, day);
  }

  /**
   * Records a habit completion once per habit and day. Only an unmarked day is filled in,
   * and a day that was handled before is left alone. Days without a completion stay unrecorded.
   */
  completeHabitDay(habitId: string, day: IsoDate, ref: string) {
    if (day > this.today || !this.habitActive(habitId, day)) return false;
    const key = `${habitId}|${day}`;
    if (this.days.has(key)) return false;
    this.days.add(key);
    const unmarked = (this.records.host.repo.checkin(day, habitId)?.status ?? null) === null;
    if (unmarked) {
      this.run(ref, { type: 'checkin.set', date: day, habitId, status: 'Done' });
      this.counts.marked++;
    }
    this.save({
      kind: 'day',
      externalId: key,
      target: 'habit',
      listId: null,
      title: null,
      dueDate: null,
      completedAt: null,
      status: 'completed',
      habitId,
      bonusTaskId: null,
      day,
      handled: true,
      flag: null,
      updatedAt: this.now,
    });
    return unmarked;
  }

  /** Moves an open bonus task to Done so a reviewer can approve it. */
  finishBonus(id: string, ref: string) {
    const status = this.records.host.repo.tasks().find((t) => t.id === id)?.status;
    if (status !== 'Not started' && status !== 'In progress') return false;
    this.run(ref, { type: 'task.progress', id, status: 'Done' });
    this.counts.bonuses++;
    return true;
  }
}
