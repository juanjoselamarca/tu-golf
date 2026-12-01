-- Pruebas SQL de 20261201100000_tarjeta_de_torneo_un_anotador (LB Open: un solo anotador por tarjeta de torneo)
-- con ROLES REALES (anon / authenticated + su JWT), contra el Postgres desechable del check `esquema`
-- (scripts/ci/esquema.mjs), con todas las migraciones aplicadas.
--
-- Qué exige (plan .claude/planes/anotador-unico.md, PR1):
--   · el anotador vigente escribe (con p_turno NULL = app vieja, y con el turno vigente);
--   · el organizador que no tomó la tarjeta, un jugador ligado a su fila, un extraño y anon sobre la fila de un
--     invitado NO escriben (P0003 'tarjeta_de_otro_anotador'); tampoco el equipo ni los drives;
--   · tras el cambio, el anotador saliente no altera la tarjeta: recibe {"anotador_desactivado": true} y lo suyo
--     queda en ronda_libre_golpes_tardios solo en los hoyos que difieren (reemplazando lo anterior), sin tocar
--     ronda_libre_scores_orden; un drive suyo se rechaza;
--   · A→B→A: la cola de A con el turno viejo va a tardíos; con el turno vigente o NULL aplica; B pasa a tardíos;
--   · cambiar_anotador_de_grupo: solo el organizador (anon sin EXECUTE), p_esperado viejo → 'cambio', mismo
--     anotador → 'ok' sin subir el turno, anotador inexistente → P0004, grupo sin tarjeta → solo el grupo,
--     tarjeta cerrada → P0002;
--   · ronda cerrada → P0002 sin captura;
--   · ronda libre (sin torneo) y tarjeta de torneo sin admin_mode: idénticas a hoy;
--   · service_role salta la compuerta (corrección del admin);
--   · finalizar_ronda_libre: cierra solo el anotador vigente; el anterior que juega y el organizador que no tomó la
--     tarjeta reciben P0003 'tarjeta_de_otro_anotador' sin cambiar el estado; ronda libre, tarjeta sin anotador y
--     service_role cierran como hoy;
--   · authenticated y anon no leen la tabla nueva ni ejecutan la compuerta; anon no lee las columnas nuevas;
--     el creador no cambia el anotador por la tabla; las firmas viejas ya no existen.
--
-- Cada caso es un DO que lanza una excepción si el resultado no es el esperado (psql con ON_ERROR_STOP corta ahí y
-- el job queda rojo). Todo corre en una transacción que termina en ROLLBACK.

BEGIN;

-- ── Datos (como postgres) ────────────────────────────────────────────────────────────────────────────────────
-- O organizador (creador de las tarjetas), A y B anotadores, P jugador con cuenta, X extraño.
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a7d00000-0000-4000-8000-000000000001', 'organizador-anot@prueba.test', '{"name":"Organizador"}'),
  ('a7d00000-0000-4000-8000-000000000002', 'a-anot@prueba.test', '{"name":"Anotador A"}'),
  ('a7d00000-0000-4000-8000-000000000003', 'b-anot@prueba.test', '{"name":"Anotador B"}'),
  ('a7d00000-0000-4000-8000-000000000004', 'p-anot@prueba.test', '{"name":"Jugador P"}'),
  ('a7d00000-0000-4000-8000-000000000005', 'x-anot@prueba.test', '{"name":"Extraño"}');

INSERT INTO public.rondas_libres (id, codigo, course_name, fecha, creador_id, formato_juego, modo_juego, holes, estado,
                                  admin_mode, admin_user_id, anotadores_previos) VALUES
  -- T1: tarjeta de torneo (jugadores) con anotador A.
  ('b7d00000-0000-4000-8000-000000000001', 'ANOT01', 'Cancha', current_date, 'a7d00000-0000-4000-8000-000000000001',
   'stroke_play', 'gross', 18, 'en_curso', true, 'a7d00000-0000-4000-8000-000000000002', '{}'),
  -- T2: tarjeta de torneo de equipos (scramble con drives) con anotador A.
  ('b7d00000-0000-4000-8000-000000000002', 'ANOT02', 'Cancha', current_date, 'a7d00000-0000-4000-8000-000000000001',
   'scramble', 'neto', 18, 'en_curso', true, 'a7d00000-0000-4000-8000-000000000002', '{}'),
  -- L1: ronda libre (sin torneo) con marcador A.
  ('b7d00000-0000-4000-8000-000000000003', 'ANOT03', 'Cancha', current_date, 'a7d00000-0000-4000-8000-000000000001',
   'stroke_play', 'gross', 18, 'en_curso', true, 'a7d00000-0000-4000-8000-000000000002', '{}'),
  -- S1: tarjeta de torneo sin anotador (cada jugador anota su fila).
  ('b7d00000-0000-4000-8000-000000000004', 'ANOT04', 'Cancha', current_date, 'a7d00000-0000-4000-8000-000000000001',
   'stroke_play', 'gross', 18, 'en_curso', false, NULL, '{}'),
  -- C1: tarjeta de torneo cerrada; B fue anotador antes.
  ('b7d00000-0000-4000-8000-000000000005', 'ANOT05', 'Cancha', current_date, 'a7d00000-0000-4000-8000-000000000001',
   'stroke_play', 'gross', 18, 'finalizada', true, 'a7d00000-0000-4000-8000-000000000002',
   '{a7d00000-0000-4000-8000-000000000003}');

INSERT INTO public.ronda_libre_jugadores (id, ronda_id, nombre, user_id) VALUES
  ('c7d00000-0000-4000-8000-000000000011', 'b7d00000-0000-4000-8000-000000000001', 'Jugador P', 'a7d00000-0000-4000-8000-000000000004'),
  ('c7d00000-0000-4000-8000-000000000012', 'b7d00000-0000-4000-8000-000000000001', 'Invitado', NULL),
  ('c7d00000-0000-4000-8000-000000000031', 'b7d00000-0000-4000-8000-000000000003', 'Jugador P', 'a7d00000-0000-4000-8000-000000000004'),
  ('c7d00000-0000-4000-8000-000000000032', 'b7d00000-0000-4000-8000-000000000003', 'Invitado', NULL),
  ('c7d00000-0000-4000-8000-000000000041', 'b7d00000-0000-4000-8000-000000000004', 'Jugador P', 'a7d00000-0000-4000-8000-000000000004'),
  ('c7d00000-0000-4000-8000-000000000042', 'b7d00000-0000-4000-8000-000000000004', 'Invitado', NULL),
  ('c7d00000-0000-4000-8000-000000000051', 'b7d00000-0000-4000-8000-000000000005', 'Invitado', NULL);

