import { DatabaseSync } from 'node:sqlite';
import schema from './working-schema';

export type Row = Record<string, any>;

/** In-memory working copy of one workspace for the duration of a request. */
export class Db {
  readonly raw: DatabaseSync;
  private depth = 0;
  /** Test hook: throw inside the next transaction before commit. */
  failNextCommit = false;

  constructor() {
    this.raw = new DatabaseSync(':memory:');
    this.raw.exec(schema);
  }

  all(sql: string, ...args: any[]): Row[] {
    return this.raw.prepare(sql).all(...args) as Row[];
  }
  get(sql: string, ...args: any[]): Row | undefined {
    return this.raw.prepare(sql).get(...args) as Row | undefined;
  }
  run(sql: string, ...args: any[]) {
    return this.raw
      .prepare(sql)
      .run(...args.map((a) => (a === undefined ? null : typeof a === 'boolean' ? Number(a) : a)));
  }

  tx<T>(fn: () => T): T {
    if (this.depth > 0) return fn();
    this.raw.exec('BEGIN IMMEDIATE');
    this.depth++;
    try {
      const out = fn();
      if (this.failNextCommit) {
        this.failNextCommit = false;
        throw new Error('Simulated write failure');
      }
      this.raw.exec('COMMIT');
      return out;
    } catch (e) {
      this.raw.exec('ROLLBACK');
      throw e;
    } finally {
      this.depth--;
    }
  }

  insert(table: string, row: Row, mode: 'INSERT' | 'INSERT OR REPLACE' | 'INSERT OR IGNORE' = 'INSERT') {
    const cols = Object.keys(row);
    this.run(
      `${mode} INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
      ...cols.map((c) => row[c]),
    );
  }

  close() {
    this.raw.close();
  }
}
