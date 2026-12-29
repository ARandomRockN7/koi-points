-- Project points, daily photo or video checks, and private proof storage.

ALTER TABLE public.khoi_projects DROP CONSTRAINT IF EXISTS khoi_projects_status_check;
ALTER TABLE public.khoi_projects ADD COLUMN IF NOT EXISTS points INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.khoi_projects ADD COLUMN IF NOT EXISTS approved_by TEXT;
ALTER TABLE public.khoi_projects ADD COLUMN IF NOT EXISTS approved_date TEXT;
ALTER TABLE public.khoi_projects
  ADD CONSTRAINT khoi_projects_status_check CHECK (status IN ('Open', 'Waiting', 'Done'));

ALTER TABLE public.khoi_project_events ADD COLUMN IF NOT EXISTS proof_id TEXT;
ALTER TABLE public.khoi_project_events ADD COLUMN IF NOT EXISTS proof_kind TEXT;

CREATE POLICY learner_insert_projects ON public.khoi_projects FOR INSERT TO khoi_writer
  WITH CHECK (
    (SELECT public.khoi_role()) = 'learner'
    AND status = 'Open'
    AND approved_by IS NULL
    AND approved_date IS NULL
  );
CREATE POLICY learner_update_projects ON public.khoi_projects FOR UPDATE TO khoi_writer
  USING ((SELECT public.khoi_role()) = 'learner' AND status IN ('Open', 'Waiting'))
  WITH CHECK (
    (SELECT public.khoi_role()) = 'learner'
    AND status IN ('Open', 'Waiting')
    AND approved_by IS NULL
    AND approved_date IS NULL
  );

CREATE POLICY learner_insert_project_ids ON public.khoi_id_counters FOR INSERT TO khoi_writer
  WITH CHECK ((SELECT public.khoi_role()) = 'learner' AND prefix = 'P');
CREATE POLICY learner_update_project_ids ON public.khoi_id_counters FOR UPDATE TO khoi_writer
  USING ((SELECT public.khoi_role()) = 'learner' AND prefix = 'P')
  WITH CHECK ((SELECT public.khoi_role()) = 'learner' AND prefix = 'P');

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
    WHEN 'khoi_projects' THEN ARRAY['name', 'goal', 'status', 'points']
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

CREATE TRIGGER guard_learner BEFORE UPDATE ON public.khoi_projects
  FOR EACH ROW EXECUTE FUNCTION khoi_private.guard_learner();

CREATE TABLE IF NOT EXISTS public.khoi_proof_files (
  workspace TEXT NOT NULL CHECK (workspace IN ('personal', 'practice')),
  id TEXT NOT NULL,
  content_type TEXT NOT NULL,
  bytes BYTEA NOT NULL,
  PRIMARY KEY (workspace, id)
);
ALTER TABLE public.khoi_proof_files ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.khoi_proof_files FROM PUBLIC, anon, authenticated;
