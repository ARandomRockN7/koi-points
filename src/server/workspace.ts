import { randomUUID } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { dayKey, isIsoDate, isValidTimeZone, localToday, type Clock, type IsoDate } from '../domain/dates';
import {
  describeChange,
  fmt,
  isEligible,
  isValidHabit,
  Ledger,
  perfectRateOn,
  rateOn,
  signed,
} from '../domain/scoring';
import {
  AVAILABILITIES,
  DomainError,
  HABIT_TYPES,
  inRange,
  LIMITS,
  PURCHASE_STATUSES,
  type BonusTask,
  type Checkin,
  type Habit,
  type Profile,
  type Purchase,
  type Reward,
} from '../domain/types';
import { Db } from './db';
import { legacyChanges, planImport, writeImport } from './importer';
import type { IntegrationHost } from './integrations/records';
import { DATA_TABLES, OPTIONAL_TABLES, Repo, sha256, stableJson } from './repo';
import { validId, type NormalizedImport } from './snapshot';
import { isPictureValue } from '../shared/pictures';

export const BACKUP_FORMAT = 'khoi-points-backup';
export const BACKUP_VERSION = 1;
export const SCHEMA_VERSION = 4;

export interface Actor {
  name: string;
  role: 'reviewer' | 'learner' | 'viewer';
}

export interface Command {
  type: string;
  requestId: string;
  confirmed?: boolean;
  [k: string]: any;
}

export interface CommandResult {
  message: string;
  delta?: number;
  id?: string;
  replayed?: boolean;
  unchanged?: boolean;
  undo?: Record<string, unknown>;
}

const REVIEW_COMMANDS = new Set([
  'habit.create',
  'habit.update',
  'habit.rate',
  'habit.end',
  'perfect.rate',
  'reward.save',
  'reward.availability',
  'task.create',
  'goal.save',
  'core.save',
  'task.approve',
  'task.reverse',
  'task.cancel',
  'purchase.approve',
  'purchase.fulfill',
  'purchase.refund',
  'purchase.repair',
  'settings.update',
  'quarantine.resolve',
  'points.adjust',
]);

const CONFIRM_COMMANDS = new Set([
  'habit.rate',
  'habit.end',
  'perfect.rate',
  'task.approve',
  'project.approve',
  'task.reverse',
  'task.cancel',
  'purchase.approve',
  'purchase.fulfill',
  'purchase.refund',
  'purchase.repair',
  'reward.availability',
]);

const fail = (msg: string, code = 'invalid', status = 400, extra = {}): never => {
  throw new DomainError(msg, code, status, extra);
};

function clean(v: unknown, label: string) {
  if (typeof v === 'string' && v.includes('\u0000')) fail(`${label} contains an unsupported character.`);
}
function str(v: unknown, label: string, max = 200): string {
  if (typeof v !== 'string' || !v.trim()) fail(`${label} is required.`);
  clean(v, label);
  const s = (v as string).trim();
  if (s.length > max) fail(`${label} is too long.`);
  return s;
}
function opt(v: unknown, label: string, max = 1000): string | null {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string') fail(`${label} must be text.`);
  clean(v, label);
  if ((v as string).length > max) fail(`${label} is too long.`);
  return (v as string).trim() ? (v as string) : null;
}
function pictureOf(v: unknown): string | null {
  if (v === undefined || v === null || v === '') return null;
  if (!isPictureValue(v)) fail('Choose a picture from the list or upload one.');
  return v as string;
}
function int(v: unknown, label: string, range: readonly [number, number]) {
  if (!inRange(v, range)) fail(`${label} must be a whole number from ${fmt(range[0])} to ${fmt(range[1])}.`);
  return v as number;
}
function date(v: unknown, label: string): IsoDate {
  if (!isIsoDate(v)) fail(`${label} must be a valid date.`);
  return v as string;
}
function oneOf<T extends string>(v: unknown, list: readonly T[], label: string): T {
  if (!list.includes(v as T)) fail(`${label} is not valid.`);
  return v as T;
}

export class Workspace {
  readonly db: Db;
  readonly repo: Repo;

  constructor(
    readonly profile: Profile,
    readonly clock: Clock,
  ) {
    this.db = new Db();
    this.repo = new Repo(this.db, profile);
  }

  today() {
    return localToday(this.clock, this.repo.settings().timeZone);
  }
  now() {
    return this.clock().toISOString();
  }
  ledger() {
    return new Ledger(this.repo.load(), this.today());
  }
  close() {
    this.db.close();
  }

  state() {
    const data = this.repo.load();
    return {
      data,
      today: this.today(),
      actions: this.repo.actions(300),
      purchaseActions: this.repo.actions().filter((a) => a.entity === 'purchase' || a.entity === 'bonusTask'),
      quarantine: this.repo.quarantine().filter((q) => !q.resolved),
      imports: this.imports(),
      legacyCount: this.db.get('SELECT COUNT(*) AS c FROM legacy_schedule WHERE workspace=?', this.profile)!
        .c as number,
    };
  }

  imports() {
    return this.db
      .all(
        'SELECT id, kind, source_name, applied_at, actor, summary, rolled_back_at, rollback_snapshot IS NOT NULL AS can_rollback FROM imports WHERE workspace=? ORDER BY id DESC',
        this.profile,
      )
      .map((r) => ({
        id: r.id as number,
        kind: r.kind as string,
        sourceName: r.source_name as string,
        appliedAt: r.applied_at as string,
        actor: r.actor as string | null,
        summary: JSON.parse(r.summary),
        rolledBackAt: r.rolled_back_at as string | null,
        canRollback: !!r.can_rollback && !r.rolled_back_at,
      }));
  }

  execute(cmd: Command, actor: Actor): CommandResult {
    if (!cmd || typeof cmd.type !== 'string') fail('Missing action.');
    const requestId = str(cmd.requestId, 'Request ID', 100);
    if (actor.role === 'viewer') fail('Viewer accounts can only look at progress.', 'read_only', 403);
    if (REVIEW_COMMANDS.has(cmd.type) && actor.role !== 'reviewer')
      fail('Only a family reviewer can do this.', 'review_required', 403);
    if (CONFIRM_COMMANDS.has(cmd.type) && cmd.confirmed !== true)
      fail('Please confirm this action.', 'confirm_required', 409);
    return this.db.tx(() => {
      const prior = this.db.get(
        'SELECT command, result FROM requests WHERE workspace=? AND request_id=?',
        this.profile,
        requestId,
      );
      if (prior) {
        if (prior.command !== cmd.type) fail('This request ID was already used.', 'conflict', 409);
        return { ...JSON.parse(prior.result), replayed: true };
      }
      if (!this.repo.settings().initialized) fail('Set up this workspace first.', 'not_initialized', 409);
      const result = this.dispatch(cmd, actor);
      this.db.insert('requests', {
        workspace: this.profile,
        request_id: requestId,
        command: cmd.type,
        result: JSON.stringify(result),
        created_at: this.now(),
      });
      if (!result.unchanged) this.repo.bump();
      return result;
    });
  }

