import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { DomainError, type LegacySlot, type Profile } from '../domain/types';
import type { Backend } from './backend';
import { sha256 } from './repo';
import { normalizeSnapshot, parseLegacyCsv, validId, type NormalizedImport } from './snapshot';
import type { RawSnapshot, Rejected } from '../shared/import-types';

export const PRACTICE_OPENING_DATE = '2026-11-18';
const PRACTICE_IMPORT = 'practice-import';
export const SEED_NAMES = ['personal', 'practice', 'starter-schedule'] as const;

export const pack = (s: string) => gzipSync(s).toString('base64');
export const unpack = (s: string) => gunzipSync(Buffer.from(s, 'base64')).toString('utf8');

export function handoffDataDir(dir: string) {
  const root = resolve(dir);
  return existsSync(join(root, 'data')) ? join(root, 'data') : root;
}

export async function uploadSeeds(backend: Backend, dir: string, overwrite = false) {
  const data = handoffDataDir(dir);
  const files: [string, string][] = [
    ['personal', 'personal.json'],
    ['practice', 'practice.json'],
    ['starter-schedule', 'starter-schedule.csv'],
  ];
  const existing = new Set(await backend.admin<string[]>('seed.list'));
  const done: string[] = [];
  for (const [name, file] of files) {
    const p = join(data, file);
    if (!existsSync(p) || (existing.has(name) && !overwrite)) continue;
    const content = readFileSync(p, 'utf8');
    if (name === 'starter-schedule') parseLegacyCsv(content);
    else if (JSON.parse(content).profile !== name) throw new Error(`${file} has the wrong profile.`);
    await backend.admin('seed.put', { name, content: pack(content) });
    done.push(name);
  }
  return done;
}

export interface ImportPayload {
  kind: 'json' | 'xlsx';
  name: string;
  sourceHash: string;
  snapshot: RawSnapshot;
  legacy?: LegacySlot[];
  rejected?: Rejected[];
}

export class Seeds {
  private legacyCache?: LegacySlot[];
  constructor(private backend: Backend) {}

  async list(token: string) {
    const names = await this.backend.rpc<string[]>(token, 'seed.list');
    return names.includes(PRACTICE_IMPORT) && !names.includes('practice') ? [...names, 'practice'] : names;
  }
  /** Keeps the file a practice workspace was created from, so it can be reset later. */
  async rememberPractice(n: NormalizedImport) {
    const names = await this.backend.admin<string[]>('seed.list');
    if (names.includes('practice')) return;
    await this.backend.admin('seed.put', { name: PRACTICE_IMPORT, content: pack(JSON.stringify(n)) });
  }
  private async get(token: string, name: string) {
    const v = await this.backend.rpc<string | null>(token, 'seed.get', { name });
    return v ? unpack(v) : null;
  }
  async legacy(token: string) {
    if (this.legacyCache) return this.legacyCache;
    const csv = await this.get(token, 'starter-schedule');
    if (!csv) return [];
    return (this.legacyCache = parseLegacyCsv(csv));
  }
  async snapshot(token: string, profile: Profile, today: string) {
    const content = await this.get(token, profile);
    if (!content && profile === 'practice') {
      const saved = await this.get(token, PRACTICE_IMPORT);
      if (saved) return JSON.parse(saved) as NormalizedImport;
    }
    if (!content)
      throw new DomainError(
        'The starting data has not been loaded. Import a snapshot or V6 workbook instead.',
        'handoff_missing',
        404,
      );
    const n = normalizeSnapshot(JSON.parse(content), {
      today,
      sourceName: `${profile}.json`,
      sourceHash: sha256(content),
      legacy: await this.legacy(token),
    });
    if (n.profile !== profile) throw new DomainError('The starting data has the wrong profile.');
    return n;
  }
  async parse(token: string, payload: ImportPayload, today: string) {
    if (!payload || (payload.kind !== 'json' && payload.kind !== 'xlsx'))
      throw new DomainError('Unsupported import.');
    const name = String(payload.name ?? 'import').slice(0, 200);
    const sourceHash = /^[a-f0-9]{64}$/.test(payload.sourceHash ?? '')
      ? payload.sourceHash
      : sha256(JSON.stringify(payload.snapshot));
    let legacy: LegacySlot[];
    let rejected: Rejected[] = [];
    if (payload.kind === 'xlsx') {
      legacy = sanitizeLegacy(payload.legacy ?? []);
      rejected = (Array.isArray(payload.rejected) ? payload.rejected : []).slice(0, 5000).map((r) => ({
        kind: String(r.kind).slice(0, 40),
        ref: String(r.ref).slice(0, 80),
        reason: String(r.reason).slice(0, 200),
        record: r.record ?? null,
      }));
    } else legacy = await this.legacy(token);
    return {
      kind: payload.kind,
      normalized: normalizeSnapshot(payload.snapshot, {
        today,
        sourceName: name,
        sourceHash,
        legacy,
        rejected,
      }),
    };
  }
}

function sanitizeLegacy(list: unknown): LegacySlot[] {
  if (!Array.isArray(list) || list.length > 100000) throw new DomainError('Invalid schedule data.');
  const seen = new Set<string>();
  const out: LegacySlot[] = [];
  for (const l of list as any[]) {
    if (!l || !validId(l.entryId) || seen.has(l.entryId)) continue;
    seen.add(l.entryId);
    const dated =
      typeof l.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(l.date) && typeof l.habitId === 'string';
    out.push({
      entryId: l.entryId,
      date: dated ? l.date : null,
      habitId: dated ? l.habitId.slice(0, 32) : null,
      capturedPoints:
        Number.isInteger(l.capturedPoints) && l.capturedPoints >= 1 && l.capturedPoints <= 100000
          ? l.capturedPoints
          : null,
      notes: typeof l.notes === 'string' ? l.notes.replaceAll('\u0000', '').slice(0, 5000) : null,
    });
  }
  return out;
}
