-- Pruebas SQL de 20261221130000_deshacer_retiro con ROLES REALES, contra el Postgres desechable del check `esquema`
-- (scripts/ci/esquema.mjs), con todas las migraciones aplicadas.
--
-- Qué exige:
--   · authenticated no ejecuta la RPC (ni el organizador desde el cliente) y el trigger aprobar_en_juego le sigue
--     cortando el UPDATE directo a 'approved' en juego;
--   · como service_role (la ruta /api/game): el UPDATE directo sigue bloqueado; la RPC deshace el WD de quien tiene
--     su fila en la tarjeta de su grupo y sigue en él; la pareja es todo o nada; quien no está en WD (DQ, aprobado,
--     pending, waitlist) no cambia; un torneo finalizado no se toca;
--   · en juego no es un atajo para aprobar: sin su tarjeta (pendiente marcado WD, WD de antes del inicio sin fila,
--     WD que D13 soltó del grupo, WD sin tarjeta de la ronda 2) → sin_tarjeta; tarjeta cerrada → tarjeta_cerrada;
--     su lugar ocupado mientras estaba retirado → equipo_lleno / cupo_lleno;
--   · antes del inicio (torneo open) deshace como siempre;
--   · colocar_inscrito_en_grupo usa los mismos predicados de cupo (cupo_del_torneo_excedido, equipo_excede_su_tope).
-- Cada caso es un DO que lanza una excepción si el resultado no es el esperado. Todo termina en ROLLBACK.
--
-- Torneos: a1 en juego por grupos (stroke play) · a2 cerrado · a3 tarjeta finalizada · a4 foursome (D13) ·
-- a5 scramble de parejas (tope de equipo) · a6 max_players · a7 open (antes del inicio) · a8 dos rondas sin tarjetas
-- de grupo (legado: se anota en rounds).

BEGIN;

-- ── Datos (como postgres) ────────────────────────────────────────────────────────────────────────────────────
INSERT INTO auth.users (id, email) VALUES
  ('a1221000-0000-4000-8000-0000000000a0', 'organizador-deshacer-retiro@prueba.test');

INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status, max_players, total_rounds) VALUES
  ('b1221000-0000-4000-8000-0000000000a1', 'En juego', 'dr-en-juego', 'a1221000-0000-4000-8000-0000000000a0', current_date, 'in_progress', NULL, 1),
  ('b1221000-0000-4000-8000-0000000000a2', 'Cerrado', 'dr-cerrado', 'a1221000-0000-4000-8000-0000000000a0', current_date, 'closed', NULL, 1),
  ('b1221000-0000-4000-8000-0000000000a3', 'Tarjeta cerrada', 'dr-tarjeta-cerrada', 'a1221000-0000-4000-8000-0000000000a0', current_date, 'in_progress', NULL, 1),
  ('b1221000-0000-4000-8000-0000000000a4', 'Foursome', 'dr-foursome', 'a1221000-0000-4000-8000-0000000000a0', current_date, 'in_progress', NULL, 1),
  ('b1221000-0000-4000-8000-0000000000a5', 'Scramble parejas', 'dr-scramble', 'a1221000-0000-4000-8000-0000000000a0', current_date, 'in_progress', NULL, 1),
  ('b1221000-0000-4000-8000-0000000000a6', 'Cupo', 'dr-cupo', 'a1221000-0000-4000-8000-0000000000a0', current_date, 'in_progress', 2, 1),
  ('b1221000-0000-4000-8000-0000000000a7', 'Abierto', 'dr-abierto', 'a1221000-0000-4000-8000-0000000000a0', current_date, 'open', NULL, 1),
  ('b1221000-0000-4000-8000-0000000000a8', 'Dos rondas', 'dr-dos-rondas', 'a1221000-0000-4000-8000-0000000000a0', current_date, 'in_progress', NULL, 2);

