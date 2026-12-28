export interface RawSnapshot {
  schemaVersion: number;
  profile: string;
  sourceFile?: string;
  sourceSha256?: string;
  calendarStart?: string | null;
  calendarEnd?: string | null;
  perfectDayRates?: any[];
  selectedRewardId?: string | null;
  habits: any[];
  rewards: any[];
  checkins: any[];
  bonusTasks: any[];
  purchases: any[];
}

export interface Rejected {
  kind: string;
  ref: string;
  reason: string;
  record: unknown;
}
