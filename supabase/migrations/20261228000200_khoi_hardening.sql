-- Tighter direct reads and learner writes.

-- Audit details and request IDs are served only by the API, which trims them per role.
REVOKE SELECT ON public.khoi_actions FROM authenticated;
GRANT SELECT (workspace, seq, action_id, kind, entity, entity_id, actor, effective_date, recorded_at,
              summary, delta, imported)
  ON public.khoi_actions TO authenticated;

-- Imported records may carry a stray approver. The column guard keeps it unchanged.
DROP POLICY learner_update ON public.khoi_bonus_tasks;
CREATE POLICY learner_update ON public.khoi_bonus_tasks FOR UPDATE TO khoi_writer
  USING ((SELECT public.khoi_role()) = 'learner' AND status IN ('Not started', 'In progress', 'Done'))
  WITH CHECK ((SELECT public.khoi_role()) = 'learner' AND status IN ('Not started', 'In progress', 'Done'));

DROP POLICY learner_update ON public.khoi_purchases;
CREATE POLICY learner_update ON public.khoi_purchases FOR UPDATE TO khoi_writer
  USING ((SELECT public.khoi_role()) = 'learner' AND status = 'Requested')
  WITH CHECK ((SELECT public.khoi_role()) = 'learner' AND status = 'Cancelled');

-- A learner's new request must match the catalog.
DROP POLICY learner_insert ON public.khoi_purchases;
CREATE POLICY learner_insert ON public.khoi_purchases FOR INSERT TO khoi_writer
  WITH CHECK ((SELECT public.khoi_role()) = 'learner' AND status = 'Requested'
    AND approved_by IS NULL AND approval_date IS NULL AND fulfilled_date IS NULL AND refund_date IS NULL
    AND refunded_by IS NULL
    AND EXISTS (
      SELECT 1 FROM public.khoi_rewards r
      WHERE r.workspace = khoi_purchases.workspace AND r.id = khoi_purchases.reward_id
        AND r.availability = 'Available' AND r.name = khoi_purchases.quoted_name
        AND r.cost = khoi_purchases.quoted_points));

CREATE OR REPLACE FUNCTION khoi_private.points_allowed(ws TEXT, habit TEXT, day TEXT, pts INTEGER) RETURNS BOOLEAN
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT coalesce((
    SELECT pts = r.points OR (r.origin = 'import' AND EXISTS (
      SELECT 1 FROM public.khoi_legacy_schedule l
      WHERE l.workspace = ws AND l.habit_id = habit AND l.date = day AND l.captured_points = pts))
    FROM public.khoi_habit_rates r
    WHERE r.workspace = ws AND r.habit_id = habit
    ORDER BY (r.effective_date <= day) DESC,
             CASE WHEN r.effective_date <= day THEN r.effective_date END DESC NULLS LAST,
             r.effective_date
    LIMIT 1), false)
$$;

CREATE OR REPLACE FUNCTION khoi_private.perfect_rate(ws TEXT, day TEXT) RETURNS INTEGER
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT coalesce(
    (SELECT p.points FROM public.khoi_perfect_rates p WHERE p.workspace = ws AND p.start_date <= day
      ORDER BY p.start_date DESC LIMIT 1),
    (SELECT p.points FROM public.khoi_perfect_rates p WHERE p.workspace = ws ORDER BY p.start_date LIMIT 1),
    10)
$$;
REVOKE ALL ON FUNCTION khoi_private.points_allowed(TEXT, TEXT, TEXT, INTEGER), khoi_private.perfect_rate(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION khoi_private.points_allowed(TEXT, TEXT, TEXT, INTEGER), khoi_private.perfect_rate(TEXT, TEXT) TO khoi_writer;

DROP POLICY learner_insert ON public.khoi_checkins;
CREATE POLICY learner_insert ON public.khoi_checkins FOR INSERT TO khoi_writer
  WITH CHECK ((SELECT public.khoi_role()) = 'learner'
    AND (captured_points IS NULL OR khoi_private.points_allowed(workspace, habit_id, date, captured_points)));

DROP POLICY learner_insert ON public.khoi_days;
CREATE POLICY learner_insert ON public.khoi_days FOR INSERT TO khoi_writer
  WITH CHECK ((SELECT public.khoi_role()) = 'learner' AND perfect_rate = khoi_private.perfect_rate(workspace, date));

CREATE OR REPLACE FUNCTION khoi_private.guard_learner_points() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF public.khoi_role() = 'learner' AND OLD.captured_points IS NULL AND NEW.captured_points IS NOT NULL
     AND NOT khoi_private.points_allowed(NEW.workspace, NEW.habit_id, NEW.date, NEW.captured_points) THEN
    RAISE EXCEPTION 'khoi: unexpected points' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_learner_points BEFORE UPDATE ON public.khoi_checkins
  FOR EACH ROW EXECUTE FUNCTION khoi_private.guard_learner_points();
