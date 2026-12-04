-- Pruebas SQL de 20261207100000_golpes_tardios_del_torneo («Hoyos que llegaron tarde», LB Open 10-dic) con ROLES
-- REALES (anon / authenticated + su JWT), contra el Postgres desechable del check `esquema`.
--
-- Qué exige:
--   · los tardíos nacen por el camino real (el anotador desactivado llama a upsert_*_scores);
--   · leer y resolver: solo el organizador del torneo (anotador vigente, extraño → P0003; anon sin EXECUTE); un cliente
--     no enlaza un grupo a una tarjeta ajena y, si la tarjeta cuelga de un grupo de otro organizador, P0003;
--   · la lectura trae lo que llegó, lo que hay ahora, quién lo anotó y las filas completas de la tarjeta;
--   · usar aplica SOLO los ids que la hoja mostró (lo que llegó después queda), por la misma escritura que el upsert
--     (candado: el mismo delta por el upsert canónico y por el resolver deja scores y fuera_del_hoyo iguales);
--   · descartar no toca la tarjeta y vale con la tarjeta cerrada; usar con la tarjeta cerrada → P0002;
--   · un hoyo dado (CONCEDE -1 en la tarjeta, o dos −1 en lo que llegó) no se reabre: sus filas se omiten y se informan;
--     un equipo terminado → P0003; "sin_conceder" del teléfono desactivado borra su −1 tardío;
--   · lo de otro teléfono en la misma tarjeta no se toca; una ronda que no es de torneo → P0001;
--   · «Usar» no pisa un hoyo que cambió en la tarjeta después de que la hoja lo mostró: vuelve en `cambiados`;
--   · finalizar_ronda_libre con un sello más viejo que tardios_usados_at → P0005 'tardios_usados';
--   · dueño de las funciones = rol con el que corre la prueba.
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
   'stroke_play', 'gross', 18, 'en_curso', false, NULL, 0, '{}'),
  -- T4 / T5: tarjetas gemelas para el candado (B anota en T4; en T5 lo mismo llega tarde desde A).
  ('b8e00000-0000-4000-8000-000000000004', 'TARD04', 'Cancha', current_date, 'a8e00000-0000-4000-8000-000000000001',
   'stroke_play', 'gross', 18, 'en_curso', true, 'a8e00000-0000-4000-8000-000000000003', 1,
   '{a8e00000-0000-4000-8000-000000000002}'),
  ('b8e00000-0000-4000-8000-000000000005', 'TARD05', 'Cancha', current_date, 'a8e00000-0000-4000-8000-000000000001',
   'stroke_play', 'gross', 18, 'en_curso', true, 'a8e00000-0000-4000-8000-000000000003', 1,
   '{a8e00000-0000-4000-8000-000000000002}'),
  -- T6: lo que la hoja mostró cambia antes de «Usar» (y el cierre con el sello).
  ('b8e00000-0000-4000-8000-000000000006', 'TARD06', 'Cancha', current_date, 'a8e00000-0000-4000-8000-000000000001',
   'stroke_play', 'gross', 18, 'en_curso', true, 'a8e00000-0000-4000-8000-000000000003', 1,
   '{a8e00000-0000-4000-8000-000000000002}');

INSERT INTO public.ronda_libre_jugadores (id, ronda_id, nombre, user_id, scores) VALUES
  ('c8e00000-0000-4000-8000-000000000061', 'b8e00000-0000-4000-8000-000000000006', 'Pérez', NULL, '{"1":4}'),
  ('c8e00000-0000-4000-8000-000000000011', 'b8e00000-0000-4000-8000-000000000001', 'Pérez', NULL, '{"5":4}'),
  ('c8e00000-0000-4000-8000-000000000012', 'b8e00000-0000-4000-8000-000000000001', 'Ross', NULL, '{"5":5}');
INSERT INTO public.ronda_libre_jugadores (id, ronda_id, nombre, user_id, scores, fuera_del_hoyo) VALUES
  ('c8e00000-0000-4000-8000-000000000041', 'b8e00000-0000-4000-8000-000000000004', 'Gemelo', NULL, '{"1":4,"2":6}', '{"3":true,"4":true}'),
  ('c8e00000-0000-4000-8000-000000000051', 'b8e00000-0000-4000-8000-000000000005', 'Gemelo', NULL, '{"1":4,"2":6}', '{"3":true,"4":true}');

INSERT INTO public.ronda_equipos (id, ronda_id, nombre, handicap_equipo, handicap_equipo_juego, handicap_origen) VALUES
  ('f8e00000-0000-4000-8000-000000000021', 'b8e00000-0000-4000-8000-000000000002', 'Pareja', 10, 10, 'comite');

INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status) VALUES
  ('d8e00000-0000-4000-8000-000000000001', 'Torneo tardíos', 'torneo-tardios', 'a8e00000-0000-4000-8000-000000000001', current_date, 'in_progress'),
  ('d8e00000-0000-4000-8000-000000000002', 'Torneo ajeno', 'torneo-ajeno-tardios', 'a8e00000-0000-4000-8000-000000000004', current_date, 'open');
