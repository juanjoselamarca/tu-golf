-- Pruebas SQL de 20261207100000_golpes_tardios_del_torneo («Hoyos que llegaron tarde», LB Open 10-dic) con ROLES
-- REALES (anon / authenticated + su JWT), contra el Postgres desechable del check `esquema`.
--
-- Qué exige:
--   · los tardíos nacen por el camino real (el anotador desactivado llama a upsert_*_scores);
--   · leer y resolver: solo el organizador del torneo (anotador vigente, extraño → P0003; anon sin EXECUTE);
--   · la lectura trae lo que llegó, lo que hay ahora, quién lo anotó y las filas completas de la tarjeta;
--   · usar aplica por la misma escritura que el upsert (jugadores y equipos) y borra lo resuelto; repetir no hace nada;
--   · descartar no toca la tarjeta y vale con la tarjeta cerrada; usar con la tarjeta cerrada → P0002;
--   · un hoyo dado (CONCEDE -1) o un equipo terminado no se reabren: P0003 con su motivo y nada se aplica;
--   · lo de otro teléfono en la misma tarjeta no se toca; una ronda que no es de torneo → P0001.
-- Todo corre en una transacción que termina en ROLLBACK.

BEGIN;

-- ── Datos (como postgres) ────────────────────────────────────────────────────────────────────────────────────
-- O organizador, A anotador desactivado, B anotador vigente, X extraño (organiza otro torneo), C otro teléfono viejo.
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a8e00000-0000-4000-8000-000000000001', 'org-tardios@prueba.test', '{"name":"Organizador"}'),
  ('a8e00000-0000-4000-8000-000000000002', 'a-tardios@prueba.test', '{"name":"Diego"}'),
  ('a8e00000-0000-4000-8000-000000000003', 'b-tardios@prueba.test', '{"name":"Anotador B"}'),
  ('a8e00000-0000-4000-8000-000000000004', 'x-tardios@prueba.test', '{"name":"Extraño"}'),
  ('a8e00000-0000-4000-8000-000000000005', 'c-tardios@prueba.test', '{"name":"Otro viejo"}');

-- T1 jugadores y T2 equipos: tarjetas de torneo cuyo anotador pasó de A (y C) a B. L1: ronda libre sin torneo.
INSERT INTO public.rondas_libres (id, codigo, course_name, fecha, creador_id, formato_juego, modo_juego, holes, estado,
                                  admin_mode, admin_user_id, anotador_turno, anotadores_previos) VALUES
  ('b8e00000-0000-4000-8000-000000000001', 'TARD01', 'Cancha', current_date, 'a8e00000-0000-4000-8000-000000000001',
   'stroke_play', 'gross', 18, 'en_curso', true, 'a8e00000-0000-4000-8000-000000000003', 2,
   '{a8e00000-0000-4000-8000-000000000002,a8e00000-0000-4000-8000-000000000005}'),
  ('b8e00000-0000-4000-8000-000000000002', 'TARD02', 'Cancha', current_date, 'a8e00000-0000-4000-8000-000000000001',
   'scramble', 'neto', 18, 'en_curso', true, 'a8e00000-0000-4000-8000-000000000003', 1,
   '{a8e00000-0000-4000-8000-000000000002}'),
  ('b8e00000-0000-4000-8000-000000000003', 'TARD03', 'Cancha', current_date, 'a8e00000-0000-4000-8000-000000000001',
   'stroke_play', 'gross', 18, 'en_curso', false, NULL, 0, '{}');

INSERT INTO public.ronda_libre_jugadores (id, ronda_id, nombre, user_id, scores) VALUES
  ('c8e00000-0000-4000-8000-000000000011', 'b8e00000-0000-4000-8000-000000000001', 'Pérez', NULL, '{"5":4}'),
  ('c8e00000-0000-4000-8000-000000000012', 'b8e00000-0000-4000-8000-000000000001', 'Ross', NULL, '{"5":5}');