-- Prefijo del id = torneo: c1 → a1, c2 → a2, … c8 → a8.
INSERT INTO public.players (id, tournament_id, player_name, handicap_at_registration, status, status_reason, pending_user_id) VALUES
  -- a1: b1 retirado; b2+b3 pareja retirada; b4+b5 pareja a medias; b6 DQ; b7 aprobado; b8 pendiente marcado WD (sin
  --     grupo); b9 WD de antes del inicio (en el grupo, sin fila); ba pending; bb waitlist.
  ('c1000000-0000-4000-8000-0000000000b1', 'b1221000-0000-4000-8000-0000000000a1', 'Retirado', 10, 'withdrawn', 'se fue', gen_random_uuid()),
  ('c1000000-0000-4000-8000-0000000000b2', 'b1221000-0000-4000-8000-0000000000a1', 'Pareja A', 11, 'withdrawn', NULL, gen_random_uuid()),
  ('c1000000-0000-4000-8000-0000000000b3', 'b1221000-0000-4000-8000-0000000000a1', 'Pareja B', 12, 'withdrawn', NULL, gen_random_uuid()),
  ('c1000000-0000-4000-8000-0000000000b4', 'b1221000-0000-4000-8000-0000000000a1', 'Medias A', 13, 'withdrawn', NULL, gen_random_uuid()),
  ('c1000000-0000-4000-8000-0000000000b5', 'b1221000-0000-4000-8000-0000000000a1', 'Medias B', 14, 'approved', NULL, gen_random_uuid()),
  ('c1000000-0000-4000-8000-0000000000b6', 'b1221000-0000-4000-8000-0000000000a1', 'Descalificado', 15, 'disqualified', 'firma', gen_random_uuid()),
  ('c1000000-0000-4000-8000-0000000000b7', 'b1221000-0000-4000-8000-0000000000a1', 'Aprobado', 16, 'approved', NULL, gen_random_uuid()),
  ('c1000000-0000-4000-8000-0000000000b8', 'b1221000-0000-4000-8000-0000000000a1', 'Pendiente WD', 17, 'withdrawn', NULL, gen_random_uuid()),
  ('c1000000-0000-4000-8000-0000000000b9', 'b1221000-0000-4000-8000-0000000000a1', 'WD previo', 18, 'withdrawn', NULL, gen_random_uuid()),
  ('c1000000-0000-4000-8000-0000000000ba', 'b1221000-0000-4000-8000-0000000000a1', 'Pendiente', 19, 'pending', NULL, gen_random_uuid()),
  ('c1000000-0000-4000-8000-0000000000bb', 'b1221000-0000-4000-8000-0000000000a1', 'En espera', 20, 'waitlist', NULL, gen_random_uuid()),
  ('c2000000-0000-4000-8000-0000000000b1', 'b1221000-0000-4000-8000-0000000000a2', 'Retirado cerrado', 10, 'withdrawn', NULL, gen_random_uuid()),
  ('c3000000-0000-4000-8000-0000000000b1', 'b1221000-0000-4000-8000-0000000000a3', 'Retirado tarjeta cerrada', 10, 'withdrawn', NULL, gen_random_uuid()),
  -- a4 foursome: b1 aprobado, b2 colocado (D13 soltó a b3, retirado: sin grupo y sin fila).
  ('c4000000-0000-4000-8000-0000000000b1', 'b1221000-0000-4000-8000-0000000000a4', 'Foursome A', 10, 'approved', NULL, gen_random_uuid()),
  ('c4000000-0000-4000-8000-0000000000b2', 'b1221000-0000-4000-8000-0000000000a4', 'Foursome colocado', 11, 'approved', NULL, gen_random_uuid()),
  ('c4000000-0000-4000-8000-0000000000b3', 'b1221000-0000-4000-8000-0000000000a4', 'Foursome soltado', 12, 'withdrawn', NULL, gen_random_uuid()),
  -- a5 scramble de parejas: b1 aprobado, b2 retirado (conserva su fila), b3 colocado en su lugar.
  ('c5000000-0000-4000-8000-0000000000b1', 'b1221000-0000-4000-8000-0000000000a5', 'Scramble A', 10, 'approved', NULL, gen_random_uuid()),
  ('c5000000-0000-4000-8000-0000000000b2', 'b1221000-0000-4000-8000-0000000000a5', 'Scramble retirado', 11, 'withdrawn', NULL, gen_random_uuid()),
  ('c5000000-0000-4000-8000-0000000000b3', 'b1221000-0000-4000-8000-0000000000a5', 'Scramble colocado', 12, 'approved', NULL, gen_random_uuid()),
  -- a6 max_players = 2: b1 aprobado, b2 aprobado por colocar (D12) mientras b3 estaba retirado.
  ('c6000000-0000-4000-8000-0000000000b1', 'b1221000-0000-4000-8000-0000000000a6', 'Cupo A', 10, 'approved', NULL, gen_random_uuid()),
  ('c6000000-0000-4000-8000-0000000000b2', 'b1221000-0000-4000-8000-0000000000a6', 'Cupo D12', 11, 'approved', NULL, gen_random_uuid()),
  ('c6000000-0000-4000-8000-0000000000b3', 'b1221000-0000-4000-8000-0000000000a6', 'Cupo retirado', 12, 'withdrawn', NULL, gen_random_uuid()),
  -- a7 open: b1 retirado en un grupo sin tarjeta; b2 retirado sin grupo.
  ('c7000000-0000-4000-8000-0000000000b1', 'b1221000-0000-4000-8000-0000000000a7', 'Abierto grupo', 10, 'withdrawn', NULL, gen_random_uuid()),
  ('c7000000-0000-4000-8000-0000000000b2', 'b1221000-0000-4000-8000-0000000000a7', 'Abierto suelto', 11, 'withdrawn', NULL, gen_random_uuid()),
  -- a8 dos rondas, ronda 2 abierta: b1 aprobado; b2 retirado en la ronda 1 (startNextRound no le creó la 2);
  --    b3 retirado en la ronda 2 (tiene su tarjeta de la 2); b4 retirado con la tarjeta de la 2 cerrada.
  ('c8000000-0000-4000-8000-0000000000b1', 'b1221000-0000-4000-8000-0000000000a8', 'Dos rondas A', 10, 'approved', NULL, gen_random_uuid()),
  ('c8000000-0000-4000-8000-0000000000b2', 'b1221000-0000-4000-8000-0000000000a8', 'Retirado en la 1', 11, 'withdrawn', NULL, gen_random_uuid()),
  ('c8000000-0000-4000-8000-0000000000b3', 'b1221000-0000-4000-8000-0000000000a8', 'Retirado en la 2', 12, 'withdrawn', NULL, gen_random_uuid()),
  ('c8000000-0000-4000-8000-0000000000b4', 'b1221000-0000-4000-8000-0000000000a8', 'Retirado 2 cerrada', 13, 'withdrawn', NULL, gen_random_uuid());

