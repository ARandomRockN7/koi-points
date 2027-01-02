import type { Habit } from '../domain/types';

function isChore(h: Habit) {
  return (
    h.type === 'Daily Task' ||
    /^(home|chore|chores)$/i.test(h.category.trim()) ||
    /\b(chore|pack|recycl|clean|dishes|laundry|tidy)\b/i.test(`${h.name} ${h.definition}`)
  );
}

export function catalogKind(h: Habit) {
  if (isChore(h)) return 'Chore';
  return 'Habit';
}

export type FormKind = 'habit' | 'chore';

export function formKind(h: Habit): FormKind {
  return catalogKind(h) === 'Chore' ? 'chore' : 'habit';
}

export function catalogLabel(h: Habit) {
  return catalogKind(h);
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
    purpose: 'A practice to keep doing. Unique to one person.',
    add: 'Add habit',
    schedule: 'Schedule habit',
    start: 'Start this habit',
    noun: 'habit',
    countsPlaceholder: 'e.g. Practice for 15 minutes',
  },
  chore: {
    purpose: 'A job that can be assigned to different people.',
    add: 'Add chore',
    schedule: 'Schedule chore',
    start: 'Start this chore',
    noun: 'chore',
    countsPlaceholder: 'e.g. Wash the dishes',
  },
};