INSERT INTO public.tournament_groups (id, tournament_id, name, ronda_libre_id, anotador_user_id, sort_order) VALUES
  ('e8e00000-0000-4000-8000-000000000001', 'd8e00000-0000-4000-8000-000000000001', 'Salida 2', 'b8e00000-0000-4000-8000-000000000001', 'a8e00000-0000-4000-8000-000000000003', 2),
  ('e8e00000-0000-4000-8000-000000000002', 'd8e00000-0000-4000-8000-000000000001', 'Salida 3', 'b8e00000-0000-4000-8000-000000000002', 'a8e00000-0000-4000-8000-000000000003', 3),
  ('e8e00000-0000-4000-8000-000000000004', 'd8e00000-0000-4000-8000-000000000001', 'Salida 4', 'b8e00000-0000-4000-8000-000000000004', 'a8e00000-0000-4000-8000-000000000003', 4),
  ('e8e00000-0000-4000-8000-000000000005', 'd8e00000-0000-4000-8000-000000000001', 'Salida 5', 'b8e00000-0000-4000-8000-000000000005', 'a8e00000-0000-4000-8000-000000000003', 5),
  ('e8e00000-0000-4000-8000-000000000006', 'd8e00000-0000-4000-8000-000000000001', 'Salida 6', 'b8e00000-0000-4000-8000-000000000006', 'a8e00000-0000-4000-8000-000000000003', 6);

