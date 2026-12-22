-- Pruebas SQL de 20261220120000_llaves_match_play (llaves de match play, migración A) con ROLES REALES (anon /
-- authenticated + su JWT, service_role), contra el Postgres desechable del check `esquema`.
--
-- Qué exige:
--   · permisos: anon sin nada; authenticated lee y no escribe (42501); las dos funciones solo service_role,
--     SECURITY DEFINER con search_path fijo; RLS encendido;
--   · avanzar: el ganador queda en su lado del cruce siguiente CON su siembra; avanzar dos veces no cambia nada;
--     otro ganador = P0003; 'bye' o un ganador que no juega = 22023; cualquier decisión sin rival = 22023 (el cruce
--     desierto son dos adjudicaciones); un cruce siguiente ya decidido no recibe jugador (P0003); la final devuelve
--     cruce_siguiente NULL;
--   · deshacer: con golpes en la tarjeta del cruce siguiente = P0003, y también con solo un golpe tardío, un retiro,
--     la marca del primer golpe, una X, un puntito o una secuencia de juego (`tarjeta_jugada`, de 20261220140000); sin golpes saca al ganador y su siembra del
--     siguiente, suelta su grupo y lo devuelve;
--   · los CHECK y el guard rechazan lo que `llaveDesdeFilas` rechaza: a = b, bye fuera de ronda 1 o con dos
--     jugadores, ganador que no juega, jugador sin siembra, siembra fuera de 1..64, decisión desconocida, ganador sin
--     decisión, jugador de otro torneo, nadie en dos cruces de la misma ronda;
--   · un grupo de otro torneo = 23514; borrar un jugador que está en un cruce = 23503; borrar un grupo deja group_id
--     en NULL; borrar el torneo arrastra sus cruces, también los que tienen grupo.
-- Todo corre en una transacción que termina en ROLLBACK.

BEGIN;

-- ── Datos (como postgres) ────────────────────────────────────────────────────────────────────────────────────
-- 5 jugadores en un cuadro de 8 (siembras 6, 7 y 8 = bye). Orden de siembra de 8: [1,8,4,5,2,7,3,6].
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a9b00000-0000-4000-8000-000000000001', 'org-llave@prueba.test', '{"name":"Organizador"}'),
  ('a9b00000-0000-4000-8000-000000000011', 'j1-llave@prueba.test', '{"name":"Jugador 1"}'),
  ('a9b00000-0000-4000-8000-000000000012', 'j2-llave@prueba.test', '{"name":"Jugador 2"}'),
  ('a9b00000-0000-4000-8000-000000000013', 'j3-llave@prueba.test', '{"name":"Jugador 3"}'),
  ('a9b00000-0000-4000-8000-000000000014', 'j4-llave@prueba.test', '{"name":"Jugador 4"}'),
  ('a9b00000-0000-4000-8000-000000000015', 'j5-llave@prueba.test', '{"name":"Jugador 5"}'),
  ('a9b00000-0000-4000-8000-000000000017', 'j7-llave@prueba.test', '{"name":"Jugador 7"}'),
  ('a9b00000-0000-4000-8000-000000000018', 'j8-llave@prueba.test', '{"name":"Jugador 8"}'),
  ('a9b00000-0000-4000-8000-000000000019', 'j9-llave@prueba.test', '{"name":"Jugador 9"}');

INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status, bracket_mode) VALUES
  ('d9b00000-0000-4000-8000-000000000001', 'Llave', 'llave-prueba', 'a9b00000-0000-4000-8000-000000000001', current_date, 'in_progress', 'single_elimination'),
  ('d9b00000-0000-4000-8000-000000000002', 'Otro', 'llave-otro', 'a9b00000-0000-4000-8000-000000000001', current_date, 'open', NULL);

INSERT INTO public.players (id, tournament_id, player_name, handicap_at_registration, status, user_id) VALUES
  ('c9b00000-0000-4000-8000-000000000001', 'd9b00000-0000-4000-8000-000000000001', 'Jugador 1', 2, 'approved', 'a9b00000-0000-4000-8000-000000000011'),
  ('c9b00000-0000-4000-8000-000000000002', 'd9b00000-0000-4000-8000-000000000001', 'Jugador 2', 5, 'approved', 'a9b00000-0000-4000-8000-000000000012'),
  ('c9b00000-0000-4000-8000-000000000003', 'd9b00000-0000-4000-8000-000000000001', 'Jugador 3', 8, 'approved', 'a9b00000-0000-4000-8000-000000000013'),
  ('c9b00000-0000-4000-8000-000000000004', 'd9b00000-0000-4000-8000-000000000001', 'Jugador 4', 11, 'approved', 'a9b00000-0000-4000-8000-000000000014'),
  ('c9b00000-0000-4000-8000-000000000005', 'd9b00000-0000-4000-8000-000000000001', 'Jugador 5', 14, 'approved', 'a9b00000-0000-4000-8000-000000000015'),
  ('c9b00000-0000-4000-8000-000000000007', 'd9b00000-0000-4000-8000-000000000002', 'Jugador 7', 18, 'approved', 'a9b00000-0000-4000-8000-000000000017'),
  ('c9b00000-0000-4000-8000-000000000008', 'd9b00000-0000-4000-8000-000000000002', 'Jugador 8', 19, 'approved', 'a9b00000-0000-4000-8000-000000000018'),
  ('c9b00000-0000-4000-8000-000000000009', 'd9b00000-0000-4000-8000-000000000002', 'Jugador 9', 20, 'approved', 'a9b00000-0000-4000-8000-000000000019');

