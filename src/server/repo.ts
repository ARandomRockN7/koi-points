import { createHash, randomUUID } from 'node:crypto';
import { asWeekStart } from '../domain/dates';
import type { Db, Row } from './db';
import { readRepeatMode, readWeekdays } from './look';
import type {
  ActionRecord,
  AssignmentMode,
  BonusTask,
  CatalogKind,
  Checkin,
  DayRecord,
  Habit,
  HabitDateOverride,
  HabitReminders,
  HabitScheduleVersion,
  LegacySlot,
  PerfectRate,
  Profile,
  ProjectLink,
  Purchase,
  QuarantineItem,
  Reward,
  Settings,
  WorkspaceData,
} from '../domain/types';

export const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');

function parseJson<T>(raw: unknown, fallback: T): T {
  if (raw == null || raw === '') return fallback;
  if (typeof raw !== 'string') return (raw as T) ?? fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function readKind(raw: unknown): CatalogKind | '' {
  return raw === 'habit' || raw === 'chore' || raw === 'task' ? raw : '';
}

function readAssignmentMode(raw: unknown, assignedTo: string[]): AssignmentMode {
  if (raw === 'named' || raw === 'shared') return raw;
  return assignedTo.length ? 'named' : 'shared';
}

export function stableJson(v: unknown): string {
  if (Array.isArray(v)) return '[' + v.map(stableJson).join(',') + ']';
  if (v && typeof v === 'object')
    return (
      '{' +
      Object.keys(v)
        .sort()
        .filter((k) => (v as any)[k] !== undefined)
        .map((k) => JSON.stringify(k) + ':' + stableJson((v as any)[k]))
        .join(',') +
      '}'
    );
  return JSON.stringify(v ?? null);
}

export const DATA_TABLES = [
  'id_counters',
  'habits',
  'habit_rates',
  'habit_assignments',
  'habit_schedule_versions',
  'habit_date_overrides',
  'legacy_schedule',
  'checkins',
  'perfect_rates',
  'days',
  'rewards',
  'reward_proposals',
  'projects',
  'project_links',
  'bonus_tasks',
  'reminder_outbox',
  'purchases',
  'actions',
  'requests',
  'quarantine',
  'import_records',
  'integration_settings',
  'integration_links',
] as const;
/** Tables added after the first backups were made. */
export const OPTIONAL_TABLES = new Set<string>([
  'integration_settings',
  'integration_links',
  'reward_proposals',
  'projects',
  'habit_assignments',
  'habit_schedule_versions',
  'habit_date_overrides',
  'project_links',
  'reminder_outbox',
]);

export class Repo {
  constructor(
    readonly db: Db,
    readonly ws: Profile,
  ) {
    db.run('INSERT OR IGNORE INTO workspace (workspace) VALUES (?)', ws);
  }

  private rows(table: string, order = 'rowid') {
    return this.db.all(`SELECT * FROM ${table} WHERE workspace = ? ORDER BY ${order}`, this.ws);
  }

  settings(): Settings {
    const r = this.db.get('SELECT * FROM workspace WHERE workspace = ?', this.ws)!;
    return {
      profile: this.ws,
      timeZone: r.time_zone,
      selectedRewardId: r.selected_reward_id,
      learnerName: r.learner_name,
      weekStart: asWeekStart(r.week_start),
      initialized: !!r.initialized,
      openingDate: r.opening_date,
      revision: r.revision,
    };
  }

  updateSettings(p: Partial<Settings>) {
    const s = { ...this.settings(), ...p };
    this.db.run(
      'UPDATE workspace SET time_zone=?, selected_reward_id=?, learner_name=?, week_start=?, initialized=?, opening_date=? WHERE workspace=?',
      s.timeZone,
      s.selectedRewardId,
      s.learnerName,
      asWeekStart(s.weekStart),
      s.initialized,
      s.openingDate,
      this.ws,
    );
  }

  bump() {
    this.db.run('UPDATE workspace SET revision = revision + 1 WHERE workspace = ?', this.ws);
  }

  habits(): Habit[] {
    const rates = new Map<string, Habit['rates']>();
    for (const r of this.rows('habit_rates', 'effective_date')) {
      const list = rates.get(r.habit_id) ?? [];
      list.push({ effectiveDate: r.effective_date, points: r.points, origin: r.origin });
      rates.set(r.habit_id, list);
    }
    const assigned = new Map<string, string[]>();
    try {
      for (const r of this.rows('habit_assignments', 'learner_id')) {
        const list = assigned.get(r.habit_id) ?? [];
        list.push(r.learner_id);
        assigned.set(r.habit_id, list);
      }
    } catch {
      // Older working copies have no assignment table.
    }
    const versions = new Map<string, HabitScheduleVersion[]>();
    try {
      for (const r of this.rows('habit_schedule_versions', 'effective_date')) {
        const list = versions.get(r.habit_id) ?? [];
        list.push({ effectiveDate: r.effective_date, plans: parseJson(r.plans, []) });
        versions.set(r.habit_id, list);
      }
    } catch {
      // Older working copies have no schedule versions.
    }
    const overrides = new Map<string, HabitDateOverride[]>();
    try {
      for (const r of this.rows('habit_date_overrides', 'date')) {
        const list = overrides.get(r.habit_id) ?? [];
        list.push({ date: r.date, learnerIds: parseJson(r.learner_ids, []) });
        overrides.set(r.habit_id, list);
      }
    } catch {
      // Older working copies have no date overrides.
    }
    return this.rows('habits', 'sort_order, id').map((r) => ({
      id: r.id,
      name: r.name,
      category: r.category,
      type: r.type,
      definition: r.definition,
      startDate: r.start_date,
      endDate: r.end_date,
      notes: r.notes,
      draft: !!r.draft,
      sortOrder: r.sort_order,
      rates: rates.get(r.id) ?? [],
      assignedTo: assigned.get(r.id) ?? [],
      repeatMode: readRepeatMode(r.repeat_mode),
      weekdays: readWeekdays(r.weekdays),
      icon: r.icon ?? null,
      photo: r.photo ?? null,
      kind: readKind(r.catalog_kind),
      assignmentMode: readAssignmentMode(r.assignment_mode, assigned.get(r.id) ?? []),
      everyWeeks: Number(r.every_weeks) >= 1 ? Number(r.every_weeks) : 1,
      intervalDays: r.interval_days == null ? undefined : Number(r.interval_days),
      exactDates: parseJson(r.exact_dates, []),
      weekAnchor: r.week_anchor === 1 || r.week_anchor === 6 ? r.week_anchor : 0,
      reminders: parseJson<HabitReminders>(r.reminders, { mode: 'off' }),
      versions: versions.get(r.id) ?? [],
      dateOverrides: overrides.get(r.id) ?? [],
    }));
  }

  deleteHabitRecords(id: string) {
    this.db.run('DELETE FROM checkins WHERE workspace=? AND habit_id=?', this.ws, id);
    this.db.run('DELETE FROM habit_rates WHERE workspace=? AND habit_id=?', this.ws, id);
    this.db.run('DELETE FROM habit_assignments WHERE workspace=? AND habit_id=?', this.ws, id);
    try {
      this.db.run('DELETE FROM habit_schedule_versions WHERE workspace=? AND habit_id=?', this.ws, id);
      this.db.run('DELETE FROM habit_date_overrides WHERE workspace=? AND habit_id=?', this.ws, id);
    } catch {
      // Older working copies have no version tables.
    }
    this.db.run('DELETE FROM legacy_schedule WHERE workspace=? AND habit_id=?', this.ws, id);
    this.db.run('DELETE FROM habits WHERE workspace=? AND id=?', this.ws, id);
    try {
      this.db.run(
        'UPDATE integration_settings SET habit_id=NULL, enabled=0 WHERE workspace=? AND habit_id=?',
        this.ws,
        id,
      );
    } catch {
      // Integration tables are optional on older local copies.
    }
  }

  putHabit(h: Habit) {
    this.db.insert(
      'habits',
      {
        workspace: this.ws,
        id: h.id,
        name: h.name,
        category: h.category,
        type: h.type,
        definition: h.definition,
        start_date: h.startDate,
        end_date: h.endDate,
        notes: h.notes,
        draft: h.draft,
        sort_order: h.sortOrder,
        repeat_mode: h.repeatMode ?? 'daily',
        weekdays: JSON.stringify(h.weekdays ?? []),
        icon: h.icon ?? null,
        photo: h.photo ?? null,
        catalog_kind: h.kind ?? '',
        assignment_mode: h.assignmentMode ?? (h.assignedTo?.length ? 'named' : 'shared'),
        every_weeks: h.everyWeeks ?? 1,
        interval_days: h.intervalDays ?? null,
        exact_dates: JSON.stringify(h.exactDates ?? []),
        week_anchor: h.weekAnchor ?? 0,
        reminders: JSON.stringify(h.reminders ?? { mode: 'off' }),
      },
      'INSERT OR REPLACE',
    );
    this.db.run('DELETE FROM habit_rates WHERE workspace=? AND habit_id=?', this.ws, h.id);
    for (const r of h.rates)
      this.db.insert('habit_rates', {
        workspace: this.ws,
        habit_id: h.id,
        effective_date: r.effectiveDate,
        points: r.points,
        origin: r.origin,
      });
    this.db.run('DELETE FROM habit_assignments WHERE workspace=? AND habit_id=?', this.ws, h.id);
    for (const learnerId of h.assignedTo ?? [])
      this.db.insert('habit_assignments', {
        workspace: this.ws,
        habit_id: h.id,
        learner_id: learnerId,
      });
    try {
      this.db.run('DELETE FROM habit_schedule_versions WHERE workspace=? AND habit_id=?', this.ws, h.id);
      for (const version of h.versions ?? [])
        this.db.insert('habit_schedule_versions', {
          workspace: this.ws,
          habit_id: h.id,
          effective_date: version.effectiveDate,
          plans: JSON.stringify(version.plans ?? []),
        });
      this.db.run('DELETE FROM habit_date_overrides WHERE workspace=? AND habit_id=?', this.ws, h.id);
      for (const override of h.dateOverrides ?? [])
        this.db.insert('habit_date_overrides', {
          workspace: this.ws,
          habit_id: h.id,
          date: override.date,
          learner_ids: JSON.stringify(override.learnerIds ?? []),
        });
    } catch {
      // Older working copies have no version tables.
    }
  }

  private toCheckin = (r: Row): Checkin => ({
    date: r.date,
    habitId: r.habit_id,
    dayId: r.day_id,
    entryId: r.entry_id,
    status: r.status,
    capturedPoints: r.captured_points,
    notes: r.notes,
    sourceCell: r.source_cell,
    updatedAt: r.updated_at,
    learnerId: r.learner_id ?? '',
  });

  checkins() {
    return this.rows('checkins', 'date, habit_id, learner_id').map(this.toCheckin);
  }

  checkin(date: string, habitId: string, learnerId = '') {
    const r = this.db.get(
      'SELECT * FROM checkins WHERE workspace=? AND date=? AND habit_id=? AND learner_id=?',
      this.ws,
      date,
      habitId,
      learnerId,
    );
    return r ? this.toCheckin(r) : undefined;
  }

  checkinsForHabit(date: string, habitId: string) {
    return this.db
      .all('SELECT * FROM checkins WHERE workspace=? AND date=? AND habit_id=?', this.ws, date, habitId)
      .map(this.toCheckin);
  }

  putCheckin(c: Checkin) {
    this.db.insert(
      'checkins',
      {
        workspace: this.ws,
        date: c.date,
        habit_id: c.habitId,
        day_id: c.dayId,
        entry_id: c.entryId,
        status: c.status,
        captured_points: c.capturedPoints,
        notes: c.notes,
        source_cell: c.sourceCell,
        updated_at: c.updatedAt,
        learner_id: c.learnerId ?? '',
      },
      'INSERT OR REPLACE',
    );
  }

  legacy(): LegacySlot[] {
    return this.rows('legacy_schedule', 'entry_id').map((r) => ({
      entryId: r.entry_id,
      date: r.date,
      habitId: r.habit_id,
      capturedPoints: r.captured_points,
      notes: r.notes,
    }));
  }

  legacySlot(date: string, habitId: string): LegacySlot | undefined {
    const r = this.db.get(
      'SELECT * FROM legacy_schedule WHERE workspace=? AND date=? AND habit_id=? ORDER BY entry_id LIMIT 1',
      this.ws,
      date,
      habitId,
    );
    return (
      r && {
        entryId: r.entry_id,
        date: r.date,
        habitId: r.habit_id,
        capturedPoints: r.captured_points,
        notes: r.notes,
      }
    );
  }

  putLegacy(slots: LegacySlot[]) {
    const st = this.db.raw.prepare(
      'INSERT OR REPLACE INTO legacy_schedule (workspace, entry_id, date, habit_id, captured_points, notes) VALUES (?,?,?,?,?,?)',
    );
    for (const s of slots) st.run(this.ws, s.entryId, s.date, s.habitId, s.capturedPoints, s.notes);
  }

  perfectRates(): PerfectRate[] {
    return this.rows('perfect_rates', 'start_date').map((r) => ({
      startDate: r.start_date,
      points: r.points,
    }));
  }
  putPerfectRate(r: PerfectRate) {
    this.db.insert(
      'perfect_rates',
      { workspace: this.ws, start_date: r.startDate, points: r.points },
      'INSERT OR REPLACE',
    );
  }
  deletePerfectRate(startDate: string) {
    this.db.run('DELETE FROM perfect_rates WHERE workspace=? AND start_date=?', this.ws, startDate);
  }

  days(): DayRecord[] {
    return this.rows('days', 'date').map((r) => ({
      dayId: r.day_id,
      date: r.date,
      perfectRate: r.perfect_rate,
    }));
  }
  putDay(d: DayRecord, replace = false) {
    this.db.insert(
      'days',
      { workspace: this.ws, day_id: d.dayId, date: d.date, perfect_rate: d.perfectRate },
      replace ? 'INSERT OR REPLACE' : 'INSERT OR IGNORE',
    );
  }

  rewards(): Reward[] {
    return this.rows('rewards', 'id').map((r) => ({
      id: r.id,
      name: r.name,
      category: r.category,
      cost: r.cost,
      availability: r.availability,
      notes: r.notes,
      icon: r.icon ?? null,
      photo: r.photo ?? null,
    }));
  }
  putReward(r: Reward) {
    this.db.insert(
      'rewards',
      {
        workspace: this.ws,
        id: r.id,
        name: r.name,
        category: r.category,
        cost: r.cost,
        availability: r.availability,
        notes: r.notes,
        icon: r.icon ?? null,
        photo: r.photo ?? null,
      },
      'INSERT OR REPLACE',
    );
  }

  tasks(): BonusTask[] {
    return this.rows('bonus_tasks', 'date, id').map((r) => ({
      id: r.id,
      date: r.date,
      name: r.name,
      category: r.category,
      definition: r.definition,
      points: r.points,
      status: r.status,
      approvedBy: r.approved_by,
      notes: r.notes,
      person: r.person ?? '',
      icon: r.icon ?? null,
      photo: r.photo ?? null,
      learnerId: r.learner_id ?? '',
      dueDate: r.due_date ?? null,
    }));
  }
  proposals() {
    return this.rows('reward_proposals', 'id').map((r) => ({
      id: r.id,
      name: r.name,
      category: r.category,
      notes: r.notes,
      requestedBy: r.requested_by,
      status: r.status,
      rewardId: r.reward_id,
    }));
  }
  projects() {
    const links = new Map<string, ProjectLink[]>();
    try {
      for (const r of this.rows('project_links', 'sort_order, child_id')) {
        const list = links.get(r.project_id) ?? [];
        list.push({ kind: r.child_kind, id: r.child_id, sortOrder: r.sort_order });
        links.set(r.project_id, list);
      }
    } catch {
      // Older working copies have no project links.
    }
    return this.rows('projects', 'id').map((r) => ({
      id: r.id,
      name: r.name,
      notes: r.notes,
      status: r.status,
      dueDate: r.due_date,
      person: r.person ?? '',
      icon: r.icon ?? null,
      photo: r.photo ?? null,
      ownerId: r.owner_id ?? '',
      archived: !!r.archived,
      links: links.get(r.id) ?? [],
    }));
  }
  putProject(p: {
    id: string;
    name: string;
    notes: string | null;
    status: string;
    dueDate: string | null;
    person: string;
    icon?: string | null;
    photo?: string | null;
    ownerId?: string;
    archived?: boolean;
    links?: ProjectLink[];
  }) {
    this.db.insert(
      'projects',
      {
        workspace: this.ws,
        id: p.id,
        name: p.name,
        notes: p.notes,
        status: p.status,
        due_date: p.dueDate,
        person: p.person,
        icon: p.icon ?? null,
        photo: p.photo ?? null,
        owner_id: p.ownerId ?? '',
        archived: p.archived ? 1 : 0,
      },
      'INSERT OR REPLACE',
    );
    try {
      this.db.run('DELETE FROM project_links WHERE workspace=? AND project_id=?', this.ws, p.id);
      for (const link of p.links ?? [])
        this.db.insert('project_links', {
          workspace: this.ws,
          project_id: p.id,
          child_kind: link.kind,
          child_id: link.id,
          sort_order: link.sortOrder,
        });
    } catch {
      // Older working copies have no project links.
    }
  }
  deleteProject(id: string) {
    try {
      this.db.run('DELETE FROM project_links WHERE workspace=? AND project_id=?', this.ws, id);
    } catch {
      // Older working copies have no project links.
    }
    this.db.run('DELETE FROM projects WHERE workspace=? AND id=?', this.ws, id);
  }
  putProposal(p: {
    id: string;
    name: string;
    category: string;
    notes: string | null;
    requestedBy: string;
    status: string;
    rewardId: string | null;
  }) {
    this.db.insert(
      'reward_proposals',
      {
        workspace: this.ws,
        id: p.id,
        name: p.name,
        category: p.category,
        notes: p.notes,
        requested_by: p.requestedBy,
        status: p.status,
        reward_id: p.rewardId,
      },
      'INSERT OR REPLACE',
    );
  }
  putTask(t: BonusTask) {
    this.db.insert(
      'bonus_tasks',
      {
        workspace: this.ws,
        id: t.id,
        date: t.date,
        name: t.name,
        category: t.category,
        definition: t.definition,
        points: t.points,
        status: t.status,
        approved_by: t.approvedBy,
        notes: t.notes,
        person: t.person ?? '',
        icon: t.icon ?? null,
        photo: t.photo ?? null,
        learner_id: t.learnerId ?? '',
        due_date: t.dueDate ?? null,
      },
      'INSERT OR REPLACE',
    );
  }

  purchases(): Purchase[] {
    return this.rows('purchases', 'request_date, key').map((r) => ({
      key: r.key,
      id: r.id,
      requestDate: r.request_date,
      rewardId: r.reward_id,
      quotedName: r.quoted_name,
      quotedPoints: r.quoted_points,
      status: r.status,
      approvedBy: r.approved_by,
      approvalDate: r.approval_date,
      fulfilledDate: r.fulfilled_date,
      refundDate: r.refund_date,
      requestedBy: r.requested_by,
      reason: r.reason,
      notes: r.notes,
      refundedBy: r.refunded_by,
      cancelledDate: r.cancelled_date,
      declineReason: r.decline_reason ?? null,
      declineMedia: r.decline_media ?? null,
    }));
  }
  putPurchase(p: Purchase) {
    this.db.insert(
      'purchases',
      {
        workspace: this.ws,
        key: p.key,
        id: p.id,
        request_date: p.requestDate,
        reward_id: p.rewardId,
        quoted_name: p.quotedName,
        quoted_points: p.quotedPoints,
        status: p.status,
        approved_by: p.approvedBy,
        approval_date: p.approvalDate,
        fulfilled_date: p.fulfilledDate,
        refund_date: p.refundDate,
        requested_by: p.requestedBy,
        reason: p.reason,
        notes: p.notes,
        refunded_by: p.refundedBy,
        cancelled_date: p.cancelledDate,
        decline_reason: p.declineReason,
        decline_media: p.declineMedia,
      },
      'INSERT OR REPLACE',
    );
  }

  actions(limit?: number): ActionRecord[] {
    const rows = limit
      ? this.db.all('SELECT * FROM actions WHERE workspace=? ORDER BY seq DESC LIMIT ?', this.ws, limit)
      : this.rows('actions', 'seq');
    return rows.map((r) => ({
      seq: r.seq,
      actionId: r.action_id,
      kind: r.kind,
      entity: r.entity,
      entityId: r.entity_id,
      actor: r.actor,
      effectiveDate: r.effective_date,
      recordedAt: r.recorded_at,
      requestId: r.request_id,
      summary: r.summary,
      delta: r.delta,
      detail: r.detail ? JSON.parse(r.detail) : null,
      imported: !!r.imported,
    }));
  }

  addAction(
    a: Omit<ActionRecord, 'seq' | 'actionId' | 'imported' | 'detail' | 'delta' | 'requestId'> &
      Partial<ActionRecord>,
  ) {
    const seq = (this.db.get('SELECT MAX(seq) AS s FROM actions WHERE workspace=?', this.ws)?.s ?? 0) + 1;
    this.db.insert('actions', {
      workspace: this.ws,
      seq,
      action_id: a.actionId ?? randomUUID(),
      kind: a.kind,
      entity: a.entity,
      entity_id: a.entityId,
      actor: a.actor,
      effective_date: a.effectiveDate,
      recorded_at: a.recordedAt,
      request_id: a.requestId ?? null,
      summary: a.summary,
      delta: a.delta ?? null,
      detail: a.detail === undefined ? null : JSON.stringify(a.detail),
      imported: a.imported ?? false,
    });
  }

  quarantine(): QuarantineItem[] {
    return this.rows('quarantine', 'id').map((r) => ({
      id: r.id,
      kind: r.kind,
      ref: r.ref,
      reason: r.reason,
      record: JSON.parse(r.record),
      resolved: !!r.resolved,
    }));
  }
  addQuarantine(q: Omit<QuarantineItem, 'id' | 'resolved'>) {
    const id = (this.db.get('SELECT MAX(id) AS s FROM quarantine WHERE workspace=?', this.ws)?.s ?? 0) + 1;
    this.db.insert('quarantine', {
      workspace: this.ws,
      id,
      kind: q.kind,
      ref: q.ref,
      reason: q.reason,
      record: JSON.stringify(q.record),
    });
  }
  resolveQuarantine(id: number) {
    this.db.run('UPDATE quarantine SET resolved=1 WHERE workspace=? AND id=?', this.ws, id);
  }

  nextId(prefix: string, width = 3) {
    const row = this.db.get(
      'SELECT next_value FROM id_counters WHERE workspace=? AND prefix=?',
      this.ws,
      prefix,
    );
    let n = row?.next_value ?? 1;
    const table = {
      G: 'habits',
      R: 'rewards',
      T: 'bonus_tasks',
      X: 'purchases',
      L: 'legacy_schedule',
      P: 'reward_proposals',
      J: 'projects',
    }[prefix]!;
    const col = prefix === 'L' ? 'entry_id' : 'id';
    const used = this.db.all(`SELECT ${col} AS id FROM ${table} WHERE workspace=?`, this.ws).map((r) => r.id);
    if (prefix === 'L')
      for (const r of this.db.all(
        'SELECT entry_id AS id FROM checkins WHERE workspace=? AND entry_id IS NOT NULL',
        this.ws,
      ))
        used.push(r.id);
    const re = new RegExp(`^${prefix}(\\d+)$`);
    for (const id of used) {
      const m = typeof id === 'string' ? re.exec(id) : null;
      if (m && m[1].length <= 8) n = Math.max(n, Number(m[1]) + 1);
    }
    this.db.insert('id_counters', { workspace: this.ws, prefix, next_value: n + 1 }, 'INSERT OR REPLACE');
    return prefix + String(n).padStart(width, '0');
  }

  reserveId(prefix: string, id: string | null) {
    const m = id ? new RegExp(`^${prefix}(\\d+)$`).exec(id) : null;
    if (!m || m[1].length > 8) return;
    this.db.run(
      'INSERT INTO id_counters VALUES (?,?,?) ON CONFLICT(workspace, prefix) DO UPDATE SET next_value = MAX(next_value, excluded.next_value)',
      this.ws,
      prefix,
      Number(m[1]) + 1,
    );
  }

  load(): WorkspaceData {
    const habits = this.habits();
    const base = new Map(habits.map((h) => [h.id, h.rates.find((r) => r.origin === 'import')?.points]));
    const legacyOverrides: WorkspaceData['legacyOverrides'] = [];
    const legacyNotes: WorkspaceData['legacyNotes'] = [];
    for (const r of this.db.all(
      'SELECT date, habit_id, captured_points, notes FROM legacy_schedule WHERE workspace=? AND date IS NOT NULL',
      this.ws,
    )) {
      if (r.captured_points && base.has(r.habit_id) && r.captured_points !== base.get(r.habit_id))
        legacyOverrides.push({ date: r.date, habitId: r.habit_id, points: r.captured_points });
      if (r.notes) legacyNotes.push({ date: r.date, habitId: r.habit_id, notes: r.notes });
    }
    return {
      settings: this.settings(),
      habits,
      checkins: this.checkins(),
      perfectRates: this.perfectRates(),
      days: this.days(),
      rewards: this.rewards(),
      rewardProposals: this.proposals(),
      projects: this.projects(),
      bonusTasks: this.tasks(),
      purchases: this.purchases(),
      legacyOverrides,
      legacyNotes,
      learners: [],
    };
  }

  dump() {
    const tables: Record<string, Row[]> = {};
    for (const t of DATA_TABLES) tables[t] = this.rows(t).map(({ workspace: _w, ...rest }) => ({ ...rest }));
    const { revision: _r, ...settings } = this.settings();
    return { settings, tables };
  }

  replaceAll(snapshot: { settings: Partial<Settings>; tables: Record<string, Row[]> }) {
    // Issued IDs stay retired even when older data comes back.
    const counters = this.db.all('SELECT prefix, next_value FROM id_counters WHERE workspace=?', this.ws);
    for (const t of DATA_TABLES) {
      const cols = this.db
        .all(`PRAGMA table_info(${t})`)
        .map((c) => c.name as string)
        .filter((c) => c !== 'workspace');
      this.db.run(`DELETE FROM ${t} WHERE workspace=?`, this.ws);
      const st = this.db.raw.prepare(
        `INSERT INTO ${t} (workspace, ${cols.join(',')}) VALUES (?, ${cols.map(() => '?').join(',')})`,
      );
      for (const row of snapshot.tables[t] ?? [])
        st.run(
          this.ws,
          ...cols.map((c) => {
            if (c === 'learner_id') return row[c] ?? '';
            return row[c] ?? null;
          }),
        );
    }
    for (const c of counters)
      this.db.run(
        'INSERT INTO id_counters VALUES (?,?,?) ON CONFLICT(workspace, prefix) DO UPDATE SET next_value = MAX(next_value, excluded.next_value)',
        this.ws,
        c.prefix,
        c.next_value,
      );
    this.updateSettings(snapshot.settings);
  }
}
