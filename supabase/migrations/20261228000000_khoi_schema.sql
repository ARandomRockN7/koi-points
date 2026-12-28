-- Khoi points: family membership, workspace data and row-level security.
-- Requires Supabase Auth (auth.users, auth.uid()) and the anon, authenticated and service_role roles.

CREATE SCHEMA IF NOT EXISTS khoi_private;
REVOKE ALL ON SCHEMA khoi_private FROM PUBLIC, anon, authenticated;

CREATE TABLE public.khoi_members (
  user_id UUID PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 60),
  role TEXT NOT NULL CHECK (role IN ('reviewer', 'learner', 'viewer')),
  disabled BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.khoi_invites (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('reviewer', 'learner', 'viewer')),
  token_hash TEXT NOT NULL UNIQUE,
  invited_by UUID REFERENCES public.khoi_members (user_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ
);
CREATE INDEX khoi_invites_invited_by ON public.khoi_invites (invited_by);

CREATE OR REPLACE FUNCTION public.khoi_role() RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT m.role FROM public.khoi_members m WHERE m.user_id = (SELECT auth.uid()) AND NOT m.disabled
$$;
REVOKE ALL ON FUNCTION public.khoi_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.khoi_role() TO authenticated;

CREATE TABLE public.khoi_workspace (
  workspace TEXT PRIMARY KEY CHECK (workspace IN ('personal', 'practice')),
  time_zone TEXT NOT NULL DEFAULT 'America/Los_Angeles',
  selected_reward_id TEXT,
  learner_name TEXT NOT NULL DEFAULT 'Khoi',
  initialized INTEGER NOT NULL DEFAULT 0,
  opening_date TEXT,
  revision INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE public.khoi_id_counters (
  workspace TEXT NOT NULL,
  prefix TEXT NOT NULL,
  next_value INTEGER NOT NULL,
  PRIMARY KEY (workspace, prefix)
);

CREATE TABLE public.khoi_habits (
  workspace TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL CHECK (type IN ('Habit', 'Daily Task')),
  definition TEXT NOT NULL DEFAULT '',
  start_date TEXT,
  end_date TEXT,
  notes TEXT,
  draft INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (workspace, id),
  CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
);

CREATE TABLE public.khoi_habit_rates (
  workspace TEXT NOT NULL,
  habit_id TEXT NOT NULL,
  effective_date TEXT NOT NULL,
  points INTEGER NOT NULL CHECK (points BETWEEN 1 AND 100000),
  origin TEXT NOT NULL CHECK (origin IN ('import', 'app')),
  PRIMARY KEY (workspace, habit_id, effective_date)
);

CREATE TABLE public.khoi_legacy_schedule (
  workspace TEXT NOT NULL,
  entry_id TEXT NOT NULL,
  date TEXT,
  habit_id TEXT,
  captured_points INTEGER,
  notes TEXT,
  PRIMARY KEY (workspace, entry_id)
);
CREATE INDEX khoi_legacy_schedule_day ON public.khoi_legacy_schedule (workspace, date, habit_id);

CREATE TABLE public.khoi_checkins (
  workspace TEXT NOT NULL,
  date TEXT NOT NULL,
  habit_id TEXT NOT NULL,
  day_id TEXT NOT NULL,
  entry_id TEXT,
  status TEXT CHECK (status IN ('Done', 'Missed')),
  captured_points INTEGER CHECK (captured_points IS NULL OR captured_points BETWEEN 1 AND 100000),
  notes TEXT,
  source_cell TEXT,
  updated_at TEXT,
  PRIMARY KEY (workspace, date, habit_id),
  CHECK (status IS DISTINCT FROM 'Done' OR captured_points IS NOT NULL)
);
CREATE INDEX khoi_checkins_habit ON public.khoi_checkins (workspace, habit_id, date);

CREATE TABLE public.khoi_perfect_rates (
  workspace TEXT NOT NULL,
  start_date TEXT NOT NULL,
  points INTEGER NOT NULL CHECK (points BETWEEN 0 AND 100000),
  PRIMARY KEY (workspace, start_date)
);

CREATE TABLE public.khoi_days (
  workspace TEXT NOT NULL,
  day_id TEXT NOT NULL,
  date TEXT NOT NULL,
  perfect_rate INTEGER NOT NULL CHECK (perfect_rate BETWEEN 0 AND 100000),
  PRIMARY KEY (workspace, day_id),
  UNIQUE (workspace, date)
);

CREATE TABLE public.khoi_rewards (
  workspace TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  cost INTEGER NOT NULL CHECK (cost BETWEEN 1 AND 1000000),
  availability TEXT NOT NULL CHECK (availability IN ('Available', 'Paused', 'Retired')),
  notes TEXT,
  PRIMARY KEY (workspace, id)
);

CREATE TABLE public.khoi_bonus_tasks (
  workspace TEXT NOT NULL,
  id TEXT NOT NULL,
  date TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  definition TEXT NOT NULL DEFAULT '',
  points INTEGER NOT NULL CHECK (points BETWEEN 1 AND 100000),
  status TEXT NOT NULL CHECK (status IN ('Not started', 'In progress', 'Done', 'Approved', 'Cancelled')),
  approved_by TEXT,
  notes TEXT,
  PRIMARY KEY (workspace, id)
);

CREATE TABLE public.khoi_purchases (
  workspace TEXT NOT NULL,
  key TEXT NOT NULL,
  id TEXT,
  request_date TEXT,
  reward_id TEXT,
  quoted_name TEXT,
  quoted_points INTEGER,
  status TEXT,
  approved_by TEXT,
  approval_date TEXT,
  fulfilled_date TEXT,
  refund_date TEXT,
  requested_by TEXT,
  reason TEXT,
  notes TEXT,
  refunded_by TEXT,
  cancelled_date TEXT,
  PRIMARY KEY (workspace, key)
);
CREATE INDEX khoi_purchases_id ON public.khoi_purchases (workspace, id);

CREATE TABLE public.khoi_actions (
  workspace TEXT NOT NULL,
  seq INTEGER NOT NULL,
  action_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  actor TEXT,
  effective_date TEXT,
  recorded_at TEXT,
  request_id TEXT,
  summary TEXT NOT NULL,
  delta INTEGER,
  detail TEXT,
  imported INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (workspace, seq),
  UNIQUE (workspace, action_id)
);
CREATE INDEX khoi_actions_entity ON public.khoi_actions (workspace, entity, entity_id);

CREATE TABLE public.khoi_requests (
  workspace TEXT NOT NULL,
  request_id TEXT NOT NULL,
  command TEXT NOT NULL,
  result TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (workspace, request_id)
);

CREATE TABLE public.khoi_quarantine (
  workspace TEXT NOT NULL,
  id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  ref TEXT NOT NULL,
  reason TEXT NOT NULL,
  record TEXT NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (workspace, id)
);

CREATE TABLE public.khoi_imports (
  workspace TEXT NOT NULL,
  id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  source_name TEXT NOT NULL,
  input_hash TEXT NOT NULL,
  applied_at TEXT NOT NULL,
  actor TEXT,
  summary TEXT NOT NULL,
  rollback_snapshot TEXT,
  rolled_back_at TEXT,
  PRIMARY KEY (workspace, id)
);

CREATE TABLE public.khoi_import_records (
  workspace TEXT NOT NULL,
  entity TEXT NOT NULL,
  business_key TEXT NOT NULL,
  source_hash TEXT NOT NULL,
  PRIMARY KEY (workspace, entity, business_key)
);
CREATE INDEX khoi_bonus_tasks_date ON public.khoi_bonus_tasks (workspace, date);
CREATE INDEX khoi_purchases_status ON public.khoi_purchases (workspace, status);
CREATE INDEX khoi_imports_hash ON public.khoi_imports (workspace, input_hash);

INSERT INTO public.khoi_workspace (workspace) VALUES ('personal'), ('practice');

CREATE TABLE khoi_private.server_keys (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  key_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE khoi_private.seeds (
  name TEXT PRIMARY KEY,
  content TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE khoi_private.staged (
  id TEXT PRIMARY KEY,
  workspace TEXT NOT NULL,
  user_id UUID NOT NULL,
  kind TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE khoi_private.attempts (
  key TEXT PRIMARY KEY,
  failures INTEGER NOT NULL,
  window_start TIMESTAMPTZ NOT NULL
);

-- Row-level security. Signed-in members may read what their role allows.
-- No client role may write directly; writes go through khoi_rpc, which applies the same role rules.
DO $$
DECLARE
  t TEXT;
  shared TEXT[] := ARRAY['workspace','habits','habit_rates','checkins','perfect_rates','days','rewards','bonus_tasks','purchases','actions'];
  admin TEXT[] := ARRAY['id_counters','legacy_schedule','requests','quarantine','imports','import_records'];
BEGIN
  FOREACH t IN ARRAY shared || admin LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', 'khoi_' || t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', 'khoi_' || t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', 'khoi_' || t);
    IF t = ANY(shared) THEN
      EXECUTE format($p$CREATE POLICY members_read ON public.%I FOR SELECT TO authenticated
        USING ((SELECT public.khoi_role()) IN ('reviewer','learner','viewer'))$p$, 'khoi_' || t);
    ELSE
      EXECUTE format($p$CREATE POLICY reviewers_read ON public.%I FOR SELECT TO authenticated
        USING ((SELECT public.khoi_role()) = 'reviewer')$p$, 'khoi_' || t);
    END IF;
  END LOOP;
END $$;

ALTER TABLE public.khoi_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.khoi_members FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.khoi_members TO authenticated;
CREATE POLICY members_self_or_reviewer ON public.khoi_members FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.khoi_role()) = 'reviewer');

ALTER TABLE public.khoi_invites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.khoi_invites FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, email, display_name, role, invited_by, created_at, expires_at, accepted_at, revoked_at)
  ON public.khoi_invites TO authenticated;
CREATE POLICY reviewers_read_invites ON public.khoi_invites FOR SELECT TO authenticated
  USING ((SELECT public.khoi_role()) = 'reviewer');

-- The audit log follows the same limits the API applies.
DROP POLICY members_read ON public.khoi_actions;
CREATE POLICY members_read ON public.khoi_actions FOR SELECT TO authenticated USING (
  (SELECT public.khoi_role()) = 'reviewer'
  OR ((SELECT public.khoi_role()) = 'learner' AND entity IN ('checkin', 'purchase', 'bonusTask', 'habit', 'reward'))
  OR ((SELECT public.khoi_role()) = 'viewer' AND entity IN ('checkin', 'purchase', 'bonusTask', 'habit', 'reward')
      AND (delta IS NOT NULL OR entity IN ('purchase', 'bonusTask')))
);