INSERT INTO public.ronda_equipos (id, ronda_id, nombre, handicap_equipo, handicap_equipo_juego, handicap_origen, drive_jugadores) VALUES
  ('f7d00000-0000-4000-8000-000000000021', 'b7d00000-0000-4000-8000-000000000002', 'Pareja', 10, 10, 'comite', ARRAY['Uno', 'Dos']);

INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status) VALUES
  ('d7d00000-0000-4000-8000-000000000001', 'Torneo anotador', 'torneo-anotador', 'a7d00000-0000-4000-8000-000000000001', current_date, 'in_progress');
INSERT INTO public.tournament_groups (id, tournament_id, name, ronda_libre_id, anotador_user_id) VALUES
  ('e7d00000-0000-4000-8000-000000000001', 'd7d00000-0000-4000-8000-000000000001', 'G1', 'b7d00000-0000-4000-8000-000000000001', 'a7d00000-0000-4000-8000-000000000002'),
  ('e7d00000-0000-4000-8000-000000000002', 'd7d00000-0000-4000-8000-000000000001', 'G2', 'b7d00000-0000-4000-8000-000000000002', 'a7d00000-0000-4000-8000-000000000002'),
  ('e7d00000-0000-4000-8000-000000000004', 'd7d00000-0000-4000-8000-000000000001', 'G4', 'b7d00000-0000-4000-8000-000000000004', NULL),
  ('e7d00000-0000-4000-8000-000000000005', 'd7d00000-0000-4000-8000-000000000001', 'G5', 'b7d00000-0000-4000-8000-000000000005', 'a7d00000-0000-4000-8000-000000000002'),
  ('e7d00000-0000-4000-8000-000000000006', 'd7d00000-0000-4000-8000-000000000001', 'G6', NULL, NULL);

