-- Optional profile photo for each family account. Null keeps the letter avatar.
ALTER TABLE public.khoi_members
  ADD COLUMN IF NOT EXISTS avatar TEXT;

ALTER TABLE public.khoi_members
  DROP CONSTRAINT IF EXISTS khoi_members_avatar_len;

ALTER TABLE public.khoi_members
  ADD CONSTRAINT khoi_members_avatar_len
  CHECK (avatar IS NULL OR (length(avatar) BETWEEN 32 AND 300000));

CREATE OR REPLACE FUNCTION public.khoi_admin(p_op TEXT, p_args JSONB DEFAULT '{}'::jsonb)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  inv public.khoi_invites;
  join_role TEXT;
BEGIN
  CASE p_op
  WHEN 'member.count' THEN
    RETURN to_jsonb((SELECT count(*) FROM public.khoi_members));
  WHEN 'member.list' THEN
    RETURN (SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY created_at), '[]') FROM public.khoi_members m);
  WHEN 'member.get' THEN
    RETURN (SELECT to_jsonb(m) FROM public.khoi_members m WHERE m.user_id = (p_args->>'user_id')::uuid);
  WHEN 'member.bootstrap' THEN
    LOCK TABLE public.khoi_members IN SHARE ROW EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM public.khoi_members) THEN RETURN 'false'; END IF;
    INSERT INTO public.khoi_members (user_id, email, display_name, role)
      VALUES ((p_args->>'user_id')::uuid, p_args->>'email', p_args->>'display_name', 'reviewer');
    RETURN 'true';
  WHEN 'member.join' THEN
    LOCK TABLE public.khoi_members IN SHARE ROW EXCLUSIVE MODE;
    IF p_args->>'entry' = 'khoi' THEN
      IF EXISTS (SELECT 1 FROM public.khoi_members WHERE role = 'learner' AND NOT disabled) THEN
        RETURN '"khoi_taken"';
      END IF;
      join_role := 'learner';
    ELSIF p_args->>'entry' = 'observer' THEN
      IF EXISTS (SELECT 1 FROM public.khoi_members WHERE role = 'reviewer' AND NOT disabled) THEN
        join_role := 'viewer';
      ELSE
        join_role := 'reviewer';
      END IF;
    ELSE
      RETURN 'false';
    END IF;
    INSERT INTO public.khoi_members (user_id, email, display_name, role)
      VALUES ((p_args->>'user_id')::uuid, p_args->>'email', p_args->>'display_name', join_role);
    RETURN to_jsonb(join_role);
  WHEN 'member.avatar' THEN
    UPDATE public.khoi_members SET
      avatar = nullif(p_args->>'avatar', '')
    WHERE user_id = (p_args->>'user_id')::uuid;
    RETURN 'true';
  WHEN 'member.update' THEN
    LOCK TABLE public.khoi_members IN SHARE ROW EXCLUSIVE MODE;
    UPDATE public.khoi_members SET
      role = coalesce(p_args->>'role', role),
      disabled = coalesce((p_args->>'disabled')::boolean, disabled),
      display_name = coalesce(p_args->>'display_name', display_name)
    WHERE user_id = (p_args->>'user_id')::uuid;
    IF NOT EXISTS (SELECT 1 FROM public.khoi_members WHERE role = 'reviewer' AND NOT disabled) THEN
      RAISE EXCEPTION 'khoi: at least one reviewer is required' USING ERRCODE = '23514';
    END IF;
    RETURN 'true';
  WHEN 'invite.create' THEN
    UPDATE public.khoi_invites SET revoked_at = now()
      WHERE email = p_args->>'email' AND accepted_at IS NULL AND revoked_at IS NULL;
    INSERT INTO public.khoi_invites (id, email, display_name, role, token_hash, invited_by, expires_at)
      VALUES ((p_args->>'id')::uuid, p_args->>'email', p_args->>'display_name', p_args->>'role',
              p_args->>'token_hash', (p_args->>'invited_by')::uuid, now() + interval '7 days');
    RETURN 'true';
  WHEN 'invite.list' THEN
    RETURN (SELECT coalesce(jsonb_agg(to_jsonb(i) - 'token_hash' ORDER BY created_at DESC), '[]')
            FROM public.khoi_invites i WHERE accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now());
  WHEN 'invite.get' THEN
    RETURN (SELECT to_jsonb(i) - 'token_hash' FROM public.khoi_invites i
            WHERE token_hash = p_args->>'token_hash' AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now());
  WHEN 'invite.revoke' THEN
    UPDATE public.khoi_invites SET revoked_at = now() WHERE id = (p_args->>'id')::uuid AND accepted_at IS NULL;
    RETURN 'true';
  WHEN 'invite.accept' THEN
    SELECT * INTO inv FROM public.khoi_invites
      WHERE token_hash = p_args->>'token_hash' AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()
      FOR UPDATE;
    IF NOT FOUND THEN RETURN 'false'; END IF;
    INSERT INTO public.khoi_members (user_id, email, display_name, role)
      VALUES ((p_args->>'user_id')::uuid, inv.email, inv.display_name, inv.role);
    UPDATE public.khoi_invites SET accepted_at = now() WHERE id = inv.id;
    RETURN 'true';
  WHEN 'seed.put' THEN
    INSERT INTO khoi_private.seeds (name, content) VALUES (p_args->>'name', p_args->>'content')
      ON CONFLICT (name) DO UPDATE SET content = EXCLUDED.content, updated_at = now();
    RETURN 'true';
  WHEN 'seed.list' THEN
    RETURN (SELECT coalesce(jsonb_agg(name), '[]') FROM khoi_private.seeds);
  WHEN 'attempt.check' THEN
    RETURN to_jsonb(coalesce((SELECT failures FROM khoi_private.attempts
      WHERE key = p_args->>'key' AND window_start > now() - interval '15 minutes'), 0));
  WHEN 'attempt.fail' THEN
    INSERT INTO khoi_private.attempts AS a (key, failures, window_start) VALUES (p_args->>'key', 1, now())
      ON CONFLICT (key) DO UPDATE SET
        failures = CASE WHEN a.window_start > now() - interval '15 minutes' THEN a.failures + 1 ELSE 1 END,
        window_start = CASE WHEN a.window_start > now() - interval '15 minutes' THEN a.window_start ELSE now() END;
    RETURN 'true';
  WHEN 'attempt.clear' THEN
    DELETE FROM khoi_private.attempts WHERE key = p_args->>'key';
    RETURN 'true';
  ELSE
    RAISE EXCEPTION 'khoi: unknown operation';
  END CASE;
END
$$;
REVOKE ALL ON FUNCTION public.khoi_admin(TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.khoi_admin(TEXT, JSONB) TO service_role;
