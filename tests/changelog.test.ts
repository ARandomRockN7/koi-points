import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { CHANGELOG } from '../src/client/changelog';

it('describes the current package version first', () => {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
  expect(CHANGELOG).toHaveLength(1);
  expect(CHANGELOG[0].version).toBe(version);
  expect(CHANGELOG.map((r) => r.version)).toEqual(['1.00']);
});
