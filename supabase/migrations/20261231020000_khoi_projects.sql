-- Projects a reviewer can schedule and a learner can view.

CREATE TABLE IF NOT EXISTS public.khoi_projects (
  workspace TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  notes TEXT,
  status TEXT NOT NULL CHECK (status IN ('Planned', 'Doing', 'Done')),
  due_date TEXT,
  person TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (workspace, id)
);

ALTER TABLE public.khoi_projects ENABLE ROW LEVEL SECURITY;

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
    WHEN 'projects' THEN ARRAY['id']
  END
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.khoi_projects TO khoi_writer;

CREATE POLICY writer_select ON public.khoi_projects FOR SELECT TO khoi_writer
  USING ((SELECT public.khoi_role()) IS NOT NULL);
CREATE POLICY reviewer_insert ON public.khoi_projects FOR INSERT TO khoi_writer
  WITH CHECK ((SELECT public.khoi_role()) = 'reviewer');
CREATE POLICY reviewer_update ON public.khoi_projects FOR UPDATE TO khoi_writer
  USING ((SELECT public.khoi_role()) = 'reviewer') WITH CHECK ((SELECT public.khoi_role()) = 'reviewer');
CREATE POLICY reviewer_delete ON public.khoi_projects FOR DELETE TO khoi_writer
  USING ((SELECT public.khoi_role()) = 'reviewer');
