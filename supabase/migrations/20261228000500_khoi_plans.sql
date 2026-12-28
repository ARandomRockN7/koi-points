-- Goals, projects, project notes, and core daily tasks.

CREATE TABLE public.khoi_goals (
  workspace TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('Open', 'Done')),
  created_by TEXT NOT NULL,
  PRIMARY KEY (workspace, id)
);

CREATE TABLE public.khoi_projects (
  workspace TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  goal TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('Open', 'Done')),
  created_by TEXT NOT NULL,
  PRIMARY KEY (workspace, id)
);

CREATE TABLE public.khoi_project_events (
  workspace TEXT NOT NULL,
  id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  date TEXT NOT NULL,
  body TEXT NOT NULL,
  author TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (workspace, id)
);
CREATE INDEX khoi_project_events_project ON public.khoi_project_events (workspace, project_id, created_at);

CREATE TABLE public.khoi_core_tasks (
  workspace TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  definition TEXT NOT NULL DEFAULT '',
  start_date TEXT NOT NULL,
  end_date TEXT,
  PRIMARY KEY (workspace, id)
);

CREATE TABLE public.khoi_core_marks (
  workspace TEXT NOT NULL,
  date TEXT NOT NULL,
  core_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Done')),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (workspace, date, core_id)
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
  END
$$;

DO $$
DECLARE
  t TEXT;
  shared TEXT[] := ARRAY['goals', 'projects', 'project_events', 'core_tasks', 'core_marks'];
BEGIN
  FOREACH t IN ARRAY shared LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', 'khoi_' || t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', 'khoi_' || t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', 'khoi_' || t);
    EXECUTE format($p$CREATE POLICY members_read ON public.%I FOR SELECT TO authenticated
      USING ((SELECT public.khoi_role()) IN ('reviewer','learner','viewer'))$p$, 'khoi_' || t);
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

CREATE POLICY learner_insert ON public.khoi_project_events FOR INSERT TO khoi_writer
  WITH CHECK ((SELECT public.khoi_role()) = 'learner');
CREATE POLICY learner_insert ON public.khoi_core_marks FOR INSERT TO khoi_writer
  WITH CHECK ((SELECT public.khoi_role()) = 'learner');
CREATE POLICY learner_update ON public.khoi_core_marks FOR UPDATE TO khoi_writer
  USING ((SELECT public.khoi_role()) = 'learner') WITH CHECK ((SELECT public.khoi_role()) = 'learner');
CREATE POLICY learner_delete ON public.khoi_core_marks FOR DELETE TO khoi_writer
  USING ((SELECT public.khoi_role()) = 'learner');

CREATE POLICY learner_insert_plan_ids ON public.khoi_id_counters FOR INSERT TO khoi_writer
  WITH CHECK ((SELECT public.khoi_role()) = 'learner' AND prefix = 'E');
CREATE POLICY learner_update_plan_ids ON public.khoi_id_counters FOR UPDATE TO khoi_writer
  USING ((SELECT public.khoi_role()) = 'learner' AND prefix = 'E')
  WITH CHECK ((SELECT public.khoi_role()) = 'learner' AND prefix = 'E');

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
    WHEN 'khoi_core_marks' THEN ARRAY['status', 'updated_at']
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

CREATE TRIGGER guard_learner BEFORE UPDATE ON public.khoi_core_marks
  FOR EACH ROW EXECUTE FUNCTION khoi_private.guard_learner();
