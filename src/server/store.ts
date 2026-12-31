import type { Clock } from '../domain/dates';
import { DomainError, type Profile } from '../domain/types';
import type { Row } from './db';
import { TABLES, WORKSPACE_COLS } from './tables';
import { Workspace } from './workspace';

import type { Backend } from './backend';

type Snapshot = { workspace: Row; tables: Record<string, Row[]> };

const keyOf = (t: string, r: Row) => TABLES[t].pk.map((c) => r[c]).join('\u0000');
const same = (t: string, a: Row, b: Row) => TABLES[t].cols.every((c) => (a[c] ?? null) === (b[c] ?? null));

export class Store {
  private cache = new Map<Profile, Snapshot>();
  failNextCommit = false;

  constructor(
    readonly backend: Backend,
    readonly clock: Clock,
  ) {}

  revision(token: string, p: Profile) {
    return this.backend.rpc<{ revision: number; time_zone: string; initialized: number }>(token, 'revision', {
      workspace: p,
    });
  }

  private async snapshot(token: string, p: Profile): Promise<Snapshot> {
    const cached = this.cache.get(p);
    if (cached && (await this.revision(token, p)).revision === cached.workspace.revision) return cached;
    let raw: any;
    for (let i = 0; i < 5; i++) {
      raw = await this.backend.rpc(token, 'load', { workspace: p, tables: Object.keys(TABLES) });
      if (!raw.retry) break;
    }
    if (raw.retry) throw new DomainError('Storage is busy. Please try again.', 'storage', 503);
    const { workspace, ...tables } = raw;
    const snap = { workspace, tables };
    this.cache.set(p, snap);
    return snap;
  }

  private hydrate(p: Profile, snap: Snapshot) {
    const w = new Workspace(p, this.clock);
    const db = w.db;
    db.tx(() => {
      db.run(
        `UPDATE workspace SET ${WORKSPACE_COLS.map((c) => `${c}=?`).join(',')} WHERE workspace=?`,
        ...WORKSPACE_COLS.map((c) => snap.workspace[c]),
        p,
      );
      for (const [t, def] of Object.entries(TABLES)) {
        const st = db.raw.prepare(
          `INSERT INTO ${t} (workspace, ${def.cols.join(',')}) VALUES (?, ${def.cols.map(() => '?').join(',')})`,
        );
        for (const r of snap.tables[t] ?? [])
          st.run(
            p,
            ...def.cols.map((c) => {
              if (c === 'learner_id' || c === 'owner_id' || c === 'catalog_kind') return r[c] ?? '';
              if (c === 'assignment_mode') return r[c] ?? 'shared';
              if (c === 'every_weeks' || c === 'week_anchor' || c === 'archived' || c === 'sort_order')
                return r[c] ?? 0;
              if (c === 'exact_dates' || c === 'weekdays' || c === 'learner_ids') return r[c] ?? '[]';
              if (c === 'reminders') return r[c] ?? '{"mode":"off"}';
              if (c === 'plans') return r[c] ?? '[]';
              return r[c] ?? null;
            }),
          );
      }
    });
    return w;
  }

  private track(w: Workspace) {
    w.db.raw.exec('CREATE TEMP TABLE dirty (t TEXT)');
    for (const t of Object.keys(TABLES))
      for (const ev of ['INSERT', 'UPDATE', 'DELETE'])
        w.db.raw.exec(
          `CREATE TEMP TRIGGER d_${t}_${ev} AFTER ${ev} ON ${t} BEGIN INSERT INTO dirty SELECT '${t}' WHERE NOT EXISTS (SELECT 1 FROM dirty WHERE t='${t}'); END`,
        );
  }

  private dehydrate(w: Workspace, before: Snapshot): Snapshot & { dirty: Set<string> } {
    const ws = w.db.get('SELECT * FROM workspace WHERE workspace=?', w.profile)!;
    const dirty = new Set(w.db.all('SELECT DISTINCT t FROM dirty').map((r) => r.t as string));
    const tables: Record<string, Row[]> = { ...before.tables };
    for (const t of dirty)
      tables[t] = w.db
        .all(`SELECT ${TABLES[t].cols.join(',')} FROM ${t} WHERE workspace=?`, w.profile)
        .map((r) => ({ ...r }));
    return { workspace: Object.fromEntries(WORKSPACE_COLS.map((c) => [c, ws[c]])), tables, dirty };
  }

  async read<T>(token: string, p: Profile, fn: (w: Workspace) => T): Promise<T> {
    const w = this.hydrate(p, await this.snapshot(token, p));
    try {
      return fn(w);
    } finally {
      w.close();
    }
  }

  /** Runs fn on a working copy and commits its changes atomically, retrying on a concurrent write. */
  async write<T>(token: string, p: Profile, fn: (w: Workspace) => T): Promise<T> {
    for (let attempt = 0; attempt < 5; attempt++) {
      const before = await this.snapshot(token, p);
      const w = this.hydrate(p, before);
      try {
        this.track(w);
        const result = fn(w);
        const { dirty, ...after } = this.dehydrate(w, before);
        const changes: Record<string, { upserts: Row[]; deletes: Row[] }> = {};
        for (const t of dirty) {
          const old = new Map((before.tables[t] ?? []).map((r) => [keyOf(t, r), r]));
          const upserts: Row[] = [];
          for (const r of after.tables[t]) {
            const k = keyOf(t, r);
            const o = old.get(k);
            if (!o || !same(t, o, r)) upserts.push(r);
            old.delete(k);
          }
          const deletes = [...old.values()].map((r) =>
            Object.fromEntries(TABLES[t].pk.map((c) => [c, r[c]])),
          );
          if (upserts.length || deletes.length) changes[t] = { upserts, deletes };
        }
        const settingsChanged = WORKSPACE_COLS.some((c) => before.workspace[c] !== after.workspace[c]);
        if (!settingsChanged && !Object.keys(changes).length) return result;
        if (this.failNextCommit) {
          this.failNextCommit = false;
          throw new DomainError('Storage is unavailable right now. Please try again.', 'storage', 503);
        }
        const res = await this.backend.rpc(token, 'commit', {
          workspace: p,
          expected: before.workspace.revision,
          settings: after.workspace,
          changes,
        });
        if (res.ok) {
          after.workspace.revision = res.revision;
          this.cache.set(p, after);
          return result;
        }
        this.cache.delete(p);
      } finally {
        w.close();
      }
    }
    throw new DomainError('Another change was saved at the same time. Please try again.', 'conflict', 409);
  }
}
