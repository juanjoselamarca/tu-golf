-- Makes Max (eb64a667) an admin of both tournaments of the «LB OPEN 2026» event (lb-open-2026-mxdp3lq0), owned by
-- Juanjo (98c5cb7a): «LB Ryder 2026» (51a6f4d6, open) and «LB PADRE E HIJO 2026» (bbeb2c9b, draft). Requested by Max on
-- 8-dic-2026: Juanjo invited him and the event did not show up in his tournaments. The draft-collaborator backfill
-- (20261207210000) only made him admin of the loose draft «LB RYDER» (33e1a041), which is not part of the event.
--
-- Measured in prod on 8-dic (read only): neither tournament has members; tournament_member_cap() = 3.
-- Direct INSERT because add_tournament_member() checks auth.uid(), which a migration does not have; the guards below
-- repeat what that RPC checks (same owner, both in the same event, the role, the cap) and take its locks.
--
-- If anything differs from the measurement it inserts nothing and leaves a NOTICE: a RAISE EXCEPTION would block the
-- migraciones-prod workflow. Idempotent; on an empty database (CI) it does nothing.
-- Rollback: rollback/20261208_lb_open_2026_admin_max_rollback.sql.

DO $$
DECLARE
  v_user        constant uuid   := 'eb64a667-48c2-4883-a828-7afe44c96efd';
  v_owner       constant uuid   := '98c5cb7a-1c0b-4a64-a773-8bd013a92317';
  v_tournaments constant uuid[] := ARRAY[
    '51a6f4d6-30fc-4ae6-9ebd-66c27bf58940',  -- LB Ryder 2026
    'bbeb2c9b-5e5d-4099-b574-61edefa72c01'   -- LB PADRE E HIJO 2026
  ]::uuid[];
  v_reason      text;
  n             bigint;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.tournaments WHERE id = ANY (v_tournaments)) THEN
    RAISE NOTICE 'lb_open_2026_admin_max: the tournaments do not exist, nothing to do';
    RETURN;
  END IF;

  -- Same locks, key and order (lower uuid first) as add_tournament_member() and the event link, so neither can slip
  -- in between the cap guard and the INSERT.
  PERFORM pg_advisory_xact_lock(hashtextextended(v_tournaments[1]::text, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended(v_tournaments[2]::text, 0));

  IF (SELECT count(*) FROM public.tournaments WHERE id = ANY (v_tournaments) AND organizer_id = v_owner) <> 2 THEN
    v_reason := 'the tournaments are not the two measured ones of the same owner';
  ELSIF NOT EXISTS (SELECT 1 FROM public.torneos_dos_formatos
                    WHERE ARRAY[torneo_primero, torneo_segundo] @> v_tournaments) THEN
    v_reason := 'the two tournaments are no longer linked in one event';
  ELSIF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = v_user) THEN
    v_reason := 'the user does not exist';
  ELSIF NOT EXISTS (SELECT 1 FROM public.tournament_roles WHERE role = 'admin') THEN
    v_reason := 'the admin role does not exist';
  ELSIF EXISTS (SELECT 1 FROM unnest(v_tournaments) AS t(id)
                WHERE (SELECT count(*) FROM public.tournament_members m
                       WHERE m.tournament_id = t.id AND m.user_id <> v_user) >= public.tournament_member_cap()) THEN
    v_reason := 'one of the tournaments already has the maximum number of admins';
  END IF;

  IF v_reason IS NOT NULL THEN
    RAISE NOTICE 'lb_open_2026_admin_max: nothing inserted, %', v_reason;
    RETURN;
  END IF;

  INSERT INTO public.tournament_members (tournament_id, user_id, role, added_by)
  SELECT t.id, v_user, 'admin', v_owner FROM unnest(v_tournaments) AS t(id)
  ON CONFLICT (tournament_id, user_id) DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE 'lb_open_2026_admin_max: % rows inserted', n;
END $$;