  private log(
    cmd: Command,
    actor: Actor,
    entity: string,
    entityId: string,
    summary: string,
    extra: { date?: IsoDate; delta?: number; detail?: unknown; kind?: string } = {},
  ) {
    this.repo.addAction({
      kind: extra.kind ?? cmd.type,
      entity,
      entityId,
      actor: actor.name,
      effectiveDate: extra.date ?? this.today(),
      recordedAt: this.now(),
      requestId: cmd.requestId,
      summary,
      delta: extra.delta ?? null,
      detail: this.syncSource ? { ...(extra.detail as object), ...this.syncSource } : extra.detail,
    });
  }

  private habit(id: unknown): Habit {
    return (
      this.repo.habits().find((h) => h.id === id) ?? fail('That habit does not exist.', 'not_found', 404)
    );
  }
  private reward(id: unknown): Reward {
    return (
      this.repo.rewards().find((r) => r.id === id) ?? fail('That reward does not exist.', 'not_found', 404)
    );
  }
  private task(id: unknown): BonusTask {
    return (
      this.repo.tasks().find((t) => t.id === id) ?? fail('That bonus task does not exist.', 'not_found', 404)
    );
  }
  private purchase(key: unknown): Purchase {
    return (
      this.repo.purchases().find((p) => p.key === key) ??
      fail('That purchase does not exist.', 'not_found', 404)
    );
  }
  private notFuture(d: IsoDate, label: string) {
    if (d > this.today()) fail(`${label} cannot be in the future.`, 'future');
    return d;
  }
  /** Returns the perfect-day bonus a new habit starting on `start` would remove. */
  private bonusAtRisk(cmd: Command, start: IsoDate) {
    const day = this.ledger().day(start);
    if (!day.perfect || day.perfectBonus === 0) return 0;
    if (cmd.acknowledgeBonusLoss !== true)
      fail(
        `Starting today removes today’s ${fmt(day.perfectBonus)}-point perfect-day bonus until this habit is done. Confirm, or start tomorrow.`,
        'bonus_loss',
        409,
        { bonus: day.perfectBonus },
      );
    return day.perfectBonus;
  }
  /** True when this long note was the one replaced by the latest change to the entry. */
  private wasNote(d: IsoDate, habitId: string, note: unknown) {
    if (typeof note !== 'string' || note.length <= 280) return false;
    const last = this.db.get(
      "SELECT detail FROM actions WHERE workspace=? AND entity='checkin' AND entity_id=? ORDER BY seq DESC LIMIT 1",
      this.profile,
      `${d}|${habitId}`,
    );
    return !!last?.detail && JSON.parse(last.detail).previousNote === sha256(note);
  }
  private fromToday(d: IsoDate, label: string) {
    if (d < this.today())
      fail(`${label} must be today or later, so past points stay as they were.`, 'retroactive');
    return d;
  }

