import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import type { Backend } from '../backend';

export class TokenBox {
  private key: Buffer;
  constructor(
    secret: string,
    private provider: string,
  ) {
    this.key = Buffer.from(hkdfSync('sha256', secret, 'khoi-points', `${provider}-token`, 32));
  }
  seal(plain: string) {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.key, iv);
    c.setAAD(Buffer.from(this.provider));
    const body = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
    return ['v1', iv, c.getAuthTag(), body]
      .map((x) => (typeof x === 'string' ? x : x.toString('base64')))
      .join('.');
  }
  open(sealed: string): string | null {
    try {
      const [v, iv, tag, body] = sealed.split('.');
      if (v !== 'v1') return null;
      const d = createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'base64'));
      d.setAAD(Buffer.from(this.provider));
      d.setAuthTag(Buffer.from(tag, 'base64'));
      return Buffer.concat([d.update(Buffer.from(body, 'base64')), d.final()]).toString('utf8');
    } catch {
      return null;
    }
  }
}

export interface StoredConnection {
  token_cipher: string | null;
  connected_by: string | null;
  connected_at: string | null;
  expires_at: string | null;
  needs_reconnect: boolean;
  last_sync_at: string | null;
  last_error: string | null;
}

/** Server-only credential storage in khoi_private. Never part of a workspace backup. */
export class Credentials {
  constructor(
    private backend: Backend,
    private provider: string,
  ) {}
  call<T = any>(op: string, args: Record<string, unknown> = {}) {
    return this.backend.admin<T>(`integration.${op}`, { provider: this.provider, ...args });
  }
  async get() {
    const s = await this.call<StoredConnection | null>('get');
    return s?.token_cipher ? s : null;
  }
}
