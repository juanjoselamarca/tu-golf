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
--   · 'comite' nunca es «adjudicación automática en contra» y adjudicar_con_la_tarjeta no la acepta (22023);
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

-- Semifinales 1-4 y 2-3, final por definir.
INSERT INTO public.tournament_bracket_matches
  (id, tournament_id, ronda, posicion, player_a_id, siembra_a, player_b_id, siembra_b, ganador_player_id, decision) VALUES
  ('f9c00000-0000-4000-8000-000000000010', 'd9c00000-0000-4000-8000-000000000001', 1, 0, 'c9c00000-0000-4000-8000-000000000001', 1, 'c9c00000-0000-4000-8000-000000000004', 4, NULL, NULL),
  ('f9c00000-0000-4000-8000-000000000011', 'd9c00000-0000-4000-8000-000000000001', 1, 1, 'c9c00000-0000-4000-8000-000000000002', 2, 'c9c00000-0000-4000-8000-000000000003', 3, NULL, NULL),
  ('f9c00000-0000-4000-8000-000000000020', 'd9c00000-0000-4000-8000-000000000001', 2, 0, NULL, NULL, NULL, NULL, NULL, NULL);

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
DO $$ BEGIN
  PERFORM public.adjudicar_con_la_tarjeta('f9c00000-0000-4000-8000-000000000011', 'c9c00000-0000-4000-8000-000000000002', 'comite', NULL,
                                          'f9c00000-0000-4000-8000-0000000000ff', 'huella', 'a9c00000-0000-4000-8000-000000000001');
  RAISE EXCEPTION 'FALLA: adjudicar_con_la_tarjeta aceptó comite';
EXCEPTION WHEN SQLSTATE '22023' THEN RAISE NOTICE 'OK adjudicar_con_la_tarjeta: comite -> 22023';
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
