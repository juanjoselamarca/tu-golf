-- Pruebas SQL de 20261223120000_desarmar_llave (desarmar la llave antes de iniciar) con ROLES REALES, contra el
-- Postgres desechable del check `esquema`.
--
-- Qué exige:
--   · permisos: desarmar_llave solo service_role, SECURITY DEFINER con search_path fijo, bloquear_llave primero;
--   · authenticated no la ejecuta (42501);
--   · desarma una llave armada: borra sus cruces y sus grupos (con sus integrantes) y deja el grupo ajeno;
--   · la segunda llamada no hace nada ({cruces: 0, grupos: 0});
--   · torneo empezado (P0003) e inexistente (P0002), sin tocar nada.
--   · borrar_inscrito: mismos permisos y candados; borra sin llave; con él en la llave desarma y borra en la misma
--     transacción; otro torneo -> {borrado: false}; torneo open con un grupo que ya tiene tarjeta (ronda_libre_id)
--     -> P0003 sin borrar (service_role se salta grupos_fijos_guard_inscrito: el predicado se valida adentro).
-- Todo corre en una transacción que termina en ROLLBACK.

BEGIN;

-- ── Datos (como postgres) ────────────────────────────────────────────────────────────────────────────────────
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a9b00000-0000-4000-8000-000000000001', 'org-desarmar-llave@prueba.test', '{"name":"Organizador"}'),
  ('a9b00000-0000-4000-8000-000000000011', 'j1-desarmar-llave@prueba.test', '{"name":"Jugador 1"}'),
  ('a9b00000-0000-4000-8000-000000000012', 'j2-desarmar-llave@prueba.test', '{"name":"Jugador 2"}'),
  ('a9b00000-0000-4000-8000-000000000013', 'j3-desarmar-llave@prueba.test', '{"name":"Jugador 3"}'),
  ('a9b00000-0000-4000-8000-000000000014', 'j4-desarmar-llave@prueba.test', '{"name":"Jugador 4"}'),
  ('a9b00000-0000-4000-8000-000000000015', 'j5-desarmar-llave@prueba.test', '{"name":"Jugador 5"}'),
  ('a9b00000-0000-4000-8000-000000000016', 'j6-desarmar-llave@prueba.test', '{"name":"Jugador 6"}');

INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status, bracket_mode) VALUES
  ('d9b00000-0000-4000-8000-000000000001', 'Llave', 'desarmar-llave', 'a9b00000-0000-4000-8000-000000000001', current_date, 'open', 'single_elimination'),
  ('d9b00000-0000-4000-8000-000000000003', 'En juego', 'desarmar-en-juego', 'a9b00000-0000-4000-8000-000000000001', current_date, 'in_progress', 'single_elimination'),
  ('d9b00000-0000-4000-8000-000000000004', 'Con tarjeta', 'borrar-con-tarjeta', 'a9b00000-0000-4000-8000-000000000001', current_date, 'open', NULL);

INSERT INTO public.players (id, tournament_id, player_name, handicap_at_registration, status, user_id) VALUES
  ('c9b00000-0000-4000-8000-000000000001', 'd9b00000-0000-4000-8000-000000000001', 'Jugador 1', 2, 'approved', 'a9b00000-0000-4000-8000-000000000011'),
  ('c9b00000-0000-4000-8000-000000000002', 'd9b00000-0000-4000-8000-000000000001', 'Jugador 2', 5, 'approved', 'a9b00000-0000-4000-8000-000000000012'),
  ('c9b00000-0000-4000-8000-000000000003', 'd9b00000-0000-4000-8000-000000000001', 'Jugador 3', 8, 'approved', 'a9b00000-0000-4000-8000-000000000013'),
  ('c9b00000-0000-4000-8000-000000000004', 'd9b00000-0000-4000-8000-000000000001', 'Jugador 4', 11, 'approved', 'a9b00000-0000-4000-8000-000000000014'),
  ('c9b00000-0000-4000-8000-000000000005', 'd9b00000-0000-4000-8000-000000000001', 'Pendiente', 14, 'pending', 'a9b00000-0000-4000-8000-000000000015'),
  ('c9b00000-0000-4000-8000-000000000006', 'd9b00000-0000-4000-8000-000000000004', 'Con tarjeta', 9, 'approved', 'a9b00000-0000-4000-8000-000000000016');

