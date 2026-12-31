-- Reviewer decline notes and optional photos on a reward request.

ALTER TABLE public.khoi_purchases
  ADD COLUMN IF NOT EXISTS decline_reason TEXT;
ALTER TABLE public.khoi_purchases
  ADD COLUMN IF NOT EXISTS decline_media TEXT;

ALTER TABLE public.khoi_purchases
  DROP CONSTRAINT IF EXISTS khoi_purchases_decline_reason_len;
ALTER TABLE public.khoi_purchases
  ADD CONSTRAINT khoi_purchases_decline_reason_len
  CHECK (decline_reason IS NULL OR (length(decline_reason) BETWEEN 1 AND 300));

ALTER TABLE public.khoi_purchases
  DROP CONSTRAINT IF EXISTS khoi_purchases_decline_media_len;
ALTER TABLE public.khoi_purchases
  ADD CONSTRAINT khoi_purchases_decline_media_len
  CHECK (decline_media IS NULL OR length(decline_media) <= 900000);
