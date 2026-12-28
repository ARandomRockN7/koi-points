// Prints the SQL that registers KHOI_SERVER_KEY with Supabase. Only the hash leaves this machine.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');
const key = process.env.KHOI_SERVER_KEY ?? '';
if (key.length < 32) {
  console.error('Set KHOI_SERVER_KEY to at least 32 random characters, for example in .env.local.');
  process.exit(1);
}
const hash = createHash('sha256').update(key).digest('hex');
console.log(
  `INSERT INTO khoi_private.server_keys (id, key_hash) VALUES (1, '${hash}')\nON CONFLICT (id) DO UPDATE SET key_hash = EXCLUDED.key_hash, created_at = now();`,
);
