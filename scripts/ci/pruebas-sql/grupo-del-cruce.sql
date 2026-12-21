-- Pruebas SQL de 20261220140000_grupo_del_cruce (el grupo de un cruce que se completa con el torneo en juego) con
-- ROLES REALES, contra el Postgres desechable del check `esquema`.
--
-- Qué exige:
--   · permisos: crear_grupo_del_cruce solo service_role, SECURITY DEFINER con search_path fijo, y `bloquear_llave`
--     antes del candado de grupos y de cualquier FOR UPDATE;
--   · un cruce que `avanzar_llave` completa recibe UN grupo con sus dos jugadores, enlazado al cruce;
--   · idempotente: la segunda llamada devuelve el mismo grupo (`creado: false`) sin crear otro;
--   · rechaza sin tocar nada: cruce con un lado por definir o ya decidido (P0003), torneo sin llave (P0003), torneo
--     sin empezar (P0003), nombre vacío (22023), cruce inexistente (P0002);
--   · authenticated no la ejecuta (42501).
-- Todo corre en una transacción que termina en ROLLBACK.

BEGIN;

-- ── Datos (como postgres) ────────────────────────────────────────────────────────────────────────────────────
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a9a00000-0000-4000-8000-000000000001', 'org-grupo-cruce@prueba.test', '{"name":"Organizador"}'),
  ('a9a00000-0000-4000-8000-000000000011', 'j1-grupo-cruce@prueba.test', '{"name":"Jugador 1"}'),
  ('a9a00000-0000-4000-8000-000000000012', 'j2-grupo-cruce@prueba.test', '{"name":"Jugador 2"}'),
  ('a9a00000-0000-4000-8000-000000000013', 'j3-grupo-cruce@prueba.test', '{"name":"Jugador 3"}'),
  ('a9a00000-0000-4000-8000-000000000014', 'j4-grupo-cruce@prueba.test', '{"name":"Jugador 4"}'),
  ('a9a00000-0000-4000-8000-000000000015', 'j5-grupo-cruce@prueba.test', '{"name":"Jugador 5"}'),
  ('a9a00000-0000-4000-8000-000000000016', 'j6-grupo-cruce@prueba.test', '{"name":"Jugador 6"}'),
  ('a9a00000-0000-4000-8000-000000000017', 'j7-grupo-cruce@prueba.test', '{"name":"Jugador 7"}'),
  ('a9a00000-0000-4000-8000-000000000018', 'j8-grupo-cruce@prueba.test', '{"name":"Jugador 8"}');

INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status, bracket_mode) VALUES
  ('d9a00000-0000-4000-8000-000000000001', 'Llave en juego', 'grupo-cruce', 'a9a00000-0000-4000-8000-000000000001', current_date, 'in_progress', 'single_elimination'),
  ('d9a00000-0000-4000-8000-000000000002', 'Sin llave', 'grupo-cruce-sin-llave', 'a9a00000-0000-4000-8000-000000000001', current_date, 'in_progress', NULL),
  ('d9a00000-0000-4000-8000-000000000003', 'Sin empezar', 'grupo-cruce-open', 'a9a00000-0000-4000-8000-000000000001', current_date, 'open', 'single_elimination');

INSERT INTO public.players (id, tournament_id, player_name, handicap_at_registration, status, user_id) VALUES
  ('c9a00000-0000-4000-8000-000000000001', 'd9a00000-0000-4000-8000-000000000001', 'Jugador 1', 2, 'approved', 'a9a00000-0000-4000-8000-000000000011'),
  ('c9a00000-0000-4000-8000-000000000002', 'd9a00000-0000-4000-8000-000000000001', 'Jugador 2', 5, 'approved', 'a9a00000-0000-4000-8000-000000000012'),
  ('c9a00000-0000-4000-8000-000000000003', 'd9a00000-0000-4000-8000-000000000001', 'Jugador 3', 8, 'approved', 'a9a00000-0000-4000-8000-000000000013'),
  ('c9a00000-0000-4000-8000-000000000004', 'd9a00000-0000-4000-8000-000000000001', 'Jugador 4', 11, 'approved', 'a9a00000-0000-4000-8000-000000000014'),
  ('c9a00000-0000-4000-8000-000000000005', 'd9a00000-0000-4000-8000-000000000002', 'Jugador 5', 3, 'approved', 'a9a00000-0000-4000-8000-000000000015'),
  ('c9a00000-0000-4000-8000-000000000006', 'd9a00000-0000-4000-8000-000000000002', 'Jugador 6', 4, 'approved', 'a9a00000-0000-4000-8000-000000000016'),
  ('c9a00000-0000-4000-8000-000000000007', 'd9a00000-0000-4000-8000-000000000003', 'Jugador 7', 3, 'approved', 'a9a00000-0000-4000-8000-000000000017'),
  ('c9a00000-0000-4000-8000-000000000008', 'd9a00000-0000-4000-8000-000000000003', 'Jugador 8', 4, 'approved', 'a9a00000-0000-4000-8000-000000000018');

