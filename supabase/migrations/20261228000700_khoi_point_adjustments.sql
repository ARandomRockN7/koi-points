-- Manual point adjustments made by a family reviewer, with a required reason.

CREATE TABLE public.khoi_adjustments (
  workspace TEXT NOT NULL,
  id TEXT NOT NULL,
  date TEXT NOT NULL,
  points INTEGER NOT NULL CHECK (points <> 0),
  reason TEXT NOT NULL,
  actor TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (workspace, id)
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
    WHEN 'goals' THEN ARRAY['id']
    WHEN 'projects' THEN ARRAY['id']
    WHEN 'project_events' THEN ARRAY['id']
    WHEN 'core_tasks' THEN ARRAY['id']
    WHEN 'core_marks' THEN ARRAY['date', 'core_id']
    WHEN 'adjustments' THEN ARRAY['id']
  END
$$;

ALTER TABLE public.khoi_adjustments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.khoi_adjustments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.khoi_adjustments TO authenticated;
CREATE POLICY members_read ON public.khoi_adjustments FOR SELECT TO authenticated
  USING ((SELECT public.khoi_role()) IN ('reviewer','learner','viewer'));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.khoi_adjustments TO khoi_writer;
CREATE POLICY writer_select ON public.khoi_adjustments FOR SELECT TO khoi_writer
  USING ((SELECT public.khoi_role()) IS NOT NULL);
CREATE POLICY reviewer_insert ON public.khoi_adjustments FOR INSERT TO khoi_writer
  WITH CHECK ((SELECT public.khoi_role()) = 'reviewer');
CREATE POLICY reviewer_update ON public.khoi_adjustments FOR UPDATE TO khoi_writer
  USING ((SELECT public.khoi_role()) = 'reviewer') WITH CHECK ((SELECT public.khoi_role()) = 'reviewer');
CREATE POLICY reviewer_delete ON public.khoi_adjustments FOR DELETE TO khoi_writer
  USING ((SELECT public.khoi_role()) = 'reviewer');