INSERT INTO public.ronda_equipos (id, ronda_id, nombre, handicap_equipo, handicap_equipo_juego, handicap_origen) VALUES
  ('f8e00000-0000-4000-8000-000000000021', 'b8e00000-0000-4000-8000-000000000002', 'Pareja', 10, 10, 'comite');

INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status) VALUES
  ('d8e00000-0000-4000-8000-000000000001', 'Torneo tardíos', 'torneo-tardios', 'a8e00000-0000-4000-8000-000000000001', current_date, 'in_progress'),
  ('d8e00000-0000-4000-8000-000000000002', 'Torneo ajeno', 'torneo-ajeno-tardios', 'a8e00000-0000-4000-8000-000000000004', current_date, 'in_progress');
INSERT INTO public.tournament_groups (id, tournament_id, name, ronda_libre_id, anotador_user_id, sort_order) VALUES
  ('e8e00000-0000-4000-8000-000000000001', 'd8e00000-0000-4000-8000-000000000001', 'Salida 2', 'b8e00000-0000-4000-8000-000000000001', 'a8e00000-0000-4000-8000-000000000003', 2),
  ('e8e00000-0000-4000-8000-000000000002', 'd8e00000-0000-4000-8000-000000000001', 'Salida 3', 'b8e00000-0000-4000-8000-000000000002', 'a8e00000-0000-4000-8000-000000000003', 3);

-- ── Privilegios ──────────────────────────────────────────────────────────────────────────────────────────────
DO $$ BEGIN
  IF has_function_privilege('anon', 'public.golpes_tardios_del_torneo(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.golpes_tardios_del_torneo(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.resolver_golpes_tardios(uuid,uuid,boolean)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.resolver_golpes_tardios(uuid,uuid,boolean)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALLA: los GRANT de las RPC de tardíos no son los esperados';
  END IF;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.resolver_golpes_tardios(uuid,uuid,boolean)'::regprocedure)
     OR NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.golpes_tardios_del_torneo(uuid)'::regprocedure)
     OR NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid = 'public.resolver_golpes_tardios(uuid,uuid,boolean)'::regprocedure
                    AND 'search_path=public' = ANY (proconfig)) THEN
    RAISE EXCEPTION 'FALLA: las RPC de tardíos no son SECURITY DEFINER con search_path fijo';
  END IF;
  RAISE NOTICE 'OK privilegios: anon sin EXECUTE, authenticated con EXECUTE, SECURITY DEFINER';
END $$;

SET LOCAL ROLE authenticated;

-- ── Los tardíos nacen por el camino real ──────────────────────────────────────────────────────────────────────
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000002","role":"authenticated"}';
DO $$
DECLARE v jsonb;
BEGIN
  v := public.upsert_ronda_libre_scores('c8e00000-0000-4000-8000-000000000011', 'TARD01', '{"5":4,"6":4}');
  IF v <> '{"anotador_desactivado":true}'::jsonb THEN RAISE EXCEPTION 'FALLA: A no quedó desactivado: %', v; END IF;
  PERFORM public.upsert_ronda_libre_scores('c8e00000-0000-4000-8000-000000000012', 'TARD01', '{"5":4,"6":3}');
  v := public.upsert_ronda_equipos_scores('f8e00000-0000-4000-8000-000000000021', 'TARD02', '{"3":4}');
  IF v <> '{"anotador_desactivado":true}'::jsonb THEN RAISE EXCEPTION 'FALLA: A no quedó desactivado (equipo): %', v; END IF;
  RAISE NOTICE 'OK tardíos creados por upsert del anotador desactivado';
END $$;
-- C, otro teléfono viejo, deja lo suyo en la misma tarjeta: resolver lo de A no lo toca.
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000005","role":"authenticated"}';
SELECT public.upsert_ronda_libre_scores('c8e00000-0000-4000-8000-000000000011', 'TARD01', '{"6":7}');