INSERT INTO public.rondas_libres (id, codigo, course_name, fecha, creador_id, formato_juego, holes, estado) VALUES
  ('d1000000-0000-4000-8000-0000000000a1', 'DR1221', 'Cancha', current_date, 'a1221000-0000-4000-8000-0000000000a0', 'stroke_play', 18, 'en_curso'),
  ('d3000000-0000-4000-8000-0000000000a1', 'DR3221', 'Cancha', current_date, 'a1221000-0000-4000-8000-0000000000a0', 'stroke_play', 18, 'finalizada'),
  ('d4000000-0000-4000-8000-0000000000a1', 'DR4221', 'Cancha', current_date, 'a1221000-0000-4000-8000-0000000000a0', 'foursome', 18, 'en_curso'),
  ('d5000000-0000-4000-8000-0000000000a1', 'DR5221', 'Cancha', current_date, 'a1221000-0000-4000-8000-0000000000a0', 'scramble', 18, 'en_curso'),
  ('d6000000-0000-4000-8000-0000000000a1', 'DR6221', 'Cancha', current_date, 'a1221000-0000-4000-8000-0000000000a0', 'stroke_play', 18, 'en_curso');

-- Filas de tarjeta reales (la que el inicio o colocar materializan), una por jugador con tarjeta.
INSERT INTO public.ronda_libre_jugadores (id, ronda_id, nombre, handicap) VALUES
  ('f1000000-0000-4000-8000-0000000000b1', 'd1000000-0000-4000-8000-0000000000a1', 'Retirado', 10),
  ('f1000000-0000-4000-8000-0000000000b2', 'd1000000-0000-4000-8000-0000000000a1', 'Pareja A', 11),
  ('f1000000-0000-4000-8000-0000000000b3', 'd1000000-0000-4000-8000-0000000000a1', 'Pareja B', 12),
  ('f1000000-0000-4000-8000-0000000000b4', 'd1000000-0000-4000-8000-0000000000a1', 'Medias A', 13),
  ('f1000000-0000-4000-8000-0000000000b5', 'd1000000-0000-4000-8000-0000000000a1', 'Medias B', 14),
  ('f1000000-0000-4000-8000-0000000000b6', 'd1000000-0000-4000-8000-0000000000a1', 'Descalificado', 15),
  ('f1000000-0000-4000-8000-0000000000b7', 'd1000000-0000-4000-8000-0000000000a1', 'Aprobado', 16),
  ('f3000000-0000-4000-8000-0000000000b1', 'd3000000-0000-4000-8000-0000000000a1', 'Retirado tarjeta cerrada', 10),
  ('f4000000-0000-4000-8000-0000000000b1', 'd4000000-0000-4000-8000-0000000000a1', 'Foursome A', 10),
  ('f4000000-0000-4000-8000-0000000000b2', 'd4000000-0000-4000-8000-0000000000a1', 'Foursome colocado', 11),
  ('f5000000-0000-4000-8000-0000000000b1', 'd5000000-0000-4000-8000-0000000000a1', 'Scramble A', 10),
  ('f5000000-0000-4000-8000-0000000000b2', 'd5000000-0000-4000-8000-0000000000a1', 'Scramble retirado', 11),
  ('f5000000-0000-4000-8000-0000000000b3', 'd5000000-0000-4000-8000-0000000000a1', 'Scramble colocado', 12),
  ('f6000000-0000-4000-8000-0000000000b1', 'd6000000-0000-4000-8000-0000000000a1', 'Cupo A', 10),
  ('f6000000-0000-4000-8000-0000000000b2', 'd6000000-0000-4000-8000-0000000000a1', 'Cupo D12', 11),
  ('f6000000-0000-4000-8000-0000000000b3', 'd6000000-0000-4000-8000-0000000000a1', 'Cupo retirado', 12);

