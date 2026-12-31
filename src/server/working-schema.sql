CREATE TABLE workspace (
  workspace TEXT PRIMARY KEY CHECK (workspace IN ('personal', 'practice')),
  time_zone TEXT NOT NULL DEFAULT 'America/Los_Angeles',
  selected_reward_id TEXT,
  learner_name TEXT NOT NULL DEFAULT 'Khoi',
  week_start INTEGER NOT NULL DEFAULT 0 CHECK (week_start IN (0, 1, 6)),
  initialized INTEGER NOT NULL DEFAULT 0,
  opening_date TEXT,
  revision INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE id_counters (
  workspace TEXT NOT NULL,
  prefix TEXT NOT NULL,
  next_value INTEGER NOT NULL,
  PRIMARY KEY (workspace, prefix)
);

CREATE TABLE habits (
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
  repeat_mode TEXT NOT NULL DEFAULT 'daily' CHECK (repeat_mode IN ('daily', 'weekdays', 'occasional', 'interval', 'dates')),
  weekdays TEXT NOT NULL DEFAULT '[]',
  icon TEXT,
  photo TEXT,
  catalog_kind TEXT NOT NULL DEFAULT '',
  assignment_mode TEXT NOT NULL DEFAULT 'shared',
  every_weeks INTEGER NOT NULL DEFAULT 1,
  interval_days INTEGER,
  exact_dates TEXT NOT NULL DEFAULT '[]',
  week_anchor INTEGER NOT NULL DEFAULT 0,
  reminders TEXT NOT NULL DEFAULT '{"mode":"off"}',
  PRIMARY KEY (workspace, id),
  CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
);

CREATE TABLE habit_rates (
  workspace TEXT NOT NULL,
  habit_id TEXT NOT NULL,
  effective_date TEXT NOT NULL,
  points INTEGER NOT NULL CHECK (points BETWEEN 1 AND 100000),
  origin TEXT NOT NULL CHECK (origin IN ('import', 'app')),
  PRIMARY KEY (workspace, habit_id, effective_date)
);

CREATE TABLE habit_assignments (
  workspace TEXT NOT NULL,
  habit_id TEXT NOT NULL,
  learner_id TEXT NOT NULL,
  PRIMARY KEY (workspace, habit_id, learner_id)
);

CREATE TABLE habit_schedule_versions (
  workspace TEXT NOT NULL,
  habit_id TEXT NOT NULL,
  effective_date TEXT NOT NULL,
  plans TEXT NOT NULL,
  PRIMARY KEY (workspace, habit_id, effective_date)
);

CREATE TABLE habit_date_overrides (
  workspace TEXT NOT NULL,
  habit_id TEXT NOT NULL,
  date TEXT NOT NULL,
  learner_ids TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (workspace, habit_id, date)
);

CREATE TABLE legacy_schedule (
  workspace TEXT NOT NULL,
  entry_id TEXT NOT NULL,
  date TEXT,
  habit_id TEXT,
  captured_points INTEGER,
  notes TEXT,
  PRIMARY KEY (workspace, entry_id)
);
CREATE INDEX legacy_schedule_day ON legacy_schedule (workspace, date, habit_id);

CREATE TABLE checkins (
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
  learner_id TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (workspace, date, habit_id, learner_id),
  CHECK (status IS NOT 'Done' OR captured_points IS NOT NULL)
);
CREATE INDEX checkins_habit ON checkins (workspace, habit_id, date);

CREATE TABLE perfect_rates (
  workspace TEXT NOT NULL,
  start_date TEXT NOT NULL,
  points INTEGER NOT NULL CHECK (points BETWEEN 0 AND 100000),
  PRIMARY KEY (workspace, start_date)
);

CREATE TABLE days (
  workspace TEXT NOT NULL,
  day_id TEXT NOT NULL,
  date TEXT NOT NULL,
  perfect_rate INTEGER NOT NULL CHECK (perfect_rate BETWEEN 0 AND 100000),
  PRIMARY KEY (workspace, day_id),
  UNIQUE (workspace, date)
);

CREATE TABLE rewards (
  workspace TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  cost INTEGER NOT NULL CHECK (cost BETWEEN 1 AND 1000000),
  availability TEXT NOT NULL CHECK (availability IN ('Available', 'Paused', 'Retired')),
  notes TEXT,
  icon TEXT,
  photo TEXT,
  PRIMARY KEY (workspace, id)
);

CREATE TABLE bonus_tasks (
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
  person TEXT NOT NULL DEFAULT '',
  icon TEXT,
  photo TEXT,
  learner_id TEXT NOT NULL DEFAULT '',
  due_date TEXT,
  PRIMARY KEY (workspace, id)
);

CREATE TABLE reward_proposals (
  workspace TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  notes TEXT,
  requested_by TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Open', 'Added', 'Declined')),
  reward_id TEXT,
  PRIMARY KEY (workspace, id)
);

CREATE TABLE projects (
  workspace TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  notes TEXT,
  status TEXT NOT NULL CHECK (status IN ('Planned', 'Doing', 'Done')),
  due_date TEXT,
  person TEXT NOT NULL DEFAULT '',
  icon TEXT,
  photo TEXT,
  owner_id TEXT NOT NULL DEFAULT '',
  archived INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (workspace, id)
);

CREATE TABLE project_links (
  workspace TEXT NOT NULL,
  project_id TEXT NOT NULL,
  child_kind TEXT NOT NULL CHECK (child_kind IN ('habit', 'task')),
  child_id TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (workspace, project_id, child_kind, child_id)
);

CREATE TABLE reminder_outbox (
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

CREATE TABLE purchases (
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
  decline_reason TEXT,
  decline_media TEXT,
  PRIMARY KEY (workspace, key)
);
CREATE INDEX purchases_id ON purchases (workspace, id);

CREATE TABLE actions (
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
CREATE INDEX actions_entity ON actions (workspace, entity, entity_id);

CREATE TABLE requests (
  workspace TEXT NOT NULL,
  request_id TEXT NOT NULL,
  command TEXT NOT NULL,
  result TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (workspace, request_id)
);

CREATE TABLE quarantine (
  workspace TEXT NOT NULL,
  id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  ref TEXT NOT NULL,
  reason TEXT NOT NULL,
  record TEXT NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (workspace, id)
);

CREATE TABLE imports (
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

CREATE TABLE import_records (
  workspace TEXT NOT NULL,
  entity TEXT NOT NULL,
  business_key TEXT NOT NULL,
  source_hash TEXT NOT NULL,
  PRIMARY KEY (workspace, entity, business_key)
);
CREATE INDEX bonus_tasks_date ON bonus_tasks (workspace, date);
CREATE INDEX purchases_status ON purchases (workspace, status);
CREATE INDEX imports_hash ON imports (workspace, input_hash);

CREATE TABLE integration_settings (
  workspace TEXT NOT NULL,
  provider TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0,
  habit_id TEXT,
  lists TEXT NOT NULL DEFAULT '[]',
  start_date TEXT NOT NULL,
  PRIMARY KEY (workspace, provider)
);

CREATE TABLE integration_links (
  workspace TEXT NOT NULL,
  provider TEXT NOT NULL,
  kind TEXT NOT NULL,
  external_id TEXT NOT NULL,
  target TEXT NOT NULL,
  list_id TEXT,
  title TEXT,
  due_date TEXT,
  completed_at TEXT,
  status TEXT NOT NULL,
  habit_id TEXT,
  bonus_task_id TEXT,
  day TEXT,
  handled INTEGER NOT NULL DEFAULT 0,
  flag TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (workspace, provider, kind, external_id)
);
