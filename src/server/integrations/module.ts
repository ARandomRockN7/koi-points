import type { IsoDate } from '../../domain/dates';
import type { SyncSession } from './records';
import type { IntegrationLink, IntegrationSettings } from './types';

export interface PullContext {
  token: string;
  tz: string;
  today: IsoDate;
  now: number;
  settings: IntegrationSettings;
  links: IntegrationLink[];
  /** Current status of each bonus task in the workspace. */
  bonusStatus: Map<string, string>;
}

/**
 * One feature of an integration. `pull` talks to the provider outside any workspace
 * transaction; `apply` writes the result and may run again if a concurrent change conflicts.
 * New features, such as habit sync or proof of completion, are added as further modules.
 */
export interface SyncModule<T = any> {
  readonly name: string;
  pull(ctx: PullContext): Promise<T>;
  apply(data: T, session: SyncSession): void;
  /** Optional outbound step, run after the workspace changes are saved. */
  push?(ctx: PullContext, data: T): Promise<void>;
}
