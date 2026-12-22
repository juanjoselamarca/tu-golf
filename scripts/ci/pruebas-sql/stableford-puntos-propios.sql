-- Pruebas SQL de 20261219120000_tournaments_stableford_points y 20261219130000_rondas_libres_stableford_points con
-- ROLES REALES, contra el Postgres desechable del check `esquema` (scripts/ci/esquema.mjs), con todas las migraciones.
--
-- Qué exige:
--   · es_tabla_stableford_valida: las seis claves, enteros de −99 a 99, estrictamente crecientes de «doble o peor» a
--     «albatros o mejor» (la misma regla que `esTablaStablefordValida` en src/golf/core/stableford-score.ts);
--   · tournaments y rondas_libres solo guardan null (la oficial) o una tabla válida (CHECK);
--   · la tabla de la tarjeta la fija el servidor: anon y authenticated no la escriben (ni el creador de la ronda), y sí
--     pueden seguir escribiendo el resto de la ronda; postgres/service_role (el inicio del torneo) sí la escribe;
--   · anon lee la tabla de la tarjeta (el en vivo público puntúa con ella);
--   · el organizador (authenticated, por PostgREST) cambia la tabla del torneo SOLO en borrador sin tarjetas ni golpes
--     (trigger tournaments_stableford_fijo_en_juego); el resto del torneo lo sigue editando; postgres/service_role pasan.
-- Cada caso es un DO que lanza una excepción si el resultado no es el esperado. Todo termina en ROLLBACK.

BEGIN;

-- ── La función del CHECK ────────────────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  buena jsonb := '{"albatross_or_better":10,"eagle":7,"birdie":5,"par":3,"bogey":1,"double_or_worse":0}';
BEGIN
  IF NOT public.es_tabla_stableford_valida(buena) THEN RAISE EXCEPTION 'FALLA: rechazó una tabla propia válida'; END IF;
  IF NOT public.es_tabla_stableford_valida('{"albatross_or_better":5,"eagle":4,"birdie":3,"par":2,"bogey":1,"double_or_worse":0}') THEN
    RAISE EXCEPTION 'FALLA: rechazó la oficial';
  END IF;
  IF NOT public.es_tabla_stableford_valida('{"albatross_or_better":8,"eagle":5,"birdie":2,"par":0,"bogey":-1,"double_or_worse":-3}') THEN
    RAISE EXCEPTION 'FALLA: rechazó un Stableford modificado con negativos';
  END IF;
  IF public.es_tabla_stableford_valida(NULL) THEN RAISE EXCEPTION 'FALLA: null cuenta como tabla'; END IF;
  IF public.es_tabla_stableford_valida('[1,2,3,4,5,6]') THEN RAISE EXCEPTION 'FALLA: aceptó un arreglo'; END IF;
  IF public.es_tabla_stableford_valida(buena - 'par') THEN RAISE EXCEPTION 'FALLA: aceptó una tabla sin par'; END IF;
  IF public.es_tabla_stableford_valida(jsonb_set(buena, '{par}', '"3"')) THEN RAISE EXCEPTION 'FALLA: aceptó un texto'; END IF;
  IF public.es_tabla_stableford_valida(jsonb_set(buena, '{par}', '2.5')) THEN RAISE EXCEPTION 'FALLA: aceptó un decimal'; END IF;
  IF public.es_tabla_stableford_valida(jsonb_set(buena, '{albatross_or_better}', '100')) THEN RAISE EXCEPTION 'FALLA: aceptó 100'; END IF;
  IF public.es_tabla_stableford_valida(jsonb_set(buena, '{double_or_worse}', '-100')) THEN RAISE EXCEPTION 'FALLA: aceptó -100'; END IF;
  IF public.es_tabla_stableford_valida(jsonb_set(buena, '{birdie}', '3')) THEN RAISE EXCEPTION 'FALLA: aceptó birdie = par'; END IF;
  IF public.es_tabla_stableford_valida(jsonb_set(buena, '{birdie}', '2')) THEN RAISE EXCEPTION 'FALLA: aceptó birdie < par'; END IF;
  RAISE NOTICE 'OK es_tabla_stableford_valida: claves, enteros, rango y orden';
END $$;

-- ── Datos (como postgres) ────────────────────────────────────────────────────────────────────────────────────
INSERT INTO auth.users (id, email) VALUES
  ('a9190000-0000-4000-8000-000000000000', 'organizador-stableford@prueba.test');

INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status, format, stableford_points) VALUES
  ('b9190000-0000-4000-8000-000000000001', 'Stableford propios', 'stableford-propios-sql', 'a9190000-0000-4000-8000-000000000000',
   current_date, 'in_progress', 'stableford',
   '{"albatross_or_better":10,"eagle":7,"birdie":5,"par":3,"bogey":1,"double_or_worse":0}');

