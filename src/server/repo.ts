import { createHash, randomUUID } from 'node:crypto';
import type { Db, Row } from './db';
import type {
  ActionRecord,
  BonusTask,
  Checkin,
  DayRecord,
  Habit,
  LegacySlot,
  PerfectRate,
  Profile,
  Purchase,
  QuarantineItem,
  Reward,
  FamilyGoal,
  Project,
  ProjectEvent,
  CoreTask,
  CoreMark,
  PointAdjustment,
  Settings,
  WorkspaceData,
} from '../domain/types';

export const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');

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
  'legacy_schedule',
  'checkins',
  'perfect_rates',
  'days',
  'rewards',
  'bonus_tasks',
  'purchases',
  'actions',
  'requests',
  'quarantine',
  'import_records',
  'integration_settings',
  'integration_links',
  'goals',
  'projects',
  'project_events',
  'core_tasks',
  'core_marks',
  'adjustments',
] as const;
/** Tables added after the first backups were made. */
export const OPTIONAL_TABLES = new Set<string>([
  'integration_settings',
  'integration_links',
  'goals',
  'projects',
  'project_events',
  'core_tasks',
  'core_marks',
  'adjustments',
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
      initialized: !!r.initialized,
      openingDate: r.opening_date,
      revision: r.revision,
    };
  }

  updateSettings(p: Partial<Settings>) {
    const s = { ...this.settings(), ...p };
    this.db.run(
      'UPDATE workspace SET time_zone=?, selected_reward_id=?, learner_name=?, initialized=?, opening_date=? WHERE workspace=?',
      s.timeZone,
      s.selectedRewardId,
      s.learnerName,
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
      picture: r.picture ?? null,
    }));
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
        picture: h.picture ?? null,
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
  });

  checkins() {
    return this.rows('checkins', 'date, habit_id').map(this.toCheckin);
  }

  checkin(date: string, habitId: string) {
    const r = this.db.get(
      'SELECT * FROM checkins WHERE workspace=? AND date=? AND habit_id=?',
      this.ws,
      date,
      habitId,
    );
    return r ? this.toCheckin(r) : undefined;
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
      picture: r.picture ?? null,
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
        picture: r.picture ?? null,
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
      picture: r.picture ?? null,
    }));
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
        picture: t.picture ?? null,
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
      J: 'goals',
      P: 'projects',
      E: 'project_events',
      C: 'core_tasks',
      A: 'adjustments',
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

  goals(): FamilyGoal[] {
    return this.rows('goals', 'id').map((r) => ({
      id: r.id,
      name: r.name,
      detail: r.detail,
      status: r.status,
      createdBy: r.created_by,
      picture: r.picture ?? null,
    }));
  }
  putGoal(g: FamilyGoal) {
    this.db.insert(
      'goals',
      {
        workspace: this.ws,
        id: g.id,
        name: g.name,
        detail: g.detail,
        status: g.status,
        created_by: g.createdBy,
        picture: g.picture ?? null,
      },
      'INSERT OR REPLACE',
    );
  }
  projects(): Project[] {
    return this.rows('projects', 'id').map((r) => ({
      id: r.id,
      name: r.name,
      goal: r.goal,
      status: r.status,
      createdBy: r.created_by,
      points: Number(r.points ?? 0),
      approvedBy: r.approved_by ?? null,
      approvedDate: r.approved_date ?? null,
      picture: r.picture ?? null,
    }));
  }
  putProject(p: Project) {
    this.db.insert(
      'projects',
      {
        workspace: this.ws,
        id: p.id,
        name: p.name,
        goal: p.goal,
        status: p.status,
        created_by: p.createdBy,
        points: p.points ?? 0,
        approved_by: p.approvedBy ?? null,
        approved_date: p.approvedDate ?? null,
        picture: p.picture ?? null,
      },
      'INSERT OR REPLACE',
    );
  }
  projectEvents(): ProjectEvent[] {
    return this.rows('project_events', 'created_at, id').map((r) => ({
      id: r.id,
      projectId: r.project_id,
      date: r.date,
      body: r.body,
      author: r.author,
      createdAt: r.created_at,
      proofId: r.proof_id ?? null,
      proofKind: r.proof_kind ?? null,
    }));
  }
  putProjectEvent(e: ProjectEvent) {
    this.db.insert(
      'project_events',
      {
        workspace: this.ws,
        id: e.id,
        project_id: e.projectId,
        date: e.date,
        body: e.body,
        author: e.author,
        created_at: e.createdAt,
        proof_id: e.proofId ?? null,
        proof_kind: e.proofKind ?? null,
      },
      'INSERT OR REPLACE',
    );
  }
  coreTasks(): CoreTask[] {
    return this.rows('core_tasks', 'id').map((r) => ({
      id: r.id,
      name: r.name,
      definition: r.definition,
      startDate: r.start_date,
      endDate: r.end_date,
      picture: r.picture ?? null,
    }));
  }
  putCoreTask(t: CoreTask) {
    this.db.insert(
      'core_tasks',
      {
        workspace: this.ws,
        id: t.id,
        name: t.name,
        definition: t.definition,
        start_date: t.startDate,
        end_date: t.endDate,
        picture: t.picture ?? null,
      },
      'INSERT OR REPLACE',
    );
  }
  coreMarks(): CoreMark[] {
    return this.rows('core_marks', 'date, core_id').map((r) => ({
      date: r.date,
      coreId: r.core_id,
      status: r.status,
      updatedAt: r.updated_at,
    }));
  }
  putCoreMark(m: CoreMark) {
    this.db.insert(
      'core_marks',
      { workspace: this.ws, date: m.date, core_id: m.coreId, status: m.status, updated_at: m.updatedAt },
      'INSERT OR REPLACE',
    );
  }
  clearCoreMark(date: string, coreId: string) {
    this.db.run('DELETE FROM core_marks WHERE workspace=? AND date=? AND core_id=?', this.ws, date, coreId);
  }
  adjustments(): PointAdjustment[] {
    return this.rows('adjustments', 'date, id').map((r) => ({
      id: r.id,
      date: r.date,
      points: r.points,
      reason: r.reason,
      actor: r.actor,
      createdAt: r.created_at,
    }));
  }
  putAdjustment(a: PointAdjustment) {
    this.db.insert('adjustments', {
      workspace: this.ws,
      id: a.id,
      date: a.date,
      points: a.points,
      reason: a.reason,
      actor: a.actor,
      created_at: a.createdAt,
    });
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
      bonusTasks: this.tasks(),
      purchases: this.purchases(),
      goals: this.goals(),
      projects: this.projects(),
      projectEvents: this.projectEvents(),
      coreTasks: this.coreTasks(),
      coreMarks: this.coreMarks(),
      adjustments: this.adjustments(),
      legacyOverrides,
      legacyNotes,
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
      for (const row of snapshot.tables[t] ?? []) st.run(this.ws, ...cols.map((c) => row[c] ?? null));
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