-- Cuadro de 4: el 1 ya ganó su semifinal (ronda 1, posición 0) y espera en la final; la otra semifinal (2 contra 3)
-- está por decidirse. Sin grupos: esta prueba mira solo el grupo del cruce.
INSERT INTO public.tournament_bracket_matches
  (id, tournament_id, ronda, posicion, player_a_id, siembra_a, player_b_id, siembra_b, ganador_player_id, decision) VALUES
  ('f9a00000-0000-4000-8000-000000000001', 'd9a00000-0000-4000-8000-000000000001', 1, 0,
   'c9a00000-0000-4000-8000-000000000001', 1, 'c9a00000-0000-4000-8000-000000000004', 4, 'c9a00000-0000-4000-8000-000000000001', 'jugado'),
  ('f9a00000-0000-4000-8000-000000000002', 'd9a00000-0000-4000-8000-000000000001', 1, 1,
   'c9a00000-0000-4000-8000-000000000002', 2, 'c9a00000-0000-4000-8000-000000000003', 3, NULL, NULL),
  ('f9a00000-0000-4000-8000-000000000003', 'd9a00000-0000-4000-8000-000000000001', 2, 0,
   'c9a00000-0000-4000-8000-000000000001', 1, NULL, NULL, NULL, NULL),
  -- Un cruce completo en un torneo sin llave, y otro en uno sin empezar.
  ('f9a00000-0000-4000-8000-000000000004', 'd9a00000-0000-4000-8000-000000000002', 1, 0,
   'c9a00000-0000-4000-8000-000000000005', 1, 'c9a00000-0000-4000-8000-000000000006', 2, NULL, NULL),
  ('f9a00000-0000-4000-8000-000000000005', 'd9a00000-0000-4000-8000-000000000003', 1, 0,
   'c9a00000-0000-4000-8000-000000000007', 1, 'c9a00000-0000-4000-8000-000000000008', 2, NULL, NULL);

-- ── Permisos y forma ─────────────────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE v_src text;
BEGIN
  IF has_function_privilege('authenticated', 'public.crear_grupo_del_cruce(uuid,text,integer)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.crear_grupo_del_cruce(uuid,text,integer)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.crear_grupo_del_cruce(uuid,text,integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALLA: crear_grupo_del_cruce no es solo de service_role';
  END IF;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.crear_grupo_del_cruce(uuid,text,integer)'::regprocedure)
     OR NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid = 'public.crear_grupo_del_cruce(uuid,text,integer)'::regprocedure AND 'search_path=""' = ANY (proconfig)) THEN
    RAISE EXCEPTION 'FALLA: crear_grupo_del_cruce no es SECURITY DEFINER con search_path fijo';
  END IF;
  -- El candado de la llave va antes que el de grupos y que el primer FOR UPDATE (el orden de bloquear_llave).
  SELECT prosrc INTO v_src FROM pg_proc WHERE oid = 'public.crear_grupo_del_cruce(uuid,text,integer)'::regprocedure;
  IF NOT (strpos(v_src, 'PERFORM public.bloquear_llave(v_t)') > 0
          AND strpos(v_src, 'PERFORM public.bloquear_llave(v_t)') < strpos(v_src, '''grupos:''')
          AND strpos(v_src, 'PERFORM public.bloquear_llave(v_t)') < strpos(v_src, 'FOR UPDATE')) THEN
    RAISE EXCEPTION 'FALLA: crear_grupo_del_cruce no toma bloquear_llave antes que los otros candados';
  END IF;
  RAISE NOTICE 'OK permisos: crear_grupo_del_cruce solo service_role, DEFINER, search_path fijo, bloquear_llave primero';
END $$;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a9a00000-0000-4000-8000-000000000001","role":"authenticated"}';
DO $$ BEGIN
  PERFORM public.crear_grupo_del_cruce('f9a00000-0000-4000-8000-000000000003', 'Final', 0);
  RAISE EXCEPTION 'FALLA: authenticated creó un grupo';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK authenticated: crear_grupo_del_cruce -> 42501';
END $$;
RESET ROLE;

