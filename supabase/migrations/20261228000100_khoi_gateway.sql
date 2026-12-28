-- Server gateway. The API calls khoi_rpc with the signed-in user's access token and a server key.
-- Writes run as khoi_writer, a role that is subject to row-level security.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'khoi_writer') THEN
    CREATE ROLE khoi_writer NOLOGIN NOINHERIT;
  END IF;
END $$;
DO $$
BEGIN
  IF current_setting('server_version_num')::int >= 160000 THEN
    GRANT khoi_writer TO CURRENT_USER WITH SET TRUE, INHERIT TRUE;
  ELSE
    GRANT khoi_writer TO CURRENT_USER;
  END IF;
END $$;
GRANT USAGE ON SCHEMA public, khoi_private TO khoi_writer;
CREATE OR REPLACE FUNCTION khoi_private.uid() RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT auth.uid()
$$;
REVOKE ALL ON FUNCTION khoi_private.uid() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION khoi_private.uid() TO khoi_writer;
GRANT EXECUTE ON FUNCTION public.khoi_role() TO khoi_writer;
GRANT SELECT ON khoi_private.server_keys TO khoi_writer;
GRANT SELECT, INSERT, UPDATE, DELETE ON khoi_private.staged TO khoi_writer;
GRANT SELECT ON khoi_private.seeds TO khoi_writer;
GRANT SELECT ON public.khoi_members TO khoi_writer;
CREATE POLICY writer_read ON public.khoi_members FOR SELECT TO khoi_writer USING (true);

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
  END
$$;
GRANT EXECUTE ON FUNCTION khoi_private.table_pk(TEXT) TO khoi_writer;

-- The writer may read every workspace table for any active member, because the server needs the
-- full ledger to compute balances. The API trims what each role receives.
DO $$
DECLARE
  t TEXT;
  all_t TEXT[] := ARRAY['workspace','id_counters','habits','habit_rates','legacy_schedule','checkins','perfect_rates',
    'days','rewards','bonus_tasks','purchases','actions','requests','quarantine','imports','import_records'];
BEGIN
  FOREACH t IN ARRAY all_t LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO khoi_writer', 'khoi_' || t);
    EXECUTE format($p$CREATE POLICY writer_select ON public.%I FOR SELECT TO khoi_writer
      USING ((SELECT public.khoi_role()) IS NOT NULL)$p$, 'khoi_' || t);
    EXECUTE format($p$CREATE POLICY reviewer_insert ON public.%I FOR INSERT TO khoi_writer
      WITH CHECK ((SELECT public.khoi_role()) = 'reviewer')$p$, 'khoi_' || t);
    EXECUTE format($p$CREATE POLICY reviewer_update ON public.%I FOR UPDATE TO khoi_writer
      USING ((SELECT public.khoi_role()) = 'reviewer') WITH CHECK ((SELECT public.khoi_role()) = 'reviewer')$p$, 'khoi_' || t);
    EXECUTE format($p$CREATE POLICY reviewer_delete ON public.%I FOR DELETE TO khoi_writer
      USING ((SELECT public.khoi_role()) = 'reviewer')$p$, 'khoi_' || t);
  END LOOP;
END $$;

-- Learner write policies.
CREATE POLICY learner_insert ON public.khoi_checkins FOR INSERT TO khoi_writer
  WITH CHECK ((SELECT public.khoi_role()) = 'learner');
CREATE POLICY learner_update ON public.khoi_checkins FOR UPDATE TO khoi_writer
  USING ((SELECT public.khoi_role()) = 'learner') WITH CHECK ((SELECT public.khoi_role()) = 'learner');

CREATE POLICY learner_insert ON public.khoi_days FOR INSERT TO khoi_writer
  WITH CHECK ((SELECT public.khoi_role()) = 'learner');
CREATE POLICY learner_insert ON public.khoi_actions FOR INSERT TO khoi_writer
  WITH CHECK ((SELECT public.khoi_role()) = 'learner' AND imported = 0);
CREATE POLICY learner_insert ON public.khoi_requests FOR INSERT TO khoi_writer
  WITH CHECK ((SELECT public.khoi_role()) = 'learner');

CREATE POLICY learner_insert ON public.khoi_id_counters FOR INSERT TO khoi_writer
  WITH CHECK ((SELECT public.khoi_role()) = 'learner' AND prefix IN ('L', 'X'));