  private dispatch(cmd: Command, actor: Actor): CommandResult {
    const today = this.today();
    switch (cmd.type) {
      case 'checkin.set': {
        const d = date(cmd.date, 'Date');
        this.notFuture(d, 'A check-in');
        const opening = this.repo.settings().openingDate;
        if (this.profile === 'personal' && opening && d < opening)
          fail(
            `Family tracking starts on ${opening}. Earlier days are not part of the record.`,
            'before_start',
          );
        const h = this.habit(cmd.habitId);
        if (!isEligible(h, d)) fail(`${h.name} is not active on ${d}.`, 'ineligible');
        const status = cmd.status === null ? null : oneOf(cmd.status, ['Done', 'Missed'] as const, 'Outcome');
        const before = this.ledger();
        const prev = this.repo.checkin(d, h.id);
        const notes =
          cmd.notes === undefined
            ? prev
              ? prev.notes
              : (this.repo.legacySlot(d, h.id)?.notes ?? null)
            : opt(
                cmd.notes,
                'Note',
                cmd.restoreNote === true && this.wasNote(d, h.id, cmd.notes) ? 5000 : 280,
              );
        const prevNotes = prev ? prev.notes : (this.repo.legacySlot(d, h.id)?.notes ?? null);
        if ((prev?.status ?? null) === status && prevNotes === notes)
          return { message: `${h.name} is already ${status ?? 'unmarked'}.`, delta: 0, unchanged: true };
        const slot = this.repo.legacySlot(d, h.id);
        let captured = prev?.capturedPoints ?? null;
        if (captured === null && status !== null) captured = before.scheduledPoints(h, d);
        const next: Checkin = {
          date: d,
          habitId: h.id,
          dayId: dayKey(d),
          entryId: prev?.entryId ?? slot?.entryId ?? this.repo.nextId('L', 5),
          status,
          capturedPoints: captured,
          notes,
          sourceCell: prev?.sourceCell ?? null,
          updatedAt: this.now(),
        };
        if (prev && prev.entryId === null) next.entryId = null;
        this.repo.putCheckin(next);
        if (status)
          this.repo.putDay({ dayId: dayKey(d), date: d, perfectRate: perfectRateOn(before.data, d) });
        const after = this.ledger();
        const b = before.day(d),
          a = after.day(d);
        const delta = a.earned - b.earned;
        const message =
          (prev?.status ?? null) === status
            ? `Note saved for ${h.name}.`
            : describeChange(b, a, h.name, status);
        this.log(cmd, actor, 'checkin', `${d}|${h.id}`, message, {
          date: d,
          delta,
          detail: {
            from: prev?.status ?? null,
            to: status,
            capturedPoints: captured,
            ...(prevNotes !== notes && prevNotes && prevNotes.length > 280
              ? { previousNote: sha256(prevNotes) }
              : {}),
          },
        });
        return {
          message,
          delta,
          undo: {
            type: 'checkin.set',
            date: d,
            habitId: h.id,
            status: prev?.status ?? null,
            ...(prevNotes !== notes ? { notes: prevNotes, restoreNote: true } : {}),
          },
        };
      }

      case 'habit.create': {
        const draft = cmd.draft === true;
        const name = str(cmd.name, 'Name', 120);
        const type = oneOf(cmd.habitType ?? 'Habit', HABIT_TYPES, 'Type');
        let points: number | null = null;
        let startDate: IsoDate | null = null;
        if (!draft || cmd.points != null) points = int(cmd.points, 'Points', LIMITS.habitPoints);
        if (!draft || cmd.startDate)
          startDate = this.fromToday(date(cmd.startDate ?? today, 'Start date'), 'Start date');
        const endDate = cmd.endDate ? date(cmd.endDate, 'Last day') : null;
        if (endDate && startDate && endDate < startDate)
          fail('The last day cannot be before the start date.');
        const id = this.repo.nextId('G');
        const habits = this.repo.habits();
        const h: Habit = {
          id,
          name,
          category: opt(cmd.category, 'Category', 60)?.trim() ?? 'General',
          type,
          definition: opt(cmd.definition, 'What counts', 300)?.trim() ?? '',
          startDate,
          endDate,
          notes: opt(cmd.notes, 'Notes'),
          draft,
          sortOrder: Math.max(0, ...habits.map((x) => x.sortOrder)) + 1,
          rates: points ? [{ effectiveDate: startDate ?? today, points, origin: 'app' }] : [],
          picture: pictureOf(cmd.picture),
        };
        const lost = draft ? 0 : this.bonusAtRisk(cmd, startDate!);
        this.repo.putHabit(h);
        const message =
          (draft ? `Saved ${name} as a draft.` : `Added ${name} starting ${startDate}.`) +
          (lost ? ` Today’s ${fmt(lost)}-point perfect-day bonus was removed until ${name} is done.` : '');
        this.log(cmd, actor, 'habit', id, message, { detail: h, ...(lost ? { delta: -lost } : {}) });
        return { message, id, ...(lost ? { delta: -lost } : {}) };
      }

      case 'habit.update': {
        const h = this.habit(cmd.id);
        const next: Habit = {
          ...h,
          name: cmd.name === undefined ? h.name : str(cmd.name, 'Name', 120),
          category:
            cmd.category === undefined
              ? h.category
              : (opt(cmd.category, 'Category', 60)?.trim() ?? 'General'),
          type: cmd.habitType === undefined ? h.type : oneOf(cmd.habitType, HABIT_TYPES, 'Type'),
          definition:
            cmd.definition === undefined
              ? h.definition
              : (opt(cmd.definition, 'What counts', 300)?.trim() ?? ''),
          notes: cmd.notes === undefined ? h.notes : opt(cmd.notes, 'Notes'),
          picture: cmd.picture === undefined ? h.picture : pictureOf(cmd.picture),
        };
        let lost = 0;
        if (h.draft && cmd.activate) {
          const points = int(cmd.points, 'Points', LIMITS.habitPoints);
          const startDate = this.fromToday(date(cmd.startDate ?? today, 'Start date'), 'Start date');
          const endDate = cmd.endDate ? date(cmd.endDate, 'Last day') : null;
          if (endDate && endDate < startDate) fail('The last day cannot be before the start date.');
          lost = this.bonusAtRisk(cmd, startDate);
          Object.assign(next, {
            draft: false,
            startDate,
            endDate,
            rates: [{ effectiveDate: startDate, points, origin: 'app' }],
          });
        }
        this.repo.putHabit(next);
        const message =
          `Updated ${next.name}.` +
          (lost
            ? ` Today’s ${fmt(lost)}-point perfect-day bonus was removed until ${next.name} is done.`
            : '');
        this.log(cmd, actor, 'habit', h.id, message, {
          detail: { before: h, after: next },
          ...(lost ? { delta: -lost } : {}),
        });
        return { message, id: h.id, ...(lost ? { delta: -lost } : {}) };
      }

      case 'habit.rate': {
        const h = this.habit(cmd.id);
        if (!isValidHabit(h)) fail('Finish this draft before changing its points.');
        const points = int(cmd.points, 'Points', LIMITS.habitPoints);
        const eff = this.fromToday(date(cmd.effectiveDate, 'Effective date'), 'The new rate');
        if (eff < h.startDate!) fail('The new rate cannot start before the habit does.');
        if (h.endDate && eff > h.endDate) fail('The habit ends before that date.');
        const old = rateOn(h, eff).points;
        const later = h.rates.filter((r) => r.effectiveDate > eff);
        const rates = [
          ...h.rates.filter((r) => r.effectiveDate < eff),
          { effectiveDate: eff, points, origin: 'app' as const },
          ...later,
        ];
        this.repo.putHabit({ ...h, rates });
        const until = later[0]
          ? ` until ${later[0].effectiveDate}, when it changes to ${fmt(later[0].points)}`
          : '';
        const message = `${h.name} is worth ${fmt(points)} points from ${eff}${until}. Earlier and already recorded marks keep their points.`;
        this.log(cmd, actor, 'habit', h.id, message, {
          date: eff,
          detail: { from: old, to: points, previousRates: h.rates },
        });
        return { message, id: h.id };
      }

      case 'habit.end': {
        const h = this.habit(cmd.id);
        if (!isValidHabit(h)) fail('This habit is a draft.');
        const endDate = date(cmd.endDate, 'Last day');
        if (endDate < h.startDate!) fail('The last day cannot be before the start date.');
        this.fromToday(endDate, 'The last day');
        if (h.endDate && h.endDate < today)
          fail('This habit has already ended. Add a replacement habit instead.', 'retroactive');
        this.repo.putHabit({ ...h, endDate });
        const message = `${h.name} ends after ${endDate}. Its history is kept.`;
        this.log(cmd, actor, 'habit', h.id, message, {
          date: endDate,
          detail: { from: h.endDate, to: endDate },
        });
        return { message, id: h.id };
      }

      case 'perfect.rate': {
        const points = int(cmd.points, 'Perfect-day bonus', LIMITS.perfectRate);
        const eff = this.fromToday(date(cmd.effectiveDate, 'Effective date'), 'The new bonus');
        const ledger = this.ledger();
        if (ledger.day(eff).recorded)
          fail('That day already has check-ins. Choose a later date.', 'retroactive');
        const later = this.repo.perfectRates().find((r) => r.startDate > eff);
        this.repo.deletePerfectRate(eff);
        this.repo.putPerfectRate({ startDate: eff, points });
        this.db.run(
          'DELETE FROM days WHERE workspace=? AND date>=? AND date<?',
          this.profile,
          eff,
          later?.startDate ?? '9999-12-31',
        );
        const until = later ? ` until ${later.startDate}, when it changes to ${fmt(later.points)}` : '';
        const message = `The perfect-day bonus is ${fmt(points)} points from ${eff}${until}.`;
        this.log(cmd, actor, 'settings', 'perfectRate', message, { date: eff, detail: { points } });
        return { message };
      }

      case 'reward.save': {
        const existing = cmd.id ? this.reward(cmd.id) : null;
        const r: Reward = {
          id: existing?.id ?? this.repo.nextId('R'),
          name: str(cmd.name, 'Name', 120),
          category: opt(cmd.category, 'Category', 60)?.trim() ?? 'General',
          cost: int(cmd.cost, 'Cost', LIMITS.rewardCost),
          availability:
            existing?.availability ?? oneOf(cmd.availability ?? 'Available', AVAILABILITIES, 'Availability'),
          notes: opt(cmd.notes, 'Notes'),
          picture: cmd.picture === undefined ? (existing?.picture ?? null) : pictureOf(cmd.picture),
        };
        this.repo.putReward(r);
        const message = existing
          ? `Updated ${r.name}. Existing requests keep their quoted price.`
          : `Added ${r.name}.`;
        this.log(cmd, actor, 'reward', r.id, message, { detail: { before: existing, after: r } });
        return { message, id: r.id };
      }

      case 'reward.availability': {
        const r = this.reward(cmd.id);
        const availability = oneOf(cmd.availability, AVAILABILITIES, 'Availability');
        if (r.availability === 'Retired')
          fail('A retired reward stays retired. Add a new reward instead.', 'state', 409);
        this.repo.putReward({ ...r, availability });
        const message = `${r.name} is now ${availability}.`;
        this.log(cmd, actor, 'reward', r.id, message, { detail: { from: r.availability, to: availability } });
        return { message, id: r.id };
      }

      case 'goal.select': {
        const r = this.reward(cmd.rewardId);
        if (r.availability === 'Retired') fail('That reward is retired.');
        this.repo.updateSettings({ selectedRewardId: r.id });
        const message = `${r.name} is now the goal reward.`;
        this.log(cmd, actor, 'settings', 'goal', message);
        return { message };
      }

      case 'task.create': {
        const t: BonusTask = {
          id: this.repo.nextId('T'),
          date: this.notFuture(date(cmd.date ?? today, 'Date'), 'The task date'),
          name: str(cmd.name, 'Name', 120),
          category: opt(cmd.category, 'Category', 60)?.trim() ?? 'General',
          definition: opt(cmd.definition, 'What counts', 300)?.trim() ?? '',
          points: int(cmd.points, 'Points', LIMITS.taskPoints),
          status: 'Not started',
          approvedBy: null,
          notes: opt(cmd.notes, 'Notes'),
          picture: pictureOf(cmd.picture),
        };
        this.repo.putTask(t);
        const message = `Added bonus task ${t.name}.`;
        this.log(cmd, actor, 'bonusTask', t.id, message, { date: t.date });
        return { message, id: t.id };
      }

      case 'task.progress': {
        const t = this.task(cmd.id);
        const status = oneOf(cmd.status, ['Not started', 'In progress', 'Done'] as const, 'Status');
        if (t.status === 'Approved' || t.status === 'Cancelled')
          fail(`This task is ${t.status}.`, 'state', 409);
        if (t.status === status) return { message: `${t.name} is already ${status}.`, unchanged: true };
        this.repo.putTask({ ...t, status });
        const message =
          status === 'Done' ? `${t.name} is waiting for family approval.` : `${t.name} is ${status}.`;
        this.log(cmd, actor, 'bonusTask', t.id, message, { detail: { from: t.status, to: status } });
        return { message, id: t.id };
      }

      case 'task.approve': {
        const t = this.task(cmd.id);
        if (t.status === 'Approved')
          return { message: `${t.name} was already approved.`, unchanged: true, delta: 0 };
        if (t.status !== 'Done') fail('Only a task marked Done can be approved.', 'state', 409);
        this.notFuture(t.date, 'The task date');
        this.repo.putTask({ ...t, status: 'Approved', approvedBy: actor.name });
        const message = `Approved ${t.name}. ${signed(t.points)} points on ${t.date}.`;
        this.log(cmd, actor, 'bonusTask', t.id, message, { date: t.date, delta: t.points });
        return { message, id: t.id, delta: t.points };
      }

      case 'task.reverse': {
        const t = this.task(cmd.id);
        const reason = str(cmd.reason, 'Reason', 300);
        if (t.status !== 'Approved') fail('Only an approved task can be reversed.', 'state', 409);
        this.repo.putTask({ ...t, status: 'Done', approvedBy: null });
        const message = `Reversed approval of ${t.name}. ${signed(-t.points)} points. Reason: ${reason}`;
        this.log(cmd, actor, 'bonusTask', t.id, message, {
          date: t.date,
          delta: -t.points,
          detail: { reason, previousApprover: t.approvedBy },
        });
        return { message, id: t.id, delta: -t.points };
      }

      case 'task.cancel': {
        const t = this.task(cmd.id);
        if (t.status === 'Approved') fail('Reverse the approval before cancelling.', 'state', 409);
        this.repo.putTask({ ...t, status: 'Cancelled' });
        const message = `Cancelled ${t.name}.`;
        this.log(cmd, actor, 'bonusTask', t.id, message);
        return { message, id: t.id };
      }

      case 'goal.save': {
        const id = cmd.id ? String(cmd.id) : this.repo.nextId('J');
        const existing = this.repo.goals().find((g) => g.id === id);
        if (cmd.id && !existing) fail('That goal does not exist.', 'not_found', 404);
        const goal = {
          id,
          name: str(cmd.name, 'Name', 120),
          detail: opt(cmd.detail, 'Detail', 300)?.trim() ?? '',
          status: cmd.status
            ? oneOf(cmd.status, ['Open', 'Done'] as const, 'Status')
            : (existing?.status ?? 'Open'),
          createdBy: existing?.createdBy ?? actor.name,
          picture: cmd.picture === undefined ? (existing?.picture ?? null) : pictureOf(cmd.picture),
        };
        this.repo.putGoal(goal);
        const message = existing ? `Updated goal ${goal.name}.` : `Added goal ${goal.name}.`;
        this.log(cmd, actor, 'goal', goal.id, message);
        return { message, id: goal.id };
      }

      case 'project.save': {
        if (actor.role === 'viewer') fail('Viewer accounts can only look at progress.', 'read_only', 403);
        const id = cmd.id ? String(cmd.id) : this.repo.nextId('P');
        const existing = this.repo.projects().find((p) => p.id === id);
        if (cmd.id && !existing) fail('That project does not exist.', 'not_found', 404);
        if (existing && actor.role !== 'reviewer' && existing.createdBy !== actor.name)
          fail('Only a family reviewer can change this project.', 'review_required', 403);
        if (existing?.status === 'Done') fail('This project is already finished.');
        const points =
          cmd.points === undefined || cmd.points === null || cmd.points === ''
            ? (existing?.points ?? 0)
            : int(cmd.points, 'Points', LIMITS.projectPoints);
        const project = {
          id,
          name: str(cmd.name ?? existing?.name, 'Name', 120),
          goal: opt(cmd.goal ?? existing?.goal, 'Goal', 300)?.trim() ?? '',
          status: existing?.status ?? 'Open',
          createdBy: existing?.createdBy ?? actor.name,
          points,
          approvedBy: existing?.approvedBy ?? null,
          approvedDate: existing?.approvedDate ?? null,
          picture: cmd.picture === undefined ? (existing?.picture ?? null) : pictureOf(cmd.picture),
        };
        this.repo.putProject(project);
        const message = existing ? `Updated project ${project.name}.` : `Added project ${project.name}.`;
        this.log(cmd, actor, 'project', project.id, message);
        return { message, id: project.id };
      }

      case 'project.log': {
        const project = this.repo.projects().find((p) => p.id === cmd.id);
        if (!project) fail('That project does not exist.', 'not_found', 404);
        const saved = project!;
        if (saved.status === 'Done') fail('This project is already finished.');
        const proofKind = cmd.proofKind ? oneOf(cmd.proofKind, ['photo', 'video'] as const, 'Proof') : null;
        const proofId = cmd.proofId ? str(cmd.proofId, 'Proof', 80) : null;
        if ((proofId && !proofKind) || (!proofId && proofKind)) fail('Add the photo or video again.');
        const body = proofId
          ? (opt(cmd.body, 'What is happening', 500)?.trim() ?? '')
          : str(cmd.body, 'What is happening', 500);
        if (!body && !proofId) fail('Add a note or a photo or video.');
        const event = {
          id: this.repo.nextId('E'),
          projectId: saved.id,
          date: this.notFuture(date(cmd.date ?? today, 'Date'), 'The project check'),
          body: body || (proofKind === 'video' ? 'Video check' : 'Photo check'),
          author: actor.name,
          createdAt: this.now(),
          proofId,
          proofKind,
        };
        this.repo.putProjectEvent(event);
        const message = `${actor.name} added a check to ${saved.name}.`;
        this.log(cmd, actor, 'projectEvent', event.id, message, { date: event.date });
        return { message, id: event.id };
      }

      case 'project.request': {
        const project = this.repo.projects().find((p) => p.id === cmd.id);
        if (!project) fail('That project does not exist.', 'not_found', 404);
        const saved = project!;
        if (saved.status !== 'Open') fail('This project is not open for a points request.');
        if (!inRange(saved.points, LIMITS.projectPoints)) fail('Set the points for this project first.');
        const proofs = this.repo.projectEvents().filter((e) => e.projectId === saved.id && e.proofId);
        if (!proofs.length) fail('Add a photo or video check before asking for points.');
        this.repo.putProject({ ...saved, status: 'Waiting' });
        const message = `Asked for ${saved.points} points for ${saved.name}.`;
        this.log(cmd, actor, 'project', saved.id, message);
        return { message, id: saved.id };
      }

      case 'project.approve': {
        if (actor.role !== 'reviewer') fail('Only a family reviewer can do this.', 'review_required', 403);
        const project = this.repo.projects().find((p) => p.id === cmd.id);
        if (!project) fail('That project does not exist.', 'not_found', 404);
        const saved = project!;
        if (saved.status !== 'Waiting') fail('This project is not waiting for approval.');
        const approvedDate = this.today();
        this.repo.putProject({
          ...saved,
          status: 'Done',
          approvedBy: actor.name,
          approvedDate,
        });
        const message = `Approved ${saved.points} points for ${saved.name}.`;
        this.log(cmd, actor, 'project', saved.id, message, { delta: saved.points, date: approvedDate });
        return { message, id: saved.id, delta: saved.points };
      }

      case 'project.return': {
        if (actor.role !== 'reviewer') fail('Only a family reviewer can do this.', 'review_required', 403);
        const project = this.repo.projects().find((p) => p.id === cmd.id);
        if (!project) fail('That project does not exist.', 'not_found', 404);
        const saved = project!;
        if (saved.status !== 'Waiting') fail('This project is not waiting for approval.');
        this.repo.putProject({ ...saved, status: 'Open', approvedBy: null, approvedDate: null });
        const message = `Sent ${saved.name} back so another check can be added.`;
        this.log(cmd, actor, 'project', saved.id, message);
        return { message, id: saved.id };
      }

      case 'core.save': {
        const id = cmd.id ? String(cmd.id) : this.repo.nextId('C');
        const existing = this.repo.coreTasks().find((t) => t.id === id);
        if (cmd.id && !existing) fail('That core task does not exist.', 'not_found', 404);
        const start = date(cmd.startDate ?? existing?.startDate ?? today, 'Start date');
        const end = cmd.endDate ? date(cmd.endDate, 'End date') : (existing?.endDate ?? null);
        if (end && end < start) fail('The end date is before the start date.');
        const task = {
          id,
          name: str(cmd.name, 'Name', 120),
          definition: opt(cmd.definition, 'What counts', 300)?.trim() ?? '',
          startDate: start,
          endDate: end,
          picture: cmd.picture === undefined ? (existing?.picture ?? null) : pictureOf(cmd.picture),
        };
        this.repo.putCoreTask(task);
        const message = existing ? `Updated core task ${task.name}.` : `Added core task ${task.name}.`;
        this.log(cmd, actor, 'coreTask', task.id, message, { date: task.startDate });
        return { message, id: task.id };
      }

      case 'core.mark': {
        const task = this.repo.coreTasks().find((t) => t.id === cmd.id);
        if (!task) fail('That core task does not exist.', 'not_found', 404);
        const core = task!;
        const d = date(cmd.date ?? today, 'Date');
        this.notFuture(d, 'A core task');
        const opening = this.repo.settings().openingDate;
        if (this.profile === 'personal' && opening && d < opening)
          fail(
            `Family tracking starts on ${opening}. Earlier days are not part of the record.`,
            'before_start',
          );
        if (d < core.startDate || (core.endDate && d > core.endDate))
          fail(`${core.name} is not required on ${d}.`, 'ineligible');
        const done = cmd.status === 'Done';
        if (!done && cmd.status !== null) fail('A core task is either done or not marked.');
        const prev = this.repo.coreMarks().find((m) => m.date === d && m.coreId === core.id);
        if (done && prev) return { message: `${core.name} is already done.`, unchanged: true };
        if (!done && !prev) return { message: `${core.name} is not marked.`, unchanged: true };
        if (done) this.repo.putCoreMark({ date: d, coreId: core.id, status: 'Done', updatedAt: this.now() });
        else this.repo.clearCoreMark(d, core.id);
        const held = this.ledger().day(d);
        const message = done
          ? `${core.name} is done. Points for ${d} can count.`
          : `${core.name} is not marked. Points for ${d} stay on hold until it is done.`;
        this.log(cmd, actor, 'coreMark', `${d}|${core.id}`, message, {
          date: d,
          delta: done ? held.earned : -held.heldPoints,
        });
        return { message, id: core.id, delta: done ? held.earned : -held.heldPoints };
      }

      case 'purchase.request': {
        const r = this.reward(cmd.rewardId);
        if (r.availability !== 'Available')
          fail(`${r.name} is ${r.availability.toLowerCase()} and cannot be requested.`, 'unavailable', 409);
        const ledger = this.ledger();
        if (!ledger.wallet.usable)
          fail('The wallet needs a family review before new requests.', 'wallet_blocked', 409);
        if (cmd.expectedCost !== undefined && cmd.expectedCost !== r.cost)
          fail(
            `The cost of ${r.name} changed to ${fmt(r.cost)} points. Please review it again.`,
            'price_changed',
            409,
          );
        const id = this.repo.nextId('X');
        const p: Purchase = {
          key: id,
          id,
          requestDate: today,
          rewardId: r.id,
          quotedName: r.name,
          quotedPoints: r.cost,
          status: 'Requested',
          approvedBy: null,
          approvalDate: null,
          fulfilledDate: null,
          refundDate: null,
          requestedBy: actor.role === 'learner' ? actor.name : this.repo.settings().learnerName,
          reason: null,
          notes: opt(cmd.notes, 'Note', 300),
          refundedBy: null,
          cancelledDate: null,
        };
        this.repo.putPurchase(p);
        const message = `Requested ${r.name} for ${fmt(r.cost)} points.`;
        this.log(cmd, actor, 'purchase', id, message, { delta: 0, detail: { quotedPoints: r.cost } });
        return { message, id, delta: 0 };
      }

      case 'purchase.cancel': {
        const p = this.purchase(cmd.key);
        if (p.status === 'Cancelled')
          return { message: 'This request was already cancelled.', unchanged: true };
        if (p.status !== 'Requested') fail('Only a pending request can be cancelled.', 'state', 409);
        this.repo.putPurchase({ ...p, status: 'Cancelled', cancelledDate: today });
        const message = `Cancelled the request for ${p.quotedName}.`;
        this.log(cmd, actor, 'purchase', p.key, message, { delta: 0 });
        return { message, id: p.key, delta: 0 };
      }

      case 'purchase.approve': {
        const p = this.purchase(cmd.key);
        if (p.status === 'Approved' || p.status === 'Fulfilled' || p.status === 'Refunded')
          return { message: `${p.quotedName} was already approved.`, unchanged: true, delta: 0 };
        if (p.status !== 'Requested') fail('Only a pending request can be approved.', 'state', 409);
        const ledger = this.ledger();
        if (!ledger.wallet.usable)
          fail('Repair the flagged purchase before approving more.', 'wallet_blocked', 409);
        const warn = ledger.assessments.get(p.key)!.warning;
        if (warn) fail(`This request cannot be approved: ${warn}.`);
        const d = this.notFuture(date(cmd.date ?? today, 'Approval date'), 'The approval date');
        if (d < p.requestDate!) fail('The approval date cannot be before the request date.');
        const projected = ledger.wallet.available - p.quotedPoints!;
        if (projected < 0 && cmd.acknowledgeOverdraft !== true)
          fail(
            `Approving this leaves a balance of ${fmt(projected)} points. Acknowledge the overdraft to continue.`,
            'overdraft',
            409,
            { projected },
          );
        this.repo.putPurchase({ ...p, status: 'Approved', approvedBy: actor.name, approvalDate: d });
        const message = `Approved ${p.quotedName}. ${signed(-p.quotedPoints!)} points. Balance is now ${fmt(projected)}.`;
        this.log(cmd, actor, 'purchase', p.key, message, {
          date: d,
          delta: -p.quotedPoints!,
          detail: { projected, overdraft: projected < 0 },
        });
        return { message, id: p.key, delta: -p.quotedPoints! };
      }

      case 'purchase.fulfill': {
        const p = this.purchase(cmd.key);
        if (p.status === 'Fulfilled')
          return { message: `${p.quotedName} was already delivered.`, unchanged: true, delta: 0 };
        if (p.status !== 'Approved') fail('Only an approved purchase can be delivered.', 'state', 409);
        if (this.ledger().assessments.get(p.key)!.blocking)
          fail('Repair this purchase first.', 'wallet_blocked', 409);
        const d = this.notFuture(date(cmd.date ?? today, 'Delivery date'), 'The delivery date');
        if (d < p.approvalDate!) fail('The delivery date cannot be before the approval date.');
        this.repo.putPurchase({ ...p, status: 'Fulfilled', fulfilledDate: d });
        const message = `Delivered ${p.quotedName}. No extra points were charged.`;
        this.log(cmd, actor, 'purchase', p.key, message, { date: d, delta: 0 });
        return { message, id: p.key, delta: 0 };
      }

      case 'purchase.refund': {
        const p = this.purchase(cmd.key);
        if (p.status === 'Refunded')
          return { message: `${p.quotedName} was already refunded.`, unchanged: true, delta: 0 };
        if (p.status !== 'Approved' && p.status !== 'Fulfilled')
          fail('Only an approved or delivered purchase can be refunded.', 'state', 409);
        if (this.ledger().assessments.get(p.key)!.blocking)
          fail('Repair this purchase first.', 'wallet_blocked', 409);
        const reason = str(cmd.reason, 'Reason', 300);
        const d = this.notFuture(date(cmd.date ?? today, 'Refund date'), 'The refund date');
        if (d < p.approvalDate!) fail('The refund date cannot be before the approval date.');
        this.repo.putPurchase({ ...p, status: 'Refunded', refundDate: d, reason, refundedBy: actor.name });
        const message = `Refunded ${p.quotedName}. ${signed(p.quotedPoints!)} points returned. Reason: ${reason}`;
        this.log(cmd, actor, 'purchase', p.key, message, {
          date: d,
          delta: p.quotedPoints!,
          detail: { reason, from: p.status },
        });
        return { message, id: p.key, delta: p.quotedPoints! };
      }

      case 'purchase.repair': {
        const p = this.purchase(cmd.key);
        const before = this.ledger();
        const a = before.assessments.get(p.key)!;
        if (!a.blocking && !a.warning) fail('This purchase does not need repair.', 'state', 409);
        const f = cmd.fields ?? {};
        const pick = (k: keyof Purchase) => (f[k] === undefined ? p[k] : f[k] === '' ? null : f[k]);
        const next: Purchase = {
          ...p,
          id: str(pick('id'), 'Purchase ID', 32),
          requestDate: date(pick('requestDate'), 'Request date'),
          rewardId: this.reward(pick('rewardId')).id,
          quotedName: str(pick('quotedName'), 'Quoted name', 120),
          quotedPoints: int(pick('quotedPoints'), 'Quoted points', LIMITS.rewardCost),
          status: oneOf(pick('status'), PURCHASE_STATUSES, 'Status'),
          requestedBy: str(pick('requestedBy'), 'Requester', 80),
          approvedBy: opt(pick('approvedBy'), 'Approver', 80),
          approvalDate: pick('approvalDate') ? date(pick('approvalDate'), 'Approval date') : null,
          fulfilledDate: pick('fulfilledDate') ? date(pick('fulfilledDate'), 'Delivery date') : null,
          refundDate: pick('refundDate') ? date(pick('refundDate'), 'Refund date') : null,
          refundedBy: opt(pick('refundedBy'), 'Refunder', 80),
          reason: opt(pick('reason'), 'Reason', 300),
        };
        if (!validId(next.id)) fail('Purchase ID may only use letters, numbers, - and _.');
        if (next.status === 'Requested' || next.status === 'Cancelled')
          Object.assign(next, {
            approvedBy: null,
            approvalDate: null,
            fulfilledDate: null,
            refundDate: null,
            refundedBy: null,
          });
        if (this.repo.purchases().some((x) => x.key !== p.key && x.id === next.id))
          fail('That purchase ID is already used.');
        // A valid original charge stays in force.
        if (a.debit) {
          next.quotedPoints = p.quotedPoints;
          next.approvalDate = p.approvalDate;
          next.approvedBy = p.approvedBy;
          if (!['Approved', 'Fulfilled', 'Refunded'].includes(next.status!))
            fail('A valid charge cannot be removed by a repair.');
        }
        this.repo.putPurchase(next);
        const after = this.ledger();
        const b = after.assessments.get(p.key)!;
        if (b.blocking || b.warning) fail(`Still needs attention: ${b.blocking ?? b.warning}.`);
        const delta = after.wallet.available - before.wallet.available;
        const projected = after.wallet.available;
        if (delta < 0 && projected < 0 && cmd.acknowledgeOverdraft !== true)
          fail(
            `This repair leaves a balance of ${fmt(projected)} points. Acknowledge the overdraft to continue.`,
            'overdraft',
            409,
            { projected },
          );
        this.repo.reserveId('X', next.id);
        const message = `Repaired purchase ${next.id}.`;
        this.log(cmd, actor, 'purchase', p.key, message, { delta, detail: { before: p, after: next } });
        return { message, id: p.key, delta };
      }

      case 'settings.update': {
        const patch: any = {};
        if (cmd.timeZone !== undefined) {
          if (!isValidTimeZone(cmd.timeZone)) fail('Unknown time zone.');
          const nextToday = localToday(this.clock, cmd.timeZone);
          if (nextToday < today) {
            const d = this.repo.load();
            const ahead =
              d.checkins.some((c) => c.status && c.date > nextToday && c.date <= today) ||
              d.bonusTasks.some((t) => t.date > nextToday && t.date <= today) ||
              d.purchases.some((p) =>
                [p.requestDate, p.approvalDate, p.fulfilledDate, p.refundDate, p.cancelledDate].some(
                  (x) => isIsoDate(x) && x > nextToday && x <= today,
                ),
              );
            if (ahead)
              fail(
                `It is still ${nextToday} in that time zone, and there are records for ${today}. Try again once ${today} has started there.`,
                'time_zone',
                409,
              );
          }
          patch.timeZone = cmd.timeZone;
        }
        if (cmd.learnerName !== undefined) patch.learnerName = str(cmd.learnerName, 'Learner name', 60);
        this.repo.updateSettings(patch);
        const message = 'Settings saved.';
        this.log(cmd, actor, 'settings', 'workspace', message, { detail: patch });
        return { message };
      }

      case 'points.adjust': {
        const direction = oneOf(cmd.direction, ['add', 'subtract'] as const, 'Change');
        const amount = int(cmd.amount, 'Points', LIMITS.taskPoints);
        const reason = str(cmd.reason, 'Reason', 200);
        if (direction === 'subtract' && cmd.confirmed !== true)
          fail('Confirm the subtraction before points are removed.', 'confirm_required', 409);
        const points = direction === 'subtract' ? -amount : amount;
        const id = this.repo.nextId('A');
        this.repo.putAdjustment({
          id,
          date: today,
          points,
          reason,
          actor: actor.name,
          createdAt: this.now(),
        });
        const message =
          direction === 'add'
            ? `Added ${fmt(amount)} points. ${reason}`
            : `Subtracted ${fmt(amount)} points. ${reason}`;
        this.log(cmd, actor, 'adjustment', id, message, { date: today, delta: points, detail: { reason } });
        return { message, id, delta: points };
      }

      case 'quarantine.resolve': {
        this.repo.resolveQuarantine(Number(cmd.id));
        const message = 'Marked the flagged record as reviewed.';
        this.log(cmd, actor, 'quarantine', String(cmd.id), message);
        return { message };
      }
    }
    return fail(`Unknown action ${cmd.type}.`);
  }

