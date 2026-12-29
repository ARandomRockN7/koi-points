import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { pictureFor } from '../src/client/icons';
import { ART_IDS, DEFAULT_PICTURE_COUNT, PICTURE_GROUPS } from '../src/shared/pictures';

it('picks a local picture for each family habit and reward', () => {
  const cases: [string, string, string][] = [
    ['Reading', 'Reading', 'reading'],
    ['Math practice', 'Math', 'math'],
    ['Coding practice', 'Coding', 'coding'],
    ['Design / create', 'Design', 'design'],
    ['Homework / study block', 'School', 'school'],
    ['Active movement', 'Health', 'health'],
    ['Help at home', 'Life Skills', 'help'],
    ['Tidy and prepare', 'Life Skills', 'tidy'],
    ['Choose dessert', 'Choice', 'dessert'],
    ['Movie night', 'Privilege', 'movie'],
    ['Extra 30 minutes of agreed gamescreen time', 'Privilege', 'game'],
    ['Choose a shared activity', 'Experience', 'outing'],
    ['Small agreed treat or item', 'Item', 'treat'],
    ['Bigger agreed reward', 'Milestone', 'trophy'],
  ];
  for (const [name, category, file] of cases) {
    expect(pictureFor(name, category)).toBe(file);
    expect(existsSync(`public/art/${file}.svg`)).toBe(true);
  }
  expect(existsSync('public/art/general.svg')).toBe(true);
});

it('ships a grouped local picture for every catalog choice', () => {
  expect(DEFAULT_PICTURE_COUNT).toBeGreaterThanOrEqual(80);
  expect(PICTURE_GROUPS.map((g) => g.id)).toEqual([
    'food',
    'treats',
    'games',
    'screen',
    'outings',
    'sports',
    'school',
    'chores',
    'reading',
    'music',
    'rest',
    'family',
    'privileges',
    'more',
  ]);
  for (const id of ART_IDS) expect(existsSync(`public/art/${id}.svg`)).toBe(true);
});
