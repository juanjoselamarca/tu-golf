-- Pruebas SQL de 20261220130000_armar_llave (armar y re-armar la llave antes de iniciar) con ROLES REALES, contra el
-- Postgres desechable del check `esquema`.
--
-- Qué exige:
--   · permisos: armar_llave solo service_role, SECURITY DEFINER con search_path fijo, y `bloquear_llave` es su
--     primera sentencia (antes de cualquier otro candado, FOR UPDATE o DELETE);
--   · armar 5 jugadores (cuadro de 8, tres byes): 7 cruces y UN grupo (el 4 contra el 5) con sus dos jugadores,
--     enlazado a su cruce; los byes sin grupo;
--   · re-armar (orden manual, y después con 4 jugadores): no deja grupos huérfanos (los de la llave vieja se borran;
--     un grupo ajeno a la llave queda), cada match con su grupo nuevo;
--   · rechaza sin tocar nada: torneo empezado o con tarjetas (P0003), torneo sin llave (P0003), torneo inexistente
--     (P0002), un jugador sin aprobar o de otro torneo (22023), un resultado que no es bye (22023), grupos que no
--     calzan con los matches (22023), un jugador de la llave que ya está en otro grupo (23505);
--   · authenticated no la ejecuta (42501).
-- Todo corre en una transacción que termina en ROLLBACK.

BEGIN;

-- ── Datos (como postgres) ────────────────────────────────────────────────────────────────────────────────────
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a8a00000-0000-4000-8000-000000000001', 'org-armar-llave@prueba.test', '{"name":"Organizador"}'),
  ('a8a00000-0000-4000-8000-000000000011', 'j1-armar-llave@prueba.test', '{"name":"Jugador 1"}'),
  ('a8a00000-0000-4000-8000-000000000012', 'j2-armar-llave@prueba.test', '{"name":"Jugador 2"}'),
  ('a8a00000-0000-4000-8000-000000000013', 'j3-armar-llave@prueba.test', '{"name":"Jugador 3"}'),
  ('a8a00000-0000-4000-8000-000000000014', 'j4-armar-llave@prueba.test', '{"name":"Jugador 4"}'),
  ('a8a00000-0000-4000-8000-000000000015', 'j5-armar-llave@prueba.test', '{"name":"Jugador 5"}'),
  ('a8a00000-0000-4000-8000-000000000016', 'j6-armar-llave@prueba.test', '{"name":"Jugador 6"}'),
  ('a8a00000-0000-4000-8000-000000000017', 'j7-armar-llave@prueba.test', '{"name":"Jugador 7"}');

INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status, bracket_mode) VALUES
  ('d8a00000-0000-4000-8000-000000000001', 'Llave', 'armar-llave', 'a8a00000-0000-4000-8000-000000000001', current_date, 'open', 'single_elimination'),
  ('d8a00000-0000-4000-8000-000000000002', 'Sin llave', 'armar-sin-llave', 'a8a00000-0000-4000-8000-000000000001', current_date, 'open', NULL),
  ('d8a00000-0000-4000-8000-000000000003', 'En juego', 'armar-en-juego', 'a8a00000-0000-4000-8000-000000000001', current_date, 'in_progress', 'single_elimination');

