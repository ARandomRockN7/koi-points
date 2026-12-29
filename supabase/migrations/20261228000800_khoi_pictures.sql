-- Chosen pictures for habits, rewards, tasks, goals, projects, and core tasks.

ALTER TABLE public.khoi_habits ADD COLUMN IF NOT EXISTS picture TEXT;
ALTER TABLE public.khoi_rewards ADD COLUMN IF NOT EXISTS picture TEXT;
ALTER TABLE public.khoi_bonus_tasks ADD COLUMN IF NOT EXISTS picture TEXT;
ALTER TABLE public.khoi_goals ADD COLUMN IF NOT EXISTS picture TEXT;
ALTER TABLE public.khoi_projects ADD COLUMN IF NOT EXISTS picture TEXT;
ALTER TABLE public.khoi_core_tasks ADD COLUMN IF NOT EXISTS picture TEXT;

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
    WHEN 'khoi_projects' THEN ARRAY['name', 'goal', 'status', 'points', 'picture']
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
