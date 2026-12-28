import type { IsoDate } from '../../domain/dates';

/** Provider-neutral shapes shared by every integration. */

export interface ExternalList {
  id: string;
  name: string;
}

export interface ExternalTask {
  id: string;
  listId: string;
  title: string;
  status: 'open' | 'completed' | 'abandoned';
  completedAt: string | null;
  dueDate: IsoDate | null;
  repeating: boolean;
}

export interface IntegrationSettings {
  enabled: boolean;
  habitId: string | null;
  lists: SyncedList[];
  startDate: IsoDate;
}

/** A chosen list. `since` is set when the list was added after syncing began. */
export interface SyncedList extends ExternalList {
  since?: IsoDate;
}

/** The first day a list's completions count. */
export const listStart = (s: IntegrationSettings, listId: string) => {
  const since = s.lists.find((l) => l.id === listId)?.since;
  return since && since > s.startDate ? since : s.startDate;
};

export interface IntegrationLink {
  /** 'task' for a provider task, 'day' for a handled habit day. Modules may add their own kinds. */
  kind: string;
  externalId: string;
  target: 'habit' | 'bonus';
  listId: string | null;
  title: string | null;
  dueDate: string | null;
  completedAt: string | null;
  status: string;
  habitId: string | null;
  bonusTaskId: string | null;
  day: IsoDate | null;
  handled: boolean;
  flag: string | null;
  updatedAt: string;
}

export interface SyncSnapshot {
  completed: ExternalTask[];
  /** Fresh state of individual tasks; null means the provider no longer has it. */
  checked: Map<string, ExternalTask | null>;
}

/** Sign-in and token handling for a provider. */
export interface ProviderAuth {
  readonly provider: string;
  readonly label: string;
  authorizeUrl(state: string, redirect: string): string;
  exchange(code: string, redirect: string): Promise<{ token: string; ttl: number | null }>;
  revoke(token: string): Promise<void>;
}

/** Reading tasks. Further capabilities, such as habits or attachments, get their own interfaces. */
export interface TaskSource extends ProviderAuth {
  lists(token: string): Promise<ExternalList[]>;
  openTasks(token: string, listId: string, tz: string): Promise<ExternalTask[]>;
  task(token: string, listId: string, id: string, tz: string): Promise<ExternalTask | null>;
  completed(token: string, listIds: string[], from: number, to: number, tz: string): Promise<ExternalTask[]>;
}

export const validRef = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v);