INSERT INTO public.players (id, tournament_id, player_name, handicap_at_registration, status, user_id) VALUES
  ('c8a00000-0000-4000-8000-000000000001', 'd8a00000-0000-4000-8000-000000000001', 'Jugador 1', 2, 'approved', 'a8a00000-0000-4000-8000-000000000011'),
  ('c8a00000-0000-4000-8000-000000000002', 'd8a00000-0000-4000-8000-000000000001', 'Jugador 2', 5, 'approved', 'a8a00000-0000-4000-8000-000000000012'),
  ('c8a00000-0000-4000-8000-000000000003', 'd8a00000-0000-4000-8000-000000000001', 'Jugador 3', 8, 'approved', 'a8a00000-0000-4000-8000-000000000013'),
  ('c8a00000-0000-4000-8000-000000000004', 'd8a00000-0000-4000-8000-000000000001', 'Jugador 4', 11, 'approved', 'a8a00000-0000-4000-8000-000000000014'),
  ('c8a00000-0000-4000-8000-000000000005', 'd8a00000-0000-4000-8000-000000000001', 'Jugador 5', 14, 'approved', 'a8a00000-0000-4000-8000-000000000015'),
  ('c8a00000-0000-4000-8000-000000000006', 'd8a00000-0000-4000-8000-000000000001', 'Jugador 6', 16, 'pending', 'a8a00000-0000-4000-8000-000000000016'),
  ('c8a00000-0000-4000-8000-000000000007', 'd8a00000-0000-4000-8000-000000000002', 'Jugador 7', 18, 'approved', 'a8a00000-0000-4000-8000-000000000017');

-- Un grupo del torneo que no es de la llave (vacío): re-armar no lo toca.
INSERT INTO public.tournament_groups (id, tournament_id, name, sort_order) VALUES
  ('e8a00000-0000-4000-8000-000000000001', 'd8a00000-0000-4000-8000-000000000001', 'Libre', 9);

-- Las filas como las arma `armarLlave` con 5 (orden de 8: [1,8,4,5,2,7,3,6]) y con 4 ([1,4,2,3]).
CREATE TEMP TABLE llave_prueba (nombre text PRIMARY KEY, filas jsonb, grupos jsonb) ON COMMIT DROP;
GRANT ALL ON llave_prueba TO service_role, authenticated;
INSERT INTO llave_prueba VALUES
  ('cinco', '[
    {"ronda":1,"posicion":0,"player_a_id":"c8a00000-0000-4000-8000-000000000001","siembra_a":1,"player_b_id":null,"siembra_b":null,"ganador_player_id":"c8a00000-0000-4000-8000-000000000001","decision":"bye"},
    {"ronda":1,"posicion":1,"player_a_id":"c8a00000-0000-4000-8000-000000000004","siembra_a":4,"player_b_id":"c8a00000-0000-4000-8000-000000000005","siembra_b":5,"ganador_player_id":null,"decision":null},
    {"ronda":1,"posicion":2,"player_a_id":"c8a00000-0000-4000-8000-000000000002","siembra_a":2,"player_b_id":null,"siembra_b":null,"ganador_player_id":"c8a00000-0000-4000-8000-000000000002","decision":"bye"},
    {"ronda":1,"posicion":3,"player_a_id":"c8a00000-0000-4000-8000-000000000003","siembra_a":3,"player_b_id":null,"siembra_b":null,"ganador_player_id":"c8a00000-0000-4000-8000-000000000003","decision":"bye"},
    {"ronda":2,"posicion":0,"player_a_id":"c8a00000-0000-4000-8000-000000000001","siembra_a":1,"player_b_id":null,"siembra_b":null,"ganador_player_id":null,"decision":null},
    {"ronda":2,"posicion":1,"player_a_id":"c8a00000-0000-4000-8000-000000000002","siembra_a":2,"player_b_id":"c8a00000-0000-4000-8000-000000000003","siembra_b":3,"ganador_player_id":null,"decision":null},
    {"ronda":3,"posicion":0,"player_a_id":null,"siembra_a":null,"player_b_id":null,"siembra_b":null,"ganador_player_id":null,"decision":null}]',
   '[{"posicion":1,"nombre":"Match 1","sort_order":0}]'),
  -- Orden manual: el 5 es la siembra 1 y el 1 la 5 (el match es 2 contra 1).
  ('cinco-manual', '[
    {"ronda":1,"posicion":0,"player_a_id":"c8a00000-0000-4000-8000-000000000005","siembra_a":1,"player_b_id":null,"siembra_b":null,"ganador_player_id":"c8a00000-0000-4000-8000-000000000005","decision":"bye"},
    {"ronda":1,"posicion":1,"player_a_id":"c8a00000-0000-4000-8000-000000000002","siembra_a":4,"player_b_id":"c8a00000-0000-4000-8000-000000000001","siembra_b":5,"ganador_player_id":null,"decision":null},
    {"ronda":1,"posicion":2,"player_a_id":"c8a00000-0000-4000-8000-000000000004","siembra_a":2,"player_b_id":null,"siembra_b":null,"ganador_player_id":"c8a00000-0000-4000-8000-000000000004","decision":"bye"},
    {"ronda":1,"posicion":3,"player_a_id":"c8a00000-0000-4000-8000-000000000003","siembra_a":3,"player_b_id":null,"siembra_b":null,"ganador_player_id":"c8a00000-0000-4000-8000-000000000003","decision":"bye"},
    {"ronda":2,"posicion":0,"player_a_id":"c8a00000-0000-4000-8000-000000000005","siembra_a":1,"player_b_id":null,"siembra_b":null,"ganador_player_id":null,"decision":null},
    {"ronda":2,"posicion":1,"player_a_id":"c8a00000-0000-4000-8000-000000000004","siembra_a":2,"player_b_id":"c8a00000-0000-4000-8000-000000000003","siembra_b":3,"ganador_player_id":null,"decision":null},
    {"ronda":3,"posicion":0,"player_a_id":null,"siembra_a":null,"player_b_id":null,"siembra_b":null,"ganador_player_id":null,"decision":null}]',
   '[{"posicion":1,"nombre":"Match 1","sort_order":0}]'),
  ('cuatro', '[
    {"ronda":1,"posicion":0,"player_a_id":"c8a00000-0000-4000-8000-000000000001","siembra_a":1,"player_b_id":"c8a00000-0000-4000-8000-000000000004","siembra_b":4,"ganador_player_id":null,"decision":null},
    {"ronda":1,"posicion":1,"player_a_id":"c8a00000-0000-4000-8000-000000000002","siembra_a":2,"player_b_id":"c8a00000-0000-4000-8000-000000000003","siembra_b":3,"ganador_player_id":null,"decision":null},
    {"ronda":2,"posicion":0,"player_a_id":null,"siembra_a":null,"player_b_id":null,"siembra_b":null,"ganador_player_id":null,"decision":null}]',
   '[{"posicion":0,"nombre":"Match 1","sort_order":0},{"posicion":1,"nombre":"Match 2","sort_order":1}]');