INSERT INTO public.tournament_groups (id, tournament_id, name, ronda_libre_id) VALUES
  ('e1000000-0000-4000-8000-0000000000a1', 'b1221000-0000-4000-8000-0000000000a1', 'G1', 'd1000000-0000-4000-8000-0000000000a1'),
  ('e3000000-0000-4000-8000-0000000000a1', 'b1221000-0000-4000-8000-0000000000a3', 'G3', 'd3000000-0000-4000-8000-0000000000a1'),
  ('e4000000-0000-4000-8000-0000000000a1', 'b1221000-0000-4000-8000-0000000000a4', 'G4', 'd4000000-0000-4000-8000-0000000000a1'),
  ('e5000000-0000-4000-8000-0000000000a1', 'b1221000-0000-4000-8000-0000000000a5', 'G5', 'd5000000-0000-4000-8000-0000000000a1'),
  ('e6000000-0000-4000-8000-0000000000a1', 'b1221000-0000-4000-8000-0000000000a6', 'G6', 'd6000000-0000-4000-8000-0000000000a1'),
  ('e7000000-0000-4000-8000-0000000000a1', 'b1221000-0000-4000-8000-0000000000a7', 'G7', NULL);

INSERT INTO public.tournament_group_players (group_id, player_id, jugador_ronda_id) VALUES
  ('e1000000-0000-4000-8000-0000000000a1', 'c1000000-0000-4000-8000-0000000000b1', 'f1000000-0000-4000-8000-0000000000b1'),
  ('e1000000-0000-4000-8000-0000000000a1', 'c1000000-0000-4000-8000-0000000000b2', 'f1000000-0000-4000-8000-0000000000b2'),
  ('e1000000-0000-4000-8000-0000000000a1', 'c1000000-0000-4000-8000-0000000000b3', 'f1000000-0000-4000-8000-0000000000b3'),
  ('e1000000-0000-4000-8000-0000000000a1', 'c1000000-0000-4000-8000-0000000000b4', 'f1000000-0000-4000-8000-0000000000b4'),
  ('e1000000-0000-4000-8000-0000000000a1', 'c1000000-0000-4000-8000-0000000000b5', 'f1000000-0000-4000-8000-0000000000b5'),
  ('e1000000-0000-4000-8000-0000000000a1', 'c1000000-0000-4000-8000-0000000000b6', 'f1000000-0000-4000-8000-0000000000b6'),
  ('e1000000-0000-4000-8000-0000000000a1', 'c1000000-0000-4000-8000-0000000000b7', 'f1000000-0000-4000-8000-0000000000b7'),
  ('e1000000-0000-4000-8000-0000000000a1', 'c1000000-0000-4000-8000-0000000000b9', NULL),
  ('e3000000-0000-4000-8000-0000000000a1', 'c3000000-0000-4000-8000-0000000000b1', 'f3000000-0000-4000-8000-0000000000b1'),
  ('e4000000-0000-4000-8000-0000000000a1', 'c4000000-0000-4000-8000-0000000000b1', 'f4000000-0000-4000-8000-0000000000b1'),
  ('e4000000-0000-4000-8000-0000000000a1', 'c4000000-0000-4000-8000-0000000000b2', 'f4000000-0000-4000-8000-0000000000b2'),
  ('e5000000-0000-4000-8000-0000000000a1', 'c5000000-0000-4000-8000-0000000000b1', 'f5000000-0000-4000-8000-0000000000b1'),
  ('e5000000-0000-4000-8000-0000000000a1', 'c5000000-0000-4000-8000-0000000000b2', 'f5000000-0000-4000-8000-0000000000b2'),
  ('e5000000-0000-4000-8000-0000000000a1', 'c5000000-0000-4000-8000-0000000000b3', 'f5000000-0000-4000-8000-0000000000b3'),
  ('e6000000-0000-4000-8000-0000000000a1', 'c6000000-0000-4000-8000-0000000000b1', 'f6000000-0000-4000-8000-0000000000b1'),
  ('e6000000-0000-4000-8000-0000000000a1', 'c6000000-0000-4000-8000-0000000000b2', 'f6000000-0000-4000-8000-0000000000b2'),
  ('e6000000-0000-4000-8000-0000000000a1', 'c6000000-0000-4000-8000-0000000000b3', 'f6000000-0000-4000-8000-0000000000b3'),
  ('e7000000-0000-4000-8000-0000000000a1', 'c7000000-0000-4000-8000-0000000000b1', NULL);