-- ── Esquema y privilegios (como postgres) ────────────────────────────────────────────────────────────────────
DO $$ BEGIN
  IF to_regprocedure('public.upsert_ronda_libre_scores(uuid,text,jsonb,bigint,uuid)') IS NOT NULL
     OR to_regprocedure('public.upsert_ronda_equipos_scores(uuid,text,jsonb,bigint,uuid)') IS NOT NULL
     OR to_regprocedure('public.marcar_drive_equipo(uuid,text,integer,smallint)') IS NOT NULL THEN
    RAISE EXCEPTION 'FALLA: quedó una firma vieja (PostgREST vería dos sobrecargas)';
  END IF;
  IF NOT has_function_privilege('anon', 'public.upsert_ronda_libre_scores(uuid,text,jsonb,bigint,uuid,integer)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.upsert_ronda_libre_scores(uuid,text,jsonb,bigint,uuid,integer)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.upsert_ronda_equipos_scores(uuid,text,jsonb,bigint,uuid,integer)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.upsert_ronda_equipos_scores(uuid,text,jsonb,bigint,uuid,integer)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.marcar_drive_equipo(uuid,text,integer,smallint,integer)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.marcar_drive_equipo(uuid,text,integer,smallint,integer)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.cambiar_anotador_de_grupo(uuid,uuid,uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.cambiar_anotador_de_grupo(uuid,uuid,uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.escritura_de_tarjeta_de_torneo(uuid,integer)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.escritura_de_tarjeta_de_torneo(uuid,integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALLA: los GRANT de las RPC no son los esperados';
  END IF;
  IF has_table_privilege('anon', 'public.ronda_libre_golpes_tardios', 'SELECT,INSERT,UPDATE,DELETE')
     OR has_table_privilege('authenticated', 'public.ronda_libre_golpes_tardios', 'SELECT,INSERT,UPDATE,DELETE')
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.ronda_libre_golpes_tardios'::regclass) THEN
    RAISE EXCEPTION 'FALLA: ronda_libre_golpes_tardios no es privada';
  END IF;
  IF (SELECT anotador_turno FROM public.rondas_libres WHERE id = 'b7d00000-0000-4000-8000-000000000001') IS DISTINCT FROM 0 THEN
    RAISE EXCEPTION 'FALLA: anotador_turno no nace en 0';
  END IF;
  RAISE NOTICE 'OK firmas viejas borradas, GRANT repetidos, tabla privada, turno nace en 0';
END $$;

DO $$ BEGIN
  INSERT INTO public.ronda_libre_golpes_tardios (ronda_id, jugador_id, equipo_id, hoyo, golpes, de_user_id)
  VALUES ('b7d00000-0000-4000-8000-000000000001', 'c7d00000-0000-4000-8000-000000000011',
          'f7d00000-0000-4000-8000-000000000021', 1, 4, 'a7d00000-0000-4000-8000-000000000002');
  RAISE EXCEPTION 'FALLA: un tardío aceptó jugador y equipo a la vez';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK un tardío es de una sola tarjeta -> 23514';
END $$;

-- ── anon ─────────────────────────────────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE anon;
SET LOCAL request.jwt.claims = '{"role":"anon"}';

DO $$ DECLARE d text; BEGIN
  PERFORM public.upsert_ronda_libre_scores('c7d00000-0000-4000-8000-000000000012', 'ANOT01', '{"1": 4}'::jsonb);
  RAISE EXCEPTION 'FALLA: anon escribió la fila de un invitado en una tarjeta de torneo con anotador';
EXCEPTION WHEN SQLSTATE 'P0003' THEN
  GET STACKED DIAGNOSTICS d = PG_EXCEPTION_DETAIL;
  IF d IS DISTINCT FROM 'tarjeta_de_otro_anotador' THEN RAISE EXCEPTION 'FALLA: DETAIL inesperado %', d; END IF;
  RAISE NOTICE 'OK anon no escribe al invitado de una tarjeta de torneo -> P0003 tarjeta_de_otro_anotador';
END $$;

DO $$ BEGIN
  PERFORM public.upsert_ronda_libre_scores('c7d00000-0000-4000-8000-000000000032', 'ANOT03', '{"1": 4}'::jsonb);
  PERFORM public.upsert_ronda_libre_scores('c7d00000-0000-4000-8000-000000000042', 'ANOT04', '{"1": 4}'::jsonb);
  RAISE NOTICE 'OK anon escribe al invitado en ronda libre y en tarjeta de torneo sin anotador (como hoy)';
END $$;

DO $$ BEGIN
  PERFORM 1 FROM public.ronda_libre_golpes_tardios;
  RAISE EXCEPTION 'FALLA: anon lee ronda_libre_golpes_tardios';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK anon no lee los tardíos -> 42501';
END $$;

DO $$ BEGIN
  PERFORM anotador_turno FROM public.rondas_libres LIMIT 1;
  RAISE EXCEPTION 'FALLA: anon lee anotador_turno';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK anon no lee anotador_turno -> 42501';
END $$;

DO $$ BEGIN
  PERFORM anotadores_previos FROM public.rondas_libres LIMIT 1;
  RAISE EXCEPTION 'FALLA: anon lee anotadores_previos';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK anon no lee anotadores_previos -> 42501';
END $$;

DO $$ BEGIN
  PERFORM public.cambiar_anotador_de_grupo('e7d00000-0000-4000-8000-000000000001', 'a7d00000-0000-4000-8000-000000000003',
                                           'a7d00000-0000-4000-8000-000000000002');
  RAISE EXCEPTION 'FALLA: anon ejecutó cambiar_anotador_de_grupo';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK anon no cambia el anotador -> 42501';
END $$;

RESET ROLE;

-- ── A, anotador vigente (turno 0) ────────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a7d00000-0000-4000-8000-000000000002","role":"authenticated"}';

DO $$ DECLARE r jsonb; BEGIN
  r := public.upsert_ronda_libre_scores('c7d00000-0000-4000-8000-000000000011', 'ANOT01', '{"1": 4}'::jsonb);
  IF r IS DISTINCT FROM '{"1": 4}'::jsonb THEN RAISE EXCEPTION 'FALLA: el anotador (p_turno NULL) no escribió: %', r; END IF;
  r := public.upsert_ronda_libre_scores('c7d00000-0000-4000-8000-000000000012', 'ANOT01', '{"1": 5}'::jsonb, NULL, NULL, 0);
  IF r IS DISTINCT FROM '{"1": 5}'::jsonb THEN RAISE EXCEPTION 'FALLA: el anotador (turno 0) no escribió: %', r; END IF;
  r := public.upsert_ronda_equipos_scores('f7d00000-0000-4000-8000-000000000021', 'ANOT02', '{"1": 4}'::jsonb, NULL, NULL, 0);
  IF r IS DISTINCT FROM '{"1": 4}'::jsonb THEN RAISE EXCEPTION 'FALLA: el anotador no escribió el equipo: %', r; END IF;
  r := public.marcar_drive_equipo('f7d00000-0000-4000-8000-000000000021', 'ANOT02', 1, 0::smallint);
  IF r IS DISTINCT FROM '{"1": 0}'::jsonb THEN RAISE EXCEPTION 'FALLA: el anotador no marcó el drive: %', r; END IF;
  RAISE NOTICE 'OK el anotador vigente escribe jugadores, equipo y drive (con p_turno NULL y con el vigente)';
END $$;

DO $$ BEGIN
  PERFORM public.cambiar_anotador_de_grupo('e7d00000-0000-4000-8000-000000000001', 'a7d00000-0000-4000-8000-000000000003',
                                           'a7d00000-0000-4000-8000-000000000002');
  RAISE EXCEPTION 'FALLA: el anotador (no organizador) cambió el anotador';
EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK solo el organizador cambia el anotador -> P0003';
END $$;

DO $$ BEGIN
  PERFORM 1 FROM public.ronda_libre_golpes_tardios;
  RAISE EXCEPTION 'FALLA: authenticated lee ronda_libre_golpes_tardios';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK authenticated no lee los tardíos -> 42501';
END $$;

DO $$ BEGIN
  PERFORM public.escritura_de_tarjeta_de_torneo('b7d00000-0000-4000-8000-000000000001', 0);
  RAISE EXCEPTION 'FALLA: authenticated ejecutó la compuerta';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK authenticated no ejecuta la compuerta -> 42501';
END $$;

RESET ROLE;

-- ── O, organizador que no tomó la tarjeta ────────────────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a7d00000-0000-4000-8000-000000000001","role":"authenticated"}';

DO $$ DECLARE d text; BEGIN
  PERFORM public.upsert_ronda_libre_scores('c7d00000-0000-4000-8000-000000000011', 'ANOT01', '{"2": 4}'::jsonb);
  RAISE EXCEPTION 'FALLA: el organizador escribió sin tomar la tarjeta';
EXCEPTION WHEN SQLSTATE 'P0003' THEN
  GET STACKED DIAGNOSTICS d = PG_EXCEPTION_DETAIL;
  IF d IS DISTINCT FROM 'tarjeta_de_otro_anotador' THEN RAISE EXCEPTION 'FALLA: DETAIL inesperado %', d; END IF;
  RAISE NOTICE 'OK el organizador no escribe la tarjeta que no tomó -> P0003';
END $$;

DO $$ BEGIN
  PERFORM public.upsert_ronda_equipos_scores('f7d00000-0000-4000-8000-000000000021', 'ANOT02', '{"2": 4}'::jsonb);
  RAISE EXCEPTION 'FALLA: el organizador escribió el equipo sin tomar la tarjeta';
EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK el organizador no escribe el equipo -> P0003';
END $$;

DO $$ BEGIN
  PERFORM public.marcar_drive_equipo('f7d00000-0000-4000-8000-000000000021', 'ANOT02', 2, 1::smallint);
  RAISE EXCEPTION 'FALLA: el organizador marcó un drive sin tomar la tarjeta';
EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK el organizador no marca drives -> P0003';
END $$;

-- El creador no puede saltarse la RPC escribiendo la ronda por la tabla (policy actualizar_ronda).
DO $$ BEGIN
  UPDATE public.rondas_libres SET admin_user_id = 'a7d00000-0000-4000-8000-000000000001'
  WHERE id = 'b7d00000-0000-4000-8000-000000000001';
  RAISE EXCEPTION 'FALLA: el creador cambió admin_user_id por la tabla';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK admin_user_id no se cambia por la tabla -> 42501';
END $$;

DO $$ BEGIN
  UPDATE public.rondas_libres SET anotador_turno = 7 WHERE id = 'b7d00000-0000-4000-8000-000000000001';
  RAISE EXCEPTION 'FALLA: el creador cambió anotador_turno por la tabla';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK anotador_turno no se cambia por la tabla -> 42501';
END $$;

DO $$ BEGIN
  UPDATE public.rondas_libres SET course_name = 'Cancha 2' WHERE id = 'b7d00000-0000-4000-8000-000000000001';
  IF NOT FOUND THEN RAISE EXCEPTION 'FALLA: el creador ya no actualiza otras columnas'; END IF;
  RAISE NOTICE 'OK el creador sigue actualizando las demás columnas';
END $$;

-- Ronda libre y tarjeta de torneo sin anotador: el creador escribe como hoy.
DO $$ BEGIN
  PERFORM public.upsert_ronda_libre_scores('c7d00000-0000-4000-8000-000000000031', 'ANOT03', '{"2": 4}'::jsonb);
  PERFORM public.upsert_ronda_libre_scores('c7d00000-0000-4000-8000-000000000041', 'ANOT04', '{"2": 4}'::jsonb);
  RAISE NOTICE 'OK el creador escribe en ronda libre y en tarjeta de torneo sin anotador (como hoy)';
END $$;

RESET ROLE;

-- ── P, jugador ligado a su fila ──────────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a7d00000-0000-4000-8000-000000000004","role":"authenticated"}';

DO $$ BEGIN
  PERFORM public.upsert_ronda_libre_scores('c7d00000-0000-4000-8000-000000000011', 'ANOT01', '{"2": 3}'::jsonb);
  RAISE EXCEPTION 'FALLA: el jugador escribió su fila en una tarjeta de torneo con anotador';
EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK el jugador ligado no escribe su fila -> P0003';
END $$;

DO $$ BEGIN
  PERFORM public.upsert_ronda_libre_scores('c7d00000-0000-4000-8000-000000000031', 'ANOT03', '{"3": 4}'::jsonb);
  PERFORM public.upsert_ronda_libre_scores('c7d00000-0000-4000-8000-000000000041', 'ANOT04', '{"3": 4}'::jsonb);
  RAISE NOTICE 'OK el jugador escribe su fila en ronda libre y en tarjeta de torneo sin anotador (como hoy)';
END $$;

RESET ROLE;

-- ── X, extraño ───────────────────────────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a7d00000-0000-4000-8000-000000000005","role":"authenticated"}';

DO $$ BEGIN
  PERFORM public.upsert_ronda_libre_scores('c7d00000-0000-4000-8000-000000000012', 'ANOT01', '{"2": 3}'::jsonb);
  RAISE EXCEPTION 'FALLA: un extraño escribió en una tarjeta de torneo con anotador';
EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK un extraño no escribe -> P0003';
END $$;

DO $$ BEGIN
  PERFORM public.upsert_ronda_libre_scores('c7d00000-0000-4000-8000-000000000031', 'ANOT03', '{"2": 3}'::jsonb);
  RAISE EXCEPTION 'FALLA: un extraño escribió la fila de P en una ronda libre';
EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK ronda libre: un extraño sigue sin escribir filas ajenas -> P0003';
END $$;

RESET ROLE;

-- ── O cambia el anotador A → B ───────────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a7d00000-0000-4000-8000-000000000001","role":"authenticated"}';

DO $$ DECLARE r jsonb; BEGIN
  -- p_esperado viejo (el panel creía que anotaba B): no cambia nada.
  r := public.cambiar_anotador_de_grupo('e7d00000-0000-4000-8000-000000000001', 'a7d00000-0000-4000-8000-000000000003',
                                        'a7d00000-0000-4000-8000-000000000003');
  IF r->>'estado' IS DISTINCT FROM 'cambio' OR r->>'anotador' IS DISTINCT FROM 'a7d00000-0000-4000-8000-000000000002' THEN
    RAISE EXCEPTION 'FALLA: p_esperado viejo no devolvió cambio: %', r;
  END IF;
  -- Mismo anotador: ok, sin subir el turno.
  r := public.cambiar_anotador_de_grupo('e7d00000-0000-4000-8000-000000000001', 'a7d00000-0000-4000-8000-000000000002',
                                        'a7d00000-0000-4000-8000-000000000002');
  IF r->>'estado' IS DISTINCT FROM 'ok' OR (r->>'turno')::int IS DISTINCT FROM 0 THEN
    RAISE EXCEPTION 'FALLA: mismo anotador no devolvió ok con turno 0: %', r;
  END IF;
  r := public.cambiar_anotador_de_grupo('e7d00000-0000-4000-8000-000000000001', 'a7d00000-0000-4000-8000-000000000003',
                                        'a7d00000-0000-4000-8000-000000000002');
  IF r->>'estado' IS DISTINCT FROM 'ok' OR (r->>'turno')::int IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION 'FALLA: el cambio A → B no devolvió ok con turno 1: %', r;
  END IF;
  r := public.cambiar_anotador_de_grupo('e7d00000-0000-4000-8000-000000000002', 'a7d00000-0000-4000-8000-000000000003',
                                        'a7d00000-0000-4000-8000-000000000002');
  IF r->>'estado' IS DISTINCT FROM 'ok' THEN RAISE EXCEPTION 'FALLA: el cambio del equipo no devolvió ok: %', r; END IF;
  -- Grupo sin tarjeta: solo el grupo, sin turno.
  r := public.cambiar_anotador_de_grupo('e7d00000-0000-4000-8000-000000000006', 'a7d00000-0000-4000-8000-000000000003', NULL);
  IF r->>'estado' IS DISTINCT FROM 'ok' OR r->'turno' IS DISTINCT FROM 'null'::jsonb THEN
    RAISE EXCEPTION 'FALLA: grupo sin tarjeta: %', r;
  END IF;
  RAISE NOTICE 'OK cambiar: p_esperado viejo -> cambio; mismo -> ok sin turno; A→B -> turno 1; grupo sin tarjeta -> ok';
END $$;

DO $$ BEGIN
  PERFORM public.cambiar_anotador_de_grupo('e7d00000-0000-4000-8000-000000000001', 'a7d00000-0000-4000-8000-0000000000ff',
                                           'a7d00000-0000-4000-8000-000000000003');
  RAISE EXCEPTION 'FALLA: cambiar aceptó un anotador sin perfil';
EXCEPTION WHEN SQLSTATE 'P0004' THEN RAISE NOTICE 'OK anotador sin perfil -> P0004';
END $$;

DO $$ BEGIN
  PERFORM public.cambiar_anotador_de_grupo('e7d00000-0000-4000-8000-000000000001', NULL, 'a7d00000-0000-4000-8000-000000000003');
  RAISE EXCEPTION 'FALLA: cambiar aceptó anotador NULL';
EXCEPTION WHEN SQLSTATE 'P0004' THEN RAISE NOTICE 'OK anotador NULL -> P0004';
END $$;

DO $$ BEGIN
  PERFORM public.cambiar_anotador_de_grupo('e7d00000-0000-4000-8000-000000000005', 'a7d00000-0000-4000-8000-000000000003',
                                           'a7d00000-0000-4000-8000-000000000002');
  RAISE EXCEPTION 'FALLA: cambiar tocó una tarjeta cerrada';
EXCEPTION WHEN SQLSTATE 'P0002' THEN RAISE NOTICE 'OK tarjeta cerrada -> P0002';
END $$;

RESET ROLE;

DO $$ BEGIN
  IF (SELECT row(admin_mode, admin_user_id, anotador_turno, anotadores_previos)::text FROM public.rondas_libres
      WHERE id = 'b7d00000-0000-4000-8000-000000000001')
     IS DISTINCT FROM row(true, 'a7d00000-0000-4000-8000-000000000003'::uuid, 1,
                          '{a7d00000-0000-4000-8000-000000000002}'::uuid[])::text
     OR (SELECT anotador_user_id FROM public.tournament_groups WHERE id = 'e7d00000-0000-4000-8000-000000000001')
        IS DISTINCT FROM 'a7d00000-0000-4000-8000-000000000003'
     OR (SELECT anotador_user_id FROM public.tournament_groups WHERE id = 'e7d00000-0000-4000-8000-000000000006')
        IS DISTINCT FROM 'a7d00000-0000-4000-8000-000000000003' THEN
    RAISE EXCEPTION 'FALLA: el cambio no dejó tarjeta y grupo como anotacionDeLaTarjeta(B)';
  END IF;
  RAISE NOTICE 'OK tras A → B: admin_mode, admin_user_id=B, turno 1, previos {A}, grupo con B';
END $$;

-- ── A desactivado: sus golpes van a tardíos, la tarjeta no cambia ────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a7d00000-0000-4000-8000-000000000002","role":"authenticated"}';

DO $$ DECLARE r jsonb; BEGIN
  -- Hoyo 1 distinto (7 vs 4) y hoyo 3 nuevo: los dos van a tardíos. Con orden por dispositivo: no se registra.
  r := public.upsert_ronda_libre_scores('c7d00000-0000-4000-8000-000000000011', 'ANOT01', '{"1": 7, "3": 4}'::jsonb,
                                        5, 'aaaaaaaa-0000-4000-8000-000000000001', 0);
  IF r IS DISTINCT FROM '{"anotador_desactivado": true}'::jsonb THEN RAISE EXCEPTION 'FALLA: sin centinela: %', r; END IF;
  -- Después anota el hoyo 1 igual a la tarjeta: su tardío del 1 se borra (ya no difiere). App vieja (p_turno NULL).
  r := public.upsert_ronda_libre_scores('c7d00000-0000-4000-8000-000000000011', 'ANOT01', '{"1": 4}'::jsonb);
  IF r IS DISTINCT FROM '{"anotador_desactivado": true}'::jsonb THEN RAISE EXCEPTION 'FALLA: sin centinela (NULL): %', r; END IF;
  -- Hoyo 3 otra vez, otro valor: reemplaza.
  r := public.upsert_ronda_libre_scores('c7d00000-0000-4000-8000-000000000011', 'ANOT01', '{"3": 5}'::jsonb, NULL, NULL, 0);
  r := public.upsert_ronda_equipos_scores('f7d00000-0000-4000-8000-000000000021', 'ANOT02', '{"1": 4, "2": 6}'::jsonb, NULL, NULL, 0);
  IF r IS DISTINCT FROM '{"anotador_desactivado": true}'::jsonb THEN RAISE EXCEPTION 'FALLA: equipo sin centinela: %', r; END IF;
  RAISE NOTICE 'OK el anotador desactivado recibe {"anotador_desactivado": true} (jugadores y equipo)';
END $$;

DO $$ DECLARE d text; BEGIN
  PERFORM public.marcar_drive_equipo('f7d00000-0000-4000-8000-000000000021', 'ANOT02', 2, 1::smallint, 0);
  RAISE EXCEPTION 'FALLA: el anotador desactivado marcó un drive';
EXCEPTION WHEN SQLSTATE 'P0003' THEN
  GET STACKED DIAGNOSTICS d = PG_EXCEPTION_DETAIL;
  IF d IS DISTINCT FROM 'tarjeta_de_otro_anotador' THEN RAISE EXCEPTION 'FALLA: DETAIL inesperado %', d; END IF;
  RAISE NOTICE 'OK el drive del desactivado se rechaza sin captura -> P0003';
END $$;

RESET ROLE;

DO $$ BEGIN
  IF (SELECT scores FROM public.ronda_libre_jugadores WHERE id = 'c7d00000-0000-4000-8000-000000000011') IS DISTINCT FROM '{"1": 4}'::jsonb
     OR (SELECT scores FROM public.ronda_equipos WHERE id = 'f7d00000-0000-4000-8000-000000000021') IS DISTINCT FROM '{"1": 4}'::jsonb
     OR (SELECT drives FROM public.ronda_equipos WHERE id = 'f7d00000-0000-4000-8000-000000000021') IS DISTINCT FROM '{"1": 0}'::jsonb THEN
    RAISE EXCEPTION 'FALLA: el anotador desactivado alteró la tarjeta';
  END IF;
  IF EXISTS (SELECT 1 FROM public.ronda_libre_scores_orden WHERE jugador_id = 'c7d00000-0000-4000-8000-000000000011') THEN
    RAISE EXCEPTION 'FALLA: el tardío registró orden por dispositivo';
  END IF;
  IF (SELECT jsonb_agg(jsonb_build_array(hoyo, golpes, de_user_id, turno) ORDER BY hoyo)
      FROM public.ronda_libre_golpes_tardios WHERE jugador_id = 'c7d00000-0000-4000-8000-000000000011')
     IS DISTINCT FROM '[[3, 5, "a7d00000-0000-4000-8000-000000000002", 0]]'::jsonb THEN
    RAISE EXCEPTION 'FALLA: tardíos del jugador inesperados: %', (SELECT jsonb_agg(t) FROM public.ronda_libre_golpes_tardios t);
  END IF;
  IF (SELECT jsonb_agg(jsonb_build_array(hoyo, golpes) ORDER BY hoyo)
      FROM public.ronda_libre_golpes_tardios WHERE equipo_id = 'f7d00000-0000-4000-8000-000000000021')
     IS DISTINCT FROM '[[2, 6]]'::jsonb THEN
    RAISE EXCEPTION 'FALLA: tardíos del equipo inesperados';
  END IF;
  RAISE NOTICE 'OK tarjeta intacta, sin orden por dispositivo; tardíos solo en hoyos distintos y reemplazados';
END $$;

-- ── B, anotador vigente (turno 1) ────────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a7d00000-0000-4000-8000-000000000003","role":"authenticated"}';

DO $$ DECLARE r jsonb; BEGIN
  r := public.upsert_ronda_libre_scores('c7d00000-0000-4000-8000-000000000011', 'ANOT01', '{"2": 5}'::jsonb, NULL, NULL, 1);
  IF r IS DISTINCT FROM '{"1": 4, "2": 5}'::jsonb THEN RAISE EXCEPTION 'FALLA: B (turno 1) no escribió: %', r; END IF;
  r := public.upsert_ronda_libre_scores('c7d00000-0000-4000-8000-000000000011', 'ANOT01', '{"4": 3}'::jsonb);
  IF r IS DISTINCT FROM '{"1": 4, "2": 5, "4": 3}'::jsonb THEN RAISE EXCEPTION 'FALLA: B (p_turno NULL) no escribió: %', r; END IF;
  r := public.upsert_ronda_equipos_scores('f7d00000-0000-4000-8000-000000000021', 'ANOT02', '{"2": 5}'::jsonb, NULL, NULL, 1);
  IF r IS DISTINCT FROM '{"1": 4, "2": 5}'::jsonb THEN RAISE EXCEPTION 'FALLA: B no escribió el equipo: %', r; END IF;
  RAISE NOTICE 'OK el anotador nuevo escribe (turno vigente y p_turno NULL)';
END $$;

-- B fue anotador de la tarjeta cerrada: P0002, sin captura.
DO $$ BEGIN
  PERFORM public.upsert_ronda_libre_scores('c7d00000-0000-4000-8000-000000000051', 'ANOT05', '{"1": 4}'::jsonb, NULL, NULL, 0);
  RAISE EXCEPTION 'FALLA: se escribió en una tarjeta cerrada';
EXCEPTION WHEN SQLSTATE 'P0002' THEN RAISE NOTICE 'OK tarjeta cerrada -> P0002';
END $$;

RESET ROLE;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.ronda_libre_golpes_tardios WHERE jugador_id = 'c7d00000-0000-4000-8000-000000000051') THEN
    RAISE EXCEPTION 'FALLA: la tarjeta cerrada capturó un tardío';
  END IF;
  RAISE NOTICE 'OK la tarjeta cerrada no captura';
