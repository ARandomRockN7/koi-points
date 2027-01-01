-- Habit proof requirements, and Done marks that wait for proof before earning points.

ALTER TABLE public.khoi_habits
  ADD COLUMN IF NOT EXISTS proof TEXT NOT NULL DEFAULT 'none';
ALTER TABLE public.khoi_habits
  DROP CONSTRAINT IF EXISTS khoi_habits_proof_check;
ALTER TABLE public.khoi_habits
  ADD CONSTRAINT khoi_habits_proof_check
  CHECK (proof IN ('none', 'photo', 'note', 'both'));

ALTER TABLE public.khoi_checkins
  ADD COLUMN IF NOT EXISTS proof_photo TEXT;
ALTER TABLE public.khoi_checkins
  DROP CONSTRAINT IF EXISTS khoi_checkins_proof_photo_len;
ALTER TABLE public.khoi_checkins
  ADD CONSTRAINT khoi_checkins_proof_photo_len
  CHECK (proof_photo IS NULL OR length(proof_photo) <= 300000);

ALTER TABLE public.khoi_checkins
  DROP CONSTRAINT IF EXISTS khoi_checkins_check;
ALTER TABLE public.khoi_checkins
  DROP CONSTRAINT IF EXISTS khoi_checkins_status_captured_check;

DO $$
DECLARE
  cname TEXT;
BEGIN
  FOR cname IN
    SELECT c.conname
    FROM pg_constraint c
    WHERE c.conrelid = 'public.khoi_checkins'::regclass
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%captured_points IS NOT NULL%'
  LOOP
    EXECUTE format('ALTER TABLE public.khoi_checkins DROP CONSTRAINT IF EXISTS %I', cname);
  END LOOP;
END $$;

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
    WHEN 'khoi_checkins' THEN ARRAY['status', 'captured_points', 'notes', 'updated_at', 'entry_id', 'proof_photo']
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