-- ── Solo el organizador ──────────────────────────────────────────────────────────────────────────────────────
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000004","role":"authenticated"}';
DO $$ BEGIN
  PERFORM public.golpes_tardios_del_torneo('d8e00000-0000-4000-8000-000000000001');
  RAISE EXCEPTION 'FALLA: un extraño leyó los tardíos';
EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK extraño (organiza otro torneo) no lee -> P0003';
END $$;
DO $$ BEGIN
  PERFORM public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000001', 'a8e00000-0000-4000-8000-000000000002', true);
  RAISE EXCEPTION 'FALLA: un extraño resolvió los tardíos';
EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK extraño no resuelve -> P0003';
END $$;
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000003","role":"authenticated"}';
DO $$ BEGIN
  PERFORM public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000001', 'a8e00000-0000-4000-8000-000000000002', false);
  RAISE EXCEPTION 'FALLA: el anotador vigente (no organizador) resolvió';
EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK anotador vigente no resuelve -> P0003';
END $$;

-- ── Lectura (organizador) ────────────────────────────────────────────────────────────────────────────────────
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000001","role":"authenticated"}';
DO $$
DECLARE v jsonb; f jsonb;
BEGIN
  v := public.golpes_tardios_del_torneo('d8e00000-0000-4000-8000-000000000001');
  -- A: Pérez 6, Ross 5 y 6 (Pérez 5 era igual: no se guarda), Pareja 3. C: Pérez 6.
  IF jsonb_array_length(v -> 'filas') <> 5 THEN RAISE EXCEPTION 'FALLA: filas esperadas 5: %', v -> 'filas'; END IF;
  SELECT x INTO f FROM jsonb_array_elements(v -> 'filas') x
  WHERE x ->> 'nombre' = 'Ross' AND (x ->> 'hoyo')::int = 5;
  IF f IS NULL OR (f ->> 'golpes')::int <> 4 OR (f ->> 'golpes_actuales')::int <> 5
     OR f ->> 'de_nombre' <> 'Diego' OR f ->> 'grupo_nombre' <> 'Salida 2' OR f ->> 'ronda_estado' <> 'en_curso'
     OR f ->> 'de_user_id' <> 'a8e00000-0000-4000-8000-000000000002' OR f ->> 'llego_at' IS NULL THEN
    RAISE EXCEPTION 'FALLA: fila Ross 5: %', f;
  END IF;
  SELECT x INTO f FROM jsonb_array_elements(v -> 'filas') x
  WHERE x ->> 'nombre' = 'Ross' AND (x ->> 'hoyo')::int = 6;
  IF f IS NULL OR f -> 'golpes_actuales' IS DISTINCT FROM 'null'::jsonb THEN RAISE EXCEPTION 'FALLA: hoyo vacío: %', f; END IF;
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v -> 'filas') x
                 WHERE x ->> 'equipo_id' = 'f8e00000-0000-4000-8000-000000000021' AND x ->> 'nombre' = 'Pareja') THEN
    RAISE EXCEPTION 'FALLA: falta la fila del equipo';
  END IF;
  IF jsonb_array_length(v -> 'tarjetas') <> 3 THEN RAISE EXCEPTION 'FALLA: tarjetas esperadas 3: %', v -> 'tarjetas'; END IF;
  RAISE NOTICE 'OK lectura: llegó, ahora, quién, grupo y tarjetas completas';
END $$;
DO $$ BEGIN
  PERFORM public.golpes_tardios_del_torneo('d8e00000-0000-4000-8000-0000000000ff');
  RAISE EXCEPTION 'FALLA: torneo inexistente no falló';
EXCEPTION WHEN SQLSTATE 'P0001' THEN RAISE NOTICE 'OK torneo inexistente -> P0001';
END $$;
DO $$ BEGIN
  PERFORM public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000003', 'a8e00000-0000-4000-8000-000000000002', false);
  RAISE EXCEPTION 'FALLA: una ronda sin torneo no falló';
