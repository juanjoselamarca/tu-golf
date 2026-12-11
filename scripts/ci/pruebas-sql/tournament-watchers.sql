-- SQL tests for 20261211120000_tournament_watchers, against the disposable Postgres of the `esquema` check
-- (scripts/ci/esquema.mjs) with every migration applied.
--
-- What it requires:
--   · anon and authenticated can neither read nor write it: only the backend (service role) does;
--   · a follow has exactly one identity (user or device) and follows at most one player or one team;
--   · `target` is the tournament, the player or the team, and a follower holds one row per target;
--   · the upsert of the backend (ON CONFLICT on the follower and the target) lands on a unique key;
--   · deleting the user, the device, the player, the group (from the organizer's client too) or the tournament takes
--     its follows with it.
-- Each case is a DO that raises if the result is not the expected one. Everything ends in ROLLBACK.

BEGIN;

-- ── Data (as postgres) ───────────────────────────────────────────────────────────────────────────────────────
INSERT INTO auth.users (id, email) VALUES
  ('a1300000-0000-4000-8000-000000000001', 'organizer-tw@prueba.test'),
  ('a1300000-0000-4000-8000-000000000002', 'follower-tw@prueba.test'),
  ('a1300000-0000-4000-8000-000000000003', 'leaving-tw@prueba.test');

INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status) VALUES
  ('b1300000-0000-4000-8000-000000000001', 'Followed', 'tw-followed', 'a1300000-0000-4000-8000-000000000001', current_date, 'in_progress'),
  ('b1300000-0000-4000-8000-000000000002', 'Other', 'tw-other', 'a1300000-0000-4000-8000-000000000001', current_date, 'in_progress');

INSERT INTO public.players (id, tournament_id, player_name, handicap_at_registration, status, pending_user_id) VALUES
  ('c1300000-0000-4000-8000-000000000001', 'b1300000-0000-4000-8000-000000000001', 'Player One', 10, 'approved', gen_random_uuid()),
  ('c1300000-0000-4000-8000-000000000002', 'b1300000-0000-4000-8000-000000000001', 'Player Two', 12, 'approved', gen_random_uuid());

INSERT INTO public.tournament_groups (id, tournament_id, name) VALUES
  ('d1300000-0000-4000-8000-000000000001', 'b1300000-0000-4000-8000-000000000001', 'Group 1');

INSERT INTO public.push_subscriptions (id, endpoint, p256dh, auth) VALUES
  ('e1300000-0000-4000-8000-000000000001', 'https://push.prueba.test/tw-1', 'p256dh', 'auth'),
  ('e1300000-0000-4000-8000-000000000002', 'https://push.prueba.test/tw-2', 'p256dh', 'auth');

-- Device 1 follows the tournament, player one and the team; device 2 follows the other tournament.
INSERT INTO public.tournament_watchers (push_subscription_id, tournament_id, player_id, group_id) VALUES
  ('e1300000-0000-4000-8000-000000000001', 'b1300000-0000-4000-8000-000000000001', NULL, NULL),
  ('e1300000-0000-4000-8000-000000000001', 'b1300000-0000-4000-8000-000000000001', 'c1300000-0000-4000-8000-000000000001', NULL),
  ('e1300000-0000-4000-8000-000000000001', 'b1300000-0000-4000-8000-000000000001', NULL, 'd1300000-0000-4000-8000-000000000001'),
  ('e1300000-0000-4000-8000-000000000002', 'b1300000-0000-4000-8000-000000000002', NULL, NULL);
INSERT INTO public.tournament_watchers (user_id, tournament_id, player_id) VALUES
  ('a1300000-0000-4000-8000-000000000002', 'b1300000-0000-4000-8000-000000000001', 'c1300000-0000-4000-8000-000000000002'),
  ('a1300000-0000-4000-8000-000000000003', 'b1300000-0000-4000-8000-000000000002', NULL);

-- ── Privileges ───────────────────────────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE anon;
SET LOCAL request.jwt.claims = '{"role":"anon"}';

DO $$ BEGIN
  PERFORM 1 FROM public.tournament_watchers LIMIT 1;
  RAISE EXCEPTION 'FALLA: anon read tournament_watchers';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK anon: no SELECT on tournament_watchers -> 42501';
END $$;

DO $$ BEGIN
  INSERT INTO public.tournament_watchers (push_subscription_id, tournament_id)
    VALUES ('e1300000-0000-4000-8000-000000000002', 'b1300000-0000-4000-8000-000000000001');
  RAISE EXCEPTION 'FALLA: anon inserted into tournament_watchers';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK anon: no INSERT on tournament_watchers -> 42501';
END $$;

RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"role":"authenticated","sub":"a1300000-0000-4000-8000-000000000002"}';

