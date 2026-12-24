-- Pruebas SQL de 20261223150000_llave_decision_comite (la decisión 'comite' de la llave) con ROLES REALES, contra el
-- Postgres desechable del check `esquema`.
--
-- Qué exige:
--   · el CHECK de decision acepta 'comite' y sigue rechazando una decisión desconocida (23514);
--   · avanzar_llave sigue solo de service_role (authenticated: 42501);
--   · 'comite' sin quién decidió -> 22023, sin tocar nada;
--   · 'comite' del organizador: fija ganador, decision 'comite', decidido_por, resultado NULL y pone al ganador en su
--     lado del cruce siguiente; repetirlo no cambia nada; otro ganador -> P0003;
--   · deshacer_decision_del_cruce deshace un 'comite' (y saca al ganador del cruce siguiente);
--   · 'comite' nunca es «adjudicación automática en contra»;
--   · adjudicar_con_la_tarjeta acepta 'comite' solo con la tarjeta del cruce cerrada y la misma huella (P0003 si sigue
--     en curso, si es otra tarjeta o si cambió tras leerla), con quién decidió y sin texto de resultado; sigue
--     rechazando walkover (22023);
--   · 'retiro' automático (sin quién decidió) sigue igual: lo que da `adjudicar_por_retiro` no cambió.
-- Todo corre en una transacción que termina en ROLLBACK.

BEGIN;

-- ── Datos (como postgres) ────────────────────────────────────────────────────────────────────────────────────
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a9c00000-0000-4000-8000-000000000001', 'org-llave-comite@prueba.test', '{"name":"Organizador"}'),
  ('a9c00000-0000-4000-8000-000000000011', 'j1-llave-comite@prueba.test', '{"name":"Jugador 1"}'),
  ('a9c00000-0000-4000-8000-000000000012', 'j2-llave-comite@prueba.test', '{"name":"Jugador 2"}'),
  ('a9c00000-0000-4000-8000-000000000013', 'j3-llave-comite@prueba.test', '{"name":"Jugador 3"}'),
  ('a9c00000-0000-4000-8000-000000000014', 'j4-llave-comite@prueba.test', '{"name":"Jugador 4"}');

INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status, bracket_mode) VALUES
  ('d9c00000-0000-4000-8000-000000000001', 'Llave comité', 'llave-comite', 'a9c00000-0000-4000-8000-000000000001', current_date, 'in_progress', 'single_elimination');

INSERT INTO public.players (id, tournament_id, player_name, handicap_at_registration, status, user_id) VALUES
  ('c9c00000-0000-4000-8000-000000000001', 'd9c00000-0000-4000-8000-000000000001', 'Jugador 1', 2, 'approved', 'a9c00000-0000-4000-8000-000000000011'),
  ('c9c00000-0000-4000-8000-000000000002', 'd9c00000-0000-4000-8000-000000000001', 'Jugador 2', 5, 'approved', 'a9c00000-0000-4000-8000-000000000012'),
  ('c9c00000-0000-4000-8000-000000000003', 'd9c00000-0000-4000-8000-000000000001', 'Jugador 3', 8, 'approved', 'a9c00000-0000-4000-8000-000000000013'),
  ('c9c00000-0000-4000-8000-000000000004', 'd9c00000-0000-4000-8000-000000000001', 'Jugador 4', 11, 'approved', 'a9c00000-0000-4000-8000-000000000014');

-- La tarjeta de la semifinal 1-4 (en curso; se cierra en la prueba de adjudicar_con_la_tarjeta).
INSERT INTO public.rondas_libres (id, codigo, course_name, fecha, formato_juego, holes, estado) VALUES
  ('e9c10000-0000-4000-8000-000000000010', 'LCOM10', 'Cancha', current_date, 'match_play', 18, 'en_curso');
INSERT INTO public.ronda_libre_jugadores (id, ronda_id, nombre, handicap, scores) VALUES
  ('e9c20000-0000-4000-8000-000000000001', 'e9c10000-0000-4000-8000-000000000010', 'Jugador 1', 0, '{"1":4}'),
  ('e9c20000-0000-4000-8000-000000000004', 'e9c10000-0000-4000-8000-000000000010', 'Jugador 4', 0, '{"1":5}');
INSERT INTO public.tournament_groups (id, tournament_id, name, ronda_libre_id) VALUES
  ('e9c30000-0000-4000-8000-000000000010', 'd9c00000-0000-4000-8000-000000000001', 'G1', 'e9c10000-0000-4000-8000-000000000010');
INSERT INTO public.tournament_group_players (group_id, player_id, jugador_ronda_id) VALUES
  ('e9c30000-0000-4000-8000-000000000010', 'c9c00000-0000-4000-8000-000000000001', 'e9c20000-0000-4000-8000-000000000001'),
  ('e9c30000-0000-4000-8000-000000000010', 'c9c00000-0000-4000-8000-000000000004', 'e9c20000-0000-4000-8000-000000000004');

