import { describe, expect, it } from 'vitest';
import {
  deviceTimeZone,
  isValidTimeZone,
  localToday,
  fixedClock,
  resolvedDayTimeZone,
} from '../src/domain/dates';
import { ITEM_ICONS } from '../src/domain/types';
import { isDrawnIcon } from '../src/client/icons';

describe('day time zone', () => {
  it('reads a usable device time zone', () => {
    expect(isValidTimeZone(deviceTimeZone())).toBe(true);
  });

  it('keeps civil dates on the chosen zone', () => {
    expect(localToday(fixedClock('2026-12-01T07:59:00Z'), 'America/Los_Angeles')).toBe('2026-11-30');
    expect(localToday(fixedClock('2026-12-01T08:00:00Z'), 'America/Los_Angeles')).toBe('2026-12-01');
    expect(localToday(fixedClock('2027-01-01T07:59:00Z'), 'America/Los_Angeles')).toBe('2026-12-31');
  });

  it('defaults an unsaved day to the household zone', () => {
    expect(resolvedDayTimeZone(null, 'America/Los_Angeles', 'UTC')).toBe('America/Los_Angeles');
    expect(resolvedDayTimeZone('Asia/Tokyo', 'America/Los_Angeles', 'UTC')).toBe('Asia/Tokyo');
  });
});

describe('item icons', () => {
  it('draws every picker icon', () => {
    for (const key of ITEM_ICONS) expect(isDrawnIcon(key)).toBe(true);
    expect(ITEM_ICONS.length).toBeGreaterThan(10);
  });
});