-- ── Privilegios ──────────────────────────────────────────────────────────────────────────────────────────────
DO $$ BEGIN
  IF has_function_privilege('anon', 'public.golpes_tardios_del_torneo(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.golpes_tardios_del_torneo(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.resolver_golpes_tardios(uuid,uuid,jsonb,boolean)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.resolver_golpes_tardios(uuid,uuid,jsonb,boolean)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALLA: los GRANT de las RPC de tardíos no son los esperados';
  END IF;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.resolver_golpes_tardios(uuid,uuid,jsonb,boolean)'::regprocedure)
     OR NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.golpes_tardios_del_torneo(uuid)'::regprocedure)
     OR NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid = 'public.resolver_golpes_tardios(uuid,uuid,jsonb,boolean)'::regprocedure AND 'search_path=public' = ANY (proconfig))
     OR NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid = 'public.golpes_tardios_del_torneo(uuid)'::regprocedure
                    AND 'search_path=public' = ANY (proconfig)) THEN
    RAISE EXCEPTION 'FALLA: las RPC de tardíos no son SECURITY DEFINER con search_path fijo';
  END IF;
  IF to_regprocedure('public.resolver_golpes_tardios(uuid,uuid,boolean)') IS NOT NULL
     OR to_regprocedure('public.resolver_golpes_tardios(uuid,uuid,uuid[],boolean)') IS NOT NULL THEN
    RAISE EXCEPTION 'FALLA: quedó viva una firma vieja del resolver (sin ids o sin lo visto)';
  END IF;
  -- finalizar_ronda_libre: una sola firma (con el sello), con los GRANT de siempre.
  IF to_regprocedure('public.finalizar_ronda_libre(text)') IS NOT NULL
     OR NOT has_function_privilege('anon', 'public.finalizar_ronda_libre(text,timestamptz)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.finalizar_ronda_libre(text,timestamptz)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.finalizar_ronda_libre(text,timestamptz)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALLA: finalizar_ronda_libre no quedó con una firma (text, timestamptz) y sus GRANT';
  END IF;
  -- Dueño: el SECURITY DEFINER corre como su dueño. Las RPC nuevas y finalizar son del mismo rol que el upsert de
  -- golpes (el que aplica las migraciones), y esta prueba corre con ese rol (session_user): lo que se prueba como
  -- "postgres" es lo mismo que corre en la base.
  IF (SELECT count(DISTINCT p.proowner) FROM pg_proc p WHERE p.oid IN (
        'public.resolver_golpes_tardios(uuid,uuid,jsonb,boolean)'::regprocedure,
        'public.golpes_tardios_del_torneo(uuid)'::regprocedure,
        'public.finalizar_ronda_libre(text,timestamptz)'::regprocedure,
        'public.upsert_ronda_libre_scores(uuid,text,jsonb,bigint,uuid,integer)'::regprocedure,
        'public.tournament_groups_ronda_solo_por_servidor()'::regprocedure)) <> 1
     OR (SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid = 'public.resolver_golpes_tardios(uuid,uuid,jsonb,boolean)'::regprocedure)
        IS DISTINCT FROM session_user::text THEN
    RAISE EXCEPTION 'FALLA: dueño de las funciones (%) distinto entre ellas o del rol de la prueba (%)',
      (SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid = 'public.resolver_golpes_tardios(uuid,uuid,jsonb,boolean)'::regprocedure), session_user;
  END IF;
  IF has_function_privilege('authenticated', 'public.upsert_ronda_libre_scores(uuid,text,jsonb,bigint,uuid,integer)', 'EXECUTE') IS NOT TRUE
     OR has_function_privilege('anon', 'public.upsert_ronda_libre_scores(uuid,text,jsonb,bigint,uuid,integer)', 'EXECUTE') IS NOT TRUE THEN
    RAISE EXCEPTION 'FALLA: el upsert de golpes perdió sus GRANT';
  END IF;
  RAISE NOTICE 'OK privilegios: anon sin EXECUTE, authenticated con EXECUTE, SECURITY DEFINER, upsert con sus GRANT';
END $$;

SET LOCAL ROLE authenticated;

-- ── Un cliente no enlaza un grupo a una tarjeta (la policy FOR ALL no mira ronda_libre_id) ─────────────────────
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000004","role":"authenticated"}';
INSERT INTO public.tournament_groups (id, tournament_id, name, sort_order) VALUES
  ('e8e00000-0000-4000-8000-000000000009', 'd8e00000-0000-4000-8000-000000000002', 'Propio', 1);
DO $$
DECLARE v_detail text;
BEGIN
  BEGIN
    INSERT INTO public.tournament_groups (tournament_id, name, ronda_libre_id) VALUES ('d8e00000-0000-4000-8000-000000000002', 'Colado', 'b8e00000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'FALLA: un intruso enlazó su grupo a una tarjeta ajena (INSERT)';
  EXCEPTION WHEN insufficient_privilege THEN
    GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
    IF v_detail IS DISTINCT FROM 'ronda_solo_por_servidor' THEN RAISE EXCEPTION 'FALLA: lo frenó otra cosa: %', v_detail; END IF;
  END;
  BEGIN
    UPDATE public.tournament_groups SET ronda_libre_id = 'b8e00000-0000-4000-8000-000000000001' WHERE id = 'e8e00000-0000-4000-8000-000000000009';
    RAISE EXCEPTION 'FALLA: un intruso enlazó su grupo a una tarjeta ajena (UPDATE)';
  EXCEPTION WHEN insufficient_privilege THEN
    GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
    IF v_detail IS DISTINCT FROM 'ronda_solo_por_servidor' THEN RAISE EXCEPTION 'FALLA: lo frenó otra cosa: %', v_detail; END IF;
  END;
  RAISE NOTICE 'OK un cliente no enlaza un grupo a una tarjeta (INSERT y UPDATE) -> 42501 ronda_solo_por_servidor';
END $$;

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
  PERFORM public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000001', 'a8e00000-0000-4000-8000-000000000002', '[]'::jsonb, true);
  RAISE EXCEPTION 'FALLA: un extraño resolvió los tardíos';
EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK extraño no resuelve -> P0003';
END $$;
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000003","role":"authenticated"}';
DO $$ BEGIN
  PERFORM public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000001', 'a8e00000-0000-4000-8000-000000000002', '[]'::jsonb, false);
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
     OR f ->> 'codigo' <> 'TARD01' OR f ->> 'id' IS NULL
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
  RAISE NOTICE 'OK lectura: id, código, llegó, ahora, quién, grupo y tarjetas completas';
END $$;
DO $$ BEGIN
  PERFORM public.golpes_tardios_del_torneo('d8e00000-0000-4000-8000-0000000000ff');
  RAISE EXCEPTION 'FALLA: torneo inexistente no falló';
EXCEPTION WHEN SQLSTATE 'P0001' THEN RAISE NOTICE 'OK torneo inexistente -> P0001';
END $$;
DO $$ BEGIN
  PERFORM public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000003', 'a8e00000-0000-4000-8000-000000000002', '[]'::jsonb, false);
  RAISE EXCEPTION 'FALLA: una ronda sin torneo no falló';
EXCEPTION WHEN SQLSTATE 'P0001' THEN RAISE NOTICE 'OK ronda que no es de torneo -> P0001';
END $$;
DO $$ BEGIN
  PERFORM public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000001', 'a8e00000-0000-4000-8000-000000000002', NULL, true);
  RAISE EXCEPTION 'FALLA: resolver sin lo visto no falló';
EXCEPTION WHEN SQLSTATE 'P0004' THEN RAISE NOTICE 'OK resolver sin lo visto -> P0004';
END $$;

-- ── Usar: solo lo que la hoja mostró ─────────────────────────────────────────────────────────────────────────
-- La hoja lee; mientras el organizador mira, A manda el 7 de Pérez: eso no estaba en la hoja y queda.
CREATE TEMP TABLE vistos ON COMMIT DROP AS SELECT (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x -> 'id', 'actual', x -> 'golpes_actuales')), '[]'::jsonb) FROM jsonb_array_elements(public.golpes_tardios_del_torneo('d8e00000-0000-4000-8000-000000000001') -> 'filas') x WHERE x ->> 'ronda_id' = 'b8e00000-0000-4000-8000-000000000001' AND x ->> 'de_user_id' = 'a8e00000-0000-4000-8000-000000000002') AS vistos;
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000002","role":"authenticated"}';
SELECT public.upsert_ronda_libre_scores('c8e00000-0000-4000-8000-000000000011', 'TARD01', '{"7":5}');
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000001","role":"authenticated"}';
DO $$
DECLARE v jsonb; v_vistos jsonb := (SELECT vistos FROM vistos);
BEGIN
  IF jsonb_array_length(v_vistos) <> 3 THEN RAISE EXCEPTION 'FALLA: la hoja debía mostrar 3 de A: %', v_vistos; END IF;
  v := public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000001', 'a8e00000-0000-4000-8000-000000000002', v_vistos, true);
  IF v <> '{"estado":"usado","filas":3,"omitidos":[],"cambiados":[]}'::jsonb THEN RAISE EXCEPTION 'FALLA: usar devolvió %', v; END IF;
  v := public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000002', 'a8e00000-0000-4000-8000-000000000002', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x -> 'id', 'actual', x -> 'golpes_actuales')), '[]'::jsonb) FROM jsonb_array_elements(public.golpes_tardios_del_torneo('d8e00000-0000-4000-8000-000000000001') -> 'filas') x WHERE x ->> 'ronda_id' = 'b8e00000-0000-4000-8000-000000000002' AND x ->> 'de_user_id' = 'a8e00000-0000-4000-8000-000000000002'), true);
  IF v <> '{"estado":"usado","filas":1,"omitidos":[],"cambiados":[]}'::jsonb THEN RAISE EXCEPTION 'FALLA: usar (equipo) devolvió %', v; END IF;
  v := public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000001', 'a8e00000-0000-4000-8000-000000000002', v_vistos, true);
  IF v <> '{"estado":"nada","filas":0,"omitidos":[],"cambiados":[]}'::jsonb THEN RAISE EXCEPTION 'FALLA: repetir devolvió %', v; END IF;
  -- Ids de C con el teléfono de A: no son de A, no se tocan.
  v := public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000001', 'a8e00000-0000-4000-8000-000000000002', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x -> 'id', 'actual', x -> 'golpes_actuales')), '[]'::jsonb) FROM jsonb_array_elements(public.golpes_tardios_del_torneo('d8e00000-0000-4000-8000-000000000001') -> 'filas') x WHERE x ->> 'ronda_id' = 'b8e00000-0000-4000-8000-000000000001' AND x ->> 'de_user_id' = 'a8e00000-0000-4000-8000-000000000005'), true);
  IF v ->> 'estado' <> 'nada' THEN RAISE EXCEPTION 'FALLA: resolvió ids de otro teléfono: %', v; END IF;
  RAISE NOTICE 'OK usar: aplica lo visto (jugadores y equipo); repetir o ids ajenos no hacen nada';
