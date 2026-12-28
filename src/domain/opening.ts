import type { IsoDate } from './dates';
import type { Profile } from './types';

/** Family tracking begins on this Los Angeles date. Practice keeps its own opening. */
export const FAMILY_START: IsoDate = '2027-01-01';

export function familyStart(): IsoDate {
  const value = typeof process !== 'undefined' ? process.env.KHOI_FAMILY_START : undefined;
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : FAMILY_START;
}

export function resolveOpening(profile: Profile, stored: IsoDate | null | undefined): IsoDate | null {
  if (profile !== 'personal') return stored ?? null;
  const floor = familyStart();
  if (!stored || stored < floor) return floor;
  return stored;
}

export function beforeOpening(date: IsoDate, opening: IsoDate | null | undefined) {
  return !!opening && date < opening;
}