-- ── Permisos ─────────────────────────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE v_src text;
BEGIN
  IF has_function_privilege('anon', 'public.armar_llave(uuid,jsonb,jsonb)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.armar_llave(uuid,jsonb,jsonb)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.armar_llave(uuid,jsonb,jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALLA: armar_llave no es solo de service_role';
  END IF;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.armar_llave(uuid,jsonb,jsonb)'::regprocedure)
     OR NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid = 'public.armar_llave(uuid,jsonb,jsonb)'::regprocedure AND 'search_path=""' = ANY (proconfig)) THEN
    RAISE EXCEPTION 'FALLA: armar_llave no es SECURITY DEFINER con search_path fijo';
  END IF;
  -- El candado de la llave es la primera sentencia: antes del de grupos, de cualquier FOR UPDATE y de los DELETE.
  SELECT prosrc INTO v_src FROM pg_proc WHERE oid = 'public.armar_llave(uuid,jsonb,jsonb)'::regprocedure;
  IF NOT (btrim(split_part(split_part(v_src, 'BEGIN', 2), ';', 1), E' \n\r\t') = 'PERFORM public.bloquear_llave(p_torneo)') THEN
    RAISE EXCEPTION 'FALLA: la primera sentencia de armar_llave no es bloquear_llave';
  END IF;
  -- Los grupos del torneo, bajo candado ANTES del predicado «sin empezar» (P1-1: carrera con el inicio).
  IF NOT (strpos(v_src, 'FROM public.tournament_groups g WHERE g.tournament_id = p_torneo ORDER BY g.id FOR UPDATE') > 0
          AND strpos(v_src, 'FROM public.tournament_groups g WHERE g.tournament_id = p_torneo ORDER BY g.id FOR UPDATE')
              < strpos(v_src, 'IF public.torneo_con_grupos_fijos(p_torneo)')) THEN
    RAISE EXCEPTION 'FALLA: armar_llave no bloquea los grupos del torneo antes de torneo_con_grupos_fijos';
  END IF;
  RAISE NOTICE 'OK permisos: armar_llave solo service_role, DEFINER, search_path fijo, bloquear_llave primero, grupos FOR UPDATE antes del predicado';