  /** Narrow access for integrations. Commands still go through the normal rules and audit log. */
  integrationHost(): IntegrationHost {
    return {
      profile: this.profile,
      db: this.db,
      repo: this.repo,
      today: () => this.today(),
      now: () => this.now(),
      command: (cmd, actor, source) => {
        this.syncSource = source;
        try {
          return this.execute(cmd, actor);
        } finally {
          this.syncSource = null;
        }
      },
      log: (kind, actor, entityId, summary, detail) =>
        this.log({ type: kind, requestId: randomUUID() }, actor, 'integration', entityId, summary, {
          detail,
        }),
    };
  }

  private syncSource: Record<string, string> | null = null;

  private recordImport(
    kind: string,
    sourceName: string,
    hash: string,
    actor: string,
    summary: unknown,
    rollback: unknown,
  ) {
    const id = (this.db.get('SELECT MAX(id) AS s FROM imports WHERE workspace=?', this.profile)?.s ?? 0) + 1;
    // Keep only the latest rollback point to bound storage.
    this.db.run('UPDATE imports SET rollback_snapshot=NULL WHERE workspace=?', this.profile);
    this.db.insert('imports', {
      workspace: this.profile,
      id,
      kind,
      source_name: sourceName,
      input_hash: hash,
      applied_at: this.now(),
      actor,
      summary: JSON.stringify(summary),
      rollback_snapshot: rollback ? gzipSync(JSON.stringify(rollback)).toString('base64') : null,
      rolled_back_at: null,
    });
    return id;
  }

