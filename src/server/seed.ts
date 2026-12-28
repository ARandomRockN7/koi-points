import { resolve } from 'node:path';
import { supabaseFromEnv } from './config';
import { uploadSeeds } from './handoff';

const backend = supabaseFromEnv();
if (!backend) {
  console.error('Set SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY and KHOI_SERVER_KEY first.');
  process.exit(1);
}
const dir = resolve(process.env.KHOI_HANDOFF_DIR ?? '..');
const done = await uploadSeeds(backend, dir, process.argv.includes('--overwrite'));
console.log(
  done.length
    ? `Uploaded starting data: ${done.join(', ')}`
    : 'Nothing uploaded. Check KHOI_HANDOFF_DIR or pass --overwrite.',
);
