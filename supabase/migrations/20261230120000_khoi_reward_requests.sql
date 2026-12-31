-- Reward requests from a learner, and a person name on bonus tasks.

ALTER TABLE public.khoi_bonus_tasks
  ADD COLUMN IF NOT EXISTS person TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.khoi_reward_proposals (
  workspace TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  notes TEXT,
  requested_by TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Open', 'Added', 'Declined')),
  reward_id TEXT,
  PRIMARY KEY (workspace, id)
);

ALTER TABLE public.khoi_reward_proposals ENABLE ROW LEVEL SECURITY;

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
    WHEN 'reward_proposals' THEN ARRAY['id']
  END
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.khoi_reward_proposals TO khoi_writer;

CREATE POLICY writer_select ON public.khoi_reward_proposals FOR SELECT TO khoi_writer
  USING ((SELECT public.khoi_role()) IS NOT NULL);
CREATE POLICY reviewer_insert ON public.khoi_reward_proposals FOR INSERT TO khoi_writer
  WITH CHECK ((SELECT public.khoi_role()) = 'reviewer');
CREATE POLICY reviewer_update ON public.khoi_reward_proposals FOR UPDATE TO khoi_writer
  USING ((SELECT public.khoi_role()) = 'reviewer') WITH CHECK ((SELECT public.khoi_role()) = 'reviewer');
CREATE POLICY reviewer_delete ON public.khoi_reward_proposals FOR DELETE TO khoi_writer
  USING ((SELECT public.khoi_role()) = 'reviewer');
CREATE POLICY learner_insert ON public.khoi_reward_proposals FOR INSERT TO khoi_writer
  WITH CHECK ((SELECT public.khoi_role()) = 'learner' AND status = 'Open' AND reward_id IS NULL);

DROP POLICY IF EXISTS learner_insert ON public.khoi_id_counters;
DROP POLICY IF EXISTS learner_update ON public.khoi_id_counters;
CREATE POLICY learner_insert ON public.khoi_id_counters FOR INSERT TO khoi_writer
  WITH CHECK ((SELECT public.khoi_role()) = 'learner' AND prefix IN ('L', 'X', 'P'));
CREATE POLICY learner_update ON public.khoi_id_counters FOR UPDATE TO khoi_writer
  USING ((SELECT public.khoi_role()) = 'learner' AND prefix IN ('L', 'X', 'P'))
  WITH CHECK ((SELECT public.khoi_role()) = 'learner' AND prefix IN ('L', 'X', 'P'));