  previewImport(n: NormalizedImport, replace: string[] = [], kind = 'json') {
    const plan = planImport(this.repo, n, this.today());
    let projected: number | null = plan.preview.currentBalance;
    if (!plan.preview.noop) {
      this.db.raw.exec('BEGIN IMMEDIATE');
      try {
        writeImport(this.repo, n, plan.adds, plan.preview.conflicts, new Set(replace), kind === 'xlsx');
        const l = this.ledger();
        projected = l.wallet.usable ? l.wallet.available : null;
      } finally {
        this.db.raw.exec('ROLLBACK');
      }
    }
    return { ...plan.preview, projectedBalance: projected };
  }

  applyImport(
    n: NormalizedImport,
    opts: {
      actor: string;
      kind: string;
      replace?: string[];
      revision?: number;
      openingDate?: IsoDate | null;
    },
  ) {
    return this.db.tx(() => {
      const plan = planImport(this.repo, n, this.today());
      if (plan.preview.noop) return { noop: true, applied: 0 };
      if (opts.revision !== undefined && opts.revision !== plan.preview.revision)
        fail('The workspace changed since this preview. Preview the file again.', 'stale', 409);
      const fresh = !this.repo.settings().initialized;
      const replace = new Set(opts.replace ?? []);
      if (
        !fresh &&
        !plan.adds.length &&
        !plan.preview.conflicts.some((c) => replace.has(c.id)) &&
        !legacyChanges(this.repo, n, opts.kind === 'xlsx').length
      )
        return { noop: true, applied: 0 };
      const rollback = fresh ? null : this.repo.dump();
      const applied = writeImport(
        this.repo,
        n,
        plan.adds,
        plan.preview.conflicts,
        new Set(opts.replace ?? []),
        opts.kind === 'xlsx',
      );
      if (fresh && opts.openingDate !== undefined)
        this.repo.updateSettings({ openingDate: opts.openingDate });
      this.recordImport(
        opts.kind,
        n.sourceName,
        n.sourceHash,
        opts.actor,
        { applied, rejected: n.rejected.length },
        rollback,
      );
      this.repo.addAction({
        kind: 'import.apply',
        entity: 'workspace',
        entityId: this.profile,
        actor: opts.actor,
        effectiveDate: this.today(),
        recordedAt: this.now(),
        summary: `Imported ${applied} records from ${n.sourceName}.`,
      });
      this.repo.bump();
      return { noop: false, applied };
    });
  }

