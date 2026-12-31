-- Shared and unique habits live in the same family database.
-- An empty assignment list means the item is shared with every current learner.
-- Existing habits have no assignment rows, so they stay visible after deploy.
-- Check-ins gain a learner id so two learners can mark the same shared habit.

CREATE TABLE IF NOT EXISTS public.khoi_habit_assignments (
  workspace TEXT NOT NULL,
  habit_id TEXT NOT NULL,
  learner_id TEXT NOT NULL,
  PRIMARY KEY (workspace, habit_id, learner_id)
);

ALTER TABLE public.khoi_habit_assignments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.khoi_habit_assignments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.khoi_habit_assignments TO authenticated;
DROP POLICY IF EXISTS members_read ON public.khoi_habit_assignments;
CREATE POLICY members_read ON public.khoi_habit_assignments FOR SELECT TO authenticated
  USING ((SELECT public.khoi_role()) IN ('reviewer', 'learner', 'viewer'));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.khoi_habit_assignments TO khoi_writer;
DROP POLICY IF EXISTS writer_select ON public.khoi_habit_assignments;
DROP POLICY IF EXISTS reviewer_insert ON public.khoi_habit_assignments;
DROP POLICY IF EXISTS reviewer_update ON public.khoi_habit_assignments;
DROP POLICY IF EXISTS reviewer_delete ON public.khoi_habit_assignments;
CREATE POLICY writer_select ON public.khoi_habit_assignments FOR SELECT TO khoi_writer
  USING ((SELECT public.khoi_role()) IS NOT NULL);
CREATE POLICY reviewer_insert ON public.khoi_habit_assignments FOR INSERT TO khoi_writer
  WITH CHECK ((SELECT public.khoi_role()) = 'reviewer');
CREATE POLICY reviewer_update ON public.khoi_habit_assignments FOR UPDATE TO khoi_writer
  USING ((SELECT public.khoi_role()) = 'reviewer') WITH CHECK ((SELECT public.khoi_role()) = 'reviewer');
CREATE POLICY reviewer_delete ON public.khoi_habit_assignments FOR DELETE TO khoi_writer
  USING ((SELECT public.khoi_role()) = 'reviewer');

ALTER TABLE public.khoi_checkins ADD COLUMN IF NOT EXISTS learner_id TEXT NOT NULL DEFAULT '';

DO $$
DECLARE
  pk_cols TEXT;
BEGIN
  SELECT string_agg(a.attname, ',' ORDER BY x.n)
    INTO pk_cols
  FROM pg_constraint c
  JOIN unnest(c.conkey) WITH ORDINALITY AS x(attnum, n) ON true
  JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = x.attnum
  WHERE c.conrelid = 'public.khoi_checkins'::regclass AND c.contype = 'p';

  IF pk_cols IS DISTINCT FROM 'workspace,date,habit_id,learner_id' THEN
    ALTER TABLE public.khoi_checkins DROP CONSTRAINT IF EXISTS khoi_checkins_pkey;
    ALTER TABLE public.khoi_checkins
      ADD CONSTRAINT khoi_checkins_pkey PRIMARY KEY (workspace, date, habit_id, learner_id);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION khoi_private.table_pk(t TEXT) RETURNS TEXT[] LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE t
    WHEN 'id_counters' THEN ARRAY['prefix']
    WHEN 'habits' THEN ARRAY['id']
    WHEN 'habit_rates' THEN ARRAY['habit_id', 'effective_date']
    WHEN 'habit_assignments' THEN ARRAY['habit_id', 'learner_id']
    WHEN 'legacy_schedule' THEN ARRAY['entry_id']
    WHEN 'checkins' THEN ARRAY['date', 'habit_id', 'learner_id']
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
    WHEN 'reward_proposals' THEN ARRAY['id']
    WHEN 'projects' THEN ARRAY['id']
  END
$$;

-- habit_assignments has only key columns, so commit must insert without an empty UPDATE.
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
        -- Tables whose only columns are the workspace and primary key have nothing to update.
        IF upd IS NULL THEN
          n := 0;
        ELSE
          EXECUTE format('WITH d AS (SELECT * FROM jsonb_populate_recordset(NULL::public.%I, $2)),
              u AS (UPDATE public.%I r SET %s FROM d WHERE r.workspace = $1 AND %s RETURNING 1)
              SELECT count(*) FROM u', tbl, tbl, upd, match) INTO n USING ws, part;
        END IF;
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
      week_start = coalesce((part->>'week_start')::int, week_start),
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