END $$;

-- ── authenticated no la ejecuta ──────────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a8a00000-0000-4000-8000-000000000001","role":"authenticated"}';
DO $$ BEGIN
  PERFORM public.armar_llave('d8a00000-0000-4000-8000-000000000001', (SELECT filas FROM llave_prueba WHERE nombre = 'cinco'), (SELECT grupos FROM llave_prueba WHERE nombre = 'cinco'));
  RAISE EXCEPTION 'FALLA: authenticated armó la llave';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK authenticated: armar_llave -> 42501';
END $$;
RESET ROLE;
RESET request.jwt.claims;

SET LOCAL ROLE service_role;

-- ── Armar 5 ──────────────────────────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE v jsonb; v_g uuid;
BEGIN
  v := public.armar_llave('d8a00000-0000-4000-8000-000000000001', (SELECT filas FROM llave_prueba WHERE nombre = 'cinco'), (SELECT grupos FROM llave_prueba WHERE nombre = 'cinco'));
  IF v <> '{"cruces":7,"grupos":1}'::jsonb THEN RAISE EXCEPTION 'FALLA: armar 5 devolvió %', v; END IF;
  SELECT group_id INTO v_g FROM public.tournament_bracket_matches
   WHERE tournament_id = 'd8a00000-0000-4000-8000-000000000001' AND ronda = 1 AND posicion = 1;
  IF v_g IS NULL OR (SELECT name FROM public.tournament_groups WHERE id = v_g) <> 'Match 1' THEN
    RAISE EXCEPTION 'FALLA: el match 4-5 no quedó enlazado a su grupo';
  END IF;
  IF (SELECT array_agg(player_id ORDER BY player_id) FROM public.tournament_group_players WHERE group_id = v_g)
     <> ARRAY['c8a00000-0000-4000-8000-000000000004', 'c8a00000-0000-4000-8000-000000000005']::uuid[] THEN
    RAISE EXCEPTION 'FALLA: el grupo del match no tiene exactamente al 4 y al 5';
  END IF;
  IF EXISTS (SELECT 1 FROM public.tournament_bracket_matches
              WHERE tournament_id = 'd8a00000-0000-4000-8000-000000000001' AND group_id IS NOT NULL AND id <> (
                SELECT id FROM public.tournament_bracket_matches WHERE tournament_id = 'd8a00000-0000-4000-8000-000000000001' AND ronda = 1 AND posicion = 1)) THEN
    RAISE EXCEPTION 'FALLA: un bye o una ronda posterior quedó con grupo';
  END IF;
  IF (SELECT decidido_at FROM public.tournament_bracket_matches
       WHERE tournament_id = 'd8a00000-0000-4000-8000-000000000001' AND ronda = 1 AND posicion = 0) IS NULL THEN
    RAISE EXCEPTION 'FALLA: el bye no quedó con su fecha de decisión';
  END IF;
  RAISE NOTICE 'OK armar 5: 7 cruces, un grupo (4 contra 5) enlazado, byes sin grupo';
END $$;