DO $$ BEGIN
  PERFORM 1 FROM public.tournament_watchers WHERE user_id = 'a1300000-0000-4000-8000-000000000002';
  RAISE EXCEPTION 'FALLA: authenticated read tournament_watchers, even its own rows';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK authenticated: no SELECT on tournament_watchers -> 42501';
END $$;

DO $$ BEGIN
  DELETE FROM public.tournament_watchers WHERE user_id = 'a1300000-0000-4000-8000-000000000002';
  RAISE EXCEPTION 'FALLA: authenticated deleted from tournament_watchers';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK authenticated: no DELETE on tournament_watchers -> 42501';
END $$;

RESET ROLE;

-- ── Constraints ──────────────────────────────────────────────────────────────────────────────────────────────
DO $$ BEGIN
  INSERT INTO public.tournament_watchers (tournament_id) VALUES ('b1300000-0000-4000-8000-000000000001');
  RAISE EXCEPTION 'FALLA: a follow without user or device was accepted';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK a follow needs a user or a device';
END $$;

DO $$ BEGIN
  INSERT INTO public.tournament_watchers (user_id, push_subscription_id, tournament_id) VALUES
    ('a1300000-0000-4000-8000-000000000002', 'e1300000-0000-4000-8000-000000000002', 'b1300000-0000-4000-8000-000000000001');
  RAISE EXCEPTION 'FALLA: a follow with a user and a device at once was accepted';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK a follow has a user or a device, not both';
END $$;

DO $$ BEGIN
  INSERT INTO public.tournament_watchers (push_subscription_id, tournament_id, player_id, group_id) VALUES
    ('e1300000-0000-4000-8000-000000000002', 'b1300000-0000-4000-8000-000000000001',
     'c1300000-0000-4000-8000-000000000002', 'd1300000-0000-4000-8000-000000000001');
  RAISE EXCEPTION 'FALLA: a follow of a player and a team at once was accepted';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK a follow targets at most one player or one team';
END $$;

DO $$
DECLARE
  targets uuid[];
BEGIN
  SELECT array_agg(target ORDER BY target) INTO targets FROM public.tournament_watchers
  WHERE push_subscription_id = 'e1300000-0000-4000-8000-000000000001';
  IF targets IS DISTINCT FROM ARRAY[
    'b1300000-0000-4000-8000-000000000001', 'c1300000-0000-4000-8000-000000000001',
    'd1300000-0000-4000-8000-000000000001'
  ]::uuid[] THEN
    RAISE EXCEPTION 'FALLA: unexpected targets %', targets;
  END IF;
  RAISE NOTICE 'OK target is the tournament, the player or the team';
END $$;

DO $$ BEGIN
  INSERT INTO public.tournament_watchers (push_subscription_id, tournament_id, player_id) VALUES
    ('e1300000-0000-4000-8000-000000000001', 'b1300000-0000-4000-8000-000000000001', 'c1300000-0000-4000-8000-000000000001');
  RAISE EXCEPTION 'FALLA: the same device followed the same player twice';
EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'OK one row per device and target';
END $$;

DO $$ BEGIN
  INSERT INTO public.tournament_watchers (user_id, tournament_id, player_id) VALUES
    ('a1300000-0000-4000-8000-000000000002', 'b1300000-0000-4000-8000-000000000001', 'c1300000-0000-4000-8000-000000000002');
  RAISE EXCEPTION 'FALLA: the same user followed the same player twice';
EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'OK one row per user and target';
END $$;

-- The backend: service_role upserts on (follower, target) and deletes its rows.
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';

DO $$
DECLARE
  n integer;
BEGIN
  INSERT INTO public.tournament_watchers (push_subscription_id, tournament_id, group_id) VALUES
    ('e1300000-0000-4000-8000-000000000001', 'b1300000-0000-4000-8000-000000000001', 'd1300000-0000-4000-8000-000000000001')
  ON CONFLICT (push_subscription_id, target) DO NOTHING;
  INSERT INTO public.tournament_watchers (user_id, tournament_id) VALUES
    ('a1300000-0000-4000-8000-000000000002', 'b1300000-0000-4000-8000-000000000001')
  ON CONFLICT (user_id, target) DO NOTHING;
  SELECT count(*) INTO n FROM public.tournament_watchers;
  IF n <> 7 THEN RAISE EXCEPTION 'FALLA: the upserts left % rows, expected 7', n; END IF;
  RAISE NOTICE 'OK service_role upserts on (follower, target): a repeat is a no-op, a new target is a new row';

  DELETE FROM public.tournament_watchers
  WHERE user_id = 'a1300000-0000-4000-8000-000000000002' AND target = 'b1300000-0000-4000-8000-000000000001';
  SELECT count(*) INTO n FROM public.tournament_watchers;
  IF n <> 6 THEN RAISE EXCEPTION 'FALLA: the delete left % rows, expected 6', n; END IF;
  RAISE NOTICE 'OK service_role deletes a follow';
