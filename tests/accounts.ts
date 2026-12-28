import type { Backend, Role } from '../src/server/backend';

/** Creates a family account the way the owner does in Supabase, not through the public API. */
export async function provision(
  backend: Backend,
  account: { email: string; password: string; name: string; role: Role },
) {
  const id = await backend.createUser(account.email, account.password);
  if (account.role === 'reviewer' && (await backend.admin<number>('member.count')) === 0) {
    const ok = await backend.admin('member.bootstrap', {
      user_id: id,
      email: account.email,
      display_name: account.name,
    });
    if (ok !== true && ok !== 'true') throw new Error('Could not create the first reviewer.');
    return id;
  }
  const entry = account.role === 'learner' ? 'khoi' : 'observer';
  const joined = await backend.admin<string>('member.join', {
    user_id: id,
    email: account.email,
    display_name: account.name,
    entry,
  });
  if (account.role === 'viewer' && joined !== 'viewer') throw new Error(`Expected a viewer, got ${joined}.`);
  if (account.role === 'learner' && joined !== 'learner') throw new Error(`Expected Khoi, got ${joined}.`);
  if (account.role === 'reviewer' && joined !== 'reviewer')
    throw new Error(`Expected a reviewer, got ${joined}.`);
  return id;
}
