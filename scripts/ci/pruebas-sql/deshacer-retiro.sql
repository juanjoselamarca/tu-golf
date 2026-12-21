-- Pruebas SQL de 20261221130000_deshacer_retiro con ROLES REALES, contra el Postgres desechable del check `esquema`
-- (scripts/ci/esquema.mjs), con todas las migraciones aplicadas.
--
-- Qué exige:
--   · authenticated no ejecuta la RPC (ni el organizador desde el cliente) y el trigger aprobar_en_juego le sigue
--     cortando el UPDATE directo a 'approved' en juego;
--   · como service_role (la ruta /api/game): el UPDATE directo sigue bloqueado; la RPC deshace el WD en un torneo en
--     juego y el jugador sigue en su grupo; la pareja es todo o nada; quien no está en WD (DQ, aprobado) no cambia;
--     un torneo finalizado no se toca.
-- Cada caso es un DO que lanza una excepción si el resultado no es el esperado. Todo termina en ROLLBACK.

BEGIN;

-- ── Datos (como postgres) ────────────────────────────────────────────────────────────────────────────────────
INSERT INTO auth.users (id, email) VALUES
  ('a1221000-0000-4000-8000-0000000000a0', 'organizador-deshacer-retiro@prueba.test');

INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status) VALUES
  ('b1221000-0000-4000-8000-0000000000a1', 'En juego', 'dr-en-juego', 'a1221000-0000-4000-8000-0000000000a0', current_date, 'in_progress'),
  ('b1221000-0000-4000-8000-0000000000a2', 'Cerrado', 'dr-cerrado', 'a1221000-0000-4000-8000-0000000000a0', current_date, 'closed');

-- En juego: b1 solo retirado; b2+b3 pareja retirada; b4+b5 pareja a medias (WD + aprobado); b6 DQ; b7 aprobado.
INSERT INTO public.players (id, tournament_id, player_name, handicap_at_registration, status, status_reason, pending_user_id) VALUES
  ('c1221000-0000-4000-8000-0000000000b1', 'b1221000-0000-4000-8000-0000000000a1', 'Retirado', 10, 'withdrawn', 'se fue', gen_random_uuid()),
  ('c1221000-0000-4000-8000-0000000000b2', 'b1221000-0000-4000-8000-0000000000a1', 'Pareja A', 11, 'withdrawn', NULL, gen_random_uuid()),
  ('c1221000-0000-4000-8000-0000000000b3', 'b1221000-0000-4000-8000-0000000000a1', 'Pareja B', 12, 'withdrawn', NULL, gen_random_uuid()),
  ('c1221000-0000-4000-8000-0000000000b4', 'b1221000-0000-4000-8000-0000000000a1', 'Medias A', 13, 'withdrawn', NULL, gen_random_uuid()),
  ('c1221000-0000-4000-8000-0000000000b5', 'b1221000-0000-4000-8000-0000000000a1', 'Medias B', 14, 'approved', NULL, gen_random_uuid()),
  ('c1221000-0000-4000-8000-0000000000b6', 'b1221000-0000-4000-8000-0000000000a1', 'Descalificado', 15, 'disqualified', 'firma', gen_random_uuid()),
  ('c1221000-0000-4000-8000-0000000000b7', 'b1221000-0000-4000-8000-0000000000a1', 'Aprobado', 16, 'approved', NULL, gen_random_uuid()),
  ('c1221000-0000-4000-8000-0000000000c1', 'b1221000-0000-4000-8000-0000000000a2', 'Retirado cerrado', 10, 'withdrawn', NULL, gen_random_uuid());

INSERT INTO public.rondas_libres (id, codigo, course_name, fecha, creador_id, formato_juego, holes, estado) VALUES
  ('d1221000-0000-4000-8000-0000000000a1', 'DR1221', 'Cancha', current_date,
   'a1221000-0000-4000-8000-0000000000a0', 'stroke_play', 18, 'en_curso');

INSERT INTO public.tournament_groups (id, tournament_id, name, ronda_libre_id) VALUES
  ('e1221000-0000-4000-8000-0000000000a1', 'b1221000-0000-4000-8000-0000000000a1', 'G1', 'd1221000-0000-4000-8000-0000000000a1');

INSERT INTO public.tournament_group_players (group_id, player_id) VALUES
  ('e1221000-0000-4000-8000-0000000000a1', 'c1221000-0000-4000-8000-0000000000b1');

-- ── El organizador, desde el cliente (authenticated) ─────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a1221000-0000-4000-8000-0000000000a0","role":"authenticated"}';

