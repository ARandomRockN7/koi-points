import { DomainError, type Profile } from '../domain/types';
import type { LocalBackend } from './local-backend';
import type { SupabaseConfig } from './backend';

export const PROOF_TYPES: Record<string, 'photo' | 'video'> = {
  'image/jpeg': 'photo',
  'image/png': 'photo',
  'image/webp': 'photo',
  'image/heic': 'photo',
  'video/mp4': 'video',
  'video/webm': 'video',
  'video/quicktime': 'video',
};

export const MAX_PROOF_BYTES = 40 * 1024 * 1024;

export const PICTURE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const MAX_PICTURE_BYTES = 2 * 1024 * 1024;
export const PICTURE_ID = /^pic-[a-f0-9]{20}$/;

export function pictureType(contentType: string) {
  if (!PICTURE_TYPES.has(contentType)) fail('Use a JPEG, PNG, or WebP picture.');
  return contentType;
}

export interface StoredProof {
  contentType: string;
  bytes: Uint8Array;
}

export interface ProofStore {
  put(workspace: Profile, id: string, contentType: string, bytes: Uint8Array): Promise<void>;
  get(workspace: Profile, id: string): Promise<StoredProof | null>;
  signUpload(workspace: Profile, id: string): Promise<string | null>;
}

const fail = (message: string, code = 'invalid', status = 400): never => {
  throw new DomainError(message, code, status);
};

export function proofKind(contentType: string) {
  const kind = PROOF_TYPES[contentType];
  if (!kind) fail('Use a photo or a short video.');
  return kind;
}

export function memoryProofs(): ProofStore {
  const files = new Map<string, StoredProof>();
  return {
    async put(workspace, id, contentType, bytes) {
      files.set(`${workspace}/${id}`, { contentType, bytes });
    },
    async get(workspace, id) {
      return files.get(`${workspace}/${id}`) ?? null;
    },
    async signUpload() {
      return null;
    },
  };
}

export function localProofs(backend: LocalBackend): ProofStore {
  return {
    async put(workspace, id, contentType, bytes) {
      await backend.pg.query(
        `INSERT INTO public.khoi_proof_files (workspace, id, content_type, bytes)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (workspace, id) DO UPDATE SET content_type = EXCLUDED.content_type, bytes = EXCLUDED.bytes`,
        [workspace, id, contentType, Buffer.from(bytes)],
      );
    },
    async get(workspace, id) {
      const rows = await backend.pg.query<{ content_type: string; bytes: Uint8Array }>(
        'SELECT content_type, bytes FROM public.khoi_proof_files WHERE workspace=$1 AND id=$2',
        [workspace, id],
      );
      const row = rows.rows[0];
      if (!row) return null;
      return { contentType: row.content_type, bytes: row.bytes };
    },
    async signUpload() {
      return null;
    },
  };
}

export function supabaseProofs(cfg: SupabaseConfig, fetcher: typeof fetch = fetch): ProofStore {
  const base = cfg.url.replace(/\/$/, '');
  const headers = {
    apikey: cfg.serviceKey,
    authorization: `Bearer ${cfg.serviceKey}`,
  };
  const objectPath = (workspace: Profile, id: string) =>
    `${base}/storage/v1/object/khoi-proofs/${workspace}/${id}`;

  return {
    async put(workspace, id, contentType, bytes) {
      const res = await fetcher(objectPath(workspace, id), {
        method: 'POST',
        headers: { ...headers, 'content-type': contentType, 'x-upsert': 'true' },
        body: Buffer.from(bytes),
      });
      if (!res.ok) fail('The photo or video could not be saved.', 'storage', 503);
    },
    async get(workspace, id) {
      const res = await fetcher(objectPath(workspace, id), { method: 'GET', headers });
      if (res.status === 404 || res.status === 400) return null;
      if (!res.ok) fail('The photo or video could not be opened.', 'storage', 503);
      return {
        contentType: res.headers.get('content-type') || 'application/octet-stream',
        bytes: new Uint8Array(await res.arrayBuffer()),
      };
    },
    async signUpload(workspace, id) {
      const res = await fetcher(`${base}/storage/v1/object/upload/sign/khoi-proofs/${workspace}/${id}`, {
        method: 'POST',
        headers: { ...headers, 'content-type': 'application/json', 'x-upsert': 'true' },
        body: '{}',
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { url?: string; signedUrl?: string; token?: string };
      const signed = data.signedUrl ?? data.url;
      if (!signed) return null;
      return signed.startsWith('http')
        ? signed
        : `${base}/storage/v1${signed.startsWith('/') ? '' : '/'}${signed}`;
    },
  };
}