END $$;

-- ── A → B → A ────────────────────────────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a7d00000-0000-4000-8000-000000000001","role":"authenticated"}';

DO $$ DECLARE r jsonb; BEGIN
  r := public.cambiar_anotador_de_grupo('e7d00000-0000-4000-8000-000000000001', 'a7d00000-0000-4000-8000-000000000002',
                                        'a7d00000-0000-4000-8000-000000000003');
  IF r->>'estado' IS DISTINCT FROM 'ok' OR (r->>'turno')::int IS DISTINCT FROM 2 THEN
    RAISE EXCEPTION 'FALLA: el cambio B → A no devolvió turno 2: %', r;
  END IF;
  RAISE NOTICE 'OK B → A, turno 2';
END $$;

RESET ROLE;

DO $$ BEGIN
  IF (SELECT anotadores_previos FROM public.rondas_libres WHERE id = 'b7d00000-0000-4000-8000-000000000001')
     IS DISTINCT FROM '{a7d00000-0000-4000-8000-000000000003}'::uuid[] THEN
    RAISE EXCEPTION 'FALLA: previos tras B → A no es {B}';
  END IF;
  RAISE NOTICE 'OK tras B → A: previos {B} (A deja de estar desactivado)';
END $$;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a7d00000-0000-4000-8000-000000000002","role":"authenticated"}';