DO $$
DECLARE bloqueado boolean := false;
BEGIN
  BEGIN
    PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a1', ARRAY['c1221000-0000-4000-8000-0000000000b1']::uuid[]);
  EXCEPTION WHEN insufficient_privilege THEN
    bloqueado := true;
  END;
  IF NOT bloqueado THEN RAISE EXCEPTION 'FALLA: authenticated ejecutó deshacer_retiro'; END IF;
  RAISE NOTICE 'OK authenticated no ejecuta deshacer_retiro';
END $$;

DO $$
DECLARE bloqueado boolean := false;
BEGIN
  BEGIN
    UPDATE public.players SET status = 'approved' WHERE id = 'c1221000-0000-4000-8000-0000000000b1';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'El torneo ya empezó%' THEN RAISE; END IF;
    bloqueado := true;
  END;
  IF NOT bloqueado THEN RAISE EXCEPTION 'FALLA: en juego authenticated reaprobó a un retirado con un UPDATE directo'; END IF;
  RAISE NOTICE 'OK en juego authenticated no reaprueba con un UPDATE directo';
END $$;

-- ── service_role (la ruta /api/game) ─────────────────────────────────────────────────────────────────────────
-- Desde acá todo corre como service_role real hasta el ROLLBACK (authenticated no es miembro de service_role: para
-- cambiar de un rol al otro hay que volver a postgres una sola vez).
RESET ROLE;
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';

DO $$
BEGIN
  IF current_user <> 'service_role' THEN RAISE EXCEPTION 'FALLA: la prueba no corre como service_role (%)', current_user; END IF;
  IF has_function_privilege('anon', 'public.deshacer_retiro(uuid, uuid[])', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.deshacer_retiro(uuid, uuid[])', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALLA: anon o authenticated tienen EXECUTE sobre deshacer_retiro';
  END IF;
  RAISE NOTICE 'OK corre como service_role; anon y authenticated sin EXECUTE';
END $$;

-- El trigger sigue cortando el UPDATE directo (el bug original: la ruta hacía esto y respondía 500).
DO $$
DECLARE bloqueado boolean := false;
BEGIN
  BEGIN
    UPDATE public.players SET status = 'approved' WHERE id = 'c1221000-0000-4000-8000-0000000000b1';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'El torneo ya empezó%' THEN RAISE; END IF;
    bloqueado := true;
  END;
  IF NOT bloqueado THEN RAISE EXCEPTION 'FALLA: en juego service_role reaprobó con un UPDATE directo'; END IF;
  RAISE NOTICE 'OK el trigger aprobar_en_juego sigue cortando el UPDATE directo de service_role';
END $$;

-- Torneo en juego: deshacer funciona y el jugador sigue en su grupo.
DO $$
DECLARE n integer;
BEGIN
  n := public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a1', ARRAY['c1221000-0000-4000-8000-0000000000b1']::uuid[]);
  IF n <> 1 THEN RAISE EXCEPTION 'FALLA: deshacer devolvió % filas', n; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.players WHERE id = 'c1221000-0000-4000-8000-0000000000b1'
                  AND status = 'approved' AND status_reason IS NULL AND status_changed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'FALLA: el retirado no quedó approved con status_reason limpio';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tournament_group_players WHERE player_id = 'c1221000-0000-4000-8000-0000000000b1'
                  AND group_id = 'e1221000-0000-4000-8000-0000000000a1') THEN
    RAISE EXCEPTION 'FALLA: el jugador no sigue en su grupo';
  END IF;
  RAISE NOTICE 'OK en juego deshacer devuelve al retirado a approved, en su mismo grupo';
END $$;

-- Pareja retirada completa: vuelven los dos.
DO $$
DECLARE n integer;
BEGIN
  n := public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a1',
         ARRAY['c1221000-0000-4000-8000-0000000000b2', 'c1221000-0000-4000-8000-0000000000b3']::uuid[]);
  IF n <> 2 OR (SELECT count(*) FROM public.players WHERE id IN ('c1221000-0000-4000-8000-0000000000b2',
                'c1221000-0000-4000-8000-0000000000b3') AND status = 'approved') <> 2 THEN
    RAISE EXCEPTION 'FALLA: la pareja no volvió completa (% filas)', n;
  END IF;
  RAISE NOTICE 'OK la pareja retirada vuelve completa';
END $$;