-- Ronda 1: 1-bye, 4-5, 2-bye, 3-bye. Ronda 2 ya trae a los que pasaron por bye (lo hace el armado, no avanzar_llave).
INSERT INTO public.tournament_bracket_matches
  (id, tournament_id, ronda, posicion, player_a_id, siembra_a, player_b_id, siembra_b, ganador_player_id, decision) VALUES
  ('f9b00000-0000-4000-8000-000000000010', 'd9b00000-0000-4000-8000-000000000001', 1, 0, 'c9b00000-0000-4000-8000-000000000001', 1, NULL, NULL, 'c9b00000-0000-4000-8000-000000000001', 'bye'),
  ('f9b00000-0000-4000-8000-000000000011', 'd9b00000-0000-4000-8000-000000000001', 1, 1, 'c9b00000-0000-4000-8000-000000000004', 4, 'c9b00000-0000-4000-8000-000000000005', 5, NULL, NULL),
  ('f9b00000-0000-4000-8000-000000000012', 'd9b00000-0000-4000-8000-000000000001', 1, 2, 'c9b00000-0000-4000-8000-000000000002', 2, NULL, NULL, 'c9b00000-0000-4000-8000-000000000002', 'bye'),
  ('f9b00000-0000-4000-8000-000000000013', 'd9b00000-0000-4000-8000-000000000001', 1, 3, 'c9b00000-0000-4000-8000-000000000003', 3, NULL, NULL, 'c9b00000-0000-4000-8000-000000000003', 'bye'),
  ('f9b00000-0000-4000-8000-000000000020', 'd9b00000-0000-4000-8000-000000000001', 2, 0, 'c9b00000-0000-4000-8000-000000000001', 1, NULL, NULL, NULL, NULL),
  ('f9b00000-0000-4000-8000-000000000021', 'd9b00000-0000-4000-8000-000000000001', 2, 1, 'c9b00000-0000-4000-8000-000000000002', 2, 'c9b00000-0000-4000-8000-000000000003', 3, NULL, NULL),
  ('f9b00000-0000-4000-8000-000000000030', 'd9b00000-0000-4000-8000-000000000001', 3, 0, NULL, NULL, NULL, NULL, NULL, NULL);

-- La tarjeta (grupo) que el PR 4 creará para la semifinal de arriba cuando esté completa.
INSERT INTO public.rondas_libres (id, codigo, course_name, fecha, creador_id, formato_juego, modo_juego, holes, estado) VALUES
  ('b9b00000-0000-4000-8000-000000000001', 'LLAV01', 'Cancha', current_date, 'a9b00000-0000-4000-8000-000000000001', 'match_play', 'neto', 18, 'en_curso');
INSERT INTO public.ronda_libre_jugadores (id, ronda_id, nombre, scores) VALUES
  ('e9b00000-0000-4000-8000-000000000001', 'b9b00000-0000-4000-8000-000000000001', 'Jugador 1', '{"1":4}');
INSERT INTO public.tournament_groups (id, tournament_id, name, ronda_libre_id, sort_order) VALUES
  ('e9b00000-0000-4000-8000-000000000101', 'd9b00000-0000-4000-8000-000000000001', 'Semifinal 1', 'b9b00000-0000-4000-8000-000000000001', 1);
-- Grupos sin tarjeta: uno de otro torneo, uno que se borra y uno que llega vivo al borrado del torneo.
INSERT INTO public.tournament_groups (id, tournament_id, name, sort_order) VALUES
  ('e9b00000-0000-4000-8000-000000000102', 'd9b00000-0000-4000-8000-000000000002', 'Ajeno', 1),
  ('e9b00000-0000-4000-8000-000000000103', 'd9b00000-0000-4000-8000-000000000001', 'Se borra', 2),
  ('e9b00000-0000-4000-8000-000000000104', 'd9b00000-0000-4000-8000-000000000001', 'Final', 3);

