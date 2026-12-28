import { DomainError } from '../../../domain/types';
import { Expired, unavailable } from '../errors';
import type { ProviderAuth } from '../types';

export const CALLBACK_PATH = '/api/tt/cb';
const OAUTH = 'https://ticktick.com/oauth';
const API = 'https://api.ticktick.com';
const SCOPE = 'tasks:read';

export interface TickTickConfig {
  clientId: string;
  clientSecret: string;
  encryptionKey: string;
  redirectUri?: string;
  fetch?: typeof fetch;
}

/** The integration stays off until every required value is present. */
export function tickTickFromEnv(env = process.env): TickTickConfig | null {
  const clientId = env.TICKTICK_CLIENT_ID?.trim();
  const clientSecret = env.TICKTICK_CLIENT_SECRET?.trim();
  const encryptionKey = env.TICKTICK_ENCRYPTION_KEY?.trim();
  if (!clientId && !clientSecret && !encryptionKey) return null;
  const missing = [
    !clientId && 'TICKTICK_CLIENT_ID',
    !clientSecret && 'TICKTICK_CLIENT_SECRET',
    (!encryptionKey || encryptionKey.length < 32) && 'TICKTICK_ENCRYPTION_KEY (32+ characters)',
  ].filter(Boolean);
  if (missing.length) {
    console.warn(`TickTick is off. Missing: ${missing.join(', ')}`);
    return null;
  }
  const redirectUri = env.TICKTICK_REDIRECT_URI?.trim() || undefined;
  if (redirectUri && !URL.canParse(redirectUri)) {
    console.warn('TickTick is off. TICKTICK_REDIRECT_URI is not a valid URL.');
    return null;
  }
  return { clientId: clientId!, clientSecret: clientSecret!, encryptionKey: encryptionKey!, redirectUri };
}

/** OAuth and HTTP access shared by every TickTick capability. */
export class TickTickApi implements ProviderAuth {
  readonly provider = 'ticktick';
  readonly label = 'TickTick';
  private fetcher: typeof fetch;
  constructor(private cfg: TickTickConfig) {
    this.fetcher = cfg.fetch ?? fetch;
  }

  authorizeUrl(state: string, redirect: string) {
    const q = new URLSearchParams({
      client_id: this.cfg.clientId,
      scope: SCOPE,
      state,
      redirect_uri: redirect,
      response_type: 'code',
    });
    return `${OAUTH}/authorize?${q}`;
  }

  private async send(url: string, init: RequestInit) {
    try {
      return await this.fetcher(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(8000) });
    } catch {
      throw unavailable();
    }
  }

  async exchange(code: string, redirect: string) {
    const basic = Buffer.from(`${this.cfg.clientId}:${this.cfg.clientSecret}`).toString('base64');
    const res = await this.send(`${OAUTH}/token`, {
      method: 'POST',
      headers: {
        authorization: `Basic ${basic}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        code,
        grant_type: 'authorization_code',
        scope: SCOPE,
        redirect_uri: redirect,
      }).toString(),
    });
    const d: any = res.ok ? await res.json().catch(() => null) : null;
    if (typeof d?.access_token !== 'string' || !d.access_token)
      throw new DomainError('TickTick did not accept the connection. Try again.', 'integration_connect', 502);
    const ttl = Number(d.expires_in);
    return { token: d.access_token as string, ttl: Number.isFinite(ttl) && ttl > 0 ? ttl : null };
  }

  async revoke(token: string) {
    const body = new FormData();
    body.set('token', token);
    await this.send(`${API}/oauth/revoke`, { method: 'POST', body }).catch(() => {});
  }

  /** Calls an Open API path. Read queries that TickTick defines as POST pass a body. */
  async call(token: string, path: string, body?: unknown): Promise<any> {
    const res = await this.send(`${API}/open/v1/${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 401) throw new Expired();
    if (res.status === 404) return null;
    if (res.status === 429) throw unavailable('TickTick asked us to slow down. Try again in a few minutes.');
    if (!res.ok) throw unavailable();
    const text = await res.text();
    if (!text.trim()) return null;
    try {
      return JSON.parse(text);
    } catch {
      throw unavailable();
    }
  }
}