-- Semifinales 1-4 (con su tarjeta) y 2-3, final por definir.
INSERT INTO public.tournament_bracket_matches
  (id, tournament_id, ronda, posicion, player_a_id, siembra_a, player_b_id, siembra_b, ganador_player_id, decision, group_id) VALUES
  ('f9c00000-0000-4000-8000-000000000010', 'd9c00000-0000-4000-8000-000000000001', 1, 0, 'c9c00000-0000-4000-8000-000000000001', 1, 'c9c00000-0000-4000-8000-000000000004', 4, NULL, NULL, 'e9c30000-0000-4000-8000-000000000010'),
  ('f9c00000-0000-4000-8000-000000000011', 'd9c00000-0000-4000-8000-000000000001', 1, 1, 'c9c00000-0000-4000-8000-000000000002', 2, 'c9c00000-0000-4000-8000-000000000003', 3, NULL, NULL, NULL),
  ('f9c00000-0000-4000-8000-000000000020', 'd9c00000-0000-4000-8000-000000000001', 2, 0, NULL, NULL, NULL, NULL, NULL, NULL, NULL);

-- ── El CHECK ─────────────────────────────────────────────────────────────────────────────────────────────────
DO $$ BEGIN
  UPDATE public.tournament_bracket_matches SET ganador_player_id = player_a_id, decision = 'otra'
   WHERE id = 'f9c00000-0000-4000-8000-000000000010';
  RAISE EXCEPTION 'FALLA: el CHECK aceptó una decisión desconocida';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK CHECK: decisión desconocida -> 23514';
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conname = 'tournament_bracket_matches_decision_check'
                    AND pg_get_constraintdef(oid) LIKE '%comite%') THEN
    RAISE EXCEPTION 'FALLA: el CHECK de decision no lleva comite';
  END IF;
  RAISE NOTICE 'OK CHECK: lleva comite';
END $$;

-- ── authenticated no avanza la llave ─────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a9c00000-0000-4000-8000-000000000001","role":"authenticated"}';
DO $$ BEGIN
  PERFORM public.avanzar_llave('f9c00000-0000-4000-8000-000000000010', 'c9c00000-0000-4000-8000-000000000001', 'comite', NULL,
                               'a9c00000-0000-4000-8000-000000000001');
  RAISE EXCEPTION 'FALLA: authenticated ejecutó avanzar_llave';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK authenticated: avanzar_llave -> 42501';
END $$;
RESET ROLE;

SET LOCAL ROLE service_role;
-- ── 'comite' sin quién decidió ───────────────────────────────────────────────────────────────────────────────
DO $$ BEGIN
  PERFORM public.avanzar_llave('f9c00000-0000-4000-8000-000000000010', 'c9c00000-0000-4000-8000-000000000001', 'comite', NULL, NULL);
  RAISE EXCEPTION 'FALLA: avanzar_llave aceptó comite sin quién decidió';
EXCEPTION WHEN SQLSTATE '22023' THEN RAISE NOTICE 'OK comite sin quién decidió -> 22023';
END $$;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.tournament_bracket_matches
              WHERE tournament_id = 'd9c00000-0000-4000-8000-000000000001'
                AND (ganador_player_id IS NOT NULL OR player_a_id IS NULL AND ronda = 1)) THEN
    RAISE EXCEPTION 'FALLA: el 22023 dejó cambios en la llave';
  END IF;
END $$;

-- ── 'comite' del organizador ─────────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE r jsonb; m public.tournament_bracket_matches%ROWTYPE; s public.tournament_bracket_matches%ROWTYPE;
BEGIN
  r := public.avanzar_llave('f9c00000-0000-4000-8000-000000000010', 'c9c00000-0000-4000-8000-000000000004', 'comite', NULL,
                            'a9c00000-0000-4000-8000-000000000001');
  SELECT * INTO m FROM public.tournament_bracket_matches WHERE id = 'f9c00000-0000-4000-8000-000000000010';
  SELECT * INTO s FROM public.tournament_bracket_matches WHERE id = 'f9c00000-0000-4000-8000-000000000020';
  IF (r->>'cambio')::boolean IS NOT TRUE OR r->>'cruce_siguiente' <> 'f9c00000-0000-4000-8000-000000000020'
     OR m.ganador_player_id <> 'c9c00000-0000-4000-8000-000000000004' OR m.decision <> 'comite'
     OR m.decidido_por IS DISTINCT FROM 'a9c00000-0000-4000-8000-000000000001' OR m.resultado IS NOT NULL OR m.decidido_at IS NULL
     OR s.player_a_id IS DISTINCT FROM 'c9c00000-0000-4000-8000-000000000004' OR s.siembra_a IS DISTINCT FROM 4::smallint THEN
    RAISE EXCEPTION 'FALLA: comite devolvió % o dejó el cruce %/% mal', r, m, s;
  END IF;
  RAISE NOTICE 'OK comite: ganador, decisión, quién decidió y el ganador en la final';

  r := public.avanzar_llave('f9c00000-0000-4000-8000-000000000010', 'c9c00000-0000-4000-8000-000000000004', 'comite', NULL,
                            'a9c00000-0000-4000-8000-000000000001');
  IF (r->>'cambio')::boolean IS NOT FALSE THEN
    RAISE EXCEPTION 'FALLA: repetir comite cambió algo: %', r;
  END IF;
  RAISE NOTICE 'OK comite repetido: sin cambio';
