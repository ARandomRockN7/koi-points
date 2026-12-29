import { supabaseBackend, type Backend, type SupabaseConfig } from './backend';
import { supabaseProofs, type ProofStore } from './proofs';

function supabaseConfig(env = process.env): SupabaseConfig | null {
  const url = env.SUPABASE_URL;
  if (!url) return null;
  const anonKey = env.SUPABASE_ANON_KEY ?? env.SUPABASE_PUBLISHABLE_KEY;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY ?? env.SUPABASE_SECRET_KEY;
  const serverKey = env.KHOI_SERVER_KEY;
  const missing = [
    !anonKey && 'SUPABASE_ANON_KEY',
    !serviceKey && 'SUPABASE_SERVICE_ROLE_KEY',
    (!serverKey || serverKey.length < 32) && 'KHOI_SERVER_KEY (32+ characters)',
  ].filter(Boolean);
  if (missing.length) throw new Error(`Missing configuration: ${missing.join(', ')}`);
  return { url, anonKey: anonKey!, serviceKey: serviceKey!, serverKey: serverKey! };
}

export function supabaseFromEnv(env = process.env): Backend | null {
  const cfg = supabaseConfig(env);
  return cfg ? supabaseBackend(cfg) : null;
}

export function supabaseProofsFromEnv(env = process.env): ProofStore | null {
  const cfg = supabaseConfig(env);
  return cfg ? supabaseProofs(cfg) : null;
}
