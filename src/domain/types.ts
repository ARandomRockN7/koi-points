import type { IsoDate, WeekStart } from './dates';

export type Profile = 'personal' | 'practice';
export const PROFILES: Profile[] = ['personal', 'practice'];
export const isProfile = (v: unknown): v is Profile => v === 'personal' || v === 'practice';

export type HabitType = 'Habit' | 'Daily Task';
export type CatalogKind = 'habit' | 'chore' | 'task';
export type AssignmentMode = 'shared' | 'named';
export type MarkStatus = 'Done' | 'Missed';
export type Availability = 'Available' | 'Paused' | 'Retired';
export type TaskStatus = 'Not started' | 'In progress' | 'Done' | 'Approved' | 'Cancelled';
export type PurchaseStatus = 'Requested' | 'Approved' | 'Fulfilled' | 'Cancelled' | 'Refunded';

export const HABIT_TYPES: HabitType[] = ['Habit', 'Daily Task'];
export const CATALOG_KINDS: CatalogKind[] = ['habit', 'chore', 'task'];
export type RepeatMode = 'daily' | 'weekdays' | 'occasional' | 'interval' | 'dates';
export const REPEAT_MODES: RepeatMode[] = ['daily', 'weekdays', 'occasional', 'interval', 'dates'];
export const ITEM_ICONS = [
  'habits',
  'task',
  'note',
  'star',
  'calendar',
  'target',
  'rewards',
  'family',
  'progress',
  'check',
] as const;
export type ItemIcon = (typeof ITEM_ICONS)[number];
export const AVAILABILITIES: Availability[] = ['Available', 'Paused', 'Retired'];
export const TASK_STATUSES: TaskStatus[] = ['Not started', 'In progress', 'Done', 'Approved', 'Cancelled'];
export const PURCHASE_STATUSES: PurchaseStatus[] = [
  'Requested',
  'Approved',
  'Fulfilled',
  'Cancelled',
  'Refunded',
];

export const LIMITS = {
  habitPoints: [1, 100000],
  taskPoints: [1, 100000],
  perfectRate: [0, 100000],
  rewardCost: [1, 1000000],
} as const;

export const inRange = (v: unknown, [lo, hi]: readonly [number, number]): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;

export interface HabitRate {
  effectiveDate: IsoDate;
  points: number;
  /** Imported base rates defer to per-day legacy schedule rates. */
  origin: 'import' | 'app';
}

export interface LearnerRef {
  id: string;
  name: string;
}

export interface Habit {
  id: string;
  name: string;
  category: string;
  type: HabitType;
  definition: string;
  startDate: IsoDate | null;
  endDate: IsoDate | null;
  notes: string | null;
  draft: boolean;
  sortOrder: number;
  rates: HabitRate[];
  /** Empty means shared with every current learner unless assignmentMode is named. */
  assignedTo: string[];
  repeatMode?: RepeatMode;
  /** Weekdays 0–6, Sunday first. Used when repeatMode is weekdays. */
  weekdays?: number[];
  icon?: string | null;
  photo?: string | null;
  /** Persisted catalog. Empty means the legacy name/category heuristic. */
  kind?: CatalogKind | '';
  assignmentMode?: AssignmentMode;
  everyWeeks?: number;
  intervalDays?: number;
  exactDates?: string[];
  weekAnchor?: 0 | 1 | 6;
  reminders?: HabitReminders;
  versions?: HabitScheduleVersion[];
  dateOverrides?: HabitDateOverride[];
}

export type HabitReminders =
  | { mode: 'off' }
  | { mode: 'times'; times: string[] }
  | { mode: 'repeat'; from: string; through: string; everyMinutes: number };

export interface HabitScheduleVersion {
  effectiveDate: IsoDate;
  plans: {
    schedule: {
      start: IsoDate;
      end: IsoDate | null;
      cadence:
        | { mode: 'daily' }
        | { mode: 'weekly'; weekdays: number[]; every: number; weekStart: 0 | 1 | 6 }
        | { mode: 'interval'; days: number }
        | { mode: 'dates'; dates: string[] };
    };
    assignment: { mode: 'everyone' } | { mode: 'selected'; learnerIds: string[] };
  }[];
}

export interface HabitDateOverride {
  date: IsoDate;
  learnerIds: string[];
}