-- El inicio del torneo (service role) copia la tabla a la tarjeta del grupo.
INSERT INTO public.rondas_libres (id, codigo, course_name, fecha, creador_id, formato_juego, holes, estado, stableford_points) VALUES
  ('d9190000-0000-4000-8000-000000000001', 'SP9191', 'Cancha', current_date, 'a9190000-0000-4000-8000-000000000000',
   'stableford', 18, 'en_curso', '{"albatross_or_better":10,"eagle":7,"birdie":5,"par":3,"bogey":1,"double_or_worse":0}');

DO $$ BEGIN
  UPDATE public.tournaments SET stableford_points = '{"albatross_or_better":1,"eagle":2,"birdie":3,"par":4,"bogey":5,"double_or_worse":6}'
   WHERE id = 'b9190000-0000-4000-8000-000000000001';
  RAISE EXCEPTION 'FALLA: tournaments aceptó una tabla que decrece';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK tournaments: tabla que decrece -> 23514';
END $$;

DO $$ BEGIN
  UPDATE public.rondas_libres SET stableford_points = '{"par":2}' WHERE id = 'd9190000-0000-4000-8000-000000000001';
  RAISE EXCEPTION 'FALLA: rondas_libres aceptó una tabla incompleta';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK rondas_libres: tabla incompleta -> 23514';
END $$;

DO $$ BEGIN
  UPDATE public.tournaments SET stableford_points = NULL WHERE id = 'b9190000-0000-4000-8000-000000000001';
  UPDATE public.tournaments SET stableford_points = '{"albatross_or_better":10,"eagle":7,"birdie":5,"par":3,"bogey":1,"double_or_worse":0}'
   WHERE id = 'b9190000-0000-4000-8000-000000000001';
  RAISE NOTICE 'OK tournaments: null (la oficial) y una tabla propia válida';
END $$;

-- Torneos del candado de la tabla (trigger tournaments_stableford_fijo_en_juego): borrador libre, abierto, borrador con
-- una tarjeta armada (inicio que falló a medias) y borrador con un golpe anotado. El en juego es b919…0001.
INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status, format) VALUES
  ('b9190000-0000-4000-8000-000000000002', 'Borrador', 'stableford-sql-borrador', 'a9190000-0000-4000-8000-000000000000', current_date, 'draft', 'stableford'),
  ('b9190000-0000-4000-8000-000000000003', 'Abierto', 'stableford-sql-abierto', 'a9190000-0000-4000-8000-000000000000', current_date, 'open', 'stableford'),
  ('b9190000-0000-4000-8000-000000000004', 'Con tarjeta', 'stableford-sql-tarjeta', 'a9190000-0000-4000-8000-000000000000', current_date, 'draft', 'stableford'),
  ('b9190000-0000-4000-8000-000000000005', 'Con golpe', 'stableford-sql-golpe', 'a9190000-0000-4000-8000-000000000000', current_date, 'draft', 'stableford');
INSERT INTO public.tournament_groups (id, tournament_id, name, ronda_libre_id) VALUES
  ('e9190000-0000-4000-8000-000000000004', 'b9190000-0000-4000-8000-000000000004', 'G1', 'd9190000-0000-4000-8000-000000000001');
INSERT INTO public.players (id, tournament_id, player_name, handicap_at_registration, status, user_id) VALUES
  ('c9190000-0000-4000-8000-000000000005', 'b9190000-0000-4000-8000-000000000005', 'Jugador 1', 10, 'approved', 'a9190000-0000-4000-8000-000000000000');
INSERT INTO public.rounds (id, tournament_id, player_id, status) VALUES
  ('f9190000-0000-4000-8000-000000000005', 'b9190000-0000-4000-8000-000000000005', 'c9190000-0000-4000-8000-000000000005', 'in_progress');
INSERT INTO public.hole_scores (round_id, hole_number, par, gross_score) VALUES ('f9190000-0000-4000-8000-000000000005', 1, 4, 5);

-- ── El creador de la ronda (authenticated) no fija la tabla de su tarjeta ──────────────────────────────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a9190000-0000-4000-8000-000000000000","role":"authenticated"}';

-- Control: el creador sí escribe su ronda (si esto fallara, el 42501 de abajo no probaría el trigger).
DO $$ BEGIN
  UPDATE public.rondas_libres SET course_name = 'Cancha 2' WHERE id = 'd9190000-0000-4000-8000-000000000001';
  IF NOT FOUND THEN RAISE EXCEPTION 'FALLA: el creador no puede escribir su ronda (el control no sirve)'; END IF;
  RAISE NOTICE 'OK authenticated: el creador escribe el resto de su ronda';
END $$;

DO $$
DECLARE detalle text;
BEGIN
  UPDATE public.rondas_libres SET stableford_points = NULL WHERE id = 'd9190000-0000-4000-8000-000000000001';
  RAISE EXCEPTION 'FALLA: authenticated cambió la tabla de la tarjeta';
