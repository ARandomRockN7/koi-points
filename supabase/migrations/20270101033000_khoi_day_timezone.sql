-- Optional time zone stored on each civil day. Does not change check-in dates or points.

ALTER TABLE public.khoi_days
  ADD COLUMN IF NOT EXISTS time_zone TEXT;

ALTER TABLE public.khoi_days
  DROP CONSTRAINT IF EXISTS khoi_days_time_zone_len;
ALTER TABLE public.khoi_days
  ADD CONSTRAINT khoi_days_time_zone_len
  CHECK (time_zone IS NULL OR length(time_zone) BETWEEN 1 AND 80);
