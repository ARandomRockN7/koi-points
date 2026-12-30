import { DomainError } from '../domain/types';

export type Role = 'reviewer' | 'learner' | 'viewer';
export const ROLES: Role[] = ['reviewer', 'learner', 'viewer'];

export interface Member {
  user_id: string;
  email: string;
  display_name: string;
  role: Role;
  disabled: boolean;
  created_at: string;
  avatar?: string | null;
}

export interface Session {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  userId: string;
}

export interface Backend {
  kind: 'supabase' | 'local';
  /** Calls khoi_rpc as the signed-in user. */
  rpc<T = any>(accessToken: string, op: string, args?: Record<string, unknown>): Promise<T>;
  /** Calls khoi_admin with server privileges. */
  admin<T = any>(op: string, args?: Record<string, unknown>): Promise<T>;
  signIn(email: string, password: string): Promise<Session | null>;
  refresh(refreshToken: string): Promise<Session | null>;
  verify(accessToken: string): Promise<string | null>;
  signOut(accessToken: string): Promise<void>;
  createUser(email: string, password: string): Promise<string>;
  deleteUser(userId: string): Promise<void>;
  setPassword(userId: string, password: string): Promise<void>;
  close?(): Promise<void>;
}

/** Integration credentials live behind their own service-role function. */
export const adminFn = (op: string) => (op.startsWith('integration.') ? 'khoi_integration' : 'khoi_admin');

export function storageError(code: string | undefined, message = '') {
  if (code === '42501') return new DomainError('Your account is not allowed to do this.', 'forbidden', 403);
  if (code === '23514' && message.includes('reviewer'))
    return new DomainError('At least one active family reviewer is required.', 'last_reviewer', 409);
  if (code === '23505') return new DomainError('That record already exists.', 'conflict', 409);
  if (code?.startsWith('22') || code?.startsWith('23'))
    return new DomainError('Some of these values cannot be stored.', 'invalid', 400);
  if (code?.startsWith('PGRST30')) return new DomainError('Please sign in again.', 'unauthenticated', 401);
  return new DomainError('Storage is unavailable right now. Please try again.', 'storage', 503);
}

export interface SupabaseConfig {
  url: string;
  anonKey: string;
  serviceKey: string;
  serverKey: string;
}

const authRejected = (code: unknown) =>
  new DomainError(
    code === 'weak_password'
      ? 'That password is too weak. Choose a longer or less common one.'
      : 'The account details were not accepted. Check the email and password.',
    'invalid',
    400,
  );

export function supabaseBackend(cfg: SupabaseConfig, fetcher: typeof fetch = fetch): Backend {
  const base = cfg.url.replace(/\/$/, '');
  const headers = (key: string, token?: string) => {
    const h: Record<string, string> = { apikey: key, 'content-type': 'application/json' };
    if (token) h.authorization = `Bearer ${token}`;
    else if (key.startsWith('eyJ')) h.authorization = `Bearer ${key}`;
    return h;
  };
  const call = async (
    path: string,
    init: { method?: string; headers: Record<string, string>; body?: unknown },
  ) => {
    const res = await fetcher(base + path, {
      method: init.method ?? 'POST',
      headers: init.headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const text = await res.text();
    let data: any = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    return { ok: res.ok, status: res.status, data };
  };
  const rpcCall = async (fn: string, h: Record<string, string>, body: unknown) => {
    const r = await call(`/rest/v1/rpc/${fn}`, { headers: h, body });
    if (!r.ok) {
      if (r.status === 401) throw new DomainError('Please sign in again.', 'unauthenticated', 401);
      console.error('Supabase call failed', fn, r.status, r.data?.code);
      throw storageError(r.data?.code, r.data?.message);
    }
    return r.data;
  };
  const toSession = (d: any): Session => ({
    accessToken: d.access_token,
    refreshToken: d.refresh_token,
    expiresAt: (d.expires_at ?? Math.floor(Date.now() / 1000) + d.expires_in) * 1000,
    userId: d.user.id,
  });
  const anon = headers(cfg.anonKey);
  const service = headers(cfg.serviceKey);

  return {
    kind: 'supabase',
    rpc: (token, op, args = {}) =>
      rpcCall('khoi_rpc', headers(cfg.anonKey, token), { p_key: cfg.serverKey, p_op: op, p_args: args }),
    admin: (op, args = {}) => rpcCall(adminFn(op), service, { p_op: op, p_args: args }),
    async signIn(email, password) {
      const r = await call('/auth/v1/token?grant_type=password', {
        headers: anon,
        body: { email, password },
      });
      if (r.status >= 500 || r.status === 429) throw storageError(undefined);
      return r.ok ? toSession(r.data) : null;
    },
    async refresh(refresh_token) {
      const r = await call('/auth/v1/token?grant_type=refresh_token', {
        headers: anon,
        body: { refresh_token },
      });
      if (r.status >= 500 || r.status === 429) throw storageError(undefined);
      return r.ok ? toSession(r.data) : null;
    },
    async verify(token) {
      const r = await call('/auth/v1/user', { method: 'GET', headers: headers(cfg.anonKey, token) });
      if (r.status >= 500 || r.status === 429) throw storageError(undefined);
      return r.ok ? r.data.id : null;
    },
    async signOut(token) {
      await call('/auth/v1/logout?scope=local', { headers: headers(cfg.anonKey, token) });
    },
    async createUser(email, password) {
      const r = await call('/auth/v1/admin/users', {
        headers: service,
        body: { email, password, email_confirm: true },
      });
      if (!r.ok) {
        const code = r.data?.error_code ?? r.data?.code;
        if (code === 'email_exists' || code === 'user_already_exists' || r.status === 409)
          throw new DomainError('An account with this email already exists.', 'conflict', 409);
        if (r.status === 422 || r.status === 400) throw authRejected(code);
        throw storageError(undefined);
      }
      return r.data.id;
    },
    async deleteUser(id) {
      await call(`/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: service });
    },
    async setPassword(id, password) {
      const r = await call(`/auth/v1/admin/users/${id}`, {
        method: 'PUT',
        headers: service,
        body: { password },
      });
      if (r.status === 422 || r.status === 400) throw authRejected(r.data?.error_code ?? r.data?.code);
      if (!r.ok) throw storageError(undefined);
    },
  };
}