  rollbackImport(id: number, actor: string) {
    return this.db.tx(() => {
      const r = this.db.get('SELECT * FROM imports WHERE workspace=? AND id=?', this.profile, id);
      if (!r?.rollback_snapshot || r.rolled_back_at) fail('This import cannot be rolled back.', 'state', 409);
      this.repo.replaceAll(
        JSON.parse(gunzipSync(Buffer.from(r!.rollback_snapshot, 'base64')).toString('utf8')),
      );
      this.db.run(
        'UPDATE imports SET rolled_back_at=?, rollback_snapshot=NULL WHERE workspace=? AND id=?',
        this.now(),
        this.profile,
        id,
      );
      this.repo.addAction({
        kind: 'import.rollback',
        entity: 'workspace',
        entityId: this.profile,
        actor,
        effectiveDate: this.today(),
        recordedAt: this.now(),
        summary: `Rolled back ${r!.source_name}.`,
      });
      this.repo.bump();
    });
  }

  backup() {
    const body = this.repo.dump();
    return {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      schemaVersion: SCHEMA_VERSION,
      profile: this.profile,
      exportedAt: this.now(),
      checksum: sha256(stableJson(body)),
      body,
    };
  }

  /** Reviewer download of the workspace records, separate from the restore backup format. */
  exportRecords() {
    const data = this.repo.load();
    const ledger = this.ledger();
    const wallet = ledger.wallet;
    return {
      format: 'khoi-points-export',
      workspace: this.profile === 'practice' ? 'testing' : 'live',
      exportedAt: this.now(),
      today: this.today(),
      settings: data.settings,
      points: {
        available: wallet.available,
        earned: wallet.earned,
        spent: wallet.spent,
        usable: wallet.usable,
        heldPoints: wallet.heldPoints,
      },
      habits: data.habits,
      checkins: data.checkins,
      days: data.days,
      perfectRates: data.perfectRates,
      rewards: data.rewards,
      bonusTasks: data.bonusTasks,
      purchases: data.purchases,
      adjustments: data.adjustments,
      goals: data.goals,
      projects: data.projects,
      projectEvents: data.projectEvents,
      coreTasks: data.coreTasks,
      coreMarks: data.coreMarks,
      logs: this.repo.actions(5000),
    };
  }