END $$;

-- A rotated endpoint (mergeSubscriptionRows): the follows of the old device move to the surviving row with an UPDATE,
-- after dropping the targets the survivor already follows. Device 2 ends where it started.
DO $$
DECLARE
  n integer;
BEGIN
  INSERT INTO public.tournament_watchers (push_subscription_id, tournament_id) VALUES
    ('e1300000-0000-4000-8000-000000000002', 'b1300000-0000-4000-8000-000000000001');
  BEGIN
    UPDATE public.tournament_watchers SET push_subscription_id = 'e1300000-0000-4000-8000-000000000001'
    WHERE push_subscription_id = 'e1300000-0000-4000-8000-000000000002';
    RAISE EXCEPTION 'FALLA: the move left the survivor following the same tournament twice';
  EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'OK moving a target the survivor already follows is rejected';
  END;

  DELETE FROM public.tournament_watchers
  WHERE push_subscription_id = 'e1300000-0000-4000-8000-000000000002' AND target = 'b1300000-0000-4000-8000-000000000001';
  UPDATE public.tournament_watchers SET push_subscription_id = 'e1300000-0000-4000-8000-000000000001'
  WHERE push_subscription_id = 'e1300000-0000-4000-8000-000000000002';
  SELECT count(*) INTO n FROM public.tournament_watchers WHERE push_subscription_id = 'e1300000-0000-4000-8000-000000000001';
  IF n <> 4 THEN RAISE EXCEPTION 'FALLA: the survivor holds % follows after the move, expected 4', n; END IF;
  RAISE NOTICE 'OK service_role moves the follows of a rotated device';

  UPDATE public.tournament_watchers SET push_subscription_id = 'e1300000-0000-4000-8000-000000000002'
  WHERE push_subscription_id = 'e1300000-0000-4000-8000-000000000001' AND target = 'b1300000-0000-4000-8000-000000000002';
END $$;

RESET ROLE;

-- ── Cascades ─────────────────────────────────────────────────────────────────────────────────────────────────
-- The organizer deletes an empty group from the client (useGroups): the cascade runs as the table owner.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"role":"authenticated","sub":"a1300000-0000-4000-8000-000000000001"}';
DELETE FROM public.tournament_groups WHERE id = 'd1300000-0000-4000-8000-000000000001';
RESET ROLE;

DO $$
DECLARE
  n integer;
BEGIN
  SELECT count(*) INTO n FROM public.tournament_groups WHERE id = 'd1300000-0000-4000-8000-000000000001';
  IF n <> 0 THEN RAISE EXCEPTION 'FALLA: the organizer could not delete the empty group'; END IF;
  SELECT count(*) INTO n FROM public.tournament_watchers WHERE group_id = 'd1300000-0000-4000-8000-000000000001';
  IF n <> 0 THEN RAISE EXCEPTION 'FALLA: % follows of a group deleted by the organizer remain', n; END IF;
  RAISE NOTICE 'OK a group deleted by the organizer takes its follows';

  DELETE FROM public.players WHERE id = 'c1300000-0000-4000-8000-000000000001';
  SELECT count(*) INTO n FROM public.tournament_watchers WHERE player_id = 'c1300000-0000-4000-8000-000000000001';
  IF n <> 0 THEN RAISE EXCEPTION 'FALLA: % follows of a deleted player remain', n; END IF;

  DELETE FROM auth.users WHERE id = 'a1300000-0000-4000-8000-000000000003';
  SELECT count(*) INTO n FROM public.tournament_watchers WHERE user_id = 'a1300000-0000-4000-8000-000000000003';
  IF n <> 0 THEN RAISE EXCEPTION 'FALLA: % follows of a deleted user remain', n; END IF;

  DELETE FROM public.push_subscriptions WHERE id = 'e1300000-0000-4000-8000-000000000002';
  SELECT count(*) INTO n FROM public.tournament_watchers WHERE push_subscription_id = 'e1300000-0000-4000-8000-000000000002';
  IF n <> 0 THEN RAISE EXCEPTION 'FALLA: % follows of a deleted device remain', n; END IF;

  DELETE FROM public.tournaments WHERE id = 'b1300000-0000-4000-8000-000000000001';
  SELECT count(*) INTO n FROM public.tournament_watchers;
  IF n <> 0 THEN RAISE EXCEPTION 'FALLA: % follows remain after deleting the tournament', n; END IF;
  RAISE NOTICE 'OK deleting the player, the user, the device or the tournament takes its follows';
END $$;

ROLLBACK;