-- Torneo todavía open, pero con un grupo que ya tiene tarjeta: grupos fijos.
INSERT INTO public.rondas_libres (id, codigo, course_name, fecha, creador_id, formato_juego, holes, estado) VALUES
  ('f9b00000-0000-4000-8000-000000000004', 'BI9B04', 'Cancha', current_date,
   'a9b00000-0000-4000-8000-000000000001', 'stroke_play', 18, 'en_curso');
INSERT INTO public.tournament_groups (id, tournament_id, name, ronda_libre_id) VALUES
  ('e9b00000-0000-4000-8000-000000000004', 'd9b00000-0000-4000-8000-000000000004', 'Juego G1', 'f9b00000-0000-4000-8000-000000000004');

-- Un grupo del torneo que no es de la llave: desarmar no lo toca.
INSERT INTO public.tournament_groups (id, tournament_id, name, sort_order) VALUES
  ('e9b00000-0000-4000-8000-000000000001', 'd9b00000-0000-4000-8000-000000000001', 'Libre', 9);

-- ── Permisos ─────────────────────────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE v_src text;
BEGIN
  IF has_function_privilege('anon', 'public.desarmar_llave(uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.desarmar_llave(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.desarmar_llave(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALLA: desarmar_llave no es solo de service_role';
  END IF;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.desarmar_llave(uuid)'::regprocedure)
     OR NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid = 'public.desarmar_llave(uuid)'::regprocedure AND 'search_path=""' = ANY (proconfig)) THEN
    RAISE EXCEPTION 'FALLA: desarmar_llave no es SECURITY DEFINER con search_path fijo';
  END IF;
  SELECT prosrc INTO v_src FROM pg_proc WHERE oid = 'public.desarmar_llave(uuid)'::regprocedure;
  IF NOT (btrim(split_part(split_part(v_src, 'BEGIN', 2), ';', 1), E' \n\r\t') = 'PERFORM public.bloquear_llave(p_torneo)') THEN
    RAISE EXCEPTION 'FALLA: la primera sentencia de desarmar_llave no es bloquear_llave';
  END IF;
  RAISE NOTICE 'OK permisos: desarmar_llave solo service_role, DEFINER, search_path fijo, bloquear_llave primero';

  IF has_function_privilege('anon', 'public.borrar_inscrito(uuid, uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.borrar_inscrito(uuid, uuid)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.borrar_inscrito(uuid, uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALLA: borrar_inscrito no es solo de service_role';
  END IF;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.borrar_inscrito(uuid, uuid)'::regprocedure)
     OR NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid = 'public.borrar_inscrito(uuid, uuid)'::regprocedure AND 'search_path=""' = ANY (proconfig)) THEN
    RAISE EXCEPTION 'FALLA: borrar_inscrito no es SECURITY DEFINER con search_path fijo';
  END IF;
  SELECT prosrc INTO v_src FROM pg_proc WHERE oid = 'public.borrar_inscrito(uuid, uuid)'::regprocedure;
  IF NOT (btrim(split_part(split_part(v_src, 'BEGIN', 2), ';', 1), E' \n\r\t') = 'PERFORM public.bloquear_llave(p_torneo)') THEN
    RAISE EXCEPTION 'FALLA: la primera sentencia de borrar_inscrito no es bloquear_llave';
  END IF;
  RAISE NOTICE 'OK permisos: borrar_inscrito solo service_role, DEFINER, search_path fijo, bloquear_llave primero';
END $$;

-- ── authenticated no la ejecuta ──────────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a9b00000-0000-4000-8000-000000000001","role":"authenticated"}';
DO $$ BEGIN
  PERFORM public.desarmar_llave('d9b00000-0000-4000-8000-000000000001');
  RAISE EXCEPTION 'FALLA: authenticated desarmó la llave';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK authenticated: desarmar_llave -> 42501';
END $$;
DO $$ BEGIN
  PERFORM public.borrar_inscrito('d9b00000-0000-4000-8000-000000000001', 'c9b00000-0000-4000-8000-000000000005');
  RAISE EXCEPTION 'FALLA: authenticated borró un inscrito por la RPC';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK authenticated: borrar_inscrito -> 42501';
END $$;
RESET ROLE;

