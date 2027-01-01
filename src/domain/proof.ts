import type { Checkin, Habit } from './types';

export type ProofNeed = 'none' | 'photo' | 'note' | 'both';
export const PROOF_NEEDS: ProofNeed[] = ['none', 'photo', 'note', 'both'];

export function habitProof(h: Pick<Habit, 'proof'> | null | undefined): ProofNeed {
  return h?.proof === 'photo' || h?.proof === 'note' || h?.proof === 'both' ? h.proof : 'none';
}

export function proofLabel(need: ProofNeed) {
  if (need === 'photo') return 'Needs a photo';
  if (need === 'note') return 'Needs a note';
  if (need === 'both') return 'Needs a photo and a note';
  return '';
}

export function proofReady(
  need: ProofNeed,
  notes: string | null | undefined,
  photo: string | null | undefined,
) {
  if (need === 'none') return true;
  const hasNote = typeof notes === 'string' && notes.trim() !== '';
  const hasPhoto = typeof photo === 'string' && photo !== '';
  if (need === 'note') return hasNote;
  if (need === 'photo') return hasPhoto;
  return hasNote && hasPhoto;
}

/** Points stay at zero until the required proof is on the mark. Existing captured points stay put. */
export function pendingProof(
  h: Habit | undefined,
  c: Pick<Checkin, 'status' | 'notes' | 'proofPhoto' | 'capturedPoints'>,
) {
  if (!h || c.status !== 'Done') return false;
  if (c.capturedPoints != null) return false;
  return !proofReady(habitProof(h), c.notes, c.proofPhoto);
}
