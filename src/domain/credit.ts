import type { BonusTask, Checkin, Habit } from './types';

/** Existing items need review until an observer turns that off. */
export function habitNeedsReview(h: Pick<Habit, 'needsReview'> | null | undefined) {
  return h?.needsReview !== false;
}

export function taskNeedsReview(t: Pick<BonusTask, 'needsReview'> | null | undefined) {
  return t?.needsReview !== false;
}

/** Marks recorded before review tracking stay credited. */
export function checkinVerified(c: Pick<Checkin, 'verified'> | null | undefined) {
  return !!c && c.verified !== false;
}

export function pendingReview(
  h: Habit | undefined,
  c: Pick<Checkin, 'status' | 'verified'> | null | undefined,
) {
  if (!h || !c?.status) return false;
  return habitNeedsReview(h) && !checkinVerified(c);
}