END $$;
DROP TABLE vistos;

RESET ROLE;
DO $$ BEGIN
  IF (SELECT scores FROM public.ronda_libre_jugadores WHERE id = 'c8e00000-0000-4000-8000-000000000011') <> '{"5":4,"6":4}'::jsonb
     OR (SELECT scores FROM public.ronda_libre_jugadores WHERE id = 'c8e00000-0000-4000-8000-000000000012') <> '{"5":4,"6":3}'::jsonb
     OR (SELECT scores FROM public.ronda_equipos WHERE id = 'f8e00000-0000-4000-8000-000000000021') <> '{"3":4}'::jsonb THEN
    RAISE EXCEPTION 'FALLA: la tarjeta no quedó con lo que llegó';
  END IF;
  IF (SELECT array_agg(hoyo) FROM public.ronda_libre_golpes_tardios WHERE de_user_id = 'a8e00000-0000-4000-8000-000000000002') IS DISTINCT FROM ARRAY[7]::smallint[] THEN
    RAISE EXCEPTION 'FALLA: de A debía quedar solo el 7 que llegó después de leer';
  END IF;
  IF (SELECT count(*) FROM public.ronda_libre_golpes_tardios WHERE de_user_id = 'a8e00000-0000-4000-8000-000000000005') <> 1 THEN
    RAISE EXCEPTION 'FALLA: resolver lo de A tocó lo de C';
  END IF;
  RAISE NOTICE 'OK usar: la tarjeta tiene lo visto, lo nuevo de A y lo de C siguen pendientes';
  IF (SELECT tardios_usados_at FROM public.rondas_libres WHERE id = 'b8e00000-0000-4000-8000-000000000001') IS NULL
     OR (SELECT tardios_usados_at FROM public.rondas_libres WHERE id = 'b8e00000-0000-4000-8000-000000000002') IS NULL
     OR (SELECT tardios_usados_at FROM public.rondas_libres WHERE id = 'b8e00000-0000-4000-8000-000000000003') IS NOT NULL THEN
    RAISE EXCEPTION 'FALLA: usar no marcó el sello de la tarjeta (o lo marcó en otra)';
  END IF;
  RAISE NOTICE 'OK usar marca el sello tardios_usados_at de su tarjeta';
END $$;
-- Sin sello de nuevo: descartar y un usar que no aplica nada no lo marcan.
UPDATE public.rondas_libres SET tardios_usados_at = NULL WHERE id = 'b8e00000-0000-4000-8000-000000000001';