DO $$ DECLARE r jsonb; BEGIN
  -- La cola vieja de A (turno 0) no pisa lo que anotó B.
  r := public.upsert_ronda_libre_scores('c7d00000-0000-4000-8000-000000000011', 'ANOT01', '{"2": 9}'::jsonb, NULL, NULL, 0);
  IF r IS DISTINCT FROM '{"anotador_desactivado": true}'::jsonb THEN RAISE EXCEPTION 'FALLA: turno viejo de A aplicó: %', r; END IF;
  r := public.upsert_ronda_libre_scores('c7d00000-0000-4000-8000-000000000011', 'ANOT01', '{"5": 4}'::jsonb, NULL, NULL, 2);
  IF r IS DISTINCT FROM '{"1": 4, "2": 5, "4": 3, "5": 4}'::jsonb THEN RAISE EXCEPTION 'FALLA: A (turno 2) no escribió: %', r; END IF;
  r := public.upsert_ronda_libre_scores('c7d00000-0000-4000-8000-000000000011', 'ANOT01', '{"6": 4}'::jsonb);
  IF r IS DISTINCT FROM '{"1": 4, "2": 5, "4": 3, "5": 4, "6": 4}'::jsonb THEN RAISE EXCEPTION 'FALLA: A (NULL) no escribió: %', r; END IF;
  RAISE NOTICE 'OK A → B → A: el turno viejo de A va a tardíos; el vigente y NULL aplican';