-- Pareja a medias (uno en WD, otro aprobado): todo o nada, error estado_cambio y nadie cambia.
DO $$
DECLARE bloqueado boolean := false; v_hint text;
BEGIN
  BEGIN
    PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a1',
              ARRAY['c1221000-0000-4000-8000-0000000000b4', 'c1221000-0000-4000-8000-0000000000b5']::uuid[]);
  EXCEPTION WHEN SQLSTATE 'P0003' THEN
    GET STACKED DIAGNOSTICS v_hint = PG_EXCEPTION_HINT;
    IF v_hint IS DISTINCT FROM 'estado_cambio' THEN RAISE; END IF;
    bloqueado := true;
  END;
  IF NOT bloqueado THEN RAISE EXCEPTION 'FALLA: la pareja a medias no dio P0003 estado_cambio'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.players WHERE id = 'c1221000-0000-4000-8000-0000000000b4' AND status = 'withdrawn') THEN
    RAISE EXCEPTION 'FALLA: la pareja quedó a medias (el WD cambió aunque el otro no estaba retirado)';
  END IF;
  RAISE NOTICE 'OK pareja a medias: todo o nada, nadie cambia';
END $$;

-- Quien no está en WD no cambia: un DQ ni uno aprobado.
DO $$
DECLARE
  ids uuid[] := ARRAY['c1221000-0000-4000-8000-0000000000b6', 'c1221000-0000-4000-8000-0000000000b7']::uuid[];
  v_id uuid;
  v_hint text;
  bloqueado boolean;
BEGIN
  FOREACH v_id IN ARRAY ids LOOP
    bloqueado := false;
    BEGIN
      PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a1', ARRAY[v_id]);
    EXCEPTION WHEN SQLSTATE 'P0003' THEN
      GET STACKED DIAGNOSTICS v_hint = PG_EXCEPTION_HINT;
      IF v_hint IS DISTINCT FROM 'estado_cambio' THEN RAISE; END IF;
      bloqueado := true;
    END;
    IF NOT bloqueado THEN RAISE EXCEPTION 'FALLA: deshacer sobre % (no WD) no dio P0003', v_id; END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM public.players WHERE id = 'c1221000-0000-4000-8000-0000000000b6'
                  AND status = 'disqualified' AND status_reason = 'firma') THEN
    RAISE EXCEPTION 'FALLA: el DQ cambió';
  END IF;
  RAISE NOTICE 'OK quien no está en WD (DQ, aprobado) no cambia';
END $$;

-- Un id de otro torneo no cuenta como retirado de este (todo o nada).
DO $$
DECLARE bloqueado boolean := false;
BEGIN
  BEGIN
    PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a1', ARRAY['c1221000-0000-4000-8000-0000000000c1']::uuid[]);
  EXCEPTION WHEN SQLSTATE 'P0003' THEN
    bloqueado := true;
  END;
  IF NOT bloqueado THEN RAISE EXCEPTION 'FALLA: deshizo el WD de un jugador de otro torneo'; END IF;
  RAISE NOTICE 'OK un jugador de otro torneo no se toca';
END $$;

-- Torneo finalizado: torneo_cerrado y el WD queda.
DO $$
DECLARE bloqueado boolean := false; v_hint text;
BEGIN
  BEGIN
    PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a2', ARRAY['c1221000-0000-4000-8000-0000000000c1']::uuid[]);
  EXCEPTION WHEN SQLSTATE 'P0003' THEN
    GET STACKED DIAGNOSTICS v_hint = PG_EXCEPTION_HINT;
    IF v_hint IS DISTINCT FROM 'torneo_cerrado' THEN RAISE; END IF;
    bloqueado := true;
  END;
  IF NOT bloqueado THEN RAISE EXCEPTION 'FALLA: deshizo un WD en un torneo cerrado'; END IF;
  RAISE NOTICE 'OK torneo cerrado: el WD queda';
END $$;

-- Entrada inválida: ids repetidos o vacíos.
DO $$
DECLARE n integer := 0;
BEGIN
  BEGIN
    PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a1',
              ARRAY['c1221000-0000-4000-8000-0000000000b4', 'c1221000-0000-4000-8000-0000000000b4']::uuid[]);
  EXCEPTION WHEN SQLSTATE '22023' THEN n := n + 1;
  END;
  BEGIN
    PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a1', ARRAY[]::uuid[]);
  EXCEPTION WHEN SQLSTATE '22023' THEN n := n + 1;
  END;
  IF n <> 2 THEN RAISE EXCEPTION 'FALLA: ids repetidos o vacíos no dieron 22023 (% de 2)', n; END IF;
  RAISE NOTICE 'OK ids repetidos o vacíos: 22023';
END $$;

ROLLBACK;