-- ── Descartar ────────────────────────────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000001","role":"authenticated"}';
DO $$
DECLARE v jsonb;
BEGIN
  v := public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000001', 'a8e00000-0000-4000-8000-000000000005', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x -> 'id', 'actual', x -> 'golpes_actuales')), '[]'::jsonb) FROM jsonb_array_elements(public.golpes_tardios_del_torneo('d8e00000-0000-4000-8000-000000000001') -> 'filas') x WHERE x ->> 'ronda_id' = 'b8e00000-0000-4000-8000-000000000001' AND x ->> 'de_user_id' = 'a8e00000-0000-4000-8000-000000000005'), false);
  IF v <> '{"estado":"descartado","filas":1,"omitidos":[],"cambiados":[]}'::jsonb THEN RAISE EXCEPTION 'FALLA: descartar devolvió %', v; END IF;
  IF (SELECT scores FROM public.ronda_libre_jugadores WHERE id = 'c8e00000-0000-4000-8000-000000000011') <> '{"5":4,"6":4}'::jsonb THEN
    RAISE EXCEPTION 'FALLA: descartar tocó la tarjeta';
  END IF;
  IF (SELECT tardios_usados_at FROM public.rondas_libres WHERE id = 'b8e00000-0000-4000-8000-000000000001') IS NOT NULL THEN
    RAISE EXCEPTION 'FALLA: descartar marcó el sello';
  END IF;
  v := public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000001', 'a8e00000-0000-4000-8000-000000000002', '[]'::jsonb, true);
  IF v ->> 'estado' <> 'nada' OR (SELECT tardios_usados_at FROM public.rondas_libres WHERE id = 'b8e00000-0000-4000-8000-000000000001') IS NOT NULL THEN
    RAISE EXCEPTION 'FALLA: un usar sin nada marcó el sello';
  END IF;
  RAISE NOTICE 'OK descartar: borra sin tocar la tarjeta ni el sello';
END $$;

-- ── "sin_conceder" del teléfono desactivado borra su −1 tardío ─────────────────────────────────────────────────
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000002","role":"authenticated"}';
SELECT public.upsert_ronda_libre_scores('c8e00000-0000-4000-8000-000000000012', 'TARD01', '{"10":-1}');
SELECT public.upsert_ronda_libre_scores('c8e00000-0000-4000-8000-000000000012', 'TARD01', '{"10":"sin_conceder"}');
RESET ROLE;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.ronda_libre_golpes_tardios WHERE jugador_id = 'c8e00000-0000-4000-8000-000000000012' AND hoyo = 10) THEN
    RAISE EXCEPTION 'FALLA: el −1 tardío sobrevivió al "sin_conceder" del mismo teléfono';
  END IF;
  RAISE NOTICE 'OK "sin_conceder" del teléfono desactivado borra su −1 tardío';
END $$;

-- ── Hoyos que no se reabren: se omiten y se informan; el resto se aplica ─────────────────────────────────────
-- B (vigente) da el 8 a Pérez (Ross queda con CONCEDE); A, sin señal, había anotado Ross 5 en el 8 y 4 en el 9.
-- A además dejó dos −1 en el 11 (los dos lados «ganan» el hoyo): no se puede aplicar.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000003","role":"authenticated"}';
SELECT public.upsert_ronda_libre_scores('c8e00000-0000-4000-8000-000000000012', 'TARD01', '{"8":-1}');
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000002","role":"authenticated"}';
SELECT public.upsert_ronda_libre_scores('c8e00000-0000-4000-8000-000000000012', 'TARD01', '{"8":5,"9":4,"11":-1}');
SELECT public.upsert_ronda_libre_scores('c8e00000-0000-4000-8000-000000000011', 'TARD01', '{"11":-1}');
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000001","role":"authenticated"}';
DO $$
DECLARE v jsonb;
BEGIN
  v := public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000001', 'a8e00000-0000-4000-8000-000000000002', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x -> 'id', 'actual', x -> 'golpes_actuales')), '[]'::jsonb) FROM jsonb_array_elements(public.golpes_tardios_del_torneo('d8e00000-0000-4000-8000-000000000001') -> 'filas') x WHERE x ->> 'ronda_id' = 'b8e00000-0000-4000-8000-000000000001' AND x ->> 'de_user_id' = 'a8e00000-0000-4000-8000-000000000002'), true);
  IF v <> '{"estado":"usado","filas":2,"omitidos":[8,11],"cambiados":[]}'::jsonb THEN RAISE EXCEPTION 'FALLA: usar con hoyos dados devolvió %', v; END IF;
  RAISE NOTICE 'OK hoyos dados: 8 (CONCEDE en la tarjeta) y 11 (dos −1) omitidos; 7 y 9 aplicados';
END $$;
RESET ROLE;
DO $$ BEGIN
  IF (SELECT scores FROM public.ronda_libre_jugadores WHERE id = 'c8e00000-0000-4000-8000-000000000012') <> '{"5":4,"6":3,"8":-1,"9":4}'::jsonb
     OR (SELECT scores FROM public.ronda_libre_jugadores WHERE id = 'c8e00000-0000-4000-8000-000000000011') <> '{"5":4,"6":4,"7":5}'::jsonb THEN
    RAISE EXCEPTION 'FALLA: la tarjeta tras omitir: % / %',
      (SELECT scores FROM public.ronda_libre_jugadores WHERE id = 'c8e00000-0000-4000-8000-000000000011'),
      (SELECT scores FROM public.ronda_libre_jugadores WHERE id = 'c8e00000-0000-4000-8000-000000000012');
  END IF;
  IF (SELECT array_agg(hoyo ORDER BY hoyo) FROM public.ronda_libre_golpes_tardios WHERE ronda_id = 'b8e00000-0000-4000-8000-000000000001')
     IS DISTINCT FROM ARRAY[8,11,11]::smallint[] THEN
    RAISE EXCEPTION 'FALLA: los omitidos debían quedar pendientes';
  END IF;
  RAISE NOTICE 'OK hoyos dados: la tarjeta no se reabrió y lo omitido queda para descartar';
