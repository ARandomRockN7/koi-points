import { createApi } from './api';
import { supabaseFromEnv } from './config';
import { tickTickFromEnv } from './integrations';

let handler: ((req: Request) => Promise<Response>) | undefined;

export async function handleVercel(req: Request) {
  if (!handler) {
    try {
      const backend = supabaseFromEnv();
      if (!backend) throw new Error('Missing configuration: SUPABASE_URL');
      handler = createApi({
        backend,
        setupCode: process.env.KHOI_SETUP_CODE,
        secureCookies: true,
        ticktick: tickTickFromEnv(),
      });
    } catch (e) {
      console.error((e as Error).message);
      return Response.json({ error: 'The server is not configured yet.', code: 'config' }, { status: 503 });
    }
  }
  return handler(req);
}