-- ── Re-armar con orden manual y después con 4: sin huérfanos ──────────────────────────────────────────────────
DO $$
DECLARE v_viejo uuid; v_nuevo uuid;
BEGIN
  SELECT group_id INTO v_viejo FROM public.tournament_bracket_matches
   WHERE tournament_id = 'd8a00000-0000-4000-8000-000000000001' AND ronda = 1 AND posicion = 1;
  PERFORM public.armar_llave('d8a00000-0000-4000-8000-000000000001', (SELECT filas FROM llave_prueba WHERE nombre = 'cinco-manual'), (SELECT grupos FROM llave_prueba WHERE nombre = 'cinco-manual'));
  SELECT group_id INTO v_nuevo FROM public.tournament_bracket_matches
   WHERE tournament_id = 'd8a00000-0000-4000-8000-000000000001' AND ronda = 1 AND posicion = 1;
  IF EXISTS (SELECT 1 FROM public.tournament_groups WHERE id = v_viejo) THEN RAISE EXCEPTION 'FALLA: el grupo viejo quedó huérfano'; END IF;
  IF (SELECT array_agg(player_id ORDER BY player_id) FROM public.tournament_group_players WHERE group_id = v_nuevo)
     <> ARRAY['c8a00000-0000-4000-8000-000000000001', 'c8a00000-0000-4000-8000-000000000002']::uuid[] THEN
    RAISE EXCEPTION 'FALLA: el grupo nuevo no es el 2 contra el 1';
  END IF;
  IF (SELECT siembra_a FROM public.tournament_bracket_matches
       WHERE tournament_id = 'd8a00000-0000-4000-8000-000000000001' AND ronda = 2 AND posicion = 0) <> 1
     OR (SELECT player_a_id FROM public.tournament_bracket_matches
          WHERE tournament_id = 'd8a00000-0000-4000-8000-000000000001' AND ronda = 2 AND posicion = 0) <> 'c8a00000-0000-4000-8000-000000000005' THEN
    RAISE EXCEPTION 'FALLA: el orden manual no puso al 5 como siembra 1';
  END IF;

  PERFORM public.armar_llave('d8a00000-0000-4000-8000-000000000001', (SELECT filas FROM llave_prueba WHERE nombre = 'cuatro'), (SELECT grupos FROM llave_prueba WHERE nombre = 'cuatro'));
  IF (SELECT count(*) FROM public.tournament_bracket_matches WHERE tournament_id = 'd8a00000-0000-4000-8000-000000000001') <> 3 THEN
    RAISE EXCEPTION 'FALLA: re-armar con 4 no dejó 3 cruces';
  END IF;
  -- Sin huérfanos: los grupos del torneo son los dos matches y el grupo ajeno, nada más.
  IF (SELECT count(*) FROM public.tournament_groups WHERE tournament_id = 'd8a00000-0000-4000-8000-000000000001') <> 3
     OR NOT EXISTS (SELECT 1 FROM public.tournament_groups WHERE id = 'e8a00000-0000-4000-8000-000000000001')
     OR EXISTS (SELECT 1 FROM public.tournament_groups g
                 WHERE g.tournament_id = 'd8a00000-0000-4000-8000-000000000001' AND g.id <> 'e8a00000-0000-4000-8000-000000000001'
                   AND NOT EXISTS (SELECT 1 FROM public.tournament_bracket_matches m WHERE m.group_id = g.id)) THEN
    RAISE EXCEPTION 'FALLA: re-armar dejó grupos huérfanos o borró el ajeno';
  END IF;
  IF EXISTS (SELECT 1 FROM public.tournament_bracket_matches m
              WHERE m.tournament_id = 'd8a00000-0000-4000-8000-000000000001' AND m.ronda = 1
                AND (SELECT count(*) FROM public.tournament_group_players gp
                      WHERE gp.group_id = m.group_id AND gp.player_id IN (m.player_a_id, m.player_b_id)) <> 2) THEN
    RAISE EXCEPTION 'FALLA: un match de 4 quedó sin sus dos jugadores en su grupo';
  END IF;
  IF (SELECT count(*) FROM public.tournament_group_players gp JOIN public.tournament_groups g ON g.id = gp.group_id
       WHERE g.tournament_id = 'd8a00000-0000-4000-8000-000000000001') <> 4 THEN
    RAISE EXCEPTION 'FALLA: quedaron integrantes de más en los grupos';
  END IF;
  RAISE NOTICE 'OK re-armar (manual y con 4): sin grupos huérfanos, el ajeno queda, cada match con sus dos';
