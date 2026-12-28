import { addDays } from '../../domain/dates';
import { dayIn } from './errors';
import type { PullContext, SyncModule } from './module';
import type { SyncSession } from './records';
import {
  listStart,
  type ExternalTask,
  type IntegrationLink,
  type SyncSnapshot,
  type TaskSource,
} from './types';

const MAX_CHECKS = 20;
const WINDOW_DAYS = 7;

/** Completed tasks fill in the daily habit or finish a linked bonus task. */
export class TaskCompletions implements SyncModule<SyncSnapshot> {
  readonly name = 'task-completions';
  constructor(private source: TaskSource) {}

  async pull({ token, tz, today, now, settings, links, bonusStatus }: PullContext): Promise<SyncSnapshot> {
    const weekAgo = addDays(today, -WINDOW_DAYS);
    const first = settings.startDate > weekAgo ? settings.startDate : weekAgo;
    // Start a day early in UTC and filter by the workspace's own calendar day.
    const from = Date.parse(`${addDays(first, -1)}T00:00:00Z`);
    const listIds = settings.lists.map((l) => l.id);
    const completed =
      from < now
        ? (await this.source.completed(token, listIds, from, now, tz)).filter(
            (t) => t.completedAt && dayIn(t.completedAt, tz) >= first,
          )
        : [];
    const seen = new Set(completed.map((t) => t.id));
    const tasks = links.filter((l) => l.kind === 'task' && !seen.has(l.externalId) && l.listId && !l.flag);
    const pending = tasks.filter((l) => {
      const bonus = l.bonusTaskId ? bonusStatus.get(l.bonusTaskId) : undefined;
      return (
        l.target === 'bonus' &&
        !l.handled &&
        l.status === 'open' &&
        (bonus === 'Not started' || bonus === 'In progress')
      );
    });
    const recent = tasks
      .filter((l) => l.handled && l.status === 'completed' && !!l.day && l.day >= first)
      .reverse();
    const checked = new Map<string, ExternalTask | null>();
    for (const l of [...pending, ...recent].slice(0, MAX_CHECKS)) {
      let t = await this.source.task(token, l.listId!, l.externalId, tz);
      // The task may have moved to another selected list.
      for (const other of listIds) {
        if (t) break;
        if (other !== l.listId) t = await this.source.task(token, other, l.externalId, tz);
      }
      checked.set(l.externalId, t && t.id === l.externalId ? t : null);
    }
    return { completed, checked };
  }

  apply(snap: SyncSnapshot, s: SyncSession) {
    const { settings } = s;
    const label = this.source.label;
    const flags: Record<string, string> = {
      open: `Reopened in ${label}`,
      abandoned: `Abandoned in ${label}`,
      missing: `No longer found in the selected ${label} lists`,
    };
    const tasks = new Map(s.records.links('task').map((l) => [l.externalId, l]));
    const lists = new Set(settings.lists.map((l) => l.id));
    const put = (l: IntegrationLink) => {
      tasks.set(l.externalId, l);
      s.save(l);
    };
    const flag = (l: IntegrationLink, status: string) => {
      put({ ...l, status, flag: flags[status] ?? flags.missing });
      s.counts.flagged++;
    };

    const complete = (task: ExternalTask) => {
      if (task.status !== 'completed' || !task.completedAt) return;
      const day = dayIn(task.completedAt, s.tz);
      if (day > s.today) return;
      const link = tasks.get(task.id);
      if (link?.target === 'bonus') {
        if (link.handled) {
          if (link.status !== 'completed' && !link.flag) put({ ...link, status: 'completed' });
          return;
        }
        if (link.bonusTaskId) s.finishBonus(link.bonusTaskId, task.id);
        put({
          ...link,
          listId: task.listId,
          completedAt: task.completedAt,
          status: 'completed',
          day,
          handled: true,
        });
        return;
      }
      const habitId = settings.habitId;
      if (!habitId || !lists.has(task.listId) || day < listStart(settings, task.listId)) return;
      if (link && !task.repeating) {
        // Completing a reopened task again does not count twice.
        if (link.status !== 'completed' && !link.flag) put({ ...link, status: 'completed' });
        return;
      }
      if (!s.habitActive(habitId, day)) return;
      s.completeHabitDay(habitId, day, task.id);
      // Repeating occurrences may reuse one ID, so only the day record is kept for them.
      if (task.repeating) return;
      put({
        kind: 'task',
        externalId: task.id,
        target: 'habit',
        listId: task.listId,
        title: task.title,
        dueDate: task.dueDate,
        completedAt: task.completedAt,
        status: 'completed',
        habitId,
        bonusTaskId: null,
        day,
        handled: true,
        flag: null,
        updatedAt: s.now,
      });
    };

    for (const task of [...snap.completed].sort((a, b) => a.completedAt!.localeCompare(b.completedAt!)))
      complete(task);

    for (const [id, task] of snap.checked) {
      const link = tasks.get(id);
      if (!link || link.flag) continue;
      if (!task) flag(link, 'missing');
      else if (task.status === 'completed') complete(task);
      else if (link.handled || task.status === 'abandoned') flag(link, task.status);
      else if (task.listId !== link.listId) put({ ...link, listId: task.listId });
    }
  }
}