END $$;

RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a7d00000-0000-4000-8000-000000000003","role":"authenticated"}';

DO $$ DECLARE r jsonb; BEGIN
  r := public.upsert_ronda_libre_scores('c7d00000-0000-4000-8000-000000000011', 'ANOT01', '{"7": 4}'::jsonb, NULL, NULL, 1);
  IF r IS DISTINCT FROM '{"anotador_desactivado": true}'::jsonb THEN RAISE EXCEPTION 'FALLA: B desactivado aplicó: %', r; END IF;
  RAISE NOTICE 'OK B desactivado va a tardíos';
END $$;

RESET ROLE;

DO $$ BEGIN
  IF (SELECT jsonb_agg(jsonb_build_array(hoyo, golpes, de_user_id) ORDER BY hoyo)
      FROM public.ronda_libre_golpes_tardios WHERE jugador_id = 'c7d00000-0000-4000-8000-000000000011')
     IS DISTINCT FROM '[[2, 9, "a7d00000-0000-4000-8000-000000000002"], [3, 5, "a7d00000-0000-4000-8000-000000000002"],
                       [7, 4, "a7d00000-0000-4000-8000-000000000003"]]'::jsonb THEN
    RAISE EXCEPTION 'FALLA: tardíos tras A → B → A: %', (SELECT jsonb_agg(t) FROM public.ronda_libre_golpes_tardios t);
  END IF;
  RAISE NOTICE 'OK tardíos A → B → A: los de A con turno viejo y los de B';
