-- SQL tests for 20261208120000_delete_tournament, against the disposable Postgres of the `esquema` check
-- (scripts/ci/esquema.mjs) with every migration applied.
--
-- What it requires:
--   · only service_role can run it;
--   · a started tournament goes with its cascade, its exclusive group cards, their watchers, the history rows that
--     came from it, the plan_outcomes measured only on those rows, and its draft; coach sessions are unlinked;
--   · a card shared with another tournament (two-format event) stays, and so does its history;
--   · it returns the owners of the deleted history rows, once each;
--   · a closed tournament is not deleted, and a missing one returns an empty list.
-- Each case is a DO that raises if the result is not the expected one. Everything ends in ROLLBACK.

BEGIN;

-- ── Data (as postgres) ───────────────────────────────────────────────────────────────────────────────────────
INSERT INTO auth.users (id, email) VALUES
  ('a1200000-0000-4000-8000-000000000001', 'organizer-dt@prueba.test'),
  ('a1200000-0000-4000-8000-000000000002', 'player-dt@prueba.test'),
  ('a1200000-0000-4000-8000-000000000003', 'other-dt@prueba.test');

INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status) VALUES
  ('b1200000-0000-4000-8000-000000000001', 'Started', 'dt-started', 'a1200000-0000-4000-8000-000000000001', current_date, 'in_progress'),
  ('b1200000-0000-4000-8000-000000000002', 'Other format', 'dt-other', 'a1200000-0000-4000-8000-000000000001', current_date, 'in_progress'),
  ('b1200000-0000-4000-8000-000000000003', 'Closed', 'dt-closed', 'a1200000-0000-4000-8000-000000000001', current_date, 'closed');

INSERT INTO public.categories (id, tournament_id, name) VALUES
  ('c1200000-0000-4000-8000-0000000000c1', 'b1200000-0000-4000-8000-000000000001', 'Única');

INSERT INTO public.flights (id, tournament_id, name) VALUES
  ('c1200000-0000-4000-8000-0000000000f1', 'b1200000-0000-4000-8000-000000000001', 'A');

-- With category and flight, as in prod: players_category_id_fkey and players_flight_id_fkey have no ON DELETE.
INSERT INTO public.players (id, tournament_id, player_name, handicap_at_registration, status, user_id, pending_user_id,
                            category_id, flight_id) VALUES
  ('c1200000-0000-4000-8000-000000000001', 'b1200000-0000-4000-8000-000000000001', 'Player', 10, 'approved',
   'a1200000-0000-4000-8000-000000000002', NULL, 'c1200000-0000-4000-8000-0000000000c1', 'c1200000-0000-4000-8000-0000000000f1'),
  ('c1200000-0000-4000-8000-000000000002', 'b1200000-0000-4000-8000-000000000001', 'Guest', 12, 'approved',
   NULL, gen_random_uuid(), 'c1200000-0000-4000-8000-0000000000c1', 'c1200000-0000-4000-8000-0000000000f1'),
  ('c1200000-0000-4000-8000-000000000003', 'b1200000-0000-4000-8000-000000000002', 'Player', 10, 'approved',
   'a1200000-0000-4000-8000-000000000002', NULL, NULL, NULL);

INSERT INTO public.rounds (id, tournament_id, player_id, status) VALUES
  ('d1200000-0000-4000-8000-000000000001', 'b1200000-0000-4000-8000-000000000001', 'c1200000-0000-4000-8000-000000000001', 'closed'),
  ('d1200000-0000-4000-8000-000000000002', 'b1200000-0000-4000-8000-000000000001', 'c1200000-0000-4000-8000-000000000002', 'in_progress');

INSERT INTO public.hole_scores (round_id, hole_number, par, gross_score) VALUES
  ('d1200000-0000-4000-8000-000000000001', 1, 4, 5),
  ('d1200000-0000-4000-8000-000000000002', 1, 4, 4);

-- Card 1 is only the started tournament's; card 2 is shared with the other format of the event.
INSERT INTO public.rondas_libres (id, codigo, course_name, fecha, creador_id, formato_juego, holes, estado) VALUES
  ('e1200000-0000-4000-8000-000000000001', 'DT1201', 'Cancha', current_date,
   'a1200000-0000-4000-8000-000000000001', 'stroke_play', 18, 'en_curso'),
  ('e1200000-0000-4000-8000-000000000002', 'DT1202', 'Cancha', current_date,
   'a1200000-0000-4000-8000-000000000001', 'stroke_play', 18, 'en_curso');

INSERT INTO public.ronda_libre_jugadores (id, ronda_id, nombre, user_id, handicap, scores) VALUES
  ('f1200000-0000-4000-8000-000000000001', 'e1200000-0000-4000-8000-000000000001', 'Player',
   'a1200000-0000-4000-8000-000000000002', 10, '{"1": 5}'::jsonb),
  ('f1200000-0000-4000-8000-000000000002', 'e1200000-0000-4000-8000-000000000002', 'Player',
   'a1200000-0000-4000-8000-000000000002', 10, '{"1": 4}'::jsonb);