EXCEPTION WHEN SQLSTATE 'P0001' THEN RAISE NOTICE 'OK ronda que no es de torneo -> P0001';
END $$;

-- ── Usar ─────────────────────────────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE v jsonb;
BEGIN
  v := public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000001', 'a8e00000-0000-4000-8000-000000000002', true);
  IF v <> '{"estado":"usado","filas":3}'::jsonb THEN RAISE EXCEPTION 'FALLA: usar devolvió %', v; END IF;
  v := public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000002', 'a8e00000-0000-4000-8000-000000000002', true);
  IF v <> '{"estado":"usado","filas":1}'::jsonb THEN RAISE EXCEPTION 'FALLA: usar (equipo) devolvió %', v; END IF;
  v := public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000001', 'a8e00000-0000-4000-8000-000000000002', true);
  IF v <> '{"estado":"nada","filas":0}'::jsonb THEN RAISE EXCEPTION 'FALLA: repetir devolvió %', v; END IF;
  RAISE NOTICE 'OK usar: aplica jugadores y equipo; repetir no hace nada';
END $$;

RESET ROLE;
DO $$ BEGIN
  IF (SELECT scores FROM public.ronda_libre_jugadores WHERE id = 'c8e00000-0000-4000-8000-000000000011') <> '{"5":4,"6":4}'::jsonb
     OR (SELECT scores FROM public.ronda_libre_jugadores WHERE id = 'c8e00000-0000-4000-8000-000000000012') <> '{"5":4,"6":3}'::jsonb
     OR (SELECT scores FROM public.ronda_equipos WHERE id = 'f8e00000-0000-4000-8000-000000000021') <> '{"3":4}'::jsonb THEN
    RAISE EXCEPTION 'FALLA: la tarjeta no quedó con lo que llegó';
  END IF;
  IF EXISTS (SELECT 1 FROM public.ronda_libre_golpes_tardios WHERE de_user_id = 'a8e00000-0000-4000-8000-000000000002') THEN
    RAISE EXCEPTION 'FALLA: quedaron tardíos de A ya resueltos';
  END IF;
  IF (SELECT count(*) FROM public.ronda_libre_golpes_tardios WHERE de_user_id = 'a8e00000-0000-4000-8000-000000000005') <> 1 THEN
    RAISE EXCEPTION 'FALLA: resolver lo de A tocó lo de C';
  END IF;
  RAISE NOTICE 'OK usar: la tarjeta tiene lo que llegó, lo de A se borró y lo de C sigue';
END $$;

-- ── Descartar ────────────────────────────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000001","role":"authenticated"}';
DO $$
DECLARE v jsonb;
BEGIN
  v := public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000001', 'a8e00000-0000-4000-8000-000000000005', false);
  IF v <> '{"estado":"descartado","filas":1}'::jsonb THEN RAISE EXCEPTION 'FALLA: descartar devolvió %', v; END IF;
  IF (SELECT scores FROM public.ronda_libre_jugadores WHERE id = 'c8e00000-0000-4000-8000-000000000011') <> '{"5":4,"6":4}'::jsonb THEN
    RAISE EXCEPTION 'FALLA: descartar tocó la tarjeta';
  END IF;
  RAISE NOTICE 'OK descartar: borra sin tocar la tarjeta';
END $$;

-- ── Hoyo dado: no se reabre ──────────────────────────────────────────────────────────────────────────────────
-- B (vigente) da el 8 a Pérez (Ross queda con CONCEDE); A, sin señal, había anotado Ross 5 en el 8.
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000003","role":"authenticated"}';
SELECT public.upsert_ronda_libre_scores('c8e00000-0000-4000-8000-000000000012', 'TARD01', '{"8":-1}');
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000002","role":"authenticated"}';
SELECT public.upsert_ronda_libre_scores('c8e00000-0000-4000-8000-000000000012', 'TARD01', '{"8":5,"9":4}');
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000001","role":"authenticated"}';
DO $$
DECLARE v_detail text; v_hint text;
BEGIN
  PERFORM public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000001', 'a8e00000-0000-4000-8000-000000000002', true);
  RAISE EXCEPTION 'FALLA: usar reabrió un hoyo dado';