END $$;

-- ── Candado: el mismo delta por el upsert canónico y por el resolver deja la tarjeta igual ───────────────────
-- T4 y T5 parten iguales (golpes 1 y 2, X en 3 y 4). En T4 anota B (vigente); en T5 lo mismo llega tarde desde A
-- y el organizador lo usa. Pisa un golpe (2), llena uno vacío (5) y reemplaza una X por golpes (3).
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000003","role":"authenticated"}';
SELECT public.upsert_ronda_libre_scores('c8e00000-0000-4000-8000-000000000041', 'TARD04', '{"2":5,"3":4,"5":3}');
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000002","role":"authenticated"}';
SELECT public.upsert_ronda_libre_scores('c8e00000-0000-4000-8000-000000000051', 'TARD05', '{"2":5,"3":4,"5":3}');
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000001","role":"authenticated"}';
SELECT public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000005', 'a8e00000-0000-4000-8000-000000000002', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x -> 'id', 'actual', x -> 'golpes_actuales')), '[]'::jsonb) FROM jsonb_array_elements(public.golpes_tardios_del_torneo('d8e00000-0000-4000-8000-000000000001') -> 'filas') x WHERE x ->> 'ronda_id' = 'b8e00000-0000-4000-8000-000000000005' AND x ->> 'de_user_id' = 'a8e00000-0000-4000-8000-000000000002'), true);
RESET ROLE;
DO $$
DECLARE c jsonb; r jsonb;
BEGIN
  SELECT jsonb_build_object('scores', scores, 'fuera', fuera_del_hoyo) INTO c FROM public.ronda_libre_jugadores WHERE id = 'c8e00000-0000-4000-8000-000000000041';
  SELECT jsonb_build_object('scores', scores, 'fuera', fuera_del_hoyo) INTO r FROM public.ronda_libre_jugadores WHERE id = 'c8e00000-0000-4000-8000-000000000051';
  IF c IS DISTINCT FROM r THEN RAISE EXCEPTION 'FALLA: el resolver no escribe como el upsert: canónico % / resolver %', c, r; END IF;
  IF c <> '{"scores":{"1":4,"2":5,"3":4,"5":3},"fuera":{"4":true}}'::jsonb THEN RAISE EXCEPTION 'FALLA: el upsert canónico dejó %', c; END IF;
  RAISE NOTICE 'OK candado: upsert canónico y resolver dejan scores y fuera_del_hoyo iguales';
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
  PERFORM public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000002', 'a8e00000-0000-4000-8000-000000000002', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x -> 'id', 'actual', x -> 'golpes_actuales')), '[]'::jsonb) FROM jsonb_array_elements(public.golpes_tardios_del_torneo('d8e00000-0000-4000-8000-000000000001') -> 'filas') x WHERE x ->> 'ronda_id' = 'b8e00000-0000-4000-8000-000000000002' AND x ->> 'de_user_id' = 'a8e00000-0000-4000-8000-000000000002'), true);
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
  PERFORM public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000001', 'a8e00000-0000-4000-8000-000000000002', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x -> 'id', 'actual', x -> 'golpes_actuales')), '[]'::jsonb) FROM jsonb_array_elements(public.golpes_tardios_del_torneo('d8e00000-0000-4000-8000-000000000001') -> 'filas') x WHERE x ->> 'ronda_id' = 'b8e00000-0000-4000-8000-000000000001' AND x ->> 'de_user_id' = 'a8e00000-0000-4000-8000-000000000002'), true);
  RAISE EXCEPTION 'FALLA: usar en una tarjeta cerrada no falló';
EXCEPTION WHEN SQLSTATE 'P0002' THEN RAISE NOTICE 'OK tarjeta cerrada: usar -> P0002';
END $$;
DO $$
DECLARE v jsonb;
BEGIN
  v := public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000001', 'a8e00000-0000-4000-8000-000000000002', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x -> 'id', 'actual', x -> 'golpes_actuales')), '[]'::jsonb) FROM jsonb_array_elements(public.golpes_tardios_del_torneo('d8e00000-0000-4000-8000-000000000001') -> 'filas') x WHERE x ->> 'ronda_id' = 'b8e00000-0000-4000-8000-000000000001' AND x ->> 'de_user_id' = 'a8e00000-0000-4000-8000-000000000002'), false);
  IF v <> '{"estado":"descartado","filas":3,"omitidos":[],"cambiados":[]}'::jsonb THEN RAISE EXCEPTION 'FALLA: descartar en tarjeta cerrada: %', v; END IF;
  RAISE NOTICE 'OK tarjeta cerrada: descartar sí';
END $$;

