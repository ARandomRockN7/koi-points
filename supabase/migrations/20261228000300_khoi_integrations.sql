-- Optional integrations. Sync settings and handled records travel with backups;
-- credentials stay encrypted in khoi_private.

CREATE TABLE public.khoi_integration_settings (
  workspace TEXT NOT NULL,
  provider TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0,
  habit_id TEXT,
  lists TEXT NOT NULL DEFAULT '[]',
  start_date TEXT NOT NULL,
  PRIMARY KEY (workspace, provider)
);

CREATE TABLE public.khoi_integration_links (
  workspace TEXT NOT NULL,
  provider TEXT NOT NULL,
  kind TEXT NOT NULL,
  external_id TEXT NOT NULL,
  target TEXT NOT NULL,
  list_id TEXT,
  title TEXT,
  due_date TEXT,
  completed_at TEXT,
  status TEXT NOT NULL,
  habit_id TEXT,
  bonus_task_id TEXT,
  day TEXT,
  handled INTEGER NOT NULL DEFAULT 0,
  flag TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (workspace, provider, kind, external_id)
);

CREATE OR REPLACE FUNCTION khoi_private.table_pk(t TEXT) RETURNS TEXT[] LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE t
    WHEN 'id_counters' THEN ARRAY['prefix']
    WHEN 'habits' THEN ARRAY['id']
    WHEN 'habit_rates' THEN ARRAY['habit_id', 'effective_date']
    WHEN 'legacy_schedule' THEN ARRAY['entry_id']
    WHEN 'checkins' THEN ARRAY['date', 'habit_id']
    WHEN 'perfect_rates' THEN ARRAY['start_date']
    WHEN 'days' THEN ARRAY['day_id']
    WHEN 'rewards' THEN ARRAY['id']
    WHEN 'bonus_tasks' THEN ARRAY['id']
    WHEN 'purchases' THEN ARRAY['key']
    WHEN 'actions' THEN ARRAY['seq']
    WHEN 'requests' THEN ARRAY['request_id']
    WHEN 'quarantine' THEN ARRAY['id']
    WHEN 'import_records' THEN ARRAY['entity', 'business_key']
    WHEN 'imports' THEN ARRAY['id']
    WHEN 'integration_settings' THEN ARRAY['provider']
    WHEN 'integration_links' THEN ARRAY['provider', 'kind', 'external_id']
  END
