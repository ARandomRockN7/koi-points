import { isValidTimeZone } from '../../../domain/dates';
import { dayIn, unavailable } from '../errors';
import { validRef, type ExternalList, type ExternalTask, type TaskSource } from '../types';
import { TickTickApi } from './api';

const PAGE = 200;

const clean = (v: unknown, max: number) =>
  typeof v === 'string'
    ? v
        .replace(/\u0000/g, '')
        .trim()
        .slice(0, max)
    : '';

export function parseTime(v: unknown): Date | null {
  if (typeof v !== 'string') return null;
  const d = new Date(v.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
  return Number.isNaN(d.getTime()) ? null : d;
}
const ttTime = (ms: number) => new Date(ms).toISOString().replace('Z', '+0000');

/** Keeps only the fields the sync uses. Notes and subtasks are dropped. */
export function toTask(raw: any, tz: string): ExternalTask | null {
  if (!raw || !validRef(raw.id) || !validRef(raw.projectId)) return null;
  if (raw.kind === 'NOTE' || raw.parentId) return null;
  const status =
    raw.status === 2 ? 'completed' : raw.status === -1 ? 'abandoned' : raw.status === 0 ? 'open' : null;
  if (!status) return null;
  const due = parseTime(raw.dueDate);
  const dueTz = raw.isAllDay && isValidTimeZone(raw.timeZone) ? raw.timeZone : tz;
  return {
    id: raw.id,
    listId: raw.projectId,
    title: clean(raw.title, 120) || 'Untitled task',
    status,
    completedAt: status === 'completed' ? (parseTime(raw.completedTime)?.toISOString() ?? null) : null,
    dueDate: due ? dayIn(due.toISOString(), dueTz) : null,
    repeating: !!raw.repeatFlag,
  };
}

/** Read-only task access. The only POST to the data API is the completed-task query. */
export class TickTickClient extends TickTickApi implements TaskSource {
  async lists(token: string): Promise<ExternalList[]> {
    const d = await this.call(token, 'project');
    if (!Array.isArray(d)) throw unavailable();
    return d
      .filter((p) => validRef(p?.id) && !p.closed && p.kind !== 'NOTE')
      .map((p) => ({ id: p.id, name: clean(p.name, 80) || 'Untitled list' }));
  }

  async openTasks(token: string, listId: string, tz: string) {
    const d = await this.call(token, `project/${encodeURIComponent(listId)}/data`);
    const tasks = Array.isArray(d?.tasks) ? d.tasks : [];
    return (tasks as any[])
      .map((t) => toTask(t, tz))
      .filter((t): t is ExternalTask => !!t && t.status === 'open' && t.listId === listId);
  }

  async task(token: string, listId: string, id: string, tz: string) {
    const d = await this.call(token, `project/${encodeURIComponent(listId)}/task/${encodeURIComponent(id)}`);
    return d ? toTask(d, tz) : null;
  }

  async completed(token: string, listIds: string[], from: number, to: number, tz: string) {
    const out = new Map<string, ExternalTask>();
    const allowed = new Set(listIds);
    let calls = 0;
    const walk = async (a: number, b: number): Promise<void> => {
      if (++calls > 40) throw unavailable('There are too many TickTick tasks to sync at once.');
      const d = await this.call(token, 'task/completed', {
        projectIds: listIds,
        startDate: ttTime(a),
        endDate: ttTime(b),
      });
      if (!Array.isArray(d)) throw unavailable();
      if (d.length >= PAGE) {
        if (b - a < 2000) throw unavailable('There are too many TickTick tasks to sync at once.');
        const mid = Math.floor((a + b) / 2);
        await walk(a, mid);
        await walk(mid + 1, b);
        return;
      }
      for (const raw of d) {
        const t = toTask(raw, tz);
        if (t && t.status === 'completed' && t.completedAt && allowed.has(t.listId)) {
          const key = t.repeating ? `${t.id}|${dayIn(t.completedAt, tz)}` : t.id;
          const prev = out.get(key);
          if (!prev || prev.completedAt! < t.completedAt) out.set(key, t);
        }
      }
    };
    if (listIds.length) await walk(from, to);
    return [...out.values()];
  }
}