-- ── «Usar» no pisa lo que la hoja no mostró ──────────────────────────────────────────────────────────────────
-- T6: Pérez tiene 4 en el 1. A (desactivado) mandó 5 en el 1 y 4 en el 2. La hoja lee (1: ahora 4; 2: vacío). Con la
-- hoja abierta, B (vigente) anota 6 en el 2. «Usar» aplica el 1 y deja el 2 pendiente en `cambiados`; releído, sí.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000002","role":"authenticated"}';
SELECT public.upsert_ronda_libre_scores('c8e00000-0000-4000-8000-000000000061', 'TARD06', '{"1":5,"2":4}');
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000001","role":"authenticated"}';
CREATE TEMP TABLE vistos6 ON COMMIT DROP AS SELECT (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x -> 'id', 'actual', x -> 'golpes_actuales')), '[]'::jsonb) FROM jsonb_array_elements(public.golpes_tardios_del_torneo('d8e00000-0000-4000-8000-000000000001') -> 'filas') x WHERE x ->> 'ronda_id' = 'b8e00000-0000-4000-8000-000000000006' AND x ->> 'de_user_id' = 'a8e00000-0000-4000-8000-000000000002') AS vistos;
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000003","role":"authenticated"}';
SELECT public.upsert_ronda_libre_scores('c8e00000-0000-4000-8000-000000000061', 'TARD06', '{"2":6}');
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000001","role":"authenticated"}';
DO $$
DECLARE v jsonb; v_vistos jsonb := (SELECT vistos FROM vistos6);
BEGIN
  IF jsonb_array_length(v_vistos) <> 2 OR NOT v_vistos @> '[{"actual":4},{"actual":null}]'::jsonb THEN
    RAISE EXCEPTION 'FALLA: la hoja debía mostrar el 1 (ahora 4) y el 2 (vacío): %', v_vistos;
  END IF;
  v := public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000006', 'a8e00000-0000-4000-8000-000000000002', v_vistos, true);
  IF v <> '{"estado":"usado","filas":1,"omitidos":[],"cambiados":[2]}'::jsonb THEN RAISE EXCEPTION 'FALLA: usar con un hoyo cambiado devolvió %', v; END IF;
  IF (SELECT scores FROM public.ronda_libre_jugadores WHERE id = 'c8e00000-0000-4000-8000-000000000061') <> '{"1":5,"2":6}'::jsonb THEN
    RAISE EXCEPTION 'FALLA: «Usar» pisó lo que anotó el vigente: %', (SELECT scores FROM public.ronda_libre_jugadores WHERE id = 'c8e00000-0000-4000-8000-000000000061');
  END IF;
  RAISE NOTICE 'OK usar: el hoyo que cambió con la hoja abierta no se pisa, vuelve en cambiados y queda pendiente';
  -- Releída la hoja (ahora 6 en el 2), «Usar» sí lo aplica.
  v := public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000006', 'a8e00000-0000-4000-8000-000000000002', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x -> 'id', 'actual', x -> 'golpes_actuales')), '[]'::jsonb) FROM jsonb_array_elements(public.golpes_tardios_del_torneo('d8e00000-0000-4000-8000-000000000001') -> 'filas') x WHERE x ->> 'ronda_id' = 'b8e00000-0000-4000-8000-000000000006' AND x ->> 'de_user_id' = 'a8e00000-0000-4000-8000-000000000002'), true);
  IF v <> '{"estado":"usado","filas":1,"omitidos":[],"cambiados":[]}'::jsonb
     OR (SELECT scores FROM public.ronda_libre_jugadores WHERE id = 'c8e00000-0000-4000-8000-000000000061') <> '{"1":5,"2":4}'::jsonb THEN
    RAISE EXCEPTION 'FALLA: releído, usar no aplicó el 2: %', v;
  END IF;
  RAISE NOTICE 'OK usar: releída la hoja, el hoyo cambiado se aplica';
END $$;
DROP TABLE vistos6;
DO $$ BEGIN
  PERFORM public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000006', 'a8e00000-0000-4000-8000-000000000002', '[{"id":"no-es-uuid","actual":4}]'::jsonb, true);
  RAISE EXCEPTION 'FALLA: un visto con id inválido no falló';
EXCEPTION WHEN SQLSTATE 'P0004' THEN RAISE NOTICE 'OK visto con id inválido -> P0004';
END $$;
DO $$ BEGIN
  PERFORM public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000006', 'a8e00000-0000-4000-8000-000000000002', '{"id":"b8e00000-0000-4000-8000-000000000006"}'::jsonb, true);
  RAISE EXCEPTION 'FALLA: lo visto que no es una lista no falló';
EXCEPTION WHEN SQLSTATE 'P0004' THEN RAISE NOTICE 'OK lo visto que no es una lista -> P0004';
END $$;