  private checkBackup(b: any) {
    if (!b || b.format !== BACKUP_FORMAT) fail('This is not a Khoi points backup.');
    if (b.version !== BACKUP_VERSION) fail(`Unsupported backup version ${String(b.version)}.`);
    if (!(b.schemaVersion <= SCHEMA_VERSION)) fail('This backup comes from a newer version of the app.');
    if (b.profile !== this.profile)
      fail(`This backup belongs to the ${b.profile} workspace.`, 'cross_profile', 409);
    if (!b.body?.tables || !b.body.settings) fail('The backup is incomplete.');
    if (sha256(stableJson(b.body)) !== b.checksum)
      fail('The backup checksum does not match. The file may be damaged.');
    for (const t of DATA_TABLES) {
      if (OPTIONAL_TABLES.has(t) && b.body.tables[t] === undefined) continue;
      if (!Array.isArray(b.body.tables[t])) fail(`The backup is missing ${t}.`);
    }
    if (!isValidTimeZone(b.body.settings.timeZone)) fail('The backup has an invalid time zone.');
    return b.body;
  }

  previewRestore(b: any) {
    const body = this.checkBackup(b);
    const current = this.ledger();
    this.db.raw.exec('BEGIN IMMEDIATE');
    try {
      this.repo.replaceAll(body);
      const l = this.ledger();
      const dates = l.data.checkins
        .filter((c) => c.status)
        .map((c) => c.date)
        .sort();
      return {
        profile: this.profile,
        exportedAt: b.exportedAt,
        checksum: b.checksum,
        revision: current.data.settings.revision,
        counts: {
          habits: l.data.habits.length,
          rewards: l.data.rewards.length,
          checkins: dates.length,
          bonusTasks: l.data.bonusTasks.length,
          purchases: l.data.purchases.length,
        },
        earliest: dates[0] ?? null,
        latest: dates[dates.length - 1] ?? null,
        balance: l.wallet.usable ? l.wallet.available : null,
        currentBalance: current.wallet.available,
        invalidMarks: l.invalidMarks.length,
      };
    } catch (e) {
      if (e instanceof DomainError) throw e;
      return fail('The backup contains records this app cannot store.');
    } finally {
      this.db.raw.exec('ROLLBACK');
    }
  }

