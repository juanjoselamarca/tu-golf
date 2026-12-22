-- Pruebas SQL de 20261202120000_rondas_libres_tabla_si_del_match (LB-22) con ROLES REALES, contra el Postgres
-- desechable del check `esquema` (scripts/ci/esquema.mjs), con todas las migraciones aplicadas.
--
-- Qué exige:
--   · anon lee si_course_id (la vista en vivo pública reparte los mismos golpes que el scorer);
--   · el creador (authenticated) NO la escribe: ni al crear la ronda con valor ni con un UPDATE → 42501;
--   · el creador sigue actualizando el resto de su ronda (el trigger mira solo si_course_id);
--   · service_role la escribe (fijarTablaDeSiDelMatch).
--
-- Cada caso es un DO que lanza una excepción si el resultado no es el esperado. Todo termina en ROLLBACK.

BEGIN;

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a7e00000-0000-4000-8000-000000000001', 'creador-si@prueba.test', '{"name":"Creador"}');

INSERT INTO public.courses (id, nombre) VALUES
  ('d7e00000-0000-4000-8000-000000000001', 'Cancha (VARONES)'),
  ('d7e00000-0000-4000-8000-000000000002', 'Cancha (DAMAS)');

INSERT INTO public.rondas_libres (id, codigo, course_name, course_id, fecha, creador_id, formato_juego, modo_juego, holes, estado) VALUES
  ('b7e00000-0000-4000-8000-000000000001', 'SIM001', 'Cancha', 'd7e00000-0000-4000-8000-000000000001', current_date,
   'a7e00000-0000-4000-8000-000000000001', 'match_play', 'neto', 9, 'en_curso');

-- ── anon: lee la columna ─────────────────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE anon;
SET LOCAL request.jwt.claims = '{"role":"anon"}';

DO $$ BEGIN
  PERFORM si_course_id FROM public.rondas_libres LIMIT 1;
  RAISE NOTICE 'OK anon lee si_course_id';
END $$;

RESET ROLE;

-- ── Creador: no la escribe ───────────────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a7e00000-0000-4000-8000-000000000001","role":"authenticated"}';

-- El 42501 tiene que venir del TRIGGER (DETAIL si_solo_servidor), no de RLS ni de un grant: si no, la prueba
-- pasaría aunque el trigger no existiera.
DO $$
DECLARE d text;
BEGIN
  UPDATE public.rondas_libres SET si_course_id = 'd7e00000-0000-4000-8000-000000000002'
   WHERE id = 'b7e00000-0000-4000-8000-000000000001';
  RAISE EXCEPTION 'FALLA: el creador escribió si_course_id';
EXCEPTION WHEN insufficient_privilege THEN
  GET STACKED DIAGNOSTICS d = PG_EXCEPTION_DETAIL;
  IF d IS DISTINCT FROM 'si_solo_servidor' THEN RAISE EXCEPTION 'FALLA: el 42501 no vino del trigger (DETAIL %)', d; END IF;
  RAISE NOTICE 'OK el creador no cambia si_course_id -> 42501 del trigger';
END $$;

DO $$
DECLARE d text;
BEGIN
  INSERT INTO public.rondas_libres (codigo, course_name, course_id, fecha, creador_id, formato_juego, modo_juego, si_course_id)
  VALUES ('SIM002', 'Cancha', 'd7e00000-0000-4000-8000-000000000001', current_date,
          'a7e00000-0000-4000-8000-000000000001', 'match_play', 'neto', 'd7e00000-0000-4000-8000-000000000002');
  RAISE EXCEPTION 'FALLA: el creador creó una ronda con si_course_id';
EXCEPTION WHEN insufficient_privilege THEN
  GET STACKED DIAGNOSTICS d = PG_EXCEPTION_DETAIL;
  IF d IS DISTINCT FROM 'si_solo_servidor' THEN RAISE EXCEPTION 'FALLA: el 42501 no vino del trigger (DETAIL %)', d; END IF;
  RAISE NOTICE 'OK el creador no crea con si_course_id -> 42501 del trigger';
END $$;

DO $$
DECLARE n integer;
BEGIN
  UPDATE public.rondas_libres SET course_name = 'Cancha renombrada'
   WHERE id = 'b7e00000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'FALLA: el creador no pudo actualizar su ronda (% filas)', n; END IF;
  RAISE NOTICE 'OK el creador sigue actualizando el resto de su ronda';
END $$;

RESET ROLE;

-- ── service_role: la escribe ─────────────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE service_role;

DO $$
DECLARE v uuid;
BEGIN
  UPDATE public.rondas_libres SET si_course_id = 'd7e00000-0000-4000-8000-000000000002'
   WHERE id = 'b7e00000-0000-4000-8000-000000000001'
  RETURNING si_course_id INTO v;
  IF v IS DISTINCT FROM 'd7e00000-0000-4000-8000-000000000002'::uuid THEN
    RAISE EXCEPTION 'FALLA: service_role no fijó si_course_id';
  END IF;
  RAISE NOTICE 'OK service_role fija si_course_id';
END $$;

RESET ROLE;

ROLLBACK;
