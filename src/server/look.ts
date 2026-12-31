import { isIsoDate, isWeekStart } from '../domain/dates';
import { reminderSlots, type Reminders } from '../domain/routines';
import {
  CATALOG_KINDS,
  ITEM_ICONS,
  REPEAT_MODES,
  type AssignmentMode,
  type CatalogKind,
  type Habit,
  type HabitReminders,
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
  if (typeof v !== 'string' || !(ITEM_ICONS as readonly string[]).includes(v))
    fail('Choose an icon from the list.');
  return v as string;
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

export function parseDates(v: unknown, current: string[] = []): string[] {
  if (v === undefined) return current;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      fail('Choose the exact dates.');
    }
  }
  if (!Array.isArray(v)) fail('Choose the exact dates.');
  const dates = [...new Set((v as unknown[]).map((d) => String(d)))].filter((d) => isIsoDate(d));
  dates.sort();
  return dates;
}

export function parseKind(v: unknown, current: CatalogKind | '' = ''): CatalogKind | '' {
  if (v === undefined) return current;
  if (v === null || v === '') return current;
  if (!CATALOG_KINDS.includes(v as CatalogKind)) fail('Choose habit, chore, or task.');
  return v as CatalogKind;
}

export function parseReminders(v: unknown, current: HabitReminders = { mode: 'off' }): HabitReminders {
  if (v === undefined) return current;
  if (!v || typeof v !== 'object') fail('Choose reminder times or turn reminders off.');
  const raw = v as Reminders;
  try {
    reminderSlots(raw);
  } catch (e) {
    fail(e instanceof Error ? e.message : 'Those reminder times are not valid.');
  }
  return raw;
}

export function parseSchedule(
  cmd: {
    repeatMode?: unknown;
    weekdays?: unknown;
    everyWeeks?: unknown;
    intervalDays?: unknown;
    exactDates?: unknown;
    weekAnchor?: unknown;
  },
  current: Partial<Habit> = {},
) {
  const repeatMode = (
    cmd.repeatMode === undefined ? (current.repeatMode ?? 'daily') : cmd.repeatMode
  ) as RepeatMode;
  if (!REPEAT_MODES.includes(repeatMode))
    fail('Choose daily, certain days, occasional, every few days, or exact dates.');
  const weekdays = parseWeekdays(cmd.weekdays, current.weekdays ?? []);
  if (repeatMode === 'weekdays' && !weekdays.length) fail('Choose at least one day of the week.');
  const everyWeeks = cmd.everyWeeks === undefined ? (current.everyWeeks ?? 1) : Number(cmd.everyWeeks);
  if (repeatMode === 'weekdays' && (!Number.isInteger(everyWeeks) || everyWeeks < 1 || everyWeeks > 52))
    fail('Repeat every 1 to 52 weeks.');
  const intervalDays =
    cmd.intervalDays === undefined ? (current.intervalDays ?? 3) : Number(cmd.intervalDays);
  if (
    repeatMode === 'interval' &&
    (!Number.isInteger(intervalDays) || intervalDays < 1 || intervalDays > 365)
  )
    fail('Use a whole number from 1 to 365 days.');
  const exactDates = parseDates(cmd.exactDates, current.exactDates ?? []);
  if (repeatMode === 'dates' && !exactDates.length) fail('Choose at least one date.');
  const weekAnchorRaw = cmd.weekAnchor === undefined ? (current.weekAnchor ?? 0) : Number(cmd.weekAnchor);
  const weekAnchor = isWeekStart(weekAnchorRaw) ? weekAnchorRaw : 0;
  return {
    repeatMode,
    weekdays: repeatMode === 'weekdays' ? weekdays : [],
    everyWeeks: repeatMode === 'weekdays' ? everyWeeks : 1,
    intervalDays: repeatMode === 'interval' ? intervalDays : undefined,
    exactDates: repeatMode === 'dates' ? exactDates : [],
    weekAnchor,
  };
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
  return raw === 'weekdays' || raw === 'occasional' || raw === 'interval' || raw === 'dates' ? raw : 'daily';
}

export function assignmentModeOf(
  assignedTo: string[],
  shared: unknown,
  current?: AssignmentMode,
): AssignmentMode {
  if (shared === true) return 'shared';
  if (shared === false) return 'named';
  if (assignedTo.length) return 'named';
  return current ?? 'shared';
}