  restore(b: any, actor: string, revision?: number) {
    const body = this.checkBackup(b);
    return this.db.tx(() => {
      const s = this.repo.settings();
      if (revision !== undefined && revision !== s.revision)
        fail('The workspace changed since this preview.', 'stale', 409);
      const rollback = s.initialized ? this.repo.dump() : null;
      this.repo.replaceAll({ ...body, settings: { ...body.settings, initialized: true } });
      this.db.run(
        'UPDATE imports SET rolled_back_at=? WHERE workspace=? AND rolled_back_at IS NULL',
        this.now(),
        this.profile,
      );
      this.recordImport('restore', 'Backup', b.checksum, actor, { exportedAt: b.exportedAt }, rollback);
      this.repo.addAction({
        actionId: randomUUID(),
        kind: 'backup.restore',
        entity: 'workspace',
        entityId: this.profile,
        actor,
        effectiveDate: this.today(),
        recordedAt: this.now(),
        summary: 'Restored from a backup.',
      });
      this.repo.bump();
    });
  }

  resetPractice(n: NormalizedImport, actor: string, openingDate: IsoDate | null) {
    if (this.profile !== 'practice') fail('Only the practice workspace can be reset.', 'forbidden', 403);
    this.db.tx(() => {
      const rollback = this.repo.dump();
      const empty = Object.fromEntries(DATA_TABLES.map((t) => [t, []]));
      this.repo.replaceAll({
        settings: { initialized: false, timeZone: 'America/Los_Angeles', learnerName: 'Khoi' },
        tables: empty,
      });
      this.db.run(
        'UPDATE imports SET rolled_back_at=? WHERE workspace=? AND rolled_back_at IS NULL',
        this.now(),
        this.profile,
      );
      const plan = planImport(this.repo, n, this.today());
      const applied = writeImport(this.repo, n, plan.adds, [], new Set());
      this.repo.updateSettings({ openingDate });
      this.recordImport('reset', n.sourceName, n.sourceHash, actor, { applied }, rollback);
      this.repo.bump();
    });
  }
}