-- ── Rechazos (como service_role) ─────────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE service_role;
DO $$
DECLARE v_grupos_antes integer;
BEGIN
  SELECT count(*) INTO v_grupos_antes FROM public.tournament_groups
   WHERE tournament_id IN ('d9a00000-0000-4000-8000-000000000001', 'd9a00000-0000-4000-8000-000000000002', 'd9a00000-0000-4000-8000-000000000003');

  BEGIN
    PERFORM public.crear_grupo_del_cruce('f9a00000-0000-4000-8000-000000000003', 'Final', 0);
    RAISE EXCEPTION 'FALLA: creó el grupo de un cruce con un lado por definir';
  EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK cruce con un lado por definir -> P0003';
  END;
  BEGIN
    PERFORM public.crear_grupo_del_cruce('f9a00000-0000-4000-8000-000000000004', 'Match', 0);
    RAISE EXCEPTION 'FALLA: creó un grupo en un torneo sin llave';
  EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK torneo sin llave -> P0003';
  END;
  BEGIN
    PERFORM public.crear_grupo_del_cruce('f9a00000-0000-4000-8000-000000000005', 'Match', 0);
    RAISE EXCEPTION 'FALLA: creó un grupo en un torneo sin empezar';
  EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK torneo sin empezar -> P0003';
  END;
  BEGIN
    PERFORM public.crear_grupo_del_cruce('f9a00000-0000-4000-8000-000000000002', '  ', 0);
    RAISE EXCEPTION 'FALLA: creó un grupo sin nombre';
  EXCEPTION WHEN SQLSTATE '22023' THEN RAISE NOTICE 'OK sin nombre -> 22023';
  END;
  BEGIN
    PERFORM public.crear_grupo_del_cruce('f9a00000-0000-4000-8000-0000000000ff', 'Match', 0);
    RAISE EXCEPTION 'FALLA: creó un grupo de un cruce inexistente';
  EXCEPTION WHEN SQLSTATE 'P0002' THEN RAISE NOTICE 'OK cruce inexistente -> P0002';
  END;

  IF (SELECT count(*) FROM public.tournament_groups
       WHERE tournament_id IN ('d9a00000-0000-4000-8000-000000000001', 'd9a00000-0000-4000-8000-000000000002', 'd9a00000-0000-4000-8000-000000000003')) <> v_grupos_antes
     OR EXISTS (SELECT 1 FROM public.tournament_bracket_matches WHERE id::text LIKE 'f9a00000%' AND group_id IS NOT NULL) THEN
    RAISE EXCEPTION 'FALLA: un rechazo creó o enlazó un grupo';
  END IF;
  RAISE NOTICE 'OK los rechazos no crean ni enlazan grupos';
END $$;

-- ── Avanzar completa la final y su grupo nace una sola vez ──────────────────────────────────────────────────
DO $$
DECLARE
  v_avance jsonb;
  v_r1 jsonb;
  v_r2 jsonb;
  v_g uuid;
BEGIN
  v_avance := public.avanzar_llave('f9a00000-0000-4000-8000-000000000002', 'c9a00000-0000-4000-8000-000000000002', 'jugado', '3&2', NULL);
  IF NOT (v_avance->>'completo')::boolean THEN
    RAISE EXCEPTION 'FALLA: la final no quedó completa tras avanzar (%)', v_avance;
  END IF;

  v_r1 := public.crear_grupo_del_cruce('f9a00000-0000-4000-8000-000000000003', ' Final ', 7);
  v_g := (v_r1->>'group_id')::uuid;
  IF NOT (v_r1->>'creado')::boolean OR v_g IS NULL THEN
    RAISE EXCEPTION 'FALLA: no creó el grupo de la final (%)', v_r1;
  END IF;
  IF (SELECT group_id FROM public.tournament_bracket_matches WHERE id = 'f9a00000-0000-4000-8000-000000000003') IS DISTINCT FROM v_g THEN
    RAISE EXCEPTION 'FALLA: el grupo no quedó enlazado a su cruce';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tournament_groups
                  WHERE id = v_g AND tournament_id = 'd9a00000-0000-4000-8000-000000000001' AND name = 'Final' AND sort_order = 7
                    AND ronda_libre_id IS NULL) THEN
    RAISE EXCEPTION 'FALLA: el grupo no tiene el torneo, el nombre (sin espacios) o el orden pedidos, o nació con tarjeta';
  END IF;
  IF (SELECT array_agg(player_id ORDER BY player_id) FROM public.tournament_group_players WHERE group_id = v_g)
     IS DISTINCT FROM ARRAY['c9a00000-0000-4000-8000-000000000001', 'c9a00000-0000-4000-8000-000000000002']::uuid[] THEN
    RAISE EXCEPTION 'FALLA: el grupo no tiene exactamente a los dos jugadores del cruce';
  END IF;
  RAISE NOTICE 'OK el cruce completo recibe su grupo con sus dos jugadores';

  v_r2 := public.crear_grupo_del_cruce('f9a00000-0000-4000-8000-000000000003', 'Final', 7);
  IF (v_r2->>'creado')::boolean OR (v_r2->>'group_id')::uuid IS DISTINCT FROM v_g
     OR (SELECT count(*) FROM public.tournament_groups WHERE tournament_id = 'd9a00000-0000-4000-8000-000000000001') <> 1 THEN
    RAISE EXCEPTION 'FALLA: la segunda llamada no devolvió el mismo grupo o creó otro (%)', v_r2;
  END IF;
  RAISE NOTICE 'OK idempotente: la segunda llamada devuelve el mismo grupo';

  -- Un cruce ya decidido (la semifinal que se acaba de avanzar), sin grupo: no se le crea uno.
  BEGIN
    PERFORM public.crear_grupo_del_cruce('f9a00000-0000-4000-8000-000000000002', 'Semifinal', 1);
    RAISE EXCEPTION 'FALLA: creó el grupo de un cruce decidido';
  EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK cruce decidido -> P0003';
  END;
END $$;

RESET ROLE;
ROLLBACK;