END $$;
DO $$ BEGIN
  PERFORM public.avanzar_llave('f9c00000-0000-4000-8000-000000000010', 'c9c00000-0000-4000-8000-000000000001', 'comite', NULL,
                               'a9c00000-0000-4000-8000-000000000001');
  RAISE EXCEPTION 'FALLA: comite cambió el ganador';
EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK comite con otro ganador -> P0003';
END $$;
-- ── Deshacer un 'comite' ─────────────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE r jsonb; m public.tournament_bracket_matches%ROWTYPE; s public.tournament_bracket_matches%ROWTYPE;
BEGIN
  r := public.deshacer_decision_del_cruce('f9c00000-0000-4000-8000-000000000010');
  SELECT * INTO m FROM public.tournament_bracket_matches WHERE id = 'f9c00000-0000-4000-8000-000000000010';
  SELECT * INTO s FROM public.tournament_bracket_matches WHERE id = 'f9c00000-0000-4000-8000-000000000020';
  IF (r->>'cambio')::boolean IS NOT TRUE OR m.ganador_player_id IS NOT NULL OR m.decision IS NOT NULL
     OR m.decidido_por IS NOT NULL OR s.player_a_id IS NOT NULL THEN
    RAISE EXCEPTION 'FALLA: deshacer comite devolvió % o dejó %/%', r, m, s;
  END IF;
  RAISE NOTICE 'OK deshacer comite: el cruce y la final quedan como antes';
END $$;

-- ── El retiro automático sigue igual ─────────────────────────────────────────────────────────────────────────
DO $$
DECLARE r jsonb; m public.tournament_bracket_matches%ROWTYPE;
BEGIN
  r := public.avanzar_llave('f9c00000-0000-4000-8000-000000000011', 'c9c00000-0000-4000-8000-000000000002', 'retiro', NULL, NULL);
  SELECT * INTO m FROM public.tournament_bracket_matches WHERE id = 'f9c00000-0000-4000-8000-000000000011';
  IF (r->>'cambio')::boolean IS NOT TRUE OR m.decision <> 'retiro' OR m.decidido_por IS NOT NULL
     OR m.ganador_player_id <> 'c9c00000-0000-4000-8000-000000000002' THEN
    RAISE EXCEPTION 'FALLA: el retiro automático cambió: % / %', r, m;
  END IF;
  RAISE NOTICE 'OK retiro automático: igual que antes';
END $$;

