import {
  ICONOIR_ITEM_ICONS,
  ITEM_ICONS,
  PROOF_NEEDS,
  type ProofNeed,
  type RepeatMode,
} from '../domain/types';
import { DomainError } from '../domain/types';

const PHOTO_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const PHOTO_MAX = 300000;

const fail = (msg: string): never => {
  throw new DomainError(msg, 'invalid', 400);
};

export function parseIcon(v: unknown, current: string | null = null): string | null {
  if (v === undefined) return current;
  if (v === null || v === '') return null;
  if (
    typeof v !== 'string' ||
    (!(ITEM_ICONS as readonly string[]).includes(v) && !(ICONOIR_ITEM_ICONS as readonly string[]).includes(v))
  )
    fail('Choose an icon from the list.');
  return v as string;
}

export function parseProof(v: unknown, current: ProofNeed = 'none'): ProofNeed {
  if (v === undefined) return current;
  if (v === null || v === '' || v === 'none') return 'none';
  if (typeof v !== 'string' || !PROOF_NEEDS.includes(v as ProofNeed))
    fail('Choose no proof, a photo, a note, or both.');
  return v as ProofNeed;
}

export function parsePhoto(v: unknown, current: string | null = null): string | null {
  if (v === undefined) return current;
  if (v === null || v === '') return null;
  if (typeof v !== 'string' || !PHOTO_RE.test(v) || v.length > PHOTO_MAX)
    fail('Use a JPEG, PNG, or WebP photo that is not too large.');
  return v as string;
}

export function parseLook(
  cmd: { icon?: unknown; photo?: unknown },
  current: { icon?: string | null; photo?: string | null } = {},
) {
  return {
    icon: parseIcon(cmd.icon, current.icon ?? null),
    photo: parsePhoto(cmd.photo, current.photo ?? null),
  };
}

export function parseWeekdays(v: unknown, current: number[] = []): number[] {
  if (v === undefined) return current;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      fail('Choose the days of the week.');
    }
  }
  if (!Array.isArray(v)) fail('Choose the days of the week.');
  const days = [...new Set((v as unknown[]).map((d) => Number(d)))].filter(
    (d) => Number.isInteger(d) && d >= 0 && d <= 6,
  );
  days.sort((a, b) => a - b);
  return days;
}

export function parseSchedule(
  cmd: { repeatMode?: unknown; weekdays?: unknown },
  current: { repeatMode?: RepeatMode; weekdays?: number[] } = {},
) {
  const repeatMode = (
    cmd.repeatMode === undefined ? (current.repeatMode ?? 'daily') : cmd.repeatMode
  ) as RepeatMode;
  const keepingOccasional = repeatMode === 'occasional' && current.repeatMode === 'occasional';
  if (!keepingOccasional && repeatMode !== 'daily' && repeatMode !== 'weekdays')
    fail('Choose daily or certain days.');
  const weekdays = parseWeekdays(cmd.weekdays, current.weekdays ?? []);
  if (repeatMode === 'weekdays' && !weekdays.length) fail('Choose at least one day of the week.');
  return { repeatMode, weekdays: repeatMode === 'weekdays' ? weekdays : [] };
}

export function readWeekdays(raw: unknown): number[] {
  if (Array.isArray(raw)) return parseWeekdays(raw);
  if (typeof raw !== 'string' || !raw) return [];
  try {
    return parseWeekdays(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function readRepeatMode(raw: unknown): RepeatMode {
  return raw === 'weekdays' || raw === 'occasional' ? raw : 'daily';
}
