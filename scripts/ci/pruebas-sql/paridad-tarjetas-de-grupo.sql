-- Pruebas SQL de 20261207230000_paridad_de_tarjetas_de_grupo (M3: un admin con play.run gestiona las tarjetas de los
-- grupos del torneo como el creador) con ROLES REALES (anon / authenticated + su JWT), contra el Postgres desechable
-- del check `esquema`.
--
-- Qué exige:
--   · is_ronda_manager: el creador; quien tiene play.run en el torneo de TODOS los grupos de la ronda; no un miembro
--     sin play.run, ni un extraño, ni sin sesión, ni en una ronda libre ajena, ni en una ronda inexistente o NULL;
--   · un admin anota por un equipo sin anotador en una ronda de torneo; el extraño y el miembro sin play.run, P0003;
--   · liberar y reabrir un equipo: el admin pasa; el extraño, P0003;
--   · policies: el admin gestiona jugadores, equipos y match_pairings de la tarjeta y la actualiza, pero no cambia su
--     creador (ni el creador lo cambia); el extraño no; en una ronda libre ajena el admin no actualiza ni borra.
-- Todo corre en una transacción que termina en ROLLBACK.

BEGIN;

CREATE FUNCTION pg_temp.como(p_uid uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
$$;
CREATE FUNCTION pg_temp.debe_fallar(p_sql text, p_estado text, p_detalle text, p_caso text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_estado text; v_detalle text; v_msg text;
BEGIN
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_estado = RETURNED_SQLSTATE, v_detalle = PG_EXCEPTION_DETAIL, v_msg = MESSAGE_TEXT;
    IF v_estado IS DISTINCT FROM p_estado OR (p_detalle IS NOT NULL AND p_detalle IS DISTINCT FROM v_detalle) THEN
      RAISE EXCEPTION 'FALLA %: se esperaba % %, llegó % % (%)', p_caso, p_estado, p_detalle, v_estado, v_detalle, v_msg;
    END IF;
    RAISE NOTICE 'OK %', p_caso;
    RETURN;
  END;
  RAISE EXCEPTION 'FALLA %: no falló', p_caso;
END $$;

-- ── Datos (como postgres) ────────────────────────────────────────────────────────────────────────────────────
-- O dueño de T1 y creador de las tarjetas; A admin de T1; E miembro de T1 sin play.run; X extraño (dueño de TX);
-- L creador de una ronda libre; B anotador de un equipo.
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a9300000-0000-4000-8000-000000000001', 'o-paridad@prueba.test', '{"name":"Dueño"}'),
  ('a9300000-0000-4000-8000-000000000002', 'a-paridad@prueba.test', '{"name":"Admin"}'),
  ('a9300000-0000-4000-8000-000000000003', 'e-paridad@prueba.test', '{"name":"Sin juego"}'),
  ('a9300000-0000-4000-8000-000000000004', 'x-paridad@prueba.test', '{"name":"Extraño"}'),
  ('a9300000-0000-4000-8000-000000000005', 'l-paridad@prueba.test', '{"name":"Libre"}'),
  ('a9300000-0000-4000-8000-000000000006', 'b-paridad@prueba.test', '{"name":"Anotador"}');
INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status) VALUES
  ('b9300000-0000-4000-8000-000000000001', 'T1', 'paridad-t1', 'a9300000-0000-4000-8000-000000000001', current_date, 'in_progress'),
  ('b9300000-0000-4000-8000-000000000009', 'TX', 'paridad-tx', 'a9300000-0000-4000-8000-000000000004', current_date, 'in_progress');
INSERT INTO public.tournament_roles (role, permissions) VALUES ('sin_juego', '{tournament.view,tournament.edit}');
INSERT INTO public.tournament_members (tournament_id, user_id, role) VALUES
  ('b9300000-0000-4000-8000-000000000001', 'a9300000-0000-4000-8000-000000000002', 'admin'),
  ('b9300000-0000-4000-8000-000000000001', 'a9300000-0000-4000-8000-000000000003', 'sin_juego');
-- RT tarjeta de T1; RM tarjeta compartida por un grupo de T1 y uno de TX; RL ronda libre de L.
INSERT INTO public.rondas_libres (id, codigo, course_name, fecha, creador_id, formato_juego, modo_juego, holes, estado) VALUES
  ('c9300000-0000-4000-8000-000000000001', 'PARI01', 'Cancha', current_date, 'a9300000-0000-4000-8000-000000000001',
   'stroke_play', 'gross', 18, 'en_curso'),
  ('c9300000-0000-4000-8000-000000000002', 'PARI02', 'Cancha', current_date, 'a9300000-0000-4000-8000-000000000001',
   'stroke_play', 'gross', 18, 'en_curso'),
  ('c9300000-0000-4000-8000-000000000003', 'PARI03', 'Cancha', current_date, 'a9300000-0000-4000-8000-000000000005',
   'stroke_play', 'gross', 18, 'en_curso');
INSERT INTO public.tournament_groups (id, tournament_id, name, ronda_libre_id, sort_order) VALUES
  ('d9300000-0000-4000-8000-000000000001', 'b9300000-0000-4000-8000-000000000001', 'Salida 1', 'c9300000-0000-4000-8000-000000000001', 1),
  ('d9300000-0000-4000-8000-000000000002', 'b9300000-0000-4000-8000-000000000001', 'Salida 2', 'c9300000-0000-4000-8000-000000000002', 2),
  ('d9300000-0000-4000-8000-000000000009', 'b9300000-0000-4000-8000-000000000009', 'Salida X', 'c9300000-0000-4000-8000-000000000002', 1);
INSERT INTO public.ronda_libre_jugadores (id, ronda_id, nombre, user_id) VALUES
  ('e9300000-0000-4000-8000-000000000001', 'c9300000-0000-4000-8000-000000000001', 'Uno', NULL),
  ('e9300000-0000-4000-8000-000000000002', 'c9300000-0000-4000-8000-000000000001', 'Dos', NULL);
-- EQ1 sin anotador; EQ2 de club con anotador B; EQ3 de club terminado, sin anotador; EQL equipo de la ronda libre.
INSERT INTO public.ronda_equipos (id, ronda_id, nombre, handicap_equipo, handicap_equipo_juego, handicap_origen, anotador_user_id, terminado_at) VALUES
  ('f9300000-0000-4000-8000-000000000001', 'c9300000-0000-4000-8000-000000000001', 'Sin anotador', 0, 0, 'club', NULL, NULL),
  ('f9300000-0000-4000-8000-000000000002', 'c9300000-0000-4000-8000-000000000001', 'Con anotador', 0, 0, 'club',
   'a9300000-0000-4000-8000-000000000006', NULL),
  ('f9300000-0000-4000-8000-000000000003', 'c9300000-0000-4000-8000-000000000001', 'Terminado', 0, 0, 'club', NULL, now()),
  ('f9300000-0000-4000-8000-00000000000f', 'c9300000-0000-4000-8000-000000000003', 'Libre', 0, 0, 'club', NULL, NULL);

-- ── Privilegios ──────────────────────────────────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT has_function_privilege('anon', 'public.is_ronda_manager(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.is_ronda_manager(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.is_ronda_manager(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.puede_anotar_ronda(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.liberar_equipo_de_ronda(text,uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.reabrir_equipo_de_ronda(text,uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.liberar_equipo_de_ronda(text,uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.reabrir_equipo_de_ronda(text,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALLA: privilegios de M3';
  END IF;
  RAISE NOTICE 'OK privilegios';
END $$;

-- ── is_ronda_manager ─────────────────────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
DO $$ BEGIN
  IF public.is_ronda_manager('c9300000-0000-4000-8000-000000000001') THEN RAISE EXCEPTION 'FALLA: sin sesión gestiona'; END IF;
  RAISE NOTICE 'OK sin sesión no gestiona';
END $$;

RESET ROLE;
SET LOCAL ROLE authenticated;
CREATE TEMP TABLE casos (uid uuid, ronda uuid, esperado boolean, caso text) ON COMMIT DROP;
GRANT SELECT ON casos TO authenticated;
INSERT INTO casos VALUES
  ('a9300000-0000-4000-8000-000000000001', 'c9300000-0000-4000-8000-000000000001', true, 'dueño creador en RT'),
  ('a9300000-0000-4000-8000-000000000002', 'c9300000-0000-4000-8000-000000000001', true, 'admin en RT'),
  ('a9300000-0000-4000-8000-000000000003', 'c9300000-0000-4000-8000-000000000001', false, 'sin play.run en RT'),
  ('a9300000-0000-4000-8000-000000000004', 'c9300000-0000-4000-8000-000000000001', false, 'extraño en RT'),
  ('a9300000-0000-4000-8000-000000000002', 'c9300000-0000-4000-8000-000000000002', false, 'admin de solo uno de los torneos de RM'),
  ('a9300000-0000-4000-8000-000000000001', 'c9300000-0000-4000-8000-000000000002', true, 'creador en RM'),
  ('a9300000-0000-4000-8000-000000000002', 'c9300000-0000-4000-8000-000000000003', false, 'admin en ronda libre ajena'),
  ('a9300000-0000-4000-8000-000000000005', 'c9300000-0000-4000-8000-000000000003', true, 'creador de la ronda libre'),
  ('a9300000-0000-4000-8000-000000000002', 'c9300000-0000-4000-8000-0000000000ff', false, 'ronda inexistente'),
  ('a9300000-0000-4000-8000-000000000002', NULL, false, 'ronda NULL');
DO $$
DECLARE c record; v boolean;
BEGIN
  FOR c IN SELECT * FROM casos LOOP
    PERFORM pg_temp.como(c.uid);
    v := public.is_ronda_manager(c.ronda);
    IF v IS DISTINCT FROM c.esperado THEN RAISE EXCEPTION 'FALLA is_ronda_manager %: %', c.caso, v; END IF;
    RAISE NOTICE 'OK is_ronda_manager %', c.caso;
  END LOOP;
END $$;

-- ── El admin anota por un equipo sin anotador ────────────────────────────────────────────────────────────────
SELECT pg_temp.como('a9300000-0000-4000-8000-000000000002');
DO $$
DECLARE r jsonb;
BEGIN
  IF NOT public.puede_anotar_ronda('c9300000-0000-4000-8000-000000000001') THEN RAISE EXCEPTION 'FALLA: admin no puede anotar'; END IF;
  r := public.upsert_ronda_equipos_scores('f9300000-0000-4000-8000-000000000001', 'PARI01', '{"1": 4}'::jsonb);
  IF r IS DISTINCT FROM '{"1": 4}'::jsonb THEN RAISE EXCEPTION 'FALLA: el admin no anotó el equipo: %', r; END IF;
  RAISE NOTICE 'OK el admin anota por un equipo sin anotador';
END $$;
SELECT pg_temp.debe_fallar($$SELECT public.upsert_ronda_equipos_scores('f9300000-0000-4000-8000-00000000000f', 'PARI03', '{"1": 4}'::jsonb)$$,
                           'P0003', NULL, 'el admin no anota en una ronda libre ajena');

SELECT pg_temp.como('a9300000-0000-4000-8000-000000000003');
SELECT pg_temp.debe_fallar($$SELECT public.upsert_ronda_equipos_scores('f9300000-0000-4000-8000-000000000001', 'PARI01', '{"2": 5}'::jsonb)$$,
                           'P0003', NULL, 'sin play.run no anota');
SELECT pg_temp.como('a9300000-0000-4000-8000-000000000004');
SELECT pg_temp.debe_fallar($$SELECT public.upsert_ronda_equipos_scores('f9300000-0000-4000-8000-000000000001', 'PARI01', '{"2": 5}'::jsonb)$$,
                           'P0003', NULL, 'el extraño no anota');

-- ── Liberar y reabrir ────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.debe_fallar($$SELECT public.liberar_equipo_de_ronda('PARI01', 'f9300000-0000-4000-8000-000000000002')$$,
                           'P0003', NULL, 'el extraño no libera');
SELECT pg_temp.debe_fallar($$SELECT public.reabrir_equipo_de_ronda('PARI01', 'f9300000-0000-4000-8000-000000000003')$$,
                           'P0003', 'equipo_de_otro_anotador', 'el extraño no reabre');
SELECT pg_temp.como('a9300000-0000-4000-8000-000000000002');
DO $$
BEGIN
  PERFORM public.liberar_equipo_de_ronda('PARI01', 'f9300000-0000-4000-8000-000000000002');
  IF (SELECT anotador_user_id FROM public.ronda_equipos WHERE id = 'f9300000-0000-4000-8000-000000000002') IS NOT NULL THEN
    RAISE EXCEPTION 'FALLA: el admin no liberó el equipo';
  END IF;
  PERFORM public.reabrir_equipo_de_ronda('PARI01', 'f9300000-0000-4000-8000-000000000003');
  IF (SELECT terminado_at FROM public.ronda_equipos WHERE id = 'f9300000-0000-4000-8000-000000000003') IS NOT NULL THEN
    RAISE EXCEPTION 'FALLA: el admin no reabrió el equipo';
  END IF;
  RAISE NOTICE 'OK el admin libera y reabre';
END $$;

-- ── Policies ─────────────────────────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE v_n int;
BEGIN
  INSERT INTO public.ronda_libre_jugadores (id, ronda_id, nombre) VALUES
    ('e9300000-0000-4000-8000-000000000003', 'c9300000-0000-4000-8000-000000000001', 'Tres');
  INSERT INTO public.ronda_equipos (id, ronda_id, nombre) VALUES
    ('f9300000-0000-4000-8000-000000000004', 'c9300000-0000-4000-8000-000000000001', 'Nuevo');
  INSERT INTO public.ronda_equipo_jugadores (equipo_id, jugador_id, orden) VALUES
    ('f9300000-0000-4000-8000-000000000004', 'e9300000-0000-4000-8000-000000000003', 0);
  INSERT INTO public.match_pairings (ronda_id, jugador_a_id, jugador_b_id) VALUES
    ('c9300000-0000-4000-8000-000000000001', 'e9300000-0000-4000-8000-000000000001', 'e9300000-0000-4000-8000-000000000002');
  UPDATE public.rondas_libres SET course_name = 'Cancha 2' WHERE id = 'c9300000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FALLA: el admin no actualizó la tarjeta'; END IF;
  UPDATE public.rondas_libres SET course_name = 'Pisada' WHERE id = 'c9300000-0000-4000-8000-000000000003';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALLA: el admin actualizó una ronda libre ajena'; END IF;
  DELETE FROM public.rondas_libres WHERE id = 'c9300000-0000-4000-8000-000000000003';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALLA: el admin borró una ronda libre ajena'; END IF;
  RAISE NOTICE 'OK el admin gestiona jugadores, equipos y pairings de la tarjeta';
END $$;
SELECT pg_temp.debe_fallar($$UPDATE public.rondas_libres SET creador_id = 'a9300000-0000-4000-8000-000000000002'
                             WHERE id = 'c9300000-0000-4000-8000-000000000001'$$,
                           '42501', 'creador_solo_servidor', 'el admin no se hace creador de la tarjeta');
-- La tarjeta cuelga de un grupo (FK sin cascada): el admin pasa la policy y lo frena la FK, como al creador.
SELECT pg_temp.debe_fallar($$DELETE FROM public.rondas_libres WHERE id = 'c9300000-0000-4000-8000-000000000001'$$,
                           '23503', NULL, 'el admin borra como el creador (lo frena la FK del grupo)');

SELECT pg_temp.como('a9300000-0000-4000-8000-000000000004');
SELECT pg_temp.debe_fallar($$INSERT INTO public.ronda_libre_jugadores (ronda_id, nombre)
                             VALUES ('c9300000-0000-4000-8000-000000000001', 'Intruso')$$,
                           '42501', NULL, 'el extraño no agrega jugadores');
SELECT pg_temp.debe_fallar($$INSERT INTO public.ronda_equipos (ronda_id, nombre)
                             VALUES ('c9300000-0000-4000-8000-000000000001', 'Intruso')$$,
                           '42501', NULL, 'el extraño no agrega equipos');
SELECT pg_temp.debe_fallar($$INSERT INTO public.match_pairings (ronda_id, jugador_a_id, jugador_b_id)
                             VALUES ('c9300000-0000-4000-8000-000000000001', 'e9300000-0000-4000-8000-000000000001',
                                     'e9300000-0000-4000-8000-000000000002')$$,
                           '42501', NULL, 'el extraño no agrega pairings');
DO $$
DECLARE v_n int;
BEGIN
  UPDATE public.rondas_libres SET course_name = 'Pisada' WHERE id = 'c9300000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALLA: el extraño actualizó la tarjeta'; END IF;
  DELETE FROM public.ronda_equipo_jugadores WHERE equipo_id = 'f9300000-0000-4000-8000-000000000004';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALLA: el extraño borró jugadores de un equipo'; END IF;
  DELETE FROM public.match_pairings WHERE ronda_id = 'c9300000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALLA: el extraño borró pairings'; END IF;
  RAISE NOTICE 'OK el extraño no gestiona la tarjeta';
END $$;

-- ── Ronda libre: idéntica a hoy ──────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.como('a9300000-0000-4000-8000-000000000005');
DO $$
DECLARE v_n int;
BEGIN
  UPDATE public.rondas_libres SET course_name = 'Cancha L' WHERE id = 'c9300000-0000-4000-8000-000000000003';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FALLA: el creador no actualizó su ronda libre'; END IF;
  DELETE FROM public.rondas_libres WHERE id = 'c9300000-0000-4000-8000-000000000003';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FALLA: el creador no borró su ronda libre'; END IF;
  RAISE NOTICE 'OK el creador de una ronda libre la actualiza y la borra';
END $$;
SELECT pg_temp.como('a9300000-0000-4000-8000-000000000001');
SELECT pg_temp.debe_fallar($$UPDATE public.rondas_libres SET creador_id = 'a9300000-0000-4000-8000-000000000005'
                             WHERE id = 'c9300000-0000-4000-8000-000000000001'$$,
                           '42501', 'creador_solo_servidor', 'el creador no cede la tarjeta');

RESET ROLE;
ROLLBACK;