-- a8: tarjetas individuales (rounds). Ronda 1 cerrada para todos; la 2 la abrió startNextRound solo para quienes
-- estaban aprobados (b1, b3, b4); b3 y b4 se retiraron después, b4 con su tarjeta de la 2 ya cerrada.
INSERT INTO public.rounds (tournament_id, player_id, round_number, status) VALUES
  ('b1221000-0000-4000-8000-0000000000a8', 'c8000000-0000-4000-8000-0000000000b1', 1, 'closed'),
  ('b1221000-0000-4000-8000-0000000000a8', 'c8000000-0000-4000-8000-0000000000b2', 1, 'in_progress'),
  ('b1221000-0000-4000-8000-0000000000a8', 'c8000000-0000-4000-8000-0000000000b3', 1, 'closed'),
  ('b1221000-0000-4000-8000-0000000000a8', 'c8000000-0000-4000-8000-0000000000b4', 1, 'closed'),
  ('b1221000-0000-4000-8000-0000000000a8', 'c8000000-0000-4000-8000-0000000000b1', 2, 'in_progress'),
  ('b1221000-0000-4000-8000-0000000000a8', 'c8000000-0000-4000-8000-0000000000b3', 2, 'in_progress'),
  ('b1221000-0000-4000-8000-0000000000a8', 'c8000000-0000-4000-8000-0000000000b4', 2, 'closed');

-- Ayuda (pg_temp, sesión de la prueba): la RPC tiene que fallar con P0003 y este hint, sin escribir nada.
CREATE FUNCTION pg_temp.espera_hint(p_t uuid, p_ids uuid[], p_tope integer, p_hint text, p_caso text) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE v_hint text; v_antes text[]; v_despues text[];
BEGIN
  v_antes := ARRAY(SELECT status FROM public.players WHERE id = ANY (p_ids) ORDER BY id);
  BEGIN
    PERFORM public.deshacer_retiro(p_t, p_ids, p_tope);
  EXCEPTION WHEN SQLSTATE 'P0003' THEN
    GET STACKED DIAGNOSTICS v_hint = PG_EXCEPTION_HINT;
  END;
  IF v_hint IS DISTINCT FROM p_hint THEN
    RAISE EXCEPTION 'FALLA (%): esperaba P0003 %, salió %', p_caso, p_hint, COALESCE(v_hint, 'sin error');
  END IF;
  v_despues := ARRAY(SELECT status FROM public.players WHERE id = ANY (p_ids) ORDER BY id);
  IF v_antes IS DISTINCT FROM v_despues THEN
    RAISE EXCEPTION 'FALLA (%): falló pero cambió el estado (% → %)', p_caso, v_antes, v_despues;
  END IF;
  RAISE NOTICE 'OK %: %', p_hint, p_caso;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.espera_hint(uuid, uuid[], integer, text, text) TO service_role;