-- ── Armar (4 jugadores: dos matches con su grupo) y desarmar ─────────────────────────────────────────────────
SET LOCAL ROLE service_role;
DO $$
DECLARE r jsonb;
BEGIN
  PERFORM public.armar_llave('d9b00000-0000-4000-8000-000000000001', '[
    {"ronda":1,"posicion":0,"player_a_id":"c9b00000-0000-4000-8000-000000000001","siembra_a":1,"player_b_id":"c9b00000-0000-4000-8000-000000000004","siembra_b":4,"ganador_player_id":null,"decision":null},
    {"ronda":1,"posicion":1,"player_a_id":"c9b00000-0000-4000-8000-000000000002","siembra_a":2,"player_b_id":"c9b00000-0000-4000-8000-000000000003","siembra_b":3,"ganador_player_id":null,"decision":null},
    {"ronda":2,"posicion":0,"player_a_id":null,"siembra_a":null,"player_b_id":null,"siembra_b":null,"ganador_player_id":null,"decision":null}]'::jsonb,
    '[{"posicion":0,"nombre":"Match 1","sort_order":0},{"posicion":1,"nombre":"Match 2","sort_order":1}]'::jsonb);
  IF (SELECT count(*) FROM public.tournament_groups WHERE tournament_id = 'd9b00000-0000-4000-8000-000000000001') <> 3 THEN
    RAISE EXCEPTION 'FALLA: el armado de la prueba no dejó dos grupos de la llave más el libre';
  END IF;

  r := public.desarmar_llave('d9b00000-0000-4000-8000-000000000001');
  IF r <> '{"cruces": 3, "grupos": 2}'::jsonb THEN
    RAISE EXCEPTION 'FALLA: desarmar devolvió %', r;
  END IF;
  IF EXISTS (SELECT 1 FROM public.tournament_bracket_matches WHERE tournament_id = 'd9b00000-0000-4000-8000-000000000001')
     OR (SELECT array_agg(id) FROM public.tournament_groups WHERE tournament_id = 'd9b00000-0000-4000-8000-000000000001')
        <> ARRAY['e9b00000-0000-4000-8000-000000000001'::uuid]
     OR EXISTS (SELECT 1 FROM public.tournament_group_players gp
                  WHERE gp.player_id IN ('c9b00000-0000-4000-8000-000000000001', 'c9b00000-0000-4000-8000-000000000002',
                                         'c9b00000-0000-4000-8000-000000000003', 'c9b00000-0000-4000-8000-000000000004')) THEN
    RAISE EXCEPTION 'FALLA: desarmar dejó cruces, grupos de la llave o integrantes, o borró el grupo libre';
  END IF;
  RAISE NOTICE 'OK desarmar: sin cruces ni grupos de la llave; el grupo libre queda';

  -- Idempotente: la segunda llamada no hace nada.
  r := public.desarmar_llave('d9b00000-0000-4000-8000-000000000001');
  IF r <> '{"cruces": 0, "grupos": 0}'::jsonb
     OR (SELECT count(*) FROM public.tournament_groups WHERE tournament_id = 'd9b00000-0000-4000-8000-000000000001') <> 1 THEN
    RAISE EXCEPTION 'FALLA: la segunda llamada hizo algo: %', r;
  END IF;
  RAISE NOTICE 'OK doble llamada -> {cruces: 0, grupos: 0}';
END $$;

-- ── Rechazos ─────────────────────────────────────────────────────────────────────────────────────────────────
DO $$ BEGIN
  PERFORM public.desarmar_llave('d9b00000-0000-4000-8000-000000000003');
  RAISE EXCEPTION 'FALLA: desarmó un torneo en juego';
EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK torneo empezado -> P0003';
END $$;
DO $$ BEGIN
  PERFORM public.desarmar_llave('d9b00000-0000-4000-8000-0000000000ff');
  RAISE EXCEPTION 'FALLA: desarmó un torneo que no existe';
EXCEPTION WHEN SQLSTATE 'P0002' THEN RAISE NOTICE 'OK torneo inexistente -> P0002';
END $$;

