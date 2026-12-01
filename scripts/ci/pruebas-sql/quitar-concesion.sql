-- Pruebas SQL de "sin_conceder" (deshacer «Gana el hoyo», migración 20261203100000) con roles reales.
-- La marca borra el CONCEDE (-1) de un hoyo y nada más: nunca borra golpes, nunca se guarda, valida la clave.
BEGIN;

INSERT INTO auth.users (id, email) VALUES
  ('f3000000-0000-4000-8000-000000000001', 'anota-match@prueba.test');

-- Un match de 2 en curso que anota el creador (los dos jugadores son invitados sin cuenta).
INSERT INTO public.rondas_libres (id, codigo, course_name, fecha, creador_id, formato_juego, holes, estado) VALUES
  ('f3100000-0000-4000-8000-000000000001', 'DADO01', 'Cancha', current_date, 'f3000000-0000-4000-8000-000000000001',
   'match_play', 18, 'en_curso');
INSERT INTO public.ronda_libre_jugadores (id, ronda_id, nombre, user_id, scores) VALUES
  ('f3200000-0000-4000-8000-000000000001', 'f3100000-0000-4000-8000-000000000001', 'A', NULL, '{"6":4}'),
  ('f3200000-0000-4000-8000-000000000002', 'f3100000-0000-4000-8000-000000000001', 'B', NULL, '{"6":5}');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"f3000000-0000-4000-8000-000000000001","role":"authenticated"}';

DO $$
DECLARE v jsonb;
BEGIN
  -- A gana el 7: B queda con CONCEDE.
  v := public.upsert_ronda_libre_scores('f3200000-0000-4000-8000-000000000002', 'DADO01', '{"7":-1}');
  IF v <> '{"6":5,"7":-1}'::jsonb THEN RAISE EXCEPTION 'FALLA: CONCEDE no entró: %', v; END IF;
  RAISE NOTICE 'OK dar el hoyo: CONCEDE guardado';

  -- Deshacer: la marca borra el CONCEDE y el hoyo queda vacío (no se guarda la marca).
  v := public.upsert_ronda_libre_scores('f3200000-0000-4000-8000-000000000002', 'DADO01', '{"7":"sin_conceder"}');
  IF v <> '{"6":5}'::jsonb THEN RAISE EXCEPTION 'FALLA: deshacer no borró el CONCEDE: %', v; END IF;
  RAISE NOTICE 'OK deshacer: el CONCEDE se borra en el servidor';

  -- Idempotente: la misma marca otra vez (reintento de la cola) no crea la clave ni falla.
  v := public.upsert_ronda_libre_scores('f3200000-0000-4000-8000-000000000002', 'DADO01', '{"7":"sin_conceder"}');
  IF v <> '{"6":5}'::jsonb THEN RAISE EXCEPTION 'FALLA: reintento cambió la tarjeta: %', v; END IF;
  RAISE NOTICE 'OK deshacer: reintento idempotente';

  -- Nunca borra golpes: con 5 golpes en el 6 la marca no hace nada.
  v := public.upsert_ronda_libre_scores('f3200000-0000-4000-8000-000000000002', 'DADO01', '{"6":"sin_conceder"}');
  IF v <> '{"6":5}'::jsonb THEN RAISE EXCEPTION 'FALLA: la marca borró golpes: %', v; END IF;
  RAISE NOTICE 'OK deshacer: no borra golpes anotados';

  -- Cambio de ganador (dos tarjetas, como los envía el teléfono): A da el 8 y después B lo gana.
  PERFORM public.upsert_ronda_libre_scores('f3200000-0000-4000-8000-000000000002', 'DADO01', '{"8":-1}');
  PERFORM public.upsert_ronda_libre_scores('f3200000-0000-4000-8000-000000000001', 'DADO01', '{"8":-1}');
  v := public.upsert_ronda_libre_scores('f3200000-0000-4000-8000-000000000002', 'DADO01', '{"8":"sin_conceder"}');
  IF v <> '{"6":5}'::jsonb THEN RAISE EXCEPTION 'FALLA: cambio de ganador dejó a B con CONCEDE: %', v; END IF;
  IF (SELECT scores FROM public.ronda_libre_jugadores WHERE id = 'f3200000-0000-4000-8000-000000000001')
     <> '{"6":4,"8":-1}'::jsonb THEN RAISE EXCEPTION 'FALLA: cambio de ganador: A sin CONCEDE'; END IF;
  RAISE NOTICE 'OK cambio de ganador: queda solo el CONCEDE del nuevo perdedor';

  -- Marca y golpes en el mismo delta: los golpes entran, el CONCEDE sale.
  v := public.upsert_ronda_libre_scores('f3200000-0000-4000-8000-000000000001', 'DADO01', '{"8":"sin_conceder","9":3}');
  IF v <> '{"6":4,"9":3}'::jsonb THEN RAISE EXCEPTION 'FALLA: delta mixto: %', v; END IF;
  RAISE NOTICE 'OK delta mixto: golpes y marca juntos';

  -- La marca en ninguna tarjeta queda guardada como texto.
  IF EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j, jsonb_each(j.scores) e
             WHERE j.ronda_id = 'f3100000-0000-4000-8000-000000000001' AND jsonb_typeof(e.value) <> 'number') THEN
    RAISE EXCEPTION 'FALLA: quedó un valor no numérico en scores';
  END IF;
  RAISE NOTICE 'OK la marca nunca se guarda';