INSERT INTO public.tournament_groups (id, tournament_id, name, ronda_libre_id) VALUES
  ('91200000-0000-4000-8000-000000000001', 'b1200000-0000-4000-8000-000000000001', 'G1', 'e1200000-0000-4000-8000-000000000001'),
  ('91200000-0000-4000-8000-000000000002', 'b1200000-0000-4000-8000-000000000001', 'G2', 'e1200000-0000-4000-8000-000000000002'),
  ('91200000-0000-4000-8000-000000000003', 'b1200000-0000-4000-8000-000000000002', 'G2 other', 'e1200000-0000-4000-8000-000000000002');

INSERT INTO public.tournament_group_players (group_id, player_id, jugador_ronda_id) VALUES
  ('91200000-0000-4000-8000-000000000001', 'c1200000-0000-4000-8000-000000000001', 'f1200000-0000-4000-8000-000000000001');

INSERT INTO public.round_watchers (user_id, ronda_codigo) VALUES
  ('a1200000-0000-4000-8000-000000000003', 'DT1201'),
  ('a1200000-0000-4000-8000-000000000003', 'DT1202');

-- History: from a round of the tournament, from its exclusive card, from the shared card, and an unrelated one.
INSERT INTO public.historical_rounds (id, user_id, course_name, played_at, holes_played, metadata) VALUES
  ('81200000-0000-4000-8000-000000000001', 'a1200000-0000-4000-8000-000000000002', 'Cancha', current_date, 18,
   '{"tournament_round_id": "d1200000-0000-4000-8000-000000000001"}'::jsonb),
  ('81200000-0000-4000-8000-000000000002', 'a1200000-0000-4000-8000-000000000002', 'Cancha', current_date - 1, 18,
   '{"ronda_libre_jugador_id": "f1200000-0000-4000-8000-000000000001"}'::jsonb),
  ('81200000-0000-4000-8000-000000000003', 'a1200000-0000-4000-8000-000000000002', 'Cancha', current_date - 2, 18,
   '{"ronda_libre_jugador_id": "f1200000-0000-4000-8000-000000000002"}'::jsonb),
  ('81200000-0000-4000-8000-000000000004', 'a1200000-0000-4000-8000-000000000002', 'Cancha', current_date - 3, 18,
   '{}'::jsonb);

INSERT INTO public.coach_plans (id, user_id, pattern_id, hypothesis, rule, metric, target_value, observation_data) VALUES
  ('71200000-0000-4000-8000-000000000001', 'a1200000-0000-4000-8000-000000000002', 'p', 'h', 'r', 'm', 1, '{}'::jsonb);

-- Outcome 1 measured on a deleted history row; outcome 2 on the deleted card and a kept row (it stays, unlinked).
INSERT INTO public.plan_outcomes (id, plan_id, user_id, played_at, metric_value, target_reached, compliance,
                                  historical_round_id, ronda_libre_id) VALUES
  ('61200000-0000-4000-8000-000000000001', '71200000-0000-4000-8000-000000000001', 'a1200000-0000-4000-8000-000000000002',
   now(), 1, true, 'full', '81200000-0000-4000-8000-000000000001', NULL),
  ('61200000-0000-4000-8000-000000000002', '71200000-0000-4000-8000-000000000001', 'a1200000-0000-4000-8000-000000000002',
   now(), 1, true, 'full', '81200000-0000-4000-8000-000000000004', 'e1200000-0000-4000-8000-000000000001');

INSERT INTO public.taiger_sessions (id, user_id, session_type, tournament_id, ronda_libre_id) VALUES
  ('51200000-0000-4000-8000-000000000001', 'a1200000-0000-4000-8000-000000000002', 'post_round',
   'b1200000-0000-4000-8000-000000000001', 'e1200000-0000-4000-8000-000000000001');

INSERT INTO public.tournament_drafts (id, owner_id, status, tournament_id) VALUES
  ('41200000-0000-4000-8000-000000000001', 'a1200000-0000-4000-8000-000000000001', 'created', 'b1200000-0000-4000-8000-000000000001');

