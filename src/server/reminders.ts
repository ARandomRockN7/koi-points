import { dueReminders, reminderSlots, type Reminders } from '../domain/routines';
import type { IsoDate } from '../domain/dates';
import type { Habit } from '../domain/types';
import type { Ledger } from '../domain/scoring';

export interface ReminderSender {
  send(slot: {
    slotKey: string;
    learnerId: string;
    habitId: string;
    date: IsoDate;
    localTime: string;
  }): Promise<'sent' | 'skipped' | 'failed'>;
}

export class MemorySender implements ReminderSender {
  readonly sent: string[] = [];
  async send(slot: { slotKey: string }) {
    if (this.sent.includes(slot.slotKey)) return 'skipped';
    this.sent.push(slot.slotKey);
    return 'sent';
  }
}

export function plannedSlots(
  habit: Habit,
  date: IsoDate,
  silent?: { from: string; until: string },
): string[] {
  const reminders = (habit.reminders ?? { mode: 'off' }) as Reminders;
  try {
    return reminderSlots(reminders, silent);
  } catch {
    return [];
  }
}

export async function dispatchDue(opts: {
  ledger: Ledger;
  date: IsoDate;
  learnerId: string;
  sender: ReminderSender;
  silent?: { from: string; until: string };
  claimed?: Set<string>;
}) {
  const claimed = opts.claimed ?? new Set<string>();
  const results: { slotKey: string; status: string }[] = [];
  for (const habit of opts.ledger.eligibleHabits(opts.date)) {
    const state = opts.ledger.cell(habit, opts.date);
    const times = dueReminders((habit.reminders ?? { mode: 'off' }) as Reminders, state, opts.silent);
    for (const localTime of times) {
      const slotKey = [
        opts.ledger.data.settings.profile,
        opts.learnerId,
        habit.id,
        opts.date,
        localTime,
      ].join('|');
      if (claimed.has(slotKey)) {
        results.push({ slotKey, status: 'duplicate' });
        continue;
      }
      claimed.add(slotKey);
      const status = await opts.sender.send({
        slotKey,
        learnerId: opts.learnerId,
        habitId: habit.id,
        date: opts.date,
        localTime,
      });
      results.push({ slotKey, status });
    }
  }
  return results;
}

export const PUSH_SETUP =
  'Closed-app push needs a secure deployment, Web Push keys, and a scheduler. Until those are set, KoiPoints keeps in-app reminders only.';