-- ── El cierre con un sello viejo no cierra (finalizar_ronda_libre, P0005) ───────────────────────────────────────
-- T6 tiene sello (se usó arriba). B, el vigente, cierra con lo que pintó.
RESET ROLE;
SELECT set_config('prueba.sello6', COALESCE(tardios_usados_at::text, ''), true) FROM public.rondas_libres WHERE id = 'b8e00000-0000-4000-8000-000000000006';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000003","role":"authenticated"}';
DO $$
DECLARE v_sello timestamptz := NULLIF(current_setting('prueba.sello6'), '')::timestamptz; v_detail text;
BEGIN
  IF v_sello IS NULL THEN RAISE EXCEPTION 'FALLA: T6 sin sello'; END IF;
  BEGIN
    PERFORM public.finalizar_ronda_libre('TARD06', v_sello - interval '1 second');
    RAISE EXCEPTION 'FALLA: cerró con un sello más viejo que el de la ronda';
  EXCEPTION WHEN SQLSTATE 'P0005' THEN
    GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
    IF v_detail <> 'tardios_usados' THEN RAISE EXCEPTION 'FALLA: detalle del P0005: %', v_detail; END IF;
  END;
  BEGIN
    PERFORM public.finalizar_ronda_libre('TARD06', '-infinity'::timestamptz);
    RAISE EXCEPTION 'FALLA: cerró una pantalla pintada sin sello con la ronda sellada';
  EXCEPTION WHEN SQLSTATE 'P0005' THEN NULL;
  END;
  IF public.finalizar_ronda_libre('TARD06', v_sello) IS NOT TRUE THEN
    RAISE EXCEPTION 'FALLA: no cerró con el sello al día';
  END IF;
  -- Un rechazo no cierra: si alguno hubiera cerrado, este finalizar devolvería false.
  RAISE NOTICE 'OK cierre: sello viejo o sin sello -> P0005 tardios_usados; al día, cierra';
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

-- ── Respaldo: una tarjeta que cuelga de un grupo de otro organizador no la lee ni la resuelve nadie ──────────
-- (Datos viejos o un camino que se saltó la guarda: se simula como postgres.) Al final: no se limpia.
RESET ROLE;
UPDATE public.rondas_libres SET estado = 'en_curso' WHERE id = 'b8e00000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000002","role":"authenticated"}';
SELECT public.upsert_ronda_libre_scores('c8e00000-0000-4000-8000-000000000011', 'TARD01', '{"12":4}');
RESET ROLE;
UPDATE public.tournament_groups SET ronda_libre_id = 'b8e00000-0000-4000-8000-000000000001' WHERE id = 'e8e00000-0000-4000-8000-000000000009';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000004","role":"authenticated"}';
DO $$ BEGIN
  BEGIN
    PERFORM public.golpes_tardios_del_torneo('d8e00000-0000-4000-8000-000000000002');
    RAISE EXCEPTION 'FALLA: el intruso leyó la tarjeta ajena por su grupo colado';
  EXCEPTION WHEN SQLSTATE 'P0003' THEN NULL;
  END;
  BEGIN
    PERFORM public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000001', 'a8e00000-0000-4000-8000-000000000002', '[]'::jsonb, true);
    RAISE EXCEPTION 'FALLA: el intruso resolvió la tarjeta ajena por su grupo colado';
  EXCEPTION WHEN SQLSTATE 'P0003' THEN NULL;
  END;
  RAISE NOTICE 'OK grupo colado: el intruso no lee ni resuelve -> P0003';
END $$;
SET LOCAL request.jwt.claims = '{"sub":"a8e00000-0000-4000-8000-000000000001","role":"authenticated"}';
DO $$ BEGIN
  BEGIN
    PERFORM public.resolver_golpes_tardios('b8e00000-0000-4000-8000-000000000001', 'a8e00000-0000-4000-8000-000000000002', '[]'::jsonb, true);
    RAISE EXCEPTION 'FALLA: se resolvió una tarjeta compartida con un grupo ajeno';
  EXCEPTION WHEN SQLSTATE 'P0003' THEN NULL;
  END;
  BEGIN
    PERFORM public.golpes_tardios_del_torneo('d8e00000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'FALLA: se leyó un torneo con una tarjeta compartida con un grupo ajeno';
  EXCEPTION WHEN SQLSTATE 'P0003' THEN NULL;
  END;
  RAISE NOTICE 'OK grupo colado: tampoco el organizador legítimo (P0003) hasta que se saque';
END $$;

-- El sello lo lee el scorer con su sesión (leerAnotadorVigente, rol authenticated): sin el privilegio de columna, el
-- PostgREST da 42501 y el cliente cae al respaldo sin sello (nunca ve lo usado). anon no aplica: tampoco lee
-- anotador_turno, y el anotador único de una tarjeta de torneo siempre es una cuenta.
RESET ROLE;
DO $$ BEGIN
  IF NOT has_column_privilege('authenticated', 'public.rondas_libres', 'tardios_usados_at', 'SELECT') THEN
    RAISE EXCEPTION 'FALLA: authenticated no puede leer rondas_libres.tardios_usados_at';
  END IF;
  IF has_column_privilege('anon', 'public.rondas_libres', 'anotador_turno', 'SELECT')
     AND NOT has_column_privilege('anon', 'public.rondas_libres', 'tardios_usados_at', 'SELECT') THEN
    RAISE EXCEPTION 'FALLA: anon lee el anotador vigente pero no el sello de tardíos';
  END IF;
  RAISE NOTICE 'OK privilegios: authenticated lee tardios_usados_at';
END $$;

ROLLBACK;
