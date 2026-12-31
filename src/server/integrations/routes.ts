import { DomainError } from '../../domain/types';
import type { Member } from '../backend';
import type { IntegrationSync } from './sync';

export interface IntegrationRequest {
  user: Member;
  token: string;
  method: string;
  action: string;
  origin: string;
  body: () => Promise<any>;
  state: () => Promise<unknown>;
}

const err = (msg: string, code: string, status: number): never => {
  throw new DomainError(msg, code, status);
};

/** Handles workspaces/personal/integrations/<provider>/<action>. */
export async function integrationRoute(sync: IntegrationSync, r: IntegrationRequest) {
  const { user, token, action } = r;
  if (user.role === 'viewer') err('Viewer accounts cannot use integrations.', 'read_only', 403);
  const actor = { name: user.display_name, role: user.role, id: user.user_id };
  const reviewer = () => {
    if (user.role !== 'reviewer') err('Only a reviewer can do this.', 'review_required', 403);
  };
  if (r.method === 'GET') {
    if (action === '') return sync.status(token);
    if (action === 'lists') {
      reviewer();
      return { lists: await sync.lists() };
    }
    if (action === 'candidates') {
      reviewer();
      return { tasks: await sync.candidates(token) };
    }
    return err('Not found.', 'not_found', 404);
  }
  const b = await r.body();
  const done = async (result: unknown) => ({
    result,
    status: await sync.status(token),
    state: await r.state(),
  });
  switch (action) {
    case 'connect':
      return { url: (await sync.begin(user, r.origin)).url };
    case 'disconnect':
      if (b.confirmed !== true) err('Please confirm this action.', 'confirm_required', 409);
      await sync.disconnect();
      return done({ message: `${sync.client.label} is disconnected.` });
    case 'sync': {
      const result = await sync.sync(token, actor, b.auto === true);
      return result.skipped ? { result } : done(result);
    }
    case 'configure':
      reviewer();
      return done(await sync.configure(token, actor, b));
    case 'pause':
      reviewer();
      return done(await sync.pause(token, actor));
    case 'link':
      reviewer();
      return done(await sync.link(token, actor, b));
    case 'dismiss':
      reviewer();
      return done(await sync.dismiss(token, actor, b.id));
  }
  return err('Not found.', 'not_found', 404);
}

/** Finishes OAuth and returns the outcome shown back in the app. */
export async function integrationCallback(sync: IntegrationSync, user: Member | null, q: URLSearchParams) {
  if (!user || user.role === 'viewer') return 'failed';
  const state = q.get('state');
  const code = q.get('code');
  if (!state || !code || q.get('error')) return 'cancelled';
  try {
    await sync.finish(user, state, code);
    return 'connected';
  } catch (e) {
    if (!(e instanceof DomainError)) console.error('Integration callback failed:', (e as Error).message);
    return 'failed';
  }
}