EXCEPTION WHEN insufficient_privilege THEN
  GET STACKED DIAGNOSTICS detalle = PG_EXCEPTION_DETAIL;
  IF detalle IS DISTINCT FROM 'stableford_solo_servidor' THEN RAISE EXCEPTION 'FALLA: 42501 sin el trigger (detalle %)', detalle; END IF;
  RAISE NOTICE 'OK authenticated: no cambia la tabla de la tarjeta -> 42501 stableford_solo_servidor';
END $$;

DO $$ BEGIN
  INSERT INTO public.rondas_libres (codigo, course_name, fecha, creador_id, formato_juego, holes, estado, stableford_points) VALUES
    ('SP9192', 'Cancha', current_date, 'a9190000-0000-4000-8000-000000000000', 'stableford', 18, 'en_curso',
     '{"albatross_or_better":10,"eagle":7,"birdie":5,"par":3,"bogey":1,"double_or_worse":0}');
  RAISE EXCEPTION 'FALLA: authenticated creó una ronda con tabla propia';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK authenticated: no crea una ronda con tabla propia -> 42501';
END $$;

-- ── El organizador (authenticated) y la tabla de su torneo ───────────────────────────────────────────────────
-- Control: edita el torneo en juego (si esto fallara, el 42501 de abajo no probaría el trigger).
DO $$ BEGIN
  UPDATE public.tournaments SET name = 'Stableford propios 2' WHERE id = 'b9190000-0000-4000-8000-000000000001';
  IF NOT FOUND THEN RAISE EXCEPTION 'FALLA: el organizador no edita su torneo (el control no sirve)'; END IF;
  RAISE NOTICE 'OK authenticated: el organizador edita el resto del torneo en juego';
END $$;

DO $$ BEGIN
  UPDATE public.tournaments SET stableford_points = '{"albatross_or_better":9,"eagle":7,"birdie":5,"par":2,"bogey":0,"double_or_worse":-1}'
   WHERE id = 'b9190000-0000-4000-8000-000000000002';
  IF NOT FOUND THEN RAISE EXCEPTION 'FALLA: el organizador no ve su borrador'; END IF;
  IF (SELECT (stableford_points ->> 'par')::int FROM public.tournaments WHERE id = 'b9190000-0000-4000-8000-000000000002') IS DISTINCT FROM 2 THEN
    RAISE EXCEPTION 'FALLA: el borrador no guardó la tabla';
  END IF;
  UPDATE public.tournaments SET stableford_points = NULL WHERE id = 'b9190000-0000-4000-8000-000000000002';
  RAISE NOTICE 'OK authenticated: en borrador cambia la tabla (propia y vuelta a la oficial)';
END $$;

DO $$
DECLARE
  t uuid;
  detalle text;
BEGIN
  FOREACH t IN ARRAY ARRAY['b9190000-0000-4000-8000-000000000001', 'b9190000-0000-4000-8000-000000000003',
                           'b9190000-0000-4000-8000-000000000004', 'b9190000-0000-4000-8000-000000000005']::uuid[] LOOP
    BEGIN
      UPDATE public.tournaments SET stableford_points = '{"albatross_or_better":9,"eagle":7,"birdie":5,"par":2,"bogey":0,"double_or_worse":-1}'
       WHERE id = t;
      RAISE EXCEPTION 'FALLA: el organizador cambió la tabla del torneo % (en juego, abierto, con tarjeta o con golpe)', t;
    EXCEPTION WHEN insufficient_privilege THEN
      GET STACKED DIAGNOSTICS detalle = PG_EXCEPTION_DETAIL;
      IF detalle IS DISTINCT FROM 'stableford_fijo_en_juego' THEN RAISE EXCEPTION 'FALLA: 42501 sin el trigger en % (detalle %)', t, detalle; END IF;
    END;
  END LOOP;
  RAISE NOTICE 'OK authenticated: en juego, abierto, con tarjeta o con golpe la tabla no cambia -> 42501 stableford_fijo_en_juego';
END $$;

-- ── anon lee la tabla de la tarjeta (el en vivo público puntúa con ella) ──────────────────────────────────────
RESET ROLE;
SET LOCAL ROLE anon;

DO $$ BEGIN
  IF (SELECT (stableford_points ->> 'birdie')::int FROM public.rondas_libres WHERE id = 'd9190000-0000-4000-8000-000000000001') IS DISTINCT FROM 5 THEN
    RAISE EXCEPTION 'FALLA: anon no lee la tabla de la tarjeta';
  END IF;
  RAISE NOTICE 'OK anon: lee la tabla de la tarjeta';
END $$;

DO $$ BEGIN
  UPDATE public.rondas_libres SET stableford_points = NULL WHERE id = 'd9190000-0000-4000-8000-000000000001';
  IF (SELECT stableford_points IS NULL FROM public.rondas_libres WHERE id = 'd9190000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'FALLA: anon borró la tabla de la tarjeta';
  END IF;
  RAISE NOTICE 'OK anon: no cambia la tabla de la tarjeta (sin filas visibles para escribir)';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK anon: no cambia la tabla de la tarjeta -> 42501';
END $$;

ROLLBACK;