EXCEPTION WHEN SQLSTATE 'P0003' THEN
  GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL, v_hint = PG_EXCEPTION_HINT;
  IF v_detail <> 'hoyo_concedido' OR v_hint <> '8' THEN
    RAISE EXCEPTION 'FALLA: motivo del rechazo % / %', v_detail, v_hint;
  END IF;
  RAISE NOTICE 'OK hoyo dado -> P0003 hoyo_concedido (8)';
END $$;
RESET ROLE;
DO $$ BEGIN
  IF (SELECT scores FROM public.ronda_libre_jugadores WHERE id = 'c8e00000-0000-4000-8000-000000000012') <> '{"5":4,"6":3,"8":-1}'::jsonb
     OR (SELECT count(*) FROM public.ronda_libre_golpes_tardios WHERE ronda_id = 'b8e00000-0000-4000-8000-000000000001') <> 2 THEN
    RAISE EXCEPTION 'FALLA: el rechazo aplicó algo o borró los tardíos';
  END IF;
  RAISE NOTICE 'OK hoyo dado: todo o nada, la tarjeta y los tardíos quedan como estaban';
END $$;

-- ── Equipo terminado: no se reabre ───────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000002","role":"authenticated"}';
SELECT public.upsert_ronda_equipos_scores('f8e00000-0000-4000-8000-000000000021', 'TARD02', '{"4":5}');
RESET ROLE;
UPDATE public.ronda_equipos SET terminado_at = now() WHERE id = 'f8e00000-0000-4000-8000-000000000021';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000001","role":"authenticated"}';
DO $$
DECLARE v_detail text;
BEGIN
  PERFORM public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000002', 'a8e00000-0000-4000-8000-000000000002', true);
  RAISE EXCEPTION 'FALLA: usar reabrió un equipo terminado';
EXCEPTION WHEN SQLSTATE 'P0003' THEN
  GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
  IF v_detail <> 'equipo_terminado' THEN RAISE EXCEPTION 'FALLA: motivo del rechazo %', v_detail; END IF;
  RAISE NOTICE 'OK equipo terminado -> P0003 equipo_terminado';
END $$;

-- ── Tarjeta cerrada: usar no, descartar sí ───────────────────────────────────────────────────────────────────
RESET ROLE;
UPDATE public.rondas_libres SET estado = 'finalizada' WHERE id = 'b8e00000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000001","role":"authenticated"}';
DO $$ BEGIN
  PERFORM public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000001', 'a8e00000-0000-4000-8000-000000000002', true);
  RAISE EXCEPTION 'FALLA: usar en una tarjeta cerrada no falló';
EXCEPTION WHEN SQLSTATE 'P0002' THEN RAISE NOTICE 'OK tarjeta cerrada: usar -> P0002';
END $$;
DO $$
DECLARE v jsonb;
BEGIN
  v := public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000001', 'a8e00000-0000-4000-8000-000000000002', false);
  IF v <> '{"estado":"descartado","filas":2}'::jsonb THEN RAISE EXCEPTION 'FALLA: descartar en tarjeta cerrada: %', v; END IF;
  RAISE NOTICE 'OK tarjeta cerrada: descartar sí';
END $$;

-- ── anon ─────────────────────────────────────────────────────────────────────────────────────────────────────
RESET ROLE;
SET LOCAL ROLE anon;
SET LOCAL request.jwt.claims = '{"role":"anon"}';
DO $$ BEGIN
  PERFORM public.golpes_tardios_del_torneo('d8e00000-0000-4000-8000-000000000001');
  RAISE EXCEPTION 'FALLA: anon ejecutó la lectura';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK anon sin EXECUTE -> 42501';
END $$;

ROLLBACK;