-- ── El organizador, desde el cliente (authenticated) ─────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a1221000-0000-4000-8000-0000000000a0","role":"authenticated"}';

DO $$
DECLARE bloqueado boolean := false;
BEGIN
  BEGIN
    PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a1', ARRAY['c1000000-0000-4000-8000-0000000000b1']::uuid[]);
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
    UPDATE public.players SET status = 'approved' WHERE id = 'c1000000-0000-4000-8000-0000000000b1';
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
  IF has_function_privilege('anon', 'public.deshacer_retiro(uuid, uuid[], integer)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.deshacer_retiro(uuid, uuid[], integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALLA: anon o authenticated tienen EXECUTE sobre deshacer_retiro';
  END IF;
  IF has_function_privilege('service_role', 'public.cupo_del_torneo_excedido(uuid, integer)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.equipo_excede_su_tope(uuid, integer, integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALLA: los predicados de cupo quedaron ejecutables desde la API';
  END IF;
  IF to_regprocedure('public.deshacer_retiro(uuid, uuid[])') IS NOT NULL THEN
    RAISE EXCEPTION 'FALLA: quedó la firma vieja de deshacer_retiro';
  END IF;
  RAISE NOTICE 'OK corre como service_role; anon y authenticated sin EXECUTE; predicados internos';
END $$;

-- El trigger sigue cortando el UPDATE directo (el bug original: la ruta hacía esto y respondía 500).
DO $$
DECLARE bloqueado boolean := false;
BEGIN
  BEGIN
    UPDATE public.players SET status = 'approved' WHERE id = 'c1000000-0000-4000-8000-0000000000b1';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'El torneo ya empezó%' THEN RAISE; END IF;
    bloqueado := true;
  END;
  IF NOT bloqueado THEN RAISE EXCEPTION 'FALLA: en juego service_role reaprobó con un UPDATE directo'; END IF;
  RAISE NOTICE 'OK el trigger aprobar_en_juego sigue cortando el UPDATE directo de service_role';
END $$;

-- ── Atajo para aprobar: sin su tarjeta no vuelve (P1) ──────────────────────────────────────────────────────
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a1', ARRAY['c1000000-0000-4000-8000-0000000000b8']::uuid[], NULL,
  'sin_tarjeta', 'pendiente marcado WD, sin grupo');
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a1', ARRAY['c1000000-0000-4000-8000-0000000000b9']::uuid[], NULL,
  'sin_tarjeta', 'WD de antes del inicio: en el grupo pero sin jugador_ronda_id');
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a4', ARRAY['c4000000-0000-4000-8000-0000000000b3']::uuid[], NULL,
  'sin_tarjeta', 'foursome: WD que D13 soltó del grupo y de la tarjeta');
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a8', ARRAY['c8000000-0000-4000-8000-0000000000b2']::uuid[], NULL,
  'sin_tarjeta', 'dos rondas: retirado en la 1, sin tarjeta de la ronda 2 (startNextRound)');
-- La pareja con uno sin tarjeta tampoco vuelve a medias.
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a1',
  ARRAY['c1000000-0000-4000-8000-0000000000b1', 'c1000000-0000-4000-8000-0000000000b9']::uuid[], NULL,
  'sin_tarjeta', 'pareja con uno sin fila: nadie cambia');

-- ── Tarjeta cerrada (P2) ───────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a3', ARRAY['c3000000-0000-4000-8000-0000000000b1']::uuid[], NULL,
  'tarjeta_cerrada', 'la tarjeta del grupo está finalizada');
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a8', ARRAY['c8000000-0000-4000-8000-0000000000b4']::uuid[], NULL,
  'tarjeta_cerrada', 'dos rondas: su tarjeta de la ronda 2 está cerrada');

-- ── Su lugar ocupado mientras estaba retirado (P2) ─────────────────────────────────────────────────────────
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a5', ARRAY['c5000000-0000-4000-8000-0000000000b2']::uuid[], 2,
  'equipo_lleno', 'scramble de parejas: colocar ocupó su lugar en el equipo');
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a6', ARRAY['c6000000-0000-4000-8000-0000000000b3']::uuid[], NULL,
  'cupo_lleno', 'max_players: colocar aprobó a otro (D12) en su cupo');