END $$;

-- La clave de la marca pasa por el mismo validador que los golpes.
DO $$ BEGIN
  PERFORM public.upsert_ronda_libre_scores('f3200000-0000-4000-8000-000000000001', 'DADO01', '{"30":"sin_conceder"}');
  RAISE EXCEPTION 'FALLA: aceptó la marca en el hoyo 30';
EXCEPTION WHEN SQLSTATE 'P0004' THEN RAISE NOTICE 'OK validador: hoyo 30 con la marca -> P0004';
END $$;
DO $$ BEGIN
  PERFORM public.upsert_ronda_libre_scores('f3200000-0000-4000-8000-000000000001', 'DADO01', '{"07":"sin_conceder"}');
  RAISE EXCEPTION 'FALLA: aceptó la clave no canónica 07';
EXCEPTION WHEN SQLSTATE 'P0004' THEN RAISE NOTICE 'OK validador: clave 07 con la marca -> P0004';
END $$;
-- Otro texto cualquiera sigue rechazado (la marca no abre la puerta a strings).
DO $$ BEGIN
  PERFORM public.upsert_ronda_libre_scores('f3200000-0000-4000-8000-000000000001', 'DADO01', '{"7":"borrar"}');
  RAISE EXCEPTION 'FALLA: aceptó un texto que no es la marca';
EXCEPTION WHEN SQLSTATE 'P0004' THEN RAISE NOTICE 'OK validador: otro texto -> P0004';
END $$;

-- anon no borra: la tarjeta de un invitado de match play la anota cualquiera con el código (como los golpes), pero
-- la marca sigue sin borrar golpes. Se prueba solo que el permiso no cambió respecto de los golpes.
RESET ROLE;
SET LOCAL ROLE anon;
SET LOCAL request.jwt.claims = '{"role":"anon"}';
DO $$
DECLARE v jsonb;
BEGIN
  v := public.upsert_ronda_libre_scores('f3200000-0000-4000-8000-000000000002', 'DADO01', '{"6":"sin_conceder"}');
  IF v <> '{"6":5}'::jsonb THEN RAISE EXCEPTION 'FALLA: anon borró golpes: %', v; END IF;
  RAISE NOTICE 'OK anon: mismo permiso que los golpes y no borra golpes';
END $$;

ROLLBACK;
