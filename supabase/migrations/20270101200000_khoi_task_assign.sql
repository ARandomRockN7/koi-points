-- One-time tasks can be assigned to learners. Existing tasks stay open to every learner.

ALTER TABLE public.khoi_bonus_tasks
  ADD COLUMN IF NOT EXISTS assigned_to TEXT NOT NULL DEFAULT '[]';