$$;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['khoi_integration_settings', 'khoi_integration_links'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
    EXECUTE format($p$CREATE POLICY family_read ON public.%I FOR SELECT TO authenticated
      USING ((SELECT public.khoi_role()) IN ('reviewer', 'learner'))$p$, t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO khoi_writer', t);
    EXECUTE format($p$CREATE POLICY writer_select ON public.%I FOR SELECT TO khoi_writer
      USING ((SELECT public.khoi_role()) IS NOT NULL)$p$, t);
    EXECUTE format($p$CREATE POLICY reviewer_insert ON public.%I FOR INSERT TO khoi_writer
      WITH CHECK ((SELECT public.khoi_role()) = 'reviewer')$p$, t);
    EXECUTE format($p$CREATE POLICY reviewer_update ON public.%I FOR UPDATE TO khoi_writer
      USING ((SELECT public.khoi_role()) = 'reviewer') WITH CHECK ((SELECT public.khoi_role()) = 'reviewer')$p$, t);
    EXECUTE format($p$CREATE POLICY reviewer_delete ON public.%I FOR DELETE TO khoi_writer
      USING ((SELECT public.khoi_role()) = 'reviewer')$p$, t);
  END LOOP;
END $$;

-- A sync started by Khoi may record handled days and habit completions, and refresh known tasks.
CREATE POLICY learner_insert ON public.khoi_integration_links FOR INSERT TO khoi_writer
  WITH CHECK ((SELECT public.khoi_role()) = 'learner' AND target = 'habit' AND bonus_task_id IS NULL
    AND kind IN ('task', 'day') AND handled = 1);
CREATE POLICY learner_update ON public.khoi_integration_links FOR UPDATE TO khoi_writer
  USING ((SELECT public.khoi_role()) = 'learner' AND kind = 'task')
  WITH CHECK ((SELECT public.khoi_role()) = 'learner' AND kind = 'task');

CREATE OR REPLACE FUNCTION khoi_private.guard_learner_link() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  allowed TEXT[] := ARRAY['list_id', 'completed_at', 'status', 'day', 'handled', 'flag', 'updated_at'];
BEGIN
  IF public.khoi_role() IS DISTINCT FROM 'learner' THEN RETURN NEW; END IF;
  IF (to_jsonb(NEW) - allowed) IS DISTINCT FROM (to_jsonb(OLD) - allowed)
     OR (OLD.handled = 1 AND NEW.handled <> 1)
     OR (OLD.flag IS NOT NULL AND NEW.flag IS DISTINCT FROM OLD.flag) THEN
    RAISE EXCEPTION 'khoi: forbidden link change' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_learner_link BEFORE UPDATE ON public.khoi_integration_links
  FOR EACH ROW EXECUTE FUNCTION khoi_private.guard_learner_link();

CREATE TABLE khoi_private.integrations (
  provider TEXT PRIMARY KEY,
  token_cipher TEXT,
  connected_by TEXT,
  connected_at TEXT,
  expires_at TEXT,
  needs_reconnect BOOLEAN NOT NULL DEFAULT false,
  last_sync_at TEXT,
  last_error TEXT,
  oauth_state TEXT,
  oauth_user UUID,
  oauth_redirect TEXT,
  oauth_expires TIMESTAMPTZ
);
REVOKE ALL ON khoi_private.integrations FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.khoi_integration(p_op TEXT, p_args JSONB DEFAULT '{}'::jsonb)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  p TEXT := p_args->>'provider';
  r khoi_private.integrations;
BEGIN
  CASE p_op
  WHEN 'integration.get' THEN
    RETURN (SELECT to_jsonb(i) - 'oauth_state' - 'oauth_user' - 'oauth_redirect' - 'oauth_expires'
            FROM khoi_private.integrations i WHERE i.provider = p);
  WHEN 'integration.begin' THEN
    INSERT INTO khoi_private.integrations AS i (provider, oauth_state, oauth_user, oauth_redirect, oauth_expires)
      VALUES (p, p_args->>'state', (p_args->>'user')::uuid, p_args->>'redirect', now() + interval '10 minutes')
      ON CONFLICT (provider) DO UPDATE SET oauth_state = EXCLUDED.oauth_state, oauth_user = EXCLUDED.oauth_user,
        oauth_redirect = EXCLUDED.oauth_redirect, oauth_expires = EXCLUDED.oauth_expires;
    RETURN 'true';
  WHEN 'integration.consume' THEN
    SELECT * INTO r FROM khoi_private.integrations WHERE provider = p FOR UPDATE;
    IF NOT FOUND OR r.oauth_state IS NULL OR r.oauth_state <> p_args->>'state'
       OR r.oauth_user <> (p_args->>'user')::uuid OR r.oauth_expires < now() THEN
      RETURN 'null';
    END IF;
    UPDATE khoi_private.integrations SET oauth_state = NULL, oauth_user = NULL, oauth_redirect = NULL,
      oauth_expires = NULL WHERE provider = p;
    RETURN jsonb_build_object('redirect', r.oauth_redirect);
  WHEN 'integration.connect' THEN
    INSERT INTO khoi_private.integrations AS i (provider, token_cipher, connected_by, connected_at, expires_at)
      VALUES (p, p_args->>'token_cipher', p_args->>'connected_by', p_args->>'connected_at', p_args->>'expires_at')
      ON CONFLICT (provider) DO UPDATE SET token_cipher = EXCLUDED.token_cipher,
        connected_by = EXCLUDED.connected_by, connected_at = EXCLUDED.connected_at,
        expires_at = EXCLUDED.expires_at, needs_reconnect = false, last_sync_at = NULL, last_error = NULL;
    RETURN 'true';
  WHEN 'integration.status' THEN
    UPDATE khoi_private.integrations SET
      needs_reconnect = coalesce((p_args->>'needs_reconnect')::boolean, needs_reconnect),
      last_sync_at = coalesce(p_args->>'last_sync_at', last_sync_at),
      last_error = p_args->>'last_error'
    WHERE provider = p AND token_cipher = p_args->>'token_cipher';
    RETURN 'true';
  WHEN 'integration.delete' THEN
    DELETE FROM khoi_private.integrations WHERE provider = p;
    RETURN 'true';
  ELSE
    RAISE EXCEPTION 'khoi: unknown operation';
  END CASE;
END
$$;
REVOKE ALL ON FUNCTION public.khoi_integration(TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.khoi_integration(TEXT, JSONB) TO service_role;
