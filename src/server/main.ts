import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fixedClock, systemClock } from '../domain/dates';
import { createApi } from './api';
import { supabaseFromEnv, supabaseProofsFromEnv } from './config';
import { localProofs } from './proofs';
import { handoffDataDir, uploadSeeds } from './handoff';
import { tickTickFromEnv } from './integrations';
import { localBackend } from './local-backend';

const root = process.cwd();
const port = Number(process.env.PORT ?? 4310);
const dataDir = resolve(root, process.env.KHOI_DATA_DIR ?? 'local-data');
const handoffDir = resolve(root, process.env.KHOI_HANDOFF_DIR ?? '..');
const staticDir = resolve(root, 'dist/client');

const remote = supabaseFromEnv();
const backend = remote ?? (await localBackend(join(dataDir, 'pg')));
let setupCode = process.env.KHOI_SETUP_CODE;

if (!remote) {
  if (existsSync(join(handoffDataDir(handoffDir), 'practice.json'))) {
    const seeded = await uploadSeeds(backend, handoffDir);
    if (seeded.length) console.log(`Loaded starting data: ${seeded.join(', ')}`);
  } else if (!(await backend.admin<string[]>('seed.list')).length) {
    console.warn(`No handoff data found in ${handoffDataDir(handoffDir)}. Set KHOI_HANDOFF_DIR.`);
  }
  if (!setupCode && (await backend.admin<number>('member.count')) === 0) {
    const file = join(dataDir, 'setup-code.txt');
    mkdirSync(dataDir, { recursive: true });
    if (!existsSync(file)) writeFileSync(file, randomBytes(12).toString('hex'), { mode: 0o600 });
    setupCode = readFileSync(file, 'utf8').trim();
    console.log(`First-run setup code is in ${file}`);
  }
}

if (!remote && process.env.KHOI_E2E_SEED === '1' && (await backend.admin<number>('member.count')) === 0) {
  const pw = process.env.KHOI_E2E_PASSWORD;
  if (!pw || pw.length < 10) throw new Error('E2E seed needs a test password.');
  const add = async (email: string, name: string, entry: 'khoi' | 'observer', first = false) => {
    const id = await backend.createUser(email, pw);
    if (first) {
      await backend.admin('member.bootstrap', { user_id: id, email, display_name: name });
      return;
    }
    await backend.admin('member.join', { user_id: id, email, display_name: name, entry });
  };
  await add('reviewer@example.com', 'Reviewer', 'observer', true);
  await add('khoi@example.com', 'Khoi', 'khoi');
  await add('dad@example.com', 'Dad', 'observer');
}

const api = createApi({
  backend,
  proofs: supabaseProofsFromEnv() ?? localProofs(backend as import('./local-backend').LocalBackend),
  clock: process.env.KHOI_CLOCK ? fixedClock(process.env.KHOI_CLOCK) : systemClock,
  setupCode,
  secureCookies: false,
  ticktick: tickTickFromEnv(),
});

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const server = createServer(async (req, res) => {
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'no-referrer');
  res.setHeader(
    'content-security-policy',
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  );
  const host = req.headers.host ?? '';
  if (!['localhost', '127.0.0.1'].includes(host.replace(/:\d+$/, ''))) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  const url = new URL(req.url ?? '/', `http://${host}`);
  if (url.pathname.startsWith('/api/')) {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const c of req) {
      size += c.length;
      if (size > 5 * 1024 * 1024) {
        res
          .writeHead(413, { 'content-type': 'application/json' })
          .end('{"error":"This upload is too large."}');
        return;
      }
      chunks.push(c);
    }
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
    headers.delete('x-forwarded-for');
    headers.delete('x-forwarded-host');
    const response = await api(
      new Request(url, {
        method: req.method,
        headers,
        body: req.method === 'GET' ? undefined : Buffer.concat(chunks),
      }),
    );
    response.headers.forEach((v, k) => k !== 'set-cookie' && res.setHeader(k, v));
    const cookies = response.headers.getSetCookie();
    if (cookies.length) res.setHeader('set-cookie', cookies);
    res.writeHead(response.status).end(Buffer.from(await response.arrayBuffer()));
    return;
  }
  let file = normalize(join(staticDir, decodeURIComponent(url.pathname)));
  if (!file.startsWith(staticDir + sep) || !existsSync(file) || !statSync(file).isFile())
    file = join(staticDir, 'index.html');
  if (!existsSync(file)) {
    res.writeHead(404).end('Run npm run build first.');
    return;
  }
  res
    .writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' })
    .end(readFileSync(file));
});

server.listen(port, '127.0.0.1', () =>
  console.log(`Khoi's points (${backend.kind} storage) is running at http://127.0.0.1:${port}`),
);
for (const sig of ['SIGINT', 'SIGTERM'])
  process.on(sig, () => {
    server.closeAllConnections();
    server.close(async () => {
      await backend.close?.();
      process.exit(0);
    });
  });
