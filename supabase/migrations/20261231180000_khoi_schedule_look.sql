-- Habit repeat schedules and editable default icons or photos.

ALTER TABLE public.khoi_habits
  ADD COLUMN IF NOT EXISTS repeat_mode TEXT NOT NULL DEFAULT 'daily';
ALTER TABLE public.khoi_habits
  ADD COLUMN IF NOT EXISTS weekdays TEXT NOT NULL DEFAULT '[]';
ALTER TABLE public.khoi_habits
  ADD COLUMN IF NOT EXISTS icon TEXT;
ALTER TABLE public.khoi_habits
  ADD COLUMN IF NOT EXISTS photo TEXT;

ALTER TABLE public.khoi_habits
  DROP CONSTRAINT IF EXISTS khoi_habits_repeat_mode_check;
ALTER TABLE public.khoi_habits
  ADD CONSTRAINT khoi_habits_repeat_mode_check
  CHECK (repeat_mode IN ('daily', 'weekdays', 'occasional'));

ALTER TABLE public.khoi_habits
  DROP CONSTRAINT IF EXISTS khoi_habits_weekdays_len;
ALTER TABLE public.khoi_habits
  ADD CONSTRAINT khoi_habits_weekdays_len
  CHECK (length(weekdays) <= 40);

ALTER TABLE public.khoi_habits
  DROP CONSTRAINT IF EXISTS khoi_habits_icon_len;
ALTER TABLE public.khoi_habits
  ADD CONSTRAINT khoi_habits_icon_len
  CHECK (icon IS NULL OR length(icon) BETWEEN 1 AND 40);

ALTER TABLE public.khoi_habits
  DROP CONSTRAINT IF EXISTS khoi_habits_photo_len;
ALTER TABLE public.khoi_habits
  ADD CONSTRAINT khoi_habits_photo_len
  CHECK (photo IS NULL OR length(photo) <= 300000);

ALTER TABLE public.khoi_rewards
  ADD COLUMN IF NOT EXISTS icon TEXT;
ALTER TABLE public.khoi_rewards
  ADD COLUMN IF NOT EXISTS photo TEXT;
ALTER TABLE public.khoi_rewards
  DROP CONSTRAINT IF EXISTS khoi_rewards_icon_len;
ALTER TABLE public.khoi_rewards
  ADD CONSTRAINT khoi_rewards_icon_len
  CHECK (icon IS NULL OR length(icon) BETWEEN 1 AND 40);
ALTER TABLE public.khoi_rewards
  DROP CONSTRAINT IF EXISTS khoi_rewards_photo_len;
ALTER TABLE public.khoi_rewards
  ADD CONSTRAINT khoi_rewards_photo_len
  CHECK (photo IS NULL OR length(photo) <= 300000);

ALTER TABLE public.khoi_bonus_tasks
  ADD COLUMN IF NOT EXISTS icon TEXT;
ALTER TABLE public.khoi_bonus_tasks
  ADD COLUMN IF NOT EXISTS photo TEXT;
ALTER TABLE public.khoi_bonus_tasks
  DROP CONSTRAINT IF EXISTS khoi_bonus_tasks_icon_len;
ALTER TABLE public.khoi_bonus_tasks
  ADD CONSTRAINT khoi_bonus_tasks_icon_len
  CHECK (icon IS NULL OR length(icon) BETWEEN 1 AND 40);
ALTER TABLE public.khoi_bonus_tasks
  DROP CONSTRAINT IF EXISTS khoi_bonus_tasks_photo_len;
ALTER TABLE public.khoi_bonus_tasks
  ADD CONSTRAINT khoi_bonus_tasks_photo_len
  CHECK (photo IS NULL OR length(photo) <= 300000);

ALTER TABLE public.khoi_projects
  ADD COLUMN IF NOT EXISTS icon TEXT;
ALTER TABLE public.khoi_projects
  ADD COLUMN IF NOT EXISTS photo TEXT;
ALTER TABLE public.khoi_projects
  DROP CONSTRAINT IF EXISTS khoi_projects_icon_len;
ALTER TABLE public.khoi_projects
  ADD CONSTRAINT khoi_projects_icon_len
  CHECK (icon IS NULL OR length(icon) BETWEEN 1 AND 40);
ALTER TABLE public.khoi_projects
  DROP CONSTRAINT IF EXISTS khoi_projects_photo_len;
ALTER TABLE public.khoi_projects
  ADD CONSTRAINT khoi_projects_photo_len
  CHECK (photo IS NULL OR length(photo) <= 300000);