-- ── Estado ─────────────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a1',
  ARRAY['c1000000-0000-4000-8000-0000000000b4', 'c1000000-0000-4000-8000-0000000000b5']::uuid[], NULL,
  'estado_cambio', 'pareja a medias (WD + aprobado): todo o nada');
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a1', ARRAY['c1000000-0000-4000-8000-0000000000b6']::uuid[], NULL,
  'estado_cambio', 'un DQ no cambia');
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a1', ARRAY['c1000000-0000-4000-8000-0000000000b7']::uuid[], NULL,
  'estado_cambio', 'un aprobado no cambia');
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a1', ARRAY['c1000000-0000-4000-8000-0000000000ba']::uuid[], NULL,
  'estado_cambio', 'un pending no se aprueba por acá');
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a1', ARRAY['c1000000-0000-4000-8000-0000000000bb']::uuid[], NULL,
  'estado_cambio', 'un waitlist no se aprueba por acá');
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a1', ARRAY['c2000000-0000-4000-8000-0000000000b1']::uuid[], NULL,
  'estado_cambio', 'un jugador de otro torneo no se toca');
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a2', ARRAY['c2000000-0000-4000-8000-0000000000b1']::uuid[], NULL,
  'torneo_cerrado', 'torneo finalizado: el WD queda');

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.players WHERE id = 'c1000000-0000-4000-8000-0000000000b6'
                  AND status = 'disqualified' AND status_reason = 'firma') THEN
    RAISE EXCEPTION 'FALLA: el DQ cambió';
  END IF;
  RAISE NOTICE 'OK el DQ conserva su motivo';
END $$;

-- ── Casos felices ──────────────────────────────────────────────────────────────────────────────────────────
-- En juego, con su fila en la tarjeta del grupo: vuelve a approved y sigue en su grupo con la misma fila.
DO $$
DECLARE n integer;
BEGIN
  n := public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a1', ARRAY['c1000000-0000-4000-8000-0000000000b1']::uuid[]);
  IF n <> 1 THEN RAISE EXCEPTION 'FALLA: deshacer devolvió % filas', n; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.players WHERE id = 'c1000000-0000-4000-8000-0000000000b1'
                  AND status = 'approved' AND status_reason IS NULL AND status_changed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'FALLA: el retirado no quedó approved con status_reason limpio';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tournament_group_players WHERE player_id = 'c1000000-0000-4000-8000-0000000000b1'
                  AND group_id = 'e1000000-0000-4000-8000-0000000000a1'
                  AND jugador_ronda_id = 'f1000000-0000-4000-8000-0000000000b1') THEN
    RAISE EXCEPTION 'FALLA: el jugador no sigue en su grupo con su fila';
  END IF;
  RAISE NOTICE 'OK en juego deshacer devuelve al retirado a approved, en su grupo y con su fila';
END $$;

-- Pareja retirada completa: vuelven los dos.
DO $$
DECLARE n integer;
BEGIN
  n := public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a1',
         ARRAY['c1000000-0000-4000-8000-0000000000b2', 'c1000000-0000-4000-8000-0000000000b3']::uuid[]);
  IF n <> 2 OR (SELECT count(*) FROM public.players WHERE id IN ('c1000000-0000-4000-8000-0000000000b2',
                'c1000000-0000-4000-8000-0000000000b3') AND status = 'approved') <> 2 THEN
    RAISE EXCEPTION 'FALLA: la pareja no volvió completa (% filas)', n;
  END IF;
  RAISE NOTICE 'OK la pareja retirada vuelve completa';
END $$;

-- Con tope de equipo holgado (o sin tope) el retirado del scramble sí vuelve: el freno es el tope, no el formato.
DO $$
BEGIN
  PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a5', ARRAY['c5000000-0000-4000-8000-0000000000b2']::uuid[], 3);
  IF NOT EXISTS (SELECT 1 FROM public.players WHERE id = 'c5000000-0000-4000-8000-0000000000b2' AND status = 'approved') THEN
    RAISE EXCEPTION 'FALLA: con tope 3 el retirado del scramble no volvió';
  END IF;
  RAISE NOTICE 'OK scramble: con lugar en el equipo vuelve';
