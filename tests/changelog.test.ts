import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { CHANGELOG, LAUNCH_DATE } from '../src/client/changelog';

it('starts the launch log at 1.0.0 on the launch date', () => {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
  expect(LAUNCH_DATE).toBe('2027-01-01');
  expect(CHANGELOG[0].version).toBe('1.0.0');
  expect(CHANGELOG[0].date).toBe(LAUNCH_DATE);
  expect(version).toBe(CHANGELOG[0].version);
  expect(new Set(CHANGELOG.map((r) => r.version)).size).toBe(CHANGELOG.length);
  for (const release of CHANGELOG) {
    expect(release.date >= LAUNCH_DATE).toBe(true);
    expect(release.changes.length).toBeGreaterThan(0);
  }
});
