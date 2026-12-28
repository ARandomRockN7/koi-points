import { localToday } from '../../domain/dates';
import { DomainError } from '../../domain/types';

export class Expired extends DomainError {
  constructor(label = 'TickTick') {
    super(`${label} access has expired. Reconnect ${label} to keep syncing.`, 'integration_expired', 409);
  }
}
export const unavailable = (msg = 'TickTick is not responding right now. Try again later.') =>
  new DomainError(msg, 'integration_unavailable', 502);

export const dayIn = (iso: string, tz: string) => localToday(() => new Date(iso), tz);
