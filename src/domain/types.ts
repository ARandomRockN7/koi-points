import type { IsoDate } from './dates';

export type Profile = 'personal' | 'practice';
export const PROFILES: Profile[] = ['personal', 'practice'];
export const isProfile = (v: unknown): v is Profile => v === 'personal' || v === 'practice';

export type HabitType = 'Habit' | 'Daily Task';
export type MarkStatus = 'Done' | 'Missed';
export type Availability = 'Available' | 'Paused' | 'Retired';
export type TaskStatus = 'Not started' | 'In progress' | 'Done' | 'Approved' | 'Cancelled';
export type PurchaseStatus = 'Requested' | 'Approved' | 'Fulfilled' | 'Cancelled' | 'Refunded';

export const HABIT_TYPES: HabitType[] = ['Habit', 'Daily Task'];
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
  projectPoints: [1, 100000],
  perfectRate: [0, 100000],
  rewardCost: [1, 1000000],
} as const;

export type ProjectStatus = 'Open' | 'Waiting' | 'Done';
export type ProofKind = 'photo' | 'video';

export const inRange = (v: unknown, [lo, hi]: readonly [number, number]): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;

export interface HabitRate {
  effectiveDate: IsoDate;
  points: number;
  /** Imported base rates defer to per-day legacy schedule rates. */
  origin: 'import' | 'app';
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
  picture: string | null;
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
  picture: string | null;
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
  picture: string | null;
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
  initialized: boolean;
  openingDate: IsoDate | null;
  revision: number;
}

export interface FamilyGoal {
  id: string;
  name: string;
  detail: string;
  status: 'Open' | 'Done';
  createdBy: string;
  picture: string | null;
}

export interface Project {
  id: string;
  name: string;
  goal: string;
  status: ProjectStatus;
  createdBy: string;
  points: number;
  approvedBy: string | null;
  approvedDate: IsoDate | null;
  picture: string | null;
}

export interface ProjectEvent {
  id: string;
  projectId: string;
  date: IsoDate;
  body: string;
  author: string;
  createdAt: string;
  proofId: string | null;
  proofKind: ProofKind | null;
}

export interface CoreTask {
  id: string;
  name: string;
  definition: string;
  startDate: IsoDate;
  endDate: IsoDate | null;
  picture: string | null;
}

export interface CoreMark {
  date: IsoDate;
  coreId: string;
  status: 'Done';
  updatedAt: string;
}

export interface PointAdjustment {
  id: string;
  date: IsoDate;
  /** Signed points. Positive adds, negative subtracts. */
  points: number;
  reason: string;
  actor: string;
  createdAt: string;
}

export interface WorkspaceData {
  settings: Settings;
  habits: Habit[];
  checkins: Checkin[];
  perfectRates: PerfectRate[];
  days: DayRecord[];
  rewards: Reward[];
  bonusTasks: BonusTask[];
  purchases: Purchase[];
  goals: FamilyGoal[];
  projects: Project[];
  projectEvents: ProjectEvent[];
  coreTasks: CoreTask[];
  coreMarks: CoreMark[];
  adjustments: PointAdjustment[];
  /** Legacy per-day rates that differ from the habit's imported base rate. */
  legacyOverrides: { date: IsoDate; habitId: string; points: number }[];
  legacyNotes: { date: IsoDate; habitId: string; notes: string }[];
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
