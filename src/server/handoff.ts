import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { DomainError, type LegacySlot, type Profile } from '../domain/types';
import type { Backend } from './backend';
import { sha256 } from './repo';
import { normalizeSnapshot, parseLegacyCsv, type NormalizedImport } from './snapshot';
import type { RawSnapshot } from '../shared/import-types';

export const SEED_NAMES = ['personal', 'starter-schedule'] as const;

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
  kind: 'json';
  name: string;
  sourceHash: string;
  snapshot: RawSnapshot;
}

export class Seeds {
  private legacyCache?: LegacySlot[];
  constructor(private backend: Backend) {}

  async list(token: string) {
    return this.backend.rpc<string[]>(token, 'seed.list');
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
    if (!content)
      throw new DomainError(
        'The starting data has not been loaded. Restore a family backup instead.',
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
    if (!payload || payload.kind !== 'json') throw new DomainError('Unsupported import.');
    const name = String(payload.name ?? 'import').slice(0, 200);
    const sourceHash = /^[a-f0-9]{64}$/.test(payload.sourceHash ?? '')
      ? payload.sourceHash
      : sha256(JSON.stringify(payload.snapshot));
    return {
      kind: payload.kind,
      normalized: normalizeSnapshot(payload.snapshot, {
        today,
        sourceName: name,
        sourceHash,
        legacy: await this.legacy(token),
      }),
    };
  }
}