END $$;

-- Dos rondas: retirado durante la ronda 2, con su tarjeta de la 2 abierta, vuelve.
DO $$
BEGIN
  PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a8', ARRAY['c8000000-0000-4000-8000-0000000000b3']::uuid[]);
  IF NOT EXISTS (SELECT 1 FROM public.players WHERE id = 'c8000000-0000-4000-8000-0000000000b3' AND status = 'approved') THEN
    RAISE EXCEPTION 'FALLA: el retirado con tarjeta de la ronda 2 no volvió';
  END IF;
  RAISE NOTICE 'OK dos rondas: con su tarjeta de la ronda vigente vuelve';
END $$;

-- Antes del inicio (open): deshace como siempre, con grupo sin tarjeta o sin grupo.
DO $$
DECLARE n integer;
BEGIN
  n := public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a7',
         ARRAY['c7000000-0000-4000-8000-0000000000b1', 'c7000000-0000-4000-8000-0000000000b2']::uuid[]);
  IF n <> 2 OR (SELECT count(*) FROM public.players WHERE tournament_id = 'b1221000-0000-4000-8000-0000000000a7'
                 AND status = 'approved') <> 2 THEN
    RAISE EXCEPTION 'FALLA: antes del inicio no deshizo (% filas)', n;
  END IF;
  RAISE NOTICE 'OK antes del inicio deshace como siempre';
END $$;

-- ── Predicados de cupo (los mismos de colocar) ─────────────────────────────────────────────────────────────
RESET ROLE;
DO $$
BEGIN
  -- a6: 2 aprobados, max 2.
  IF NOT public.cupo_del_torneo_excedido('b1221000-0000-4000-8000-0000000000a6', 1)
     OR public.cupo_del_torneo_excedido('b1221000-0000-4000-8000-0000000000a6', 0)
     OR public.cupo_del_torneo_excedido('b1221000-0000-4000-8000-0000000000a1', 50) THEN
    RAISE EXCEPTION 'FALLA: cupo_del_torneo_excedido (max 2 con 2 aprobados; sin tope nunca)';
  END IF;
  -- G5 tras volver el retirado: 3 aprobados.
  IF NOT public.equipo_excede_su_tope('e5000000-0000-4000-8000-0000000000a1', 1, 3)
     OR public.equipo_excede_su_tope('e5000000-0000-4000-8000-0000000000a1', 0, 3) THEN
    RAISE EXCEPTION 'FALLA: equipo_excede_su_tope';
  END IF;
  IF position('public.equipo_excede_su_tope(p_grupo_destino, 1, v_max)' IN
              pg_get_functiondef('public.colocar_inscrito_en_grupo(uuid,uuid,uuid,jsonb,jsonb,jsonb,jsonb,boolean)'::regprocedure)) = 0
     OR position('public.cupo_del_torneo_excedido(p_tournament_id, 1)' IN
              pg_get_functiondef('public.colocar_inscrito_en_grupo(uuid,uuid,uuid,jsonb,jsonb,jsonb,jsonb,boolean)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'FALLA: colocar_inscrito_en_grupo no usa los predicados extraídos';
  END IF;
  RAISE NOTICE 'OK predicados de cupo, y colocar los usa';
END $$;
SET LOCAL ROLE service_role;

-- Entrada inválida: ids repetidos o vacíos, tope < 1.
DO $$
DECLARE n integer := 0;
BEGIN
  BEGIN
    PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a1',
              ARRAY['c1000000-0000-4000-8000-0000000000b4', 'c1000000-0000-4000-8000-0000000000b4']::uuid[]);
  EXCEPTION WHEN SQLSTATE '22023' THEN n := n + 1;
  END;
  BEGIN
    PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a1', ARRAY[]::uuid[]);
  EXCEPTION WHEN SQLSTATE '22023' THEN n := n + 1;
  END;
  BEGIN
    PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a1', ARRAY['c1000000-0000-4000-8000-0000000000b4']::uuid[], 0);
  EXCEPTION WHEN SQLSTATE '22023' THEN n := n + 1;
  END;
  IF n <> 3 THEN RAISE EXCEPTION 'FALLA: entrada inválida no dio 22023 (% de 3)', n; END IF;
  RAISE NOTICE 'OK ids repetidos o vacíos y tope < 1: 22023';
END $$;

ROLLBACK;
