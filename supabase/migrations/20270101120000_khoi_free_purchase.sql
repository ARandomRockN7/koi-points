-- Free purchase: reviewer-set point conversion, and a learner spend with no extra approval.

ALTER TABLE public.khoi_workspace
  ADD COLUMN IF NOT EXISTS conversion_points INTEGER;
ALTER TABLE public.khoi_workspace
  ADD COLUMN IF NOT EXISTS conversion_cents INTEGER;

ALTER TABLE public.khoi_workspace
  DROP CONSTRAINT IF EXISTS khoi_workspace_conversion_points_check;
ALTER TABLE public.khoi_workspace
  ADD CONSTRAINT khoi_workspace_conversion_points_check
  CHECK (conversion_points IS NULL OR conversion_points BETWEEN 1 AND 1000000);

ALTER TABLE public.khoi_workspace
  DROP CONSTRAINT IF EXISTS khoi_workspace_conversion_cents_check;
ALTER TABLE public.khoi_workspace
  ADD CONSTRAINT khoi_workspace_conversion_cents_check
  CHECK (conversion_cents IS NULL OR conversion_cents BETWEEN 1 AND 10000000);

ALTER TABLE public.khoi_purchases
  ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'reward';
ALTER TABLE public.khoi_purchases
  ADD COLUMN IF NOT EXISTS quoted_cents INTEGER;
ALTER TABLE public.khoi_purchases
  ADD COLUMN IF NOT EXISTS conversion_points INTEGER;
ALTER TABLE public.khoi_purchases
  ADD COLUMN IF NOT EXISTS conversion_cents INTEGER;

ALTER TABLE public.khoi_purchases
  DROP CONSTRAINT IF EXISTS khoi_purchases_kind_check;
ALTER TABLE public.khoi_purchases
  ADD CONSTRAINT khoi_purchases_kind_check CHECK (kind IN ('reward', 'free'));

-- Catalog requests stay as they were. A learner may also record a free purchase at the current factor.
DROP POLICY IF EXISTS learner_insert ON public.khoi_purchases;
CREATE POLICY learner_insert ON public.khoi_purchases FOR INSERT TO khoi_writer
  WITH CHECK (
    (SELECT public.khoi_role()) = 'learner'
    AND refunded_by IS NULL
    AND refund_date IS NULL
    AND (
      (
        status = 'Requested'
        AND approved_by IS NULL AND approval_date IS NULL AND fulfilled_date IS NULL
        AND coalesce(kind, 'reward') = 'reward'
        AND EXISTS (
          SELECT 1 FROM public.khoi_rewards r
          WHERE r.workspace = khoi_purchases.workspace AND r.id = khoi_purchases.reward_id
            AND r.availability = 'Available' AND r.name = khoi_purchases.quoted_name
            AND r.cost = khoi_purchases.quoted_points
        )
      )
      OR (
        kind = 'free'
        AND status = 'Fulfilled'
        AND reward_id IS NULL
        AND quoted_name = 'Free purchase'
        AND approved_by IS NOT NULL AND approval_date IS NOT NULL AND fulfilled_date IS NOT NULL
        AND quoted_points BETWEEN 1 AND 1000000
        AND quoted_cents BETWEEN 1 AND 10000000
        AND EXISTS (
          SELECT 1 FROM public.khoi_workspace w
          WHERE w.workspace = khoi_purchases.workspace
            AND w.conversion_points = khoi_purchases.conversion_points
            AND w.conversion_cents = khoi_purchases.conversion_cents
            AND khoi_purchases.quoted_cents = round(
              (khoi_purchases.quoted_points::numeric * w.conversion_cents) / w.conversion_points
            )::int
        )
      )
    )
  );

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
      conversion_points = coalesce((part->>'conversion_points')::int, conversion_points),
      conversion_cents = coalesce((part->>'conversion_cents')::int, conversion_cents),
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
