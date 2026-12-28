import { supabaseBackend, type Backend } from './backend';

export function supabaseFromEnv(env = process.env): Backend | null {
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
  return supabaseBackend({ url, anonKey: anonKey!, serviceKey: serviceKey!, serverKey: serverKey! });
}
