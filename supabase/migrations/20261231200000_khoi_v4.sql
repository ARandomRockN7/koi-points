-- V4 schedules, named assignment, historical versions, task owners, and project links.
-- Apply only with a reviewed deploy. This file does not change family balances.

ALTER TABLE public.khoi_habits DROP CONSTRAINT IF EXISTS khoi_habits_repeat_mode_check;
ALTER TABLE public.khoi_habits
  ADD CONSTRAINT khoi_habits_repeat_mode_check
  CHECK (repeat_mode IN ('daily', 'weekdays', 'occasional', 'interval', 'dates'));

ALTER TABLE public.khoi_habits ADD COLUMN IF NOT EXISTS catalog_kind TEXT NOT NULL DEFAULT '';
ALTER TABLE public.khoi_habits ADD COLUMN IF NOT EXISTS assignment_mode TEXT NOT NULL DEFAULT 'shared';
ALTER TABLE public.khoi_habits ADD COLUMN IF NOT EXISTS every_weeks INTEGER NOT NULL DEFAULT 1;
ALTER TABLE public.khoi_habits ADD COLUMN IF NOT EXISTS interval_days INTEGER;
ALTER TABLE public.khoi_habits ADD COLUMN IF NOT EXISTS exact_dates TEXT NOT NULL DEFAULT '[]';
ALTER TABLE public.khoi_habits ADD COLUMN IF NOT EXISTS week_anchor INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.khoi_habits ADD COLUMN IF NOT EXISTS reminders TEXT NOT NULL DEFAULT '{"mode":"off"}';

ALTER TABLE public.khoi_habits DROP CONSTRAINT IF EXISTS khoi_habits_catalog_kind_check;
ALTER TABLE public.khoi_habits
  ADD CONSTRAINT khoi_habits_catalog_kind_check
  CHECK (catalog_kind IN ('', 'habit', 'chore', 'task'));
ALTER TABLE public.khoi_habits DROP CONSTRAINT IF EXISTS khoi_habits_assignment_mode_check;
ALTER TABLE public.khoi_habits
  ADD CONSTRAINT khoi_habits_assignment_mode_check
  CHECK (assignment_mode IN ('shared', 'named'));

UPDATE public.khoi_habits
SET assignment_mode = 'named'
WHERE assignment_mode = 'shared'
  AND EXISTS (
    SELECT 1 FROM public.khoi_habit_assignments a
    WHERE a.workspace = khoi_habits.workspace AND a.habit_id = khoi_habits.id
  );

CREATE TABLE IF NOT EXISTS public.khoi_habit_schedule_versions (
  workspace TEXT NOT NULL,
  habit_id TEXT NOT NULL,
  effective_date TEXT NOT NULL,
  plans TEXT NOT NULL,
  PRIMARY KEY (workspace, habit_id, effective_date)
);

CREATE TABLE IF NOT EXISTS public.khoi_habit_date_overrides (
  workspace TEXT NOT NULL,
  habit_id TEXT NOT NULL,
  date TEXT NOT NULL,
  learner_ids TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (workspace, habit_id, date)
);

ALTER TABLE public.khoi_bonus_tasks ADD COLUMN IF NOT EXISTS learner_id TEXT NOT NULL DEFAULT '';
ALTER TABLE public.khoi_bonus_tasks ADD COLUMN IF NOT EXISTS due_date TEXT;

ALTER TABLE public.khoi_projects ADD COLUMN IF NOT EXISTS owner_id TEXT NOT NULL DEFAULT '';
ALTER TABLE public.khoi_projects ADD COLUMN IF NOT EXISTS archived INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.khoi_project_links (
  workspace TEXT NOT NULL,
  project_id TEXT NOT NULL,
  child_kind TEXT NOT NULL CHECK (child_kind IN ('habit', 'task')),
  child_id TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (workspace, project_id, child_kind, child_id)
);

CREATE TABLE IF NOT EXISTS public.khoi_reminder_outbox (
  workspace TEXT NOT NULL,
  slot_key TEXT NOT NULL,
  learner_id TEXT NOT NULL,
  habit_id TEXT NOT NULL,
  date TEXT NOT NULL,
  local_time TEXT NOT NULL,
  status TEXT NOT NULL,
  claimed_until TEXT,
  sent_at TEXT,
  PRIMARY KEY (workspace, slot_key)
);

CREATE OR REPLACE FUNCTION khoi_private.table_pk(t TEXT) RETURNS TEXT[] LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE t
    WHEN 'id_counters' THEN ARRAY['prefix']
    WHEN 'habits' THEN ARRAY['id']
    WHEN 'habit_rates' THEN ARRAY['habit_id', 'effective_date']
    WHEN 'habit_assignments' THEN ARRAY['habit_id', 'learner_id']
    WHEN 'habit_schedule_versions' THEN ARRAY['habit_id', 'effective_date']
    WHEN 'habit_date_overrides' THEN ARRAY['habit_id', 'date']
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
    WHEN 'project_links' THEN ARRAY['project_id', 'child_kind', 'child_id']
    WHEN 'reminder_outbox' THEN ARRAY['slot_key']
  END
$$;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'khoi_habit_schedule_versions',
    'khoi_habit_date_overrides',
    'khoi_project_links',
    'khoi_reminder_outbox'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO khoi_writer', t);
    EXECUTE format('DROP POLICY IF EXISTS members_read ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY members_read ON public.%I FOR SELECT TO authenticated USING ((SELECT public.khoi_role()) IN (''reviewer'', ''learner'', ''viewer''))',
      t
    );
    EXECUTE format('DROP POLICY IF EXISTS writer_select ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS reviewer_insert ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS reviewer_update ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS reviewer_delete ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY writer_select ON public.%I FOR SELECT TO khoi_writer USING ((SELECT public.khoi_role()) IS NOT NULL)',
      t
    );
    EXECUTE format(
      'CREATE POLICY reviewer_insert ON public.%I FOR INSERT TO khoi_writer WITH CHECK ((SELECT public.khoi_role()) = ''reviewer'')',
      t
    );
    EXECUTE format(
      'CREATE POLICY reviewer_update ON public.%I FOR UPDATE TO khoi_writer USING ((SELECT public.khoi_role()) = ''reviewer'') WITH CHECK ((SELECT public.khoi_role()) = ''reviewer'')',
      t
    );
    EXECUTE format(
      'CREATE POLICY reviewer_delete ON public.%I FOR DELETE TO khoi_writer USING ((SELECT public.khoi_role()) = ''reviewer'')',
      t
    );
  END LOOP;
END $$;
