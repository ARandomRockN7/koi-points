import type { ActionRecord, QuarantineItem, WorkspaceData } from '../domain/types';

export type Role = 'reviewer' | 'learner' | 'viewer';
export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  photo?: string | null;
}
export const ROLE_LABEL: Record<Role, string> = {
  reviewer: 'Family reviewer',
  learner: 'Learner',
  viewer: 'Viewer',
};

export interface AppState {
  data: WorkspaceData;
  today: string;
  actions: ActionRecord[];
  purchaseActions: ActionRecord[];
  quarantine: QuarantineItem[];
  imports: {
    id: number;
    kind: string;
    sourceName: string;
    appliedAt: string;
    actor: string | null;
    summary: any;
    rolledBackAt: string | null;
    canRollback: boolean;
  }[];
  legacyCount: number;
}

export interface CommandResult {
  message: string;
  delta?: number;
  id?: string;
  replayed?: boolean;
  unchanged?: boolean;
  undo?: Record<string, unknown>;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public code: string,
    public status: number,
    public body: any = {},
  ) {
    super(message);
  }
}

async function gzip(text: string) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}
async function gunzip(buf: ArrayBuffer) {
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

export async function request(path: string, body?: unknown): Promise<string> {
  const headers: Record<string, string> = { 'x-khoi-accept': 'gzip' };
  let payload: BodyInit | undefined;
  if (body !== undefined) {
    headers['x-khoi'] = '1';
    const text = JSON.stringify(body);
    if (text.length > 256 * 1024) {
      headers['x-khoi-encoding'] = 'gzip';
      headers['content-type'] = 'application/octet-stream';
      payload = await gzip(text);
    } else {
      headers['content-type'] = 'application/json';
      payload = text;
    }
  }
  let res: Response;
  try {
    res = await fetch(`/api/${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers,
      body: payload,
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError('Could not reach the server. Check your connection and try again.', 'offline', 0);
  }
  const text =
    res.headers.get('x-khoi-encoding') === 'gzip' ? await gunzip(await res.arrayBuffer()) : await res.text();
  if (!res.ok) {
    let data: any = {};
    try {
      data = JSON.parse(text);
    } catch {}
    if (res.status === 401 && data.code === 'unauthenticated')
      window.dispatchEvent(new Event('khoi:signed-out'));
    throw new ApiError(
      data.error ?? 'Something went wrong. Please try again.',
      data.code ?? 'server',
      res.status,
      data,
    );
  }
  return text;
}

export async function api<T = any>(path: string, body?: unknown): Promise<T> {
  return JSON.parse(await request(path, body));
}

export const newId = () => crypto.randomUUID();

export function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