END $$;

-- ── service_role salta la compuerta (corrección del admin, /api/admin/rondas-libres/[id]/scores) ─────────────
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';

DO $$ DECLARE r jsonb; BEGIN
  r := public.upsert_ronda_libre_scores('c7d00000-0000-4000-8000-000000000012', 'ANOT01', '{"8": 4}'::jsonb);
  IF r->'8' IS DISTINCT FROM '4'::jsonb THEN RAISE EXCEPTION 'FALLA: service_role no escribió: %', r; END IF;
  RAISE NOTICE 'OK service_role escribe la tarjeta de torneo';
END $$;

RESET ROLE;

-- ── Lo que quedó en las rondas de control (como postgres) ────────────────────────────────────────────────────
DO $$ BEGIN
  IF (SELECT scores FROM public.ronda_libre_jugadores WHERE id = 'c7d00000-0000-4000-8000-000000000031') IS DISTINCT FROM '{"2": 4, "3": 4}'::jsonb
     OR (SELECT scores FROM public.ronda_libre_jugadores WHERE id = 'c7d00000-0000-4000-8000-000000000041') IS DISTINCT FROM '{"2": 4, "3": 4}'::jsonb
     OR (SELECT scores FROM public.ronda_libre_jugadores WHERE id = 'c7d00000-0000-4000-8000-000000000032') IS DISTINCT FROM '{"1": 4}'::jsonb
     OR (SELECT scores FROM public.ronda_libre_jugadores WHERE id = 'c7d00000-0000-4000-8000-000000000042') IS DISTINCT FROM '{"1": 4}'::jsonb
     OR EXISTS (SELECT 1 FROM public.ronda_libre_golpes_tardios
                WHERE ronda_id IN ('b7d00000-0000-4000-8000-000000000003', 'b7d00000-0000-4000-8000-000000000004')) THEN
    RAISE EXCEPTION 'FALLA: ronda libre / tarjeta sin anotador no quedaron como hoy';
  END IF;
  RAISE NOTICE 'OK ronda libre y tarjeta de torneo sin anotador: escrituras de hoy, sin tardíos';
END $$;

-- ── Cierre (finalizar_ronda_libre) ───────────────────────────────────────────────────────────────────────────
-- Rondas propias (como postgres): K1 tarjeta de torneo con anotador B, donde A fue anotador y además juega;
-- K2 ronda libre con marcador B; K3 tarjeta de torneo sin anotador; K4 tarjeta de torneo con anotador B (service).
INSERT INTO public.rondas_libres (id, codigo, course_name, fecha, creador_id, formato_juego, modo_juego, holes, estado,
                                  admin_mode, admin_user_id, anotadores_previos, anotador_turno) VALUES
  ('b7d00000-0000-4000-8000-000000000011', 'ANOTK1', 'Cancha', current_date, 'a7d00000-0000-4000-8000-000000000001',
   'stroke_play', 'gross', 18, 'en_curso', true, 'a7d00000-0000-4000-8000-000000000003',
   '{a7d00000-0000-4000-8000-000000000002}', 1),
  ('b7d00000-0000-4000-8000-000000000012', 'ANOTK2', 'Cancha', current_date, 'a7d00000-0000-4000-8000-000000000001',
   'stroke_play', 'gross', 18, 'en_curso', true, 'a7d00000-0000-4000-8000-000000000003', '{}', 0),
  ('b7d00000-0000-4000-8000-000000000013', 'ANOTK3', 'Cancha', current_date, 'a7d00000-0000-4000-8000-000000000001',
   'stroke_play', 'gross', 18, 'en_curso', false, NULL, '{}', 0),
  ('b7d00000-0000-4000-8000-000000000014', 'ANOTK4', 'Cancha', current_date, 'a7d00000-0000-4000-8000-000000000001',
   'stroke_play', 'gross', 18, 'en_curso', true, 'a7d00000-0000-4000-8000-000000000003', '{}', 0);
INSERT INTO public.ronda_libre_jugadores (id, ronda_id, nombre, user_id) VALUES
  ('c7d00000-0000-4000-8000-000000000111', 'b7d00000-0000-4000-8000-000000000011', 'Anotador A', 'a7d00000-0000-4000-8000-000000000002'),
  ('c7d00000-0000-4000-8000-000000000112', 'b7d00000-0000-4000-8000-000000000011', 'Anotador B', 'a7d00000-0000-4000-8000-000000000003'),
  ('c7d00000-0000-4000-8000-000000000121', 'b7d00000-0000-4000-8000-000000000012', 'Jugador P', 'a7d00000-0000-4000-8000-000000000004'),
  ('c7d00000-0000-4000-8000-000000000131', 'b7d00000-0000-4000-8000-000000000013', 'Jugador P', 'a7d00000-0000-4000-8000-000000000004'),
  ('c7d00000-0000-4000-8000-000000000141', 'b7d00000-0000-4000-8000-000000000014', 'Invitado', NULL);
INSERT INTO public.tournament_groups (id, tournament_id, name, ronda_libre_id, anotador_user_id) VALUES
  ('e7d00000-0000-4000-8000-000000000011', 'd7d00000-0000-4000-8000-000000000001', 'K1', 'b7d00000-0000-4000-8000-000000000011', 'a7d00000-0000-4000-8000-000000000003'),
  ('e7d00000-0000-4000-8000-000000000013', 'd7d00000-0000-4000-8000-000000000001', 'K3', 'b7d00000-0000-4000-8000-000000000013', NULL),
  ('e7d00000-0000-4000-8000-000000000014', 'd7d00000-0000-4000-8000-000000000001', 'K4', 'b7d00000-0000-4000-8000-000000000014', 'a7d00000-0000-4000-8000-000000000003');