export interface Checkin {
  date: IsoDate;
  habitId: string;
  dayId: string;
  entryId: string | null;
  /** null keeps a note or a retained rate without recording an outcome. */
  status: MarkStatus | null;
  capturedPoints: number | null;
  notes: string | null;
  sourceCell: string | null;
  updatedAt: string | null;
  /** Empty marks a check-in from before learners were tracked. */
  learnerId: string;
}

export interface LegacySlot {
  entryId: string;
  date: IsoDate | null;
  habitId: string | null;
  capturedPoints: number | null;
  notes: string | null;
}

export interface PerfectRate {
  startDate: IsoDate;
  points: number;
}

export interface DayRecord {
  dayId: string;
  date: IsoDate;
  perfectRate: number;
}

export interface Reward {
  id: string;
  name: string;
  category: string;
  cost: number;
  availability: Availability;
  notes: string | null;
  icon?: string | null;
  photo?: string | null;
}

export interface BonusTask {
  id: string;
  date: IsoDate;
  name: string;
  category: string;
  definition: string;
  points: number;
  status: TaskStatus;
  approvedBy: string | null;
  notes: string | null;
  person: string;
  icon?: string | null;
  photo?: string | null;
  /** Empty keeps a legacy household award until a reviewer reconciles it. */
  learnerId?: string;
  dueDate?: IsoDate | null;
}

export type ProjectStatus = 'Planned' | 'Doing' | 'Done';
export const PROJECT_STATUSES: ProjectStatus[] = ['Planned', 'Doing', 'Done'];

export interface Project {
  id: string;
  name: string;
  notes: string | null;
  status: ProjectStatus;
  dueDate: IsoDate | null;
  person: string;
  icon?: string | null;
  photo?: string | null;
  ownerId?: string;
  archived?: boolean;
  links?: ProjectLink[];
}

export interface ProjectLink {
  kind: 'habit' | 'task';
  id: string;
  sortOrder: number;
}

export interface RewardProposal {
  id: string;
  name: string;
  category: string;
  notes: string | null;
  requestedBy: string;
  status: 'Open' | 'Added' | 'Declined';
  rewardId: string | null;
}

export interface Purchase {
  /** Internal key, so malformed imports without a usable ID can still be stored. */
  key: string;
  id: string | null;
  requestDate: IsoDate | null;
  rewardId: string | null;
  quotedName: string | null;
  quotedPoints: number | null;
  status: string | null;
  approvedBy: string | null;
  approvalDate: IsoDate | null;
  fulfilledDate: IsoDate | null;
  refundDate: IsoDate | null;
  requestedBy: string | null;
  reason: string | null;
  notes: string | null;
  refundedBy: string | null;
  cancelledDate: IsoDate | null;
  /** Reviewer decline explanation. Null when the learner cancelled the request. */
  declineReason: string | null;
  /** JSON array of JPEG/PNG/WebP data URLs attached when the request was declined. */
  declineMedia: string | null;
}

export interface ActionRecord {
  seq: number;
  actionId: string;
  kind: string;
  entity: string;
  entityId: string;
  actor: string | null;
  effectiveDate: IsoDate | null;
  recordedAt: string | null;
  requestId: string | null;
  summary: string;
  delta: number | null;
  detail: unknown;
  imported: boolean;
}

export interface QuarantineItem {
  id: number;
  kind: string;
  ref: string;
  reason: string;
  record: unknown;
  resolved: boolean;
}

export interface Settings {
  profile: Profile;
  timeZone: string;
  selectedRewardId: string | null;
  learnerName: string;
  weekStart: WeekStart;
  initialized: boolean;
  openingDate: IsoDate | null;
  revision: number;
}

export interface WorkspaceData {
  settings: Settings;
  habits: Habit[];
  checkins: Checkin[];
  perfectRates: PerfectRate[];
  days: DayRecord[];
  rewards: Reward[];
  rewardProposals: RewardProposal[];
  projects: Project[];
  bonusTasks: BonusTask[];
  purchases: Purchase[];
  /** Legacy per-day rates that differ from the habit's imported base rate. */
  legacyOverrides: { date: IsoDate; habitId: string; points: number }[];
  legacyNotes: { date: IsoDate; habitId: string; notes: string }[];
  learners: LearnerRef[];
}

export class DomainError extends Error {
  constructor(
    message: string,
    public code = 'invalid',
    public status = 400,
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}
