-- Review overrides, unverified learner checks, and one-time credit gifts.
-- Existing habits, tasks, and marks keep their current credited state.

ALTER TABLE public.khoi_habits
  ADD COLUMN IF NOT EXISTS needs_review INTEGER NOT NULL DEFAULT 1;

ALTER TABLE public.khoi_bonus_tasks
  ADD COLUMN IF NOT EXISTS needs_review INTEGER NOT NULL DEFAULT 1;

ALTER TABLE public.khoi_checkins
  ADD COLUMN IF NOT EXISTS verified INTEGER NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS public.khoi_credit_gifts (
  workspace TEXT NOT NULL,
  id TEXT NOT NULL,
  learner_id TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL,
  points INTEGER NOT NULL CHECK (points BETWEEN 1 AND 1000000),
  reason TEXT NOT NULL,
  given_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (workspace, id)
);

ALTER TABLE public.khoi_credit_gifts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.khoi_credit_gifts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.khoi_credit_gifts TO authenticated;
DROP POLICY IF EXISTS members_read ON public.khoi_credit_gifts;
CREATE POLICY members_read ON public.khoi_credit_gifts FOR SELECT TO authenticated
  USING ((SELECT public.khoi_role()) IN ('reviewer', 'learner', 'viewer'));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.khoi_credit_gifts TO khoi_writer;
DROP POLICY IF EXISTS writer_select ON public.khoi_credit_gifts;
DROP POLICY IF EXISTS reviewer_insert ON public.khoi_credit_gifts;
DROP POLICY IF EXISTS reviewer_update ON public.khoi_credit_gifts;
DROP POLICY IF EXISTS reviewer_delete ON public.khoi_credit_gifts;
CREATE POLICY writer_select ON public.khoi_credit_gifts FOR SELECT TO khoi_writer
  USING ((SELECT public.khoi_role()) IS NOT NULL);
CREATE POLICY reviewer_insert ON public.khoi_credit_gifts FOR INSERT TO khoi_writer
  WITH CHECK ((SELECT public.khoi_role()) = 'reviewer');
CREATE POLICY reviewer_update ON public.khoi_credit_gifts FOR UPDATE TO khoi_writer
  USING ((SELECT public.khoi_role()) = 'reviewer') WITH CHECK ((SELECT public.khoi_role()) = 'reviewer');
CREATE POLICY reviewer_delete ON public.khoi_credit_gifts FOR DELETE TO khoi_writer
  USING ((SELECT public.khoi_role()) = 'reviewer');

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
    WHEN 'credit_gifts' THEN ARRAY['id']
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
    WHEN 'khoi_checkins' THEN ARRAY['status', 'captured_points', 'notes', 'updated_at', 'entry_id', 'proof_photo', 'verified']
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