END $$;

-- ── Rechazos (ninguno toca la llave armada con 4) ─────────────────────────────────────────────────────────────
CREATE TEMP TABLE llave_antes ON COMMIT DROP AS
  SELECT ronda, posicion, player_a_id, player_b_id, group_id FROM public.tournament_bracket_matches
   WHERE tournament_id = 'd8a00000-0000-4000-8000-000000000001';

DO $$
DECLARE
  c4 jsonb := (SELECT filas FROM llave_prueba WHERE nombre = 'cuatro');
  g4 jsonb := (SELECT grupos FROM llave_prueba WHERE nombre = 'cuatro');
  t  uuid := 'd8a00000-0000-4000-8000-000000000001';
BEGIN
  BEGIN
    PERFORM public.armar_llave('d8a00000-0000-4000-8000-000000000003', c4, g4);
    RAISE EXCEPTION 'FALLA: armó la llave de un torneo en juego';
  EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK torneo en juego -> P0003';
  END;
  BEGIN
    PERFORM public.armar_llave('d8a00000-0000-4000-8000-000000000002', c4, g4);
    RAISE EXCEPTION 'FALLA: armó la llave de un torneo sin llave';
  EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK torneo sin llave -> P0003';
  END;
  BEGIN
    PERFORM public.armar_llave('d8a00000-0000-4000-8000-0000000000ff', c4, g4);
    RAISE EXCEPTION 'FALLA: armó la llave de un torneo que no existe';
  EXCEPTION WHEN SQLSTATE 'P0002' THEN RAISE NOTICE 'OK torneo inexistente -> P0002';
  END;
  BEGIN
    PERFORM public.armar_llave(t, replace(c4::text, 'c8a00000-0000-4000-8000-000000000004', 'c8a00000-0000-4000-8000-000000000006')::jsonb, g4);
    RAISE EXCEPTION 'FALLA: armó con un jugador sin aprobar';
  EXCEPTION WHEN SQLSTATE '22023' THEN RAISE NOTICE 'OK jugador sin aprobar -> 22023';
  END;
  BEGIN
    PERFORM public.armar_llave(t, replace(c4::text, 'c8a00000-0000-4000-8000-000000000004', 'c8a00000-0000-4000-8000-000000000007')::jsonb, g4);
    RAISE EXCEPTION 'FALLA: armó con un jugador de otro torneo';
  EXCEPTION WHEN SQLSTATE '22023' THEN RAISE NOTICE 'OK jugador de otro torneo -> 22023';
  END;
  BEGIN
    PERFORM public.armar_llave(t, jsonb_set(jsonb_set(c4, '{0,decision}', '"walkover"'), '{0,ganador_player_id}', '"c8a00000-0000-4000-8000-000000000001"'), g4);
    RAISE EXCEPTION 'FALLA: armó con un resultado que no es bye';
  EXCEPTION WHEN SQLSTATE '22023' THEN RAISE NOTICE 'OK resultado antes de iniciar -> 22023';
  END;
  BEGIN
    PERFORM public.armar_llave(t, c4, '[{"posicion":0,"nombre":"Match 1","sort_order":0}]');
    RAISE EXCEPTION 'FALLA: armó con un match sin grupo';
  EXCEPTION WHEN SQLSTATE '22023' THEN RAISE NOTICE 'OK un match sin grupo -> 22023';
  END;
  BEGIN
    PERFORM public.armar_llave(t, c4, g4 || '[{"posicion":0,"nombre":"Match 1 bis","sort_order":2}]');
    RAISE EXCEPTION 'FALLA: armó con dos grupos para un match';
  EXCEPTION WHEN SQLSTATE '22023' THEN RAISE NOTICE 'OK grupos repetidos -> 22023';
  END;
  BEGIN
    PERFORM public.armar_llave(t, (SELECT filas FROM llave_prueba WHERE nombre = 'cinco'), '[{"posicion":0,"nombre":"Match 1","sort_order":0}]');
    RAISE EXCEPTION 'FALLA: armó con un grupo para un bye';
  EXCEPTION WHEN SQLSTATE '22023' THEN RAISE NOTICE 'OK grupo para un bye -> 22023';
  END;
  BEGIN
    PERFORM public.armar_llave(t, '[]', '[]');
    RAISE EXCEPTION 'FALLA: armó una llave vacía';
  EXCEPTION WHEN SQLSTATE '22023' THEN RAISE NOTICE 'OK llave vacía -> 22023';
  END;
  -- Un jugador de la llave en otro grupo del torneo (un jugador = un grupo).
  INSERT INTO public.tournament_group_players (group_id, player_id)
  VALUES ('e8a00000-0000-4000-8000-000000000001', 'c8a00000-0000-4000-8000-000000000003');
  BEGIN
    PERFORM public.armar_llave(t, c4, g4);
    RAISE EXCEPTION 'FALLA: armó con un jugador que ya está en otro grupo';
  EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'OK jugador en otro grupo -> 23505';
  END;
  DELETE FROM public.tournament_group_players
   WHERE group_id = 'e8a00000-0000-4000-8000-000000000001' AND player_id = 'c8a00000-0000-4000-8000-000000000003';

  IF EXISTS (SELECT ronda, posicion, player_a_id, player_b_id, group_id FROM public.tournament_bracket_matches WHERE tournament_id = t
             EXCEPT SELECT * FROM llave_antes)
     OR EXISTS (SELECT * FROM llave_antes
                EXCEPT SELECT ronda, posicion, player_a_id, player_b_id, group_id FROM public.tournament_bracket_matches WHERE tournament_id = t) THEN
    RAISE EXCEPTION 'FALLA: un rechazo tocó la llave armada';
  END IF;
  RAISE NOTICE 'OK los rechazos no tocan la llave armada';
