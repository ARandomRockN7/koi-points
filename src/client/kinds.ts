import type { Habit } from '../domain/types';

function isChore(h: Habit) {
  return (
    /^(home|chore|chores)$/i.test(h.category.trim()) ||
    /\b(chore|pack|recycl|clean|dishes|laundry|tidy)\b/i.test(`${h.name} ${h.definition}`)
  );
}

export function catalogKind(h: Habit) {
  if (isChore(h)) return 'Chore';
  return h.type === 'Daily Task' ? 'Task' : 'Habit';
}

export type FormKind = 'habit' | 'daily' | 'chore';

export function formKind(h: Habit): FormKind {
  const kind = catalogKind(h);
  return kind === 'Chore' ? 'chore' : kind === 'Task' ? 'daily' : 'habit';
}

export function catalogLabel(h: Habit) {
  const kind = catalogKind(h);
  return kind === 'Task' ? 'Daily task' : kind;
}

export const FORM_COPY: Record<
  FormKind,
  {
    purpose: string;
    add: string;
    schedule: string;
    start: string;
    noun: string;
    countsPlaceholder: string;
  }
> = {
  habit: {
    purpose: 'A practice to keep doing.',
    add: 'Add habit',
    schedule: 'Schedule habit',
    start: 'Start this habit',
    noun: 'habit',
    countsPlaceholder: 'e.g. Practice for 15 minutes',
  },
  daily: {
    purpose: 'A scheduled job to finish.',
    add: 'Add daily task',
    schedule: 'Schedule daily task',
    start: 'Start this daily task',
    noun: 'daily task',
    countsPlaceholder: 'e.g. Finish the math worksheet',
  },
  chore: {
    purpose: 'A home job to finish.',
    add: 'Add chore',
    schedule: 'Schedule chore',
    start: 'Start this chore',
    noun: 'chore',
    countsPlaceholder: 'e.g. Wash the dishes',
  },
};