CREATE POLICY learner_update ON public.khoi_id_counters FOR UPDATE TO khoi_writer
  USING ((SELECT public.khoi_role()) = 'learner' AND prefix IN ('L', 'X'))
  WITH CHECK ((SELECT public.khoi_role()) = 'learner' AND prefix IN ('L', 'X'));

CREATE POLICY learner_insert ON public.khoi_purchases FOR INSERT TO khoi_writer
  WITH CHECK ((SELECT public.khoi_role()) = 'learner' AND status = 'Requested'
    AND approved_by IS NULL AND approval_date IS NULL AND fulfilled_date IS NULL AND refund_date IS NULL);
CREATE POLICY learner_update ON public.khoi_purchases FOR UPDATE TO khoi_writer
  USING ((SELECT public.khoi_role()) = 'learner' AND status = 'Requested')
  WITH CHECK ((SELECT public.khoi_role()) = 'learner' AND status = 'Cancelled'
    AND approved_by IS NULL AND approval_date IS NULL AND fulfilled_date IS NULL AND refund_date IS NULL);

CREATE POLICY learner_update ON public.khoi_bonus_tasks FOR UPDATE TO khoi_writer
  USING ((SELECT public.khoi_role()) = 'learner' AND status IN ('Not started', 'In progress', 'Done'))
  WITH CHECK ((SELECT public.khoi_role()) = 'learner' AND status IN ('Not started', 'In progress', 'Done') AND approved_by IS NULL);

CREATE POLICY learner_update ON public.khoi_workspace FOR UPDATE TO khoi_writer
  USING ((SELECT public.khoi_role()) = 'learner') WITH CHECK ((SELECT public.khoi_role()) = 'learner');

-- Column guards for learner updates.
CREATE OR REPLACE FUNCTION khoi_private.guard_learner() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  allowed TEXT[];
BEGIN
  IF public.khoi_role() IS DISTINCT FROM 'learner' THEN RETURN NEW; END IF;
  allowed := CASE TG_TABLE_NAME
    WHEN 'khoi_workspace' THEN ARRAY['revision', 'selected_reward_id']
    WHEN 'khoi_bonus_tasks' THEN ARRAY['status']
    WHEN 'khoi_purchases' THEN ARRAY['status', 'cancelled_date']
    WHEN 'khoi_checkins' THEN ARRAY['status', 'captured_points', 'notes', 'updated_at', 'entry_id']
    ELSE ARRAY['next_value']
  END;
  IF (to_jsonb(NEW) - allowed) IS DISTINCT FROM (to_jsonb(OLD) - allowed) THEN
    RAISE EXCEPTION 'khoi: forbidden column change' USING ERRCODE = '42501';
  END IF;
  IF TG_TABLE_NAME = 'khoi_checkins' AND (to_jsonb(OLD)->>'captured_points') IS NOT NULL
     AND (to_jsonb(NEW)->>'captured_points') IS DISTINCT FROM (to_jsonb(OLD)->>'captured_points') THEN
    RAISE EXCEPTION 'khoi: captured points cannot change' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_learner BEFORE UPDATE ON public.khoi_workspace FOR EACH ROW EXECUTE FUNCTION khoi_private.guard_learner();
CREATE TRIGGER guard_learner BEFORE UPDATE ON public.khoi_bonus_tasks FOR EACH ROW EXECUTE FUNCTION khoi_private.guard_learner();
CREATE TRIGGER guard_learner BEFORE UPDATE ON public.khoi_purchases FOR EACH ROW EXECUTE FUNCTION khoi_private.guard_learner();
CREATE TRIGGER guard_learner BEFORE UPDATE ON public.khoi_checkins FOR EACH ROW EXECUTE FUNCTION khoi_private.guard_learner();
CREATE TRIGGER guard_learner BEFORE UPDATE ON public.khoi_id_counters FOR EACH ROW EXECUTE FUNCTION khoi_private.guard_learner();

CREATE OR REPLACE FUNCTION public.khoi_rpc(p_key TEXT, p_op TEXT, p_args JSONB DEFAULT '{}'::jsonb)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  ws TEXT := p_args->>'workspace';
  member_role TEXT := public.khoi_role();
  t TEXT;
  tbl TEXT;
  cols TEXT;
  pk TEXT[];
  match TEXT;
  upd TEXT;
  out JSONB;
  part JSONB;
  rev INTEGER;
  change JSONB;
  n INTEGER;
  inserted INTEGER;
