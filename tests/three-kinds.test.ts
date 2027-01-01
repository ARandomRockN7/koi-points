import { describe, expect, it } from 'vitest';
import { catalogKind, catalogLabel, FORM_COPY, formKind } from '../src/client/kinds';
import type { Habit } from '../src/domain/types';

function habit(partial: Partial<Habit> & Pick<Habit, 'id' | 'name' | 'type'>): Habit {
  return {
    category: 'Health',
    definition: '',
    startDate: '2026-12-01',
    endDate: null,
    notes: null,
    draft: false,
    sortOrder: 1,
    rates: [{ effectiveDate: '2026-12-01', points: 10, origin: 'app' }],
    assignedTo: [],
    repeatMode: 'daily',
    weekdays: [],
    icon: null,
    photo: null,
    proof: 'none',
    ...partial,
  };
}

describe('three kinds keep existing records', () => {
  it('keeps a practice as a habit', () => {
    const reading = habit({ id: 'G1', name: 'Reading', type: 'Habit', category: 'School' });
    expect(catalogKind(reading)).toBe('Habit');
    expect(catalogLabel(reading)).toBe('Habit');
    expect(formKind(reading)).toBe('habit');
  });

  it('keeps a Daily Task as a daily task', () => {
    const homework = habit({ id: 'G2', name: 'Homework', type: 'Daily Task', category: 'School' });
    expect(catalogKind(homework)).toBe('Task');
    expect(catalogLabel(homework)).toBe('Daily task');
    expect(formKind(homework)).toBe('daily');
  });

  it('keeps a home job as a chore', () => {
    const dishes = habit({
      id: 'G3',
      name: 'Dishes',
      type: 'Daily Task',
      category: 'Home',
      definition: 'Wash the dishes',
    });
    expect(catalogKind(dishes)).toBe('Chore');
    expect(catalogLabel(dishes)).toBe('Chore');
    expect(formKind(dishes)).toBe('chore');
  });

  it('uses a What counts placeholder that matches each add form', () => {
    expect(FORM_COPY.habit.countsPlaceholder).toBe('e.g. Practice for 15 minutes');
    expect(FORM_COPY.daily.countsPlaceholder).toBe('e.g. Finish the math worksheet');
    expect(FORM_COPY.chore.countsPlaceholder).toBe('e.g. Wash the dishes');
  });
});