-- ── Permissions ──────────────────────────────────────────────────────────────────────────────────────────────
DO $$ BEGIN
  IF has_function_privilege('anon', 'public.delete_tournament(uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.delete_tournament(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: anon or authenticated can run delete_tournament';
  END IF;
  IF NOT has_function_privilege('service_role', 'public.delete_tournament(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: service_role cannot run delete_tournament';
  END IF;
  RAISE NOTICE 'OK only service_role runs delete_tournament';
END $$;

SET LOCAL ROLE service_role;

-- ── A closed tournament is not deleted ───────────────────────────────────────────────────────────────────────
DO $$
DECLARE v_detail text;
BEGIN
  BEGIN
    PERFORM public.delete_tournament('b1200000-0000-4000-8000-000000000003');
    RAISE EXCEPTION 'FAIL: deleted a closed tournament';
  EXCEPTION WHEN raise_exception THEN
    GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
    IF v_detail IS DISTINCT FROM 'tournament_closed' THEN RAISE; END IF;
  END;
  IF NOT EXISTS (SELECT 1 FROM public.tournaments WHERE id = 'b1200000-0000-4000-8000-000000000003') THEN
    RAISE EXCEPTION 'FAIL: the closed tournament is gone';
  END IF;
  RAISE NOTICE 'OK a closed tournament is not deleted (DETAIL tournament_closed)';
END $$;

-- ── A missing tournament ─────────────────────────────────────────────────────────────────────────────────────
DO $$ BEGIN
  IF public.delete_tournament(gen_random_uuid()) <> '{}'::uuid[] THEN
    RAISE EXCEPTION 'FAIL: a missing tournament did not return an empty list';
  END IF;
  RAISE NOTICE 'OK a missing tournament returns an empty list';
END $$;

-- ── A started tournament ─────────────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE v_users uuid[];
BEGIN
  v_users := public.delete_tournament('b1200000-0000-4000-8000-000000000001');

  IF v_users IS DISTINCT FROM ARRAY['a1200000-0000-4000-8000-000000000002']::uuid[] THEN
    RAISE EXCEPTION 'FAIL: returned users %, expected only the player', v_users;
  END IF;

  IF EXISTS (SELECT 1 FROM public.tournaments WHERE id = 'b1200000-0000-4000-8000-000000000001')
     OR EXISTS (SELECT 1 FROM public.players WHERE tournament_id = 'b1200000-0000-4000-8000-000000000001')
     OR EXISTS (SELECT 1 FROM public.rounds WHERE tournament_id = 'b1200000-0000-4000-8000-000000000001')
     OR EXISTS (SELECT 1 FROM public.hole_scores WHERE round_id IN ('d1200000-0000-4000-8000-000000000001', 'd1200000-0000-4000-8000-000000000002'))
     OR EXISTS (SELECT 1 FROM public.tournament_groups WHERE tournament_id = 'b1200000-0000-4000-8000-000000000001')
     OR EXISTS (SELECT 1 FROM public.categories WHERE tournament_id = 'b1200000-0000-4000-8000-000000000001')
     OR EXISTS (SELECT 1 FROM public.flights WHERE tournament_id = 'b1200000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'FAIL: the tournament cascade left rows';
  END IF;

  IF EXISTS (SELECT 1 FROM public.rondas_libres WHERE id = 'e1200000-0000-4000-8000-000000000001')
     OR EXISTS (SELECT 1 FROM public.ronda_libre_jugadores WHERE ronda_id = 'e1200000-0000-4000-8000-000000000001')
     OR EXISTS (SELECT 1 FROM public.round_watchers WHERE ronda_codigo = 'DT1201') THEN
    RAISE EXCEPTION 'FAIL: the exclusive card, its players or its watchers remain';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.rondas_libres WHERE id = 'e1200000-0000-4000-8000-000000000002')
     OR NOT EXISTS (SELECT 1 FROM public.tournament_groups WHERE id = '91200000-0000-4000-8000-000000000003')
     OR NOT EXISTS (SELECT 1 FROM public.round_watchers WHERE ronda_codigo = 'DT1202')
     OR NOT EXISTS (SELECT 1 FROM public.players WHERE id = 'c1200000-0000-4000-8000-000000000003') THEN
    RAISE EXCEPTION 'FAIL: the other format lost its shared card, group, watchers or players';
  END IF;

  IF EXISTS (SELECT 1 FROM public.historical_rounds
             WHERE id IN ('81200000-0000-4000-8000-000000000001', '81200000-0000-4000-8000-000000000002')) THEN
    RAISE EXCEPTION 'FAIL: history rows of the tournament remain';
  END IF;
  IF (SELECT count(*) FROM public.historical_rounds
      WHERE id IN ('81200000-0000-4000-8000-000000000003', '81200000-0000-4000-8000-000000000004')) <> 2 THEN
    RAISE EXCEPTION 'FAIL: deleted history of the shared card or an unrelated row';
  END IF;

  IF EXISTS (SELECT 1 FROM public.plan_outcomes WHERE id = '61200000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'FAIL: the outcome measured only on deleted history remains';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.plan_outcomes
                 WHERE id = '61200000-0000-4000-8000-000000000002'
                   AND historical_round_id = '81200000-0000-4000-8000-000000000004' AND ronda_libre_id IS NULL) THEN
    RAISE EXCEPTION 'FAIL: the outcome with a kept history row was deleted or not unlinked from the card';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.taiger_sessions
                 WHERE id = '51200000-0000-4000-8000-000000000001' AND tournament_id IS NULL AND ronda_libre_id IS NULL) THEN
    RAISE EXCEPTION 'FAIL: the coach session was deleted or not unlinked';
  END IF;

  IF EXISTS (SELECT 1 FROM public.tournament_drafts WHERE id = '41200000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'FAIL: the draft that published the tournament remains';
  END IF;

  RAISE NOTICE 'OK a started tournament goes with its cards, watchers, history and draft; the other format stays';
END $$;

RESET ROLE;
ROLLBACK;