END $$;

-- ── Con una tarjeta en un grupo, el torneo ya tiene grupos fijos (aunque diga open) ───────────────────────────
RESET ROLE;
INSERT INTO public.rondas_libres (id, codigo, course_name, fecha, creador_id, formato_juego, modo_juego, holes, estado) VALUES
  ('b8a00000-0000-4000-8000-000000000001', 'ARML01', 'Cancha', current_date, 'a8a00000-0000-4000-8000-000000000001', 'match_play', 'neto', 18, 'en_curso');
UPDATE public.tournament_groups SET ronda_libre_id = 'b8a00000-0000-4000-8000-000000000001'
 WHERE id = (SELECT group_id FROM public.tournament_bracket_matches
              WHERE tournament_id = 'd8a00000-0000-4000-8000-000000000001' AND ronda = 1 AND posicion = 0);
SET LOCAL ROLE service_role;
DO $$ BEGIN
  PERFORM public.armar_llave('d8a00000-0000-4000-8000-000000000001', (SELECT filas FROM llave_prueba WHERE nombre = 'cuatro'), (SELECT grupos FROM llave_prueba WHERE nombre = 'cuatro'));
  RAISE EXCEPTION 'FALLA: re-armó con una tarjeta creada';
EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK grupos fijos (con tarjeta) -> P0003';
END $$;

ROLLBACK;