-- ── 'comite' sobre la tarjeta cerrada (adjudicar_con_la_tarjeta) ────────────────────────────────────────────────
-- La semifinal 1-4 quedó libre tras deshacer el 'comite' de arriba. Su tarjeta sigue en curso.
DO $$
DECLARE r jsonb; h text; m public.tournament_bracket_matches%ROWTYPE; s public.tournament_bracket_matches%ROWTYPE;
BEGIN
  h := public.huella_de_la_tarjeta('e9c10000-0000-4000-8000-000000000010');
  BEGIN
    PERFORM public.adjudicar_con_la_tarjeta('f9c00000-0000-4000-8000-000000000010', 'c9c00000-0000-4000-8000-000000000004', 'comite', NULL,
                                            'e9c10000-0000-4000-8000-000000000010', h, 'a9c00000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'FALLA: comite con la tarjeta en curso';
  EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK comite con la tarjeta en curso -> P0003';
  END;
  UPDATE public.rondas_libres SET estado = 'finalizada' WHERE id = 'e9c10000-0000-4000-8000-000000000010';
  h := public.huella_de_la_tarjeta('e9c10000-0000-4000-8000-000000000010');
  BEGIN
    PERFORM public.adjudicar_con_la_tarjeta('f9c00000-0000-4000-8000-000000000010', 'c9c00000-0000-4000-8000-000000000004', 'comite', NULL,
                                            'e9c10000-0000-4000-8000-0000000000ff', h, 'a9c00000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'FALLA: comite con la tarjeta de otro cruce';
  EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK comite con otra tarjeta -> P0003';
  END;
  BEGIN
    PERFORM public.adjudicar_con_la_tarjeta('f9c00000-0000-4000-8000-000000000010', 'c9c00000-0000-4000-8000-000000000004', 'comite', NULL,
                                            'e9c10000-0000-4000-8000-000000000010', h, NULL);
    RAISE EXCEPTION 'FALLA: comite sobre la tarjeta sin quién decide';
  EXCEPTION WHEN SQLSTATE '22023' THEN RAISE NOTICE 'OK comite sobre la tarjeta sin quién decide -> 22023';
  END;
  BEGIN
    PERFORM public.adjudicar_con_la_tarjeta('f9c00000-0000-4000-8000-000000000010', 'c9c00000-0000-4000-8000-000000000004', 'walkover', NULL,
                                            'e9c10000-0000-4000-8000-000000000010', h, 'a9c00000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'FALLA: adjudicar_con_la_tarjeta aceptó un walkover';
  EXCEPTION WHEN SQLSTATE '22023' THEN RAISE NOTICE 'OK walkover sobre la tarjeta -> 22023';
  END;
  -- La reabrieron, siguieron y la volvieron a cerrar después de leer la huella: P0003 con DETAIL 'huella', sin tocar nada.
  UPDATE public.ronda_libre_jugadores SET scores = '{"1":4,"2":4}' WHERE id = 'e9c20000-0000-4000-8000-000000000001';
  BEGIN
    PERFORM public.adjudicar_con_la_tarjeta('f9c00000-0000-4000-8000-000000000010', 'c9c00000-0000-4000-8000-000000000004', 'comite', NULL,
                                            'e9c10000-0000-4000-8000-000000000010', h, 'a9c00000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'FALLA: comite con la huella vieja';
  EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK comite con la huella vieja -> P0003';
  END;
  IF EXISTS (SELECT 1 FROM public.tournament_bracket_matches WHERE id = 'f9c00000-0000-4000-8000-000000000010' AND ganador_player_id IS NOT NULL) THEN
    RAISE EXCEPTION 'FALLA: un comite rechazado dejó ganador';
  END IF;
  -- Con la huella vigente: el comité adjudica (sin texto de resultado aunque lo manden).
  h := public.huella_de_la_tarjeta('e9c10000-0000-4000-8000-000000000010');
  r := public.adjudicar_con_la_tarjeta('f9c00000-0000-4000-8000-000000000010', 'c9c00000-0000-4000-8000-000000000004', 'comite', '1 UP',
                                       'e9c10000-0000-4000-8000-000000000010', h, 'a9c00000-0000-4000-8000-000000000001');
  SELECT * INTO m FROM public.tournament_bracket_matches WHERE id = 'f9c00000-0000-4000-8000-000000000010';
  SELECT * INTO s FROM public.tournament_bracket_matches WHERE id = 'f9c00000-0000-4000-8000-000000000020';
  IF (r->>'cambio')::boolean IS NOT TRUE OR m.ganador_player_id <> 'c9c00000-0000-4000-8000-000000000004' OR m.decision <> 'comite'
     OR m.decidido_por IS DISTINCT FROM 'a9c00000-0000-4000-8000-000000000001' OR m.resultado IS NOT NULL
     OR s.player_a_id IS DISTINCT FROM 'c9c00000-0000-4000-8000-000000000004' THEN
    RAISE EXCEPTION 'FALLA: comite sobre la tarjeta devolvió % o dejó %/%', r, m, s;
  END IF;
  RAISE NOTICE 'OK comite sobre la tarjeta cerrada: ganador, decisión, quién decidió, sin resultado y el ganador en la final';
END $$;

RESET ROLE;

-- ── adjudicacion_automatica_en_contra (privada: ningún rol del cliente la ejecuta; se prueba como su dueño) ──────
DO $$ BEGIN
  IF public.adjudicacion_automatica_en_contra('comite', 'a9c00000-0000-4000-8000-000000000001',
                                              'c9c00000-0000-4000-8000-000000000004', 'c9c00000-0000-4000-8000-000000000001')
     OR public.adjudicacion_automatica_en_contra('comite', NULL,
                                              'c9c00000-0000-4000-8000-000000000004', 'c9c00000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'FALLA: comite cuenta como adjudicación automática en contra';
  END IF;
  IF NOT public.adjudicacion_automatica_en_contra('retiro', NULL,
                                                  'c9c00000-0000-4000-8000-000000000002', 'c9c00000-0000-4000-8000-000000000003') THEN
    RAISE EXCEPTION 'FALLA: el retiro automático dejó de contar como adjudicación en contra';
  END IF;
  RAISE NOTICE 'OK comite nunca es adjudicación automática; el retiro automático sí';
END $$;

ROLLBACK;