-- ── borrar_inscrito ──────────────────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE r jsonb;
BEGIN
  -- Sin llave: borra al pendiente y no desarma nada.
  r := public.borrar_inscrito('d9b00000-0000-4000-8000-000000000001', 'c9b00000-0000-4000-8000-000000000005');
  IF r <> '{"borrado": true, "llave_desarmada": false}'::jsonb
     OR EXISTS (SELECT 1 FROM public.players WHERE id = 'c9b00000-0000-4000-8000-000000000005') THEN
    RAISE EXCEPTION 'FALLA: borrar sin llave devolvió % o no borró', r;
  END IF;
  RAISE NOTICE 'OK borrar_inscrito sin llave';

  -- Con él en la llave: desarma y borra en la misma transacción.
  PERFORM public.armar_llave('d9b00000-0000-4000-8000-000000000001', '[
    {"ronda":1,"posicion":0,"player_a_id":"c9b00000-0000-4000-8000-000000000001","siembra_a":1,"player_b_id":"c9b00000-0000-4000-8000-000000000004","siembra_b":4,"ganador_player_id":null,"decision":null},
    {"ronda":1,"posicion":1,"player_a_id":"c9b00000-0000-4000-8000-000000000002","siembra_a":2,"player_b_id":"c9b00000-0000-4000-8000-000000000003","siembra_b":3,"ganador_player_id":null,"decision":null},
    {"ronda":2,"posicion":0,"player_a_id":null,"siembra_a":null,"player_b_id":null,"siembra_b":null,"ganador_player_id":null,"decision":null}]'::jsonb,
    '[{"posicion":0,"nombre":"Match 1","sort_order":0},{"posicion":1,"nombre":"Match 2","sort_order":1}]'::jsonb);
  r := public.borrar_inscrito('d9b00000-0000-4000-8000-000000000001', 'c9b00000-0000-4000-8000-000000000004');
  IF r <> '{"borrado": true, "llave_desarmada": true}'::jsonb
     OR EXISTS (SELECT 1 FROM public.players WHERE id = 'c9b00000-0000-4000-8000-000000000004')
     OR EXISTS (SELECT 1 FROM public.tournament_bracket_matches WHERE tournament_id = 'd9b00000-0000-4000-8000-000000000001')
     OR (SELECT count(*) FROM public.tournament_groups WHERE tournament_id = 'd9b00000-0000-4000-8000-000000000001') <> 1 THEN
    RAISE EXCEPTION 'FALLA: borrar en la llave devolvió % o dejó cruces, grupos de la llave o al jugador', r;
  END IF;
  RAISE NOTICE 'OK borrar_inscrito en la llave: desarma y borra';

  -- Jugador de otro torneo: no toca nada.
  r := public.borrar_inscrito('d9b00000-0000-4000-8000-000000000001', 'c9b00000-0000-4000-8000-000000000006');
  IF r <> '{"borrado": false, "llave_desarmada": false}'::jsonb
     OR NOT EXISTS (SELECT 1 FROM public.players WHERE id = 'c9b00000-0000-4000-8000-000000000006') THEN
    RAISE EXCEPTION 'FALLA: borrar a un jugador de otro torneo devolvió %', r;
  END IF;
  RAISE NOTICE 'OK borrar_inscrito de otro torneo -> borrado false';
END $$;
DO $$ BEGIN
  PERFORM public.borrar_inscrito('d9b00000-0000-4000-8000-000000000004', 'c9b00000-0000-4000-8000-000000000006');
  RAISE EXCEPTION 'FALLA: borró a un inscrito de un torneo con tarjeta';
EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK torneo open con tarjeta -> P0003';
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.players WHERE id = 'c9b00000-0000-4000-8000-000000000006') THEN
    RAISE EXCEPTION 'FALLA: el P0003 dejó borrado al inscrito';
  END IF;
END $$;
DO $$ BEGIN
  PERFORM public.borrar_inscrito('d9b00000-0000-4000-8000-000000000003', 'c9b00000-0000-4000-8000-000000000001');
  RAISE EXCEPTION 'FALLA: borró en un torneo en juego';
EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK borrar_inscrito torneo en juego -> P0003';
END $$;
DO $$ BEGIN
  PERFORM public.borrar_inscrito('d9b00000-0000-4000-8000-0000000000ff', 'c9b00000-0000-4000-8000-000000000001');
  RAISE EXCEPTION 'FALLA: borró en un torneo que no existe';
EXCEPTION WHEN SQLSTATE 'P0002' THEN RAISE NOTICE 'OK borrar_inscrito torneo inexistente -> P0002';
END $$;
RESET ROLE;

ROLLBACK;