-- ── Permisos ─────────────────────────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE f text;
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.tournament_bracket_matches'::regclass) THEN
    RAISE EXCEPTION 'FALLA: tournament_bracket_matches sin RLS';
  END IF;
  IF has_table_privilege('anon', 'public.tournament_bracket_matches', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
     OR NOT has_table_privilege('authenticated', 'public.tournament_bracket_matches', 'SELECT')
     OR has_table_privilege('authenticated', 'public.tournament_bracket_matches', 'INSERT,UPDATE,DELETE,TRUNCATE')
     OR NOT has_table_privilege('service_role', 'public.tournament_bracket_matches', 'SELECT,INSERT,UPDATE,DELETE') THEN
    RAISE EXCEPTION 'FALLA: los permisos de tabla de tournament_bracket_matches no son los esperados';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'tournament_bracket_matches' AND cmd <> 'SELECT') THEN
    RAISE EXCEPTION 'FALLA: tournament_bracket_matches tiene una policy de escritura';
  END IF;
  FOREACH f IN ARRAY ARRAY['public.avanzar_llave(uuid,uuid,text,text,uuid)', 'public.deshacer_avance_llave(uuid)'] LOOP
    IF has_function_privilege('anon', f, 'EXECUTE') OR has_function_privilege('authenticated', f, 'EXECUTE')
       OR NOT has_function_privilege('service_role', f, 'EXECUTE') THEN
      RAISE EXCEPTION 'FALLA: % no es solo de service_role', f;
    END IF;
    IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = f::regprocedure)
       OR NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid = f::regprocedure AND 'search_path=""' = ANY (proconfig)) THEN
      RAISE EXCEPTION 'FALLA: % no es SECURITY DEFINER con search_path fijo', f;
    END IF;
    -- Contra el deadlock con el guard: el candado del torneo va antes del primer FOR UPDATE de fila.
    IF NOT (SELECT position('bloquear_llave(' IN prosrc) BETWEEN 1 AND position('FOR UPDATE' IN prosrc)
              FROM pg_proc WHERE oid = f::regprocedure) THEN
      RAISE EXCEPTION 'FALLA: % toma un FOR UPDATE antes del candado de la llave', f;
    END IF;
  END LOOP;
  -- Contra un golpe en vuelo: deshacer bloquea la tarjeta del cruce siguiente antes de mirar si tiene golpes.
  IF NOT (SELECT position('FROM public.rondas_libres WHERE id = v_card FOR UPDATE' IN prosrc)
                 BETWEEN 1 AND position('public.tarjeta_jugada(v_card)' IN prosrc)
            FROM pg_proc WHERE oid = 'public.deshacer_avance_llave(uuid)'::regprocedure) THEN
    RAISE EXCEPTION 'FALLA: deshacer mira los golpes sin bloquear la tarjeta';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid = 'public.bloquear_llave(uuid)'::regprocedure AND 'search_path=""' = ANY (proconfig)) THEN
    RAISE EXCEPTION 'FALLA: bloquear_llave sin search_path fijo';
  END IF;
  IF position('bloquear_llave(' IN (SELECT prosrc FROM pg_proc WHERE oid = 'public.tournament_bracket_matches_guard()'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'FALLA: el guard no toma el candado de la llave';
  END IF;
  IF has_function_privilege('anon', 'public.bloquear_llave(uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.bloquear_llave(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALLA: bloquear_llave quedó con EXECUTE para un cliente';
  END IF;
  IF has_function_privilege('anon', 'public.tournament_bracket_matches_guard()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.tournament_bracket_matches_guard()', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALLA: el guard de la llave quedó con EXECUTE para un cliente';
  END IF;
  RAISE NOTICE 'OK permisos: RLS, anon sin nada, authenticated solo SELECT, funciones solo service_role y DEFINER';
END $$;

-- ── authenticated lee y no escribe ───────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a9b00000-0000-4000-8000-000000000001","role":"authenticated"}';
DO $$ BEGIN
  IF (SELECT count(*) FROM public.tournament_bracket_matches WHERE tournament_id = 'd9b00000-0000-4000-8000-000000000001') <> 7 THEN
    RAISE EXCEPTION 'FALLA: authenticated no lee los 7 cruces';
  END IF;
  RAISE NOTICE 'OK authenticated (el organizador) lee la llave';
END $$;
DO $$ BEGIN
  INSERT INTO public.tournament_bracket_matches (tournament_id, ronda, posicion) VALUES ('d9b00000-0000-4000-8000-000000000002', 1, 0);
  RAISE EXCEPTION 'FALLA: authenticated insertó un cruce';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK authenticated: INSERT -> 42501';
END $$;
DO $$ BEGIN
  UPDATE public.tournament_bracket_matches SET ganador_player_id = 'c9b00000-0000-4000-8000-000000000005', decision = 'jugado'
   WHERE id = 'f9b00000-0000-4000-8000-000000000011';
  RAISE EXCEPTION 'FALLA: authenticated cambió un ganador';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK authenticated: UPDATE -> 42501';
END $$;
DO $$ BEGIN
  DELETE FROM public.tournament_bracket_matches WHERE id = 'f9b00000-0000-4000-8000-000000000011';
  RAISE EXCEPTION 'FALLA: authenticated borró un cruce';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK authenticated: DELETE -> 42501';
END $$;
DO $$ BEGIN
  PERFORM public.avanzar_llave('f9b00000-0000-4000-8000-000000000011', 'c9b00000-0000-4000-8000-000000000005', 'jugado', NULL, NULL);
  RAISE EXCEPTION 'FALLA: authenticated ejecutó avanzar_llave';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK authenticated: avanzar_llave -> 42501';
END $$;
DO $$ BEGIN
  PERFORM public.deshacer_avance_llave('f9b00000-0000-4000-8000-000000000010');
  RAISE EXCEPTION 'FALLA: authenticated ejecutó deshacer_avance_llave';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK authenticated: deshacer_avance_llave -> 42501';
END $$;
RESET ROLE;

SET LOCAL ROLE anon;
SET LOCAL request.jwt.claims = '{"role":"anon"}';
DO $$ BEGIN
  PERFORM 1 FROM public.tournament_bracket_matches LIMIT 1;
  RAISE EXCEPTION 'FALLA: anon leyó tournament_bracket_matches';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK anon: sin SELECT de tournament_bracket_matches -> 42501';
END $$;
RESET ROLE;

-- ── Avanzar (service_role) ───────────────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';

DO $$
DECLARE r jsonb; s public.tournament_bracket_matches%ROWTYPE;
BEGIN
  r := public.avanzar_llave('f9b00000-0000-4000-8000-000000000011', 'c9b00000-0000-4000-8000-000000000004', 'jugado', '3&2',
                            'a9b00000-0000-4000-8000-000000000001');
  IF r->>'cruce_siguiente' IS DISTINCT FROM 'f9b00000-0000-4000-8000-000000000020' OR (r->>'completo')::boolean IS NOT TRUE
     OR (r->>'cambio')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'FALLA: avanzar devolvió %', r;
  END IF;
  SELECT * INTO s FROM public.tournament_bracket_matches WHERE id = 'f9b00000-0000-4000-8000-000000000020';
  IF s.player_b_id IS DISTINCT FROM 'c9b00000-0000-4000-8000-000000000004' OR s.siembra_b IS DISTINCT FROM 4::smallint
     OR s.player_a_id IS DISTINCT FROM 'c9b00000-0000-4000-8000-000000000001' THEN
    RAISE EXCEPTION 'FALLA: el ganador (siembra 4) no quedó en el lado b de la semifinal 1: % / %', s.player_b_id, s.siembra_b;
  END IF;
  SELECT * INTO s FROM public.tournament_bracket_matches WHERE id = 'f9b00000-0000-4000-8000-000000000011';
  IF s.ganador_player_id IS DISTINCT FROM 'c9b00000-0000-4000-8000-000000000004' OR s.decision <> 'jugado' OR s.resultado <> '3&2'
     OR s.decidido_at IS NULL OR s.decidido_por IS DISTINCT FROM 'a9b00000-0000-4000-8000-000000000001' THEN
    RAISE EXCEPTION 'FALLA: el cruce no quedó decidido como se pidió';
  END IF;
  RAISE NOTICE 'OK avanzar: el ganador queda en el lado b del cruce siguiente con su siembra; completo';
END $$;

DO $$
DECLARE r jsonb; antes timestamptz; despues timestamptz;
BEGIN
  SELECT decidido_at INTO antes FROM public.tournament_bracket_matches WHERE id = 'f9b00000-0000-4000-8000-000000000011';
  r := public.avanzar_llave('f9b00000-0000-4000-8000-000000000011', 'c9b00000-0000-4000-8000-000000000004', 'walkover', NULL, NULL);
  SELECT decidido_at INTO despues FROM public.tournament_bracket_matches WHERE id = 'f9b00000-0000-4000-8000-000000000011';
  IF (r->>'cambio')::boolean IS NOT FALSE OR antes IS DISTINCT FROM despues
     OR (SELECT decision FROM public.tournament_bracket_matches WHERE id = 'f9b00000-0000-4000-8000-000000000011') <> 'jugado' THEN
    RAISE EXCEPTION 'FALLA: avanzar dos veces cambió algo: %', r;
  END IF;
  RAISE NOTICE 'OK avanzar dos veces con el mismo ganador no cambia nada';
END $$;

DO $$ BEGIN
  PERFORM public.avanzar_llave('f9b00000-0000-4000-8000-000000000011', 'c9b00000-0000-4000-8000-000000000005', 'jugado', NULL, NULL);
  RAISE EXCEPTION 'FALLA: avanzar aceptó otro ganador';
EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK avanzar con otro ganador -> P0003';
END $$;

DO $$ BEGIN
  PERFORM public.avanzar_llave('f9b00000-0000-4000-8000-000000000021', 'c9b00000-0000-4000-8000-000000000002', 'bye', NULL, NULL);
  RAISE EXCEPTION 'FALLA: avanzar aceptó un bye';
EXCEPTION WHEN SQLSTATE '22023' THEN RAISE NOTICE 'OK avanzar con decisión bye -> 22023';
END $$;

DO $$ BEGIN
  PERFORM public.avanzar_llave('f9b00000-0000-4000-8000-000000000021', 'c9b00000-0000-4000-8000-000000000004', 'jugado', NULL, NULL);
  RAISE EXCEPTION 'FALLA: avanzar aceptó un ganador que no juega el cruce';
EXCEPTION WHEN SQLSTATE '22023' THEN RAISE NOTICE 'OK avanzar con un ganador que no juega -> 22023';
END $$;

DO $$ BEGIN
  PERFORM public.avanzar_llave('f9b00000-0000-4000-8000-000000000021', 'c9b00000-0000-4000-8000-000000000002', 'inventada', NULL, NULL);
  RAISE EXCEPTION 'FALLA: avanzar aceptó una decisión desconocida';
EXCEPTION WHEN SQLSTATE '22023' THEN RAISE NOTICE 'OK avanzar con decisión desconocida -> 22023';
END $$;

-- ── Deshacer ─────────────────────────────────────────────────────────────────────────────────────────────────
-- La semifinal 1 (Jugador 1 vs Jugador 4) ya tiene su grupo, con un golpe anotado.
UPDATE public.tournament_bracket_matches SET group_id = 'e9b00000-0000-4000-8000-000000000101' WHERE id = 'f9b00000-0000-4000-8000-000000000020';
DO $$ BEGIN
  PERFORM public.deshacer_avance_llave('f9b00000-0000-4000-8000-000000000011');
  RAISE EXCEPTION 'FALLA: deshacer procedió con golpes en el cruce siguiente';
EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK deshacer con golpes en el cruce siguiente -> P0003';
END $$;

RESET ROLE;
UPDATE public.ronda_libre_jugadores SET scores = '{}' WHERE id = 'e9b00000-0000-4000-8000-000000000001';

-- Sin golpes en las filas, cualquier otro rastro de juego también frena (`tarjeta_jugada`, la misma definición que
-- `deshacer_tarjeta_del_cruce`). Cada caso corre en su sub-bloque: el P0003 deshace también su INSERT.
DO $$
DECLARE caso text[];
BEGIN
  FOREACH caso SLICE 1 IN ARRAY ARRAY[
    ['un golpe tardío en espera', $q$INSERT INTO public.ronda_libre_golpes_tardios (ronda_id, jugador_id, hoyo, golpes, de_user_id)
       VALUES ('b9b00000-0000-4000-8000-000000000001', 'e9b00000-0000-4000-8000-000000000001', 2, 5, 'a9b00000-0000-4000-8000-000000000001')$q$],
    ['un retiro', $q$INSERT INTO public.ronda_libre_retiros (ronda_id, jugador_id, desde_hoyo)
       VALUES ('b9b00000-0000-4000-8000-000000000001', 'e9b00000-0000-4000-8000-000000000001', 3)$q$],
    ['la marca del primer golpe', $q$INSERT INTO public.ronda_libre_primer_golpe (ronda_id) VALUES ('b9b00000-0000-4000-8000-000000000001')$q$],
    ['una X (bola levantada)', $q$UPDATE public.ronda_libre_jugadores SET fuera_del_hoyo = '{"2":true}' WHERE id = 'e9b00000-0000-4000-8000-000000000001'$q$],
    ['un puntito', $q$INSERT INTO public.ronda_libre_puntitos (ronda_id, jugador_id, hoyo, puntito_id)
       VALUES ('b9b00000-0000-4000-8000-000000000001', 'e9b00000-0000-4000-8000-000000000001', 1, 'sandy')$q$],
    ['una secuencia de juego', $q$INSERT INTO public.ronda_libre_juego_orden (ronda_id, clave, dispositivo, seq)
       VALUES ('b9b00000-0000-4000-8000-000000000001', 'x', gen_random_uuid(), 1)$q$]
  ] LOOP
    BEGIN
      EXECUTE caso[2];
      PERFORM public.deshacer_avance_llave('f9b00000-0000-4000-8000-000000000011');
      RAISE EXCEPTION 'FALLA: deshacer procedió con % en el cruce siguiente', caso[1];
    EXCEPTION WHEN SQLSTATE 'P0003' THEN
      IF SQLERRM NOT LIKE '%ya tiene golpes%' THEN
        RAISE EXCEPTION 'FALLA: deshacer con % dio otro P0003: %', caso[1], SQLERRM;
      END IF;
      RAISE NOTICE 'OK deshacer con % en el cruce siguiente -> P0003', caso[1];
    END;
  END LOOP;
END $$;
SET LOCAL ROLE service_role;

DO $$
DECLARE r jsonb; s public.tournament_bracket_matches%ROWTYPE;
BEGIN
  r := public.deshacer_avance_llave('f9b00000-0000-4000-8000-000000000011');
  IF r->>'grupo_liberado' IS DISTINCT FROM 'e9b00000-0000-4000-8000-000000000101' OR (r->>'cambio')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'FALLA: deshacer devolvió %', r;
  END IF;
  SELECT * INTO s FROM public.tournament_bracket_matches WHERE id = 'f9b00000-0000-4000-8000-000000000020';
  IF s.player_b_id IS NOT NULL OR s.siembra_b IS NOT NULL OR s.group_id IS NOT NULL
     OR s.player_a_id IS DISTINCT FROM 'c9b00000-0000-4000-8000-000000000001' THEN
    RAISE EXCEPTION 'FALLA: deshacer no dejó el cruce siguiente como antes';
  END IF;
  SELECT * INTO s FROM public.tournament_bracket_matches WHERE id = 'f9b00000-0000-4000-8000-000000000011';
  IF s.ganador_player_id IS NOT NULL OR s.decision IS NOT NULL OR s.resultado IS NOT NULL OR s.decidido_at IS NOT NULL THEN
    RAISE EXCEPTION 'FALLA: deshacer no borró la decisión del cruce';
  END IF;
  r := public.deshacer_avance_llave('f9b00000-0000-4000-8000-000000000011');
  IF (r->>'cambio')::boolean IS NOT FALSE THEN
    RAISE EXCEPTION 'FALLA: deshacer dos veces cambió algo';
  END IF;
  RAISE NOTICE 'OK deshacer sin golpes: saca al ganador y su siembra, suelta el grupo; dos veces no cambia nada';
END $$;

DO $$ BEGIN
  PERFORM public.deshacer_avance_llave('f9b00000-0000-4000-8000-000000000010');
  RAISE EXCEPTION 'FALLA: deshacer aceptó un bye';
EXCEPTION WHEN SQLSTATE '22023' THEN RAISE NOTICE 'OK deshacer un bye -> 22023';
END $$;

-- ── Toda decisión exige a los dos jugadores; la final ─────────────────────────────────────────────────────────
-- La semifinal 1 tiene solo a Jugador 1 (se deshizo el 4-5). Ni jugado ni walkover: un cruce decidido con un lado
-- vacío recibiría después al ganador del 4-5. El cruce desierto son dos adjudicaciones (el 4-5 a uno, luego walkover).
DO $$
DECLARE d text;
BEGIN
  FOREACH d IN ARRAY ARRAY['jugado', 'walkover', 'retiro', 'desempate'] LOOP
    BEGIN
      PERFORM public.avanzar_llave('f9b00000-0000-4000-8000-000000000020', 'c9b00000-0000-4000-8000-000000000001', d, NULL, NULL);
      RAISE EXCEPTION 'FALLA: avanzar aceptó % sin rival', d;
    EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
    END;
  END LOOP;
  RAISE NOTICE 'OK avanzar sin rival (jugado, walkover, retiro, desempate) -> 22023';
END $$;

DO $$
DECLARE r jsonb;
BEGIN
  -- Los dos de 4-5 se retiran: el comité adjudica el 4-5 a Jugador 5 (retiro de 4) y después walkover a Jugador 1.
  r := public.avanzar_llave('f9b00000-0000-4000-8000-000000000011', 'c9b00000-0000-4000-8000-000000000005', 'retiro', NULL, NULL);
  IF (r->>'completo')::boolean IS NOT TRUE OR NOT EXISTS (SELECT 1 FROM public.tournament_bracket_matches
       WHERE id = 'f9b00000-0000-4000-8000-000000000020' AND player_b_id = 'c9b00000-0000-4000-8000-000000000005' AND siembra_b = 5) THEN
    RAISE EXCEPTION 'FALLA: el retiro no dejó a Jugador 5 (siembra 5) en la semifinal 1: %', r;
  END IF;
  r := public.avanzar_llave('f9b00000-0000-4000-8000-000000000020', 'c9b00000-0000-4000-8000-000000000001', 'walkover', NULL, NULL);
  IF r->>'cruce_siguiente' IS DISTINCT FROM 'f9b00000-0000-4000-8000-000000000030' OR (r->>'completo')::boolean IS NOT FALSE THEN
    RAISE EXCEPTION 'FALLA: el walkover de la semifinal 1 devolvió %', r;
  END IF;
  r := public.avanzar_llave('f9b00000-0000-4000-8000-000000000021', 'c9b00000-0000-4000-8000-000000000003', 'desempate', 'D1', NULL);
  IF (r->>'completo')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'FALLA: la final no quedó completa: %', r;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tournament_bracket_matches WHERE id = 'f9b00000-0000-4000-8000-000000000030'
                   AND player_a_id = 'c9b00000-0000-4000-8000-000000000001' AND siembra_a = 1
                   AND player_b_id = 'c9b00000-0000-4000-8000-000000000003' AND siembra_b = 3) THEN
    RAISE EXCEPTION 'FALLA: la final no tiene a 1 (a) y 3 (b) con sus siembras';
  END IF;
  r := public.avanzar_llave('f9b00000-0000-4000-8000-000000000030', 'c9b00000-0000-4000-8000-000000000003', 'jugado', '1 up', NULL);
  IF r->'cruce_siguiente' <> 'null'::jsonb OR (r->>'cambio')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'FALLA: la final devolvió %', r;
  END IF;
  -- Idempotente aunque el cruce siguiente ya esté decidido: el mismo ganador ya está en su lado.
  r := public.avanzar_llave('f9b00000-0000-4000-8000-000000000021', 'c9b00000-0000-4000-8000-000000000003', 'desempate', 'D1', NULL);
  IF (r->>'cambio')::boolean IS NOT FALSE THEN
    RAISE EXCEPTION 'FALLA: repetir el avance con la final decidida cambió algo: %', r;
  END IF;
  RAISE NOTICE 'OK desierto en dos adjudicaciones (retiro + walkover), desempate, final; repetir con la final decidida = no-op';
END $$;

-- Defensa de avanzar_llave por si el CHECK decidido_con_rival faltara: un cruce siguiente decidido con un lado vacío
-- no recibe jugador (P0003). Se quita el CHECK dentro del bloque; el EXCEPTION lo devuelve.
RESET ROLE;
DO $$ BEGIN
  ALTER TABLE public.tournament_bracket_matches DROP CONSTRAINT tournament_bracket_matches_decidido_con_rival;
  INSERT INTO public.tournament_bracket_matches
    (id, tournament_id, ronda, posicion, player_a_id, siembra_a, player_b_id, siembra_b, ganador_player_id, decision) VALUES
    ('f9b00000-0000-4000-8000-000000000910', 'd9b00000-0000-4000-8000-000000000002', 1, 0, 'c9b00000-0000-4000-8000-000000000009', 1, 'c9b00000-0000-4000-8000-000000000008', 4, NULL, NULL),
    ('f9b00000-0000-4000-8000-000000000911', 'd9b00000-0000-4000-8000-000000000002', 1, 1, 'c9b00000-0000-4000-8000-000000000007', 2, NULL, NULL, 'c9b00000-0000-4000-8000-000000000007', 'bye'),
    ('f9b00000-0000-4000-8000-000000000920', 'd9b00000-0000-4000-8000-000000000002', 2, 0, NULL, NULL, 'c9b00000-0000-4000-8000-000000000007', 2, 'c9b00000-0000-4000-8000-000000000007', 'walkover');
  PERFORM public.avanzar_llave('f9b00000-0000-4000-8000-000000000910', 'c9b00000-0000-4000-8000-000000000009', 'jugado', NULL, NULL);
  RAISE EXCEPTION 'FALLA: avanzar metió un jugador en un cruce ya decidido';
EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK avanzar a un cruce siguiente ya decidido -> P0003 (defensa)';
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tournament_bracket_matches_decidido_con_rival') THEN
    RAISE EXCEPTION 'FALLA: el CHECK decidido_con_rival no volvió';
  END IF;
END $$;
SET LOCAL ROLE service_role;

DO $$ BEGIN
  PERFORM public.deshacer_avance_llave('f9b00000-0000-4000-8000-000000000020');
  RAISE EXCEPTION 'FALLA: deshacer procedió con el cruce siguiente decidido';
EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK deshacer con el cruce siguiente decidido -> P0003';
END $$;

-- ── CHECK y guard (espejo de llaveDesdeFilas) ────────────────────────────────────────────────────────────────
DO $$
DECLARE
  casos text[][] := ARRAY[
    ['a = b',                  $q$INSERT INTO public.tournament_bracket_matches (tournament_id, ronda, posicion, player_a_id, siembra_a, player_b_id, siembra_b) VALUES ('d9b00000-0000-4000-8000-000000000002', 1, 0, 'c9b00000-0000-4000-8000-000000000009', 1, 'c9b00000-0000-4000-8000-000000000009', 2)$q$, 'no_contra_si_mismo'],
    ['bye en ronda 2',         $q$INSERT INTO public.tournament_bracket_matches (tournament_id, ronda, posicion, player_a_id, siembra_a, ganador_player_id, decision) VALUES ('d9b00000-0000-4000-8000-000000000002', 2, 0, 'c9b00000-0000-4000-8000-000000000009', 1, 'c9b00000-0000-4000-8000-000000000009', 'bye')$q$, '_bye$'],
    ['bye con dos jugadores',  $q$UPDATE public.tournament_bracket_matches SET ganador_player_id = 'c9b00000-0000-4000-8000-000000000004', decision = 'bye' WHERE id = 'f9b00000-0000-4000-8000-000000000011'$q$, '_bye$'],
    ['walkover sin rival',     $q$UPDATE public.tournament_bracket_matches SET ganador_player_id = 'c9b00000-0000-4000-8000-000000000001', decision = 'walkover' WHERE id = 'f9b00000-0000-4000-8000-000000000010'$q$, 'decidido_con_rival'],
    ['ganador que no juega',   $q$UPDATE public.tournament_bracket_matches SET ganador_player_id = 'c9b00000-0000-4000-8000-000000000004', decision = 'walkover' WHERE id = 'f9b00000-0000-4000-8000-000000000020'$q$, 'ganador_juega'],
    ['jugador sin siembra',    $q$UPDATE public.tournament_bracket_matches SET siembra_a = NULL WHERE id = 'f9b00000-0000-4000-8000-000000000011'$q$, '_siembra_a$'],
    ['siembra sin jugador',    $q$UPDATE public.tournament_bracket_matches SET siembra_b = 9 WHERE id = 'f9b00000-0000-4000-8000-000000000010'$q$, '_siembra_b$'],
    ['siembra 65',             $q$UPDATE public.tournament_bracket_matches SET siembra_a = 65 WHERE id = 'f9b00000-0000-4000-8000-000000000011'$q$, 'siembra_a_check'],
    ['decisión desconocida',   $q$UPDATE public.tournament_bracket_matches SET decision = 'abandono' WHERE id = 'f9b00000-0000-4000-8000-000000000030'$q$, 'decision_check'],
    ['ganador sin decisión',   $q$UPDATE public.tournament_bracket_matches SET decision = NULL WHERE id = 'f9b00000-0000-4000-8000-000000000011'$q$, 'ganador_y_decision'],
    ['posición fuera',         $q$INSERT INTO public.tournament_bracket_matches (tournament_id, ronda, posicion) VALUES ('d9b00000-0000-4000-8000-000000000002', 2, 16)$q$, 'posicion_en_el_cuadro'],
    ['ronda 7',                $q$INSERT INTO public.tournament_bracket_matches (tournament_id, ronda, posicion) VALUES ('d9b00000-0000-4000-8000-000000000002', 7, 0)$q$, '(ronda_check|posicion_en_el_cuadro)'],
    ['modo de llave inválido', $q$UPDATE public.tournaments SET bracket_mode = 'round_robin' WHERE id = 'd9b00000-0000-4000-8000-000000000002'$q$, 'bracket_mode_check'],
    ['grupo de otro torneo',   $q$UPDATE public.tournament_bracket_matches SET group_id = 'e9b00000-0000-4000-8000-000000000102' WHERE id = 'f9b00000-0000-4000-8000-000000000030'$q$, 'grupo del cruce no es del torneo'],
    ['jugador de otro torneo', $q$INSERT INTO public.tournament_bracket_matches (tournament_id, ronda, posicion, player_a_id, siembra_a) VALUES ('d9b00000-0000-4000-8000-000000000002', 1, 0, 'c9b00000-0000-4000-8000-000000000001', 1)$q$, 'no es del torneo']
  ];
  i int;
  v_c text;
  v_m text;
BEGIN
  -- Cada caso tiene que caer en SU constraint (o en el mensaje del guard), no en otro CHECK cualquiera.
  FOR i IN 1 .. array_length(casos, 1) LOOP
    BEGIN
      EXECUTE casos[i][2];
      RAISE EXCEPTION 'FALLA: el esquema aceptó %', casos[i][1];
    EXCEPTION WHEN check_violation THEN
      GET STACKED DIAGNOSTICS v_c = CONSTRAINT_NAME, v_m = MESSAGE_TEXT;
      IF NOT (COALESCE(NULLIF(v_c, ''), v_m) ~ casos[i][3]) THEN
        RAISE EXCEPTION 'FALLA: % cayó en otra regla: % / %', casos[i][1], v_c, v_m;
      END IF;
    END;
  END LOOP;
  RAISE NOTICE 'OK los CHECK rechazan a = b, bye inválido, ganador que no juega, siembras, decisión, posición, modo y otro torneo';
END $$;

DO $$ BEGIN
  INSERT INTO public.tournament_bracket_matches (tournament_id, ronda, posicion, player_a_id, siembra_a)
  VALUES ('d9b00000-0000-4000-8000-000000000001', 1, 4, 'c9b00000-0000-4000-8000-000000000004', 4);
  RAISE EXCEPTION 'FALLA: un jugador quedó en dos cruces de la ronda 1';
EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'OK nadie en dos cruces de la misma ronda -> 23505';
END $$;

-- ── Borrados que tocan la llave ──────────────────────────────────────────────────────────────────────────────
DO $$ BEGIN
  DELETE FROM public.players WHERE id = 'c9b00000-0000-4000-8000-000000000002';
  RAISE EXCEPTION 'FALLA: se borró un jugador que está en la llave';
EXCEPTION WHEN foreign_key_violation THEN RAISE NOTICE 'OK borrar un jugador que está en un cruce -> 23503';
END $$;

DO $$ BEGIN
  UPDATE public.tournament_bracket_matches SET group_id = 'e9b00000-0000-4000-8000-000000000103' WHERE id = 'f9b00000-0000-4000-8000-000000000021';
  DELETE FROM public.tournament_groups WHERE id = 'e9b00000-0000-4000-8000-000000000103';
  IF (SELECT group_id FROM public.tournament_bracket_matches WHERE id = 'f9b00000-0000-4000-8000-000000000021') IS NOT NULL THEN
    RAISE EXCEPTION 'FALLA: borrar el grupo no dejó group_id en NULL';
  END IF;
  RAISE NOTICE 'OK borrar el grupo de un cruce deja su group_id en NULL';
END $$;

-- Al borrado del torneo llegan cruces con grupo (cascade a grupos -> SET NULL -> guard).
UPDATE public.tournament_bracket_matches SET group_id = 'e9b00000-0000-4000-8000-000000000101' WHERE id = 'f9b00000-0000-4000-8000-000000000020';
UPDATE public.tournament_bracket_matches SET group_id = 'e9b00000-0000-4000-8000-000000000104' WHERE id = 'f9b00000-0000-4000-8000-000000000030';

-- ── Borrar el torneo arrastra la llave ───────────────────────────────────────────────────────────────────────
RESET ROLE;
DELETE FROM public.tournaments WHERE id = 'd9b00000-0000-4000-8000-000000000001';
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.tournament_bracket_matches WHERE tournament_id = 'd9b00000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'FALLA: quedaron cruces de un torneo borrado';
  END IF;
  RAISE NOTICE 'OK borrar el torneo borra sus cruces (y sus jugadores) sin choque de FK';
END $$;

ROLLBACK;
