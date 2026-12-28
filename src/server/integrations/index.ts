import type { Clock } from '../../domain/dates';
import type { Store } from '../store';
import { IntegrationSync } from './sync';
import { CALLBACK_PATH, type TickTickConfig } from './ticktick/api';
import { TickTickClient } from './ticktick/client';

export { IntegrationSync };
export { CALLBACK_PATH, tickTickFromEnv, type TickTickConfig } from './ticktick/api';

export function tickTickIntegration(cfg: TickTickConfig, store: Store, clock: Clock) {
  return new IntegrationSync(new TickTickClient(cfg), store.backend, store, clock, {
    encryptionKey: cfg.encryptionKey,
    redirectUri: cfg.redirectUri,
    callbackPath: CALLBACK_PATH,
  });
}