-- K4 completa: service_role salta la compuerta, pero no la regla de ronda completa (en main tampoco cierra una incompleta).
UPDATE public.ronda_libre_jugadores SET scores = (SELECT jsonb_object_agg(g::text, 4) FROM generate_series(1, 18) g)
 WHERE id = 'c7d00000-0000-4000-8000-000000000141';

-- A: anotador anterior que juega en la tarjeta (puede_anotar_ronda lo deja pasar) → no cierra.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a7d00000-0000-4000-8000-000000000002","role":"authenticated"}';
DO $$ DECLARE d text; BEGIN
  PERFORM public.finalizar_ronda_libre('ANOTK1');
  RAISE EXCEPTION 'FALLA: el anotador anterior que juega cerró la tarjeta de torneo';
EXCEPTION WHEN SQLSTATE 'P0003' THEN
  GET STACKED DIAGNOSTICS d = PG_EXCEPTION_DETAIL;
  IF d IS DISTINCT FROM 'tarjeta_de_otro_anotador' THEN RAISE EXCEPTION 'FALLA: DETAIL inesperado %', d; END IF;
  RAISE NOTICE 'OK el anotador anterior que juega no cierra -> P0003 tarjeta_de_otro_anotador';
END $$;
RESET ROLE;

-- O: organizador (creador de la tarjeta) que no la tomó → no cierra.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a7d00000-0000-4000-8000-000000000001","role":"authenticated"}';
DO $$ DECLARE d text; BEGIN
  PERFORM public.finalizar_ronda_libre('ANOTK1');
  RAISE EXCEPTION 'FALLA: el organizador que no tomó la tarjeta la cerró';
EXCEPTION WHEN SQLSTATE 'P0003' THEN
  GET STACKED DIAGNOSTICS d = PG_EXCEPTION_DETAIL;
  IF d IS DISTINCT FROM 'tarjeta_de_otro_anotador' THEN RAISE EXCEPTION 'FALLA: DETAIL inesperado %', d; END IF;
  RAISE NOTICE 'OK el organizador que no tomó la tarjeta no cierra -> P0003 tarjeta_de_otro_anotador';
END $$;
RESET ROLE;

DO $$ BEGIN
  IF (SELECT estado FROM public.rondas_libres WHERE id = 'b7d00000-0000-4000-8000-000000000011') IS DISTINCT FROM 'en_curso' THEN
    RAISE EXCEPTION 'FALLA: un cierre rechazado cambió el estado de la tarjeta';
  END IF;
  RAISE NOTICE 'OK los cierres rechazados no tocan el estado';
END $$;

-- P: jugador cierra la ronda libre y la tarjeta de torneo sin anotador, como hoy.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a7d00000-0000-4000-8000-000000000004","role":"authenticated"}';
DO $$ BEGIN
  IF public.finalizar_ronda_libre('ANOTK2') IS NOT TRUE THEN RAISE EXCEPTION 'FALLA: el jugador no cerró la ronda libre'; END IF;
  IF public.finalizar_ronda_libre('ANOTK3') IS NOT TRUE THEN
    RAISE EXCEPTION 'FALLA: el jugador no cerró la tarjeta de torneo sin anotador';
  END IF;
  RAISE NOTICE 'OK ronda libre y tarjeta de torneo sin anotador: el jugador cierra como hoy';
END $$;
RESET ROLE;

-- B: anotador vigente cierra; un segundo cierre devuelve false (ya cerrada), sin error.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a7d00000-0000-4000-8000-000000000003","role":"authenticated"}';
DO $$ BEGIN
  IF public.finalizar_ronda_libre('ANOTK1') IS NOT TRUE THEN RAISE EXCEPTION 'FALLA: el anotador vigente no cerró'; END IF;
  IF public.finalizar_ronda_libre('ANOTK1') IS NOT FALSE THEN RAISE EXCEPTION 'FALLA: el segundo cierre no dio false'; END IF;
  RAISE NOTICE 'OK el anotador vigente cierra la tarjeta de torneo';
END $$;
RESET ROLE;

-- Sin sesión sobre una tarjeta de torneo con anotador (completa): P0003 'sin sesión', no 'otro anotador'.
SET LOCAL ROLE anon;
SET LOCAL request.jwt.claims = '{"role":"anon"}';
DO $$ DECLARE d text; BEGIN
  PERFORM public.finalizar_ronda_libre('ANOTK4');
  RAISE EXCEPTION 'FALLA: anon cerró la tarjeta de torneo';
EXCEPTION WHEN SQLSTATE 'P0003' THEN
  GET STACKED DIAGNOSTICS d = PG_EXCEPTION_DETAIL;
  IF d IS DISTINCT FROM 'sin sesión' THEN RAISE EXCEPTION 'FALLA: DETAIL sin sesión inesperado %', d; END IF;
  RAISE NOTICE 'OK sin sesión no cierra -> P0003 sin sesión';
END $$;
RESET ROLE;

-- service_role cierra una tarjeta de torneo con anotador (como el cierre del torneo o el admin).
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';
DO $$ BEGIN
  IF public.finalizar_ronda_libre('ANOTK4') IS NOT TRUE THEN RAISE EXCEPTION 'FALLA: service_role no cerró'; END IF;
  RAISE NOTICE 'OK service_role cierra la tarjeta de torneo';
END $$;
RESET ROLE;

DO $$ BEGIN
  IF (SELECT array_agg(estado ORDER BY codigo) FROM public.rondas_libres WHERE codigo LIKE 'ANOTK_')
     IS DISTINCT FROM ARRAY['finalizada', 'finalizada', 'finalizada', 'finalizada'] THEN
    RAISE EXCEPTION 'FALLA: estados tras los cierres: %',
      (SELECT array_agg(codigo || '=' || estado ORDER BY codigo) FROM public.rondas_libres WHERE codigo LIKE 'ANOTK_');
  END IF;
  RAISE NOTICE 'OK las cuatro rondas de cierre quedaron finalizadas';
END $$;

ROLLBACK;