BEGIN
  IF p_key IS NULL OR length(p_key) < 32 OR NOT EXISTS (
    SELECT 1 FROM khoi_private.server_keys WHERE key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex')
  ) THEN
    RAISE EXCEPTION 'khoi: forbidden' USING ERRCODE = '42501';
  END IF;
  IF member_role IS NULL THEN
    RAISE EXCEPTION 'khoi: not a member' USING ERRCODE = '42501';
  END IF;

  IF p_op = 'me' THEN
    RETURN (SELECT to_jsonb(m) FROM public.khoi_members m WHERE m.user_id = khoi_private.uid());
  END IF;

  IF p_op = 'revision' THEN
    RETURN (SELECT jsonb_build_object('revision', w.revision, 'time_zone', w.time_zone, 'initialized', w.initialized)
            FROM public.khoi_workspace w WHERE w.workspace = ws);
  END IF;

  IF p_op = 'load' THEN
    SELECT to_jsonb(w) - 'workspace' INTO part FROM public.khoi_workspace w WHERE w.workspace = ws;
    out := jsonb_build_object('workspace', part);
    FOR t IN SELECT jsonb_array_elements_text(p_args->'tables') LOOP
      IF khoi_private.table_pk(t) IS NULL THEN RAISE EXCEPTION 'khoi: unknown table'; END IF;
      EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(r) - ''workspace''), ''[]''::jsonb) FROM public.%I r WHERE workspace = $1', 'khoi_' || t)
        INTO part USING ws;
      out := out || jsonb_build_object(t, part);
    END LOOP;
    SELECT w.revision INTO rev FROM public.khoi_workspace w WHERE w.workspace = ws;
    IF rev IS DISTINCT FROM (out->'workspace'->>'revision')::int THEN
      RETURN jsonb_build_object('retry', true);
    END IF;
    RETURN out;
  END IF;

  IF p_op = 'commit' THEN
    IF member_role NOT IN ('reviewer', 'learner') THEN
      RAISE EXCEPTION 'khoi: read only' USING ERRCODE = '42501';
    END IF;
    SELECT w.revision INTO rev FROM public.khoi_workspace w WHERE w.workspace = ws FOR UPDATE;
    IF rev IS NULL THEN RAISE EXCEPTION 'khoi: unknown workspace'; END IF;
    IF rev <> (p_args->>'expected')::int THEN
      RETURN jsonb_build_object('ok', false, 'revision', rev);
    END IF;
    FOR t, change IN SELECT * FROM jsonb_each(p_args->'changes') LOOP
      pk := khoi_private.table_pk(t);
      IF pk IS NULL THEN RAISE EXCEPTION 'khoi: unknown table'; END IF;
      tbl := 'khoi_' || t;
      SELECT string_agg(format('%I', a.attname), ',' ORDER BY a.attnum),
             string_agg(format('%I = d.%I', a.attname, a.attname), ',')
               FILTER (WHERE a.attname <> 'workspace' AND NOT a.attname::text = ANY(pk))
        INTO cols, upd
        FROM pg_catalog.pg_attribute a
        WHERE a.attrelid = format('public.%I', tbl)::regclass AND a.attnum > 0 AND NOT a.attisdropped;
      match := (SELECT string_agg(format('r.%I = d.%I', c, c), ' AND ') FROM unnest(pk) c);
      IF jsonb_array_length(coalesce(change->'deletes', '[]')) > 0 THEN
        EXECUTE format('DELETE FROM public.%I r USING jsonb_populate_recordset(NULL::public.%I, $2) d WHERE r.workspace = $1 AND %s', tbl, tbl, match)
          USING ws, change->'deletes';
        GET DIAGNOSTICS n = ROW_COUNT;
        IF n <> jsonb_array_length(change->'deletes') THEN
          RAISE EXCEPTION 'khoi: forbidden delete' USING ERRCODE = '42501';
        END IF;
      END IF;
      IF jsonb_array_length(coalesce(change->'upserts', '[]')) > 0 THEN
        part := (SELECT jsonb_agg(e || jsonb_build_object('workspace', ws)) FROM jsonb_array_elements(change->'upserts') e);
        -- Update existing rows first so that update policies, not insert policies, apply to them.
        EXECUTE format('WITH d AS (SELECT * FROM jsonb_populate_recordset(NULL::public.%I, $2)),
            u AS (UPDATE public.%I r SET %s FROM d WHERE r.workspace = $1 AND %s RETURNING 1)
            SELECT count(*) FROM u', tbl, tbl, upd, match) INTO n USING ws, part;
        EXECUTE format('INSERT INTO public.%I (%s) SELECT %s FROM jsonb_populate_recordset(NULL::public.%I, $2) d
            WHERE NOT EXISTS (SELECT 1 FROM public.%I r WHERE r.workspace = $1 AND %s)', tbl, cols, cols, tbl, tbl, match)
          USING ws, part;
        GET DIAGNOSTICS inserted = ROW_COUNT;
        IF n + inserted <> jsonb_array_length(part) THEN
          RAISE EXCEPTION 'khoi: forbidden write' USING ERRCODE = '42501';
        END IF;
      END IF;
    END LOOP;
    part := p_args->'settings';
    UPDATE public.khoi_workspace SET
      time_zone = part->>'time_zone',
      selected_reward_id = part->>'selected_reward_id',
      learner_name = part->>'learner_name',
      initialized = (part->>'initialized')::int,
      opening_date = part->>'opening_date',
      revision = rev + 1
    WHERE workspace = ws;
    RETURN jsonb_build_object('ok', true, 'revision', rev + 1);
  END IF;

  IF p_op = 'seed.list' THEN
    RETURN (SELECT coalesce(jsonb_agg(name), '[]') FROM khoi_private.seeds);
  END IF;
  IF p_op = 'seed.get' THEN
    IF member_role <> 'reviewer' THEN RAISE EXCEPTION 'khoi: forbidden' USING ERRCODE = '42501'; END IF;
    RETURN (SELECT to_jsonb(content) FROM khoi_private.seeds WHERE name = p_args->>'name');
  END IF;

  IF p_op LIKE 'stage.%' THEN
    IF member_role <> 'reviewer' THEN RAISE EXCEPTION 'khoi: forbidden' USING ERRCODE = '42501'; END IF;
    IF p_op = 'stage.put' THEN
      DELETE FROM khoi_private.staged WHERE created_at < now() - interval '30 minutes';
      INSERT INTO khoi_private.staged (id, workspace, user_id, kind, payload)
        VALUES (p_args->>'id', ws, khoi_private.uid(), p_args->>'kind', p_args->>'payload');
      RETURN 'true';
    ELSIF p_op = 'stage.get' THEN
      RETURN (SELECT to_jsonb(s) FROM khoi_private.staged s
              WHERE id = p_args->>'id' AND user_id = khoi_private.uid() AND created_at >= now() - interval '30 minutes');
    ELSIF p_op = 'stage.delete' THEN
      DELETE FROM khoi_private.staged WHERE id = p_args->>'id' AND user_id = khoi_private.uid();
      RETURN 'true';
    END IF;
  END IF;

  RAISE EXCEPTION 'khoi: unknown operation';
END
$$;

REVOKE ALL ON FUNCTION public.khoi_rpc(TEXT, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.khoi_rpc(TEXT, TEXT, JSONB) TO authenticated;
GRANT CREATE ON SCHEMA public TO khoi_writer;
ALTER FUNCTION public.khoi_rpc(TEXT, TEXT, JSONB) OWNER TO khoi_writer;
REVOKE CREATE ON SCHEMA public FROM khoi_writer;

-- Account administration. Only the API server, holding the service role, may call this.
CREATE OR REPLACE FUNCTION public.khoi_admin(p_op TEXT, p_args JSONB DEFAULT '{}'::jsonb)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  inv public.khoi_invites;
BEGIN
  CASE p_op
  WHEN 'member.count' THEN
    RETURN to_jsonb((SELECT count(*) FROM public.khoi_members));
  WHEN 'member.list' THEN
    RETURN (SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY created_at), '[]') FROM public.khoi_members m);
  WHEN 'member.get' THEN
    RETURN (SELECT to_jsonb(m) FROM public.khoi_members m WHERE m.user_id = (p_args->>'user_id')::uuid);
  WHEN 'member.bootstrap' THEN
    LOCK TABLE public.khoi_members IN SHARE ROW EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM public.khoi_members) THEN RETURN 'false'; END IF;
    INSERT INTO public.khoi_members (user_id, email, display_name, role)
      VALUES ((p_args->>'user_id')::uuid, p_args->>'email', p_args->>'display_name', 'reviewer');
    RETURN 'true';
  WHEN 'member.update' THEN
    LOCK TABLE public.khoi_members IN SHARE ROW EXCLUSIVE MODE;
    UPDATE public.khoi_members SET
      role = coalesce(p_args->>'role', role),
      disabled = coalesce((p_args->>'disabled')::boolean, disabled),
      display_name = coalesce(p_args->>'display_name', display_name)
    WHERE user_id = (p_args->>'user_id')::uuid;
    IF NOT EXISTS (SELECT 1 FROM public.khoi_members WHERE role = 'reviewer' AND NOT disabled) THEN
      RAISE EXCEPTION 'khoi: at least one reviewer is required' USING ERRCODE = '23514';
    END IF;
    RETURN 'true';
  WHEN 'invite.create' THEN
    UPDATE public.khoi_invites SET revoked_at = now()
      WHERE email = p_args->>'email' AND accepted_at IS NULL AND revoked_at IS NULL;
    INSERT INTO public.khoi_invites (id, email, display_name, role, token_hash, invited_by, expires_at)
      VALUES ((p_args->>'id')::uuid, p_args->>'email', p_args->>'display_name', p_args->>'role',
              p_args->>'token_hash', (p_args->>'invited_by')::uuid, now() + interval '7 days');
    RETURN 'true';
  WHEN 'invite.list' THEN
    RETURN (SELECT coalesce(jsonb_agg(to_jsonb(i) - 'token_hash' ORDER BY created_at DESC), '[]')
            FROM public.khoi_invites i WHERE accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now());
  WHEN 'invite.get' THEN
    RETURN (SELECT to_jsonb(i) - 'token_hash' FROM public.khoi_invites i
            WHERE token_hash = p_args->>'token_hash' AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now());
  WHEN 'invite.revoke' THEN
    UPDATE public.khoi_invites SET revoked_at = now() WHERE id = (p_args->>'id')::uuid AND accepted_at IS NULL;
    RETURN 'true';
  WHEN 'invite.accept' THEN
    SELECT * INTO inv FROM public.khoi_invites
      WHERE token_hash = p_args->>'token_hash' AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()
      FOR UPDATE;
    IF NOT FOUND THEN RETURN 'false'; END IF;
    INSERT INTO public.khoi_members (user_id, email, display_name, role)
      VALUES ((p_args->>'user_id')::uuid, inv.email, inv.display_name, inv.role);
    UPDATE public.khoi_invites SET accepted_at = now() WHERE id = inv.id;
    RETURN 'true';
  WHEN 'seed.put' THEN
    INSERT INTO khoi_private.seeds (name, content) VALUES (p_args->>'name', p_args->>'content')
      ON CONFLICT (name) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
    RETURN 'true';
  WHEN 'seed.list' THEN
    RETURN (SELECT coalesce(jsonb_agg(name), '[]') FROM khoi_private.seeds);
  WHEN 'attempt.check' THEN
    RETURN to_jsonb(coalesce((SELECT failures FROM khoi_private.attempts
      WHERE key = p_args->>'key' AND window_start > now() - interval '15 minutes'), 0));
  WHEN 'attempt.fail' THEN
    INSERT INTO khoi_private.attempts AS a (key, failures, window_start) VALUES (p_args->>'key', 1, now())
      ON CONFLICT (key) DO UPDATE SET
        failures = CASE WHEN a.window_start > now() - interval '15 minutes' THEN a.failures + 1 ELSE 1 END,
        window_start = CASE WHEN a.window_start > now() - interval '15 minutes' THEN a.window_start ELSE now() END;
    RETURN 'true';
  WHEN 'attempt.clear' THEN
    DELETE FROM khoi_private.attempts WHERE key = p_args->>'key';
    RETURN 'true';
  ELSE
    RAISE EXCEPTION 'khoi: unknown operation';
  END CASE;
END
$$;
REVOKE ALL ON FUNCTION public.khoi_admin(TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.khoi_admin(TEXT, JSONB) TO service_role;
