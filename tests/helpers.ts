import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fixedClock, type Clock } from '../src/domain/dates';
import type { Profile } from '../src/domain/types';
import { handoffDataDir } from '../src/server/handoff';
import { normalizeSnapshot, parseLegacyCsv } from '../src/server/snapshot';
import { sha256 } from '../src/server/repo';
import { Workspace, type Actor } from '../src/server/workspace';

function findHandoffDir() {
  if (process.env.KHOI_HANDOFF_DIR) return resolve(process.env.KHOI_HANDOFF_DIR);
  for (const dir of ['fixtures', '..']) {
    const root = resolve(dir);
    if (existsSync(resolve(handoffDataDir(root), 'practice.json'))) return root;
  }
  return resolve('..');
}

export const HANDOFF_DIR = findHandoffDir();
const dataDir = handoffDataDir(HANDOFF_DIR);
if (!existsSync(resolve(dataDir, 'practice.json')))
  throw new Error(
    `Handoff data not found in ${HANDOFF_DIR}. Set KHOI_HANDOFF_DIR to the extracted handoff folder.`,
  );
const legacy = parseLegacyCsv(readFileSync(resolve(dataDir, 'starter-schedule.csv'), 'utf8'));
export const handoff = {
  dataDir,
  legacy: () => legacy,
  snapshot(p: Profile, today: string) {
    const content = readFileSync(resolve(dataDir, `${p}.json`), 'utf8');
    return normalizeSnapshot(JSON.parse(content), {
      today,
      sourceName: `${p}.json`,
      sourceHash: sha256(content),
      legacy,
    });
  },
};

export const TEST_CLOCK = fixedClock('2026-12-05T20:00:00Z');
export const learner: Actor = { name: 'Khoi', role: 'learner' };
export const reviewer: Actor = { name: 'Reviewer', role: 'reviewer' };

export const rawSnapshot = (p: Profile) =>
  JSON.parse(readFileSync(resolve(handoff.dataDir, `${p}.json`), 'utf8'));

export function normalize(raw: any, today = '2026-12-05') {
  return normalizeSnapshot(raw, {
    today,
    sourceName: 'test.json',
    sourceHash: sha256(JSON.stringify(raw)),
    legacy: handoff.legacy(),
  });
}

export function makeWorkspace(p: Profile, opts: { clock?: Clock; raw?: any } = {}) {
  const w = new Workspace(p, opts.clock ?? TEST_CLOCK);
  const n = opts.raw ? normalize(opts.raw, w.today()) : handoff.snapshot(p, w.today());
  w.applyImport(n, { actor: 'Setup', kind: 'setup' });
  return w;
}

export function run(w: Workspace, type: string, args: Record<string, any> = {}, actor: Actor = reviewer) {
  return w.execute({ type, requestId: randomUUID(), confirmed: true, ...args }, actor);
}

export const mark = (w: Workspace, date: string, habitId: string, status: 'Done' | 'Missed' | null) =>
  run(w, 'checkin.set', { date, habitId, status }, learner);

export const balance = (w: Workspace) => w.ledger().wallet.available;

const workbookDir =
  [HANDOFF_DIR, resolve(dataDir, '..')].map((d) => resolve(d, 'workbooks')).find((d) => existsSync(d)) ??
  resolve(HANDOFF_DIR, 'workbooks');
export const workbookPath = (name: string) => resolve(workbookDir, name);
export const hasWorkbooks = existsSync(workbookPath('Khoi_Point_System_V6_Practice.xlsx'));
