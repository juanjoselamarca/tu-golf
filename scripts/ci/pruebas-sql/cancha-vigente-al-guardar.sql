-- Pruebas SQL de 20261202110100_cancha_vigente_al_guardar contra el Postgres desechable del check `esquema`
-- (scripts/ci/esquema.mjs), con todas las migraciones aplicadas.
--
-- Qué exige (LB-21, revisión Fable #948 P1-1): una ronda libre, un torneo o una ronda de torneo que se crea (o cambia
-- de cancha) sobre una ficha redirigida queda sobre su canónica, también cuando el que inserta es un usuario
-- autenticado (el teléfono con un favorito viejo). Una fila que ya existe sobre la ficha vieja no se mueve si se
-- actualizan otras columnas. Una ficha vigente no cambia. Todo termina en ROLLBACK.

BEGIN;

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a8d00000-0000-4000-8000-000000000001', 'cancha-vigente@prueba.test', '{"name":"Organizador"}');

INSERT INTO public.courses (id, nombre, fuente, activa) VALUES
  ('c8000000-0000-4000-8000-000000000002', 'C.G. Vigente - Vigente (VARONES)', 'fedegolf', true),
  ('c8000000-0000-4000-8000-000000000003', 'Club de Golf Otra', 'manual', true);
INSERT INTO public.courses (id, nombre, fuente, activa, canonical_course_id) VALUES
  ('c8000000-0000-4000-8000-000000000001', 'Club de Golf Vigente', 'manual', false, 'c8000000-0000-4000-8000-000000000002');

-- Una fila vieja sobre la manual, creada antes de la guarda (se simula desactivando el trigger para esta inserción).
ALTER TABLE public.rondas_libres DISABLE TRIGGER cancha_vigente_al_guardar;
INSERT INTO public.rondas_libres (id, codigo, course_id, course_name, fecha, creador_id, formato_juego, modo_juego, holes, estado)
VALUES ('b8d00000-0000-4000-8000-000000000009', 'VIGE09', 'c8000000-0000-4000-8000-000000000001', 'Vigente', current_date,
        'a8d00000-0000-4000-8000-000000000001', 'stroke_play', 'gross', 18, 'en_curso');
ALTER TABLE public.rondas_libres ENABLE TRIGGER cancha_vigente_al_guardar;

DO $$
DECLARE v uuid;
BEGIN
  -- Como service_role (APIs del servidor): ronda libre, torneo y ronda de torneo.
  INSERT INTO public.rondas_libres (id, codigo, course_id, course_name, fecha, creador_id, formato_juego, modo_juego, holes, estado)
  VALUES ('b8d00000-0000-4000-8000-000000000001', 'VIGE01', 'c8000000-0000-4000-8000-000000000001', 'Vigente', current_date,
          'a8d00000-0000-4000-8000-000000000001', 'stroke_play', 'gross', 18, 'en_curso');
  SELECT course_id INTO v FROM public.rondas_libres WHERE id = 'b8d00000-0000-4000-8000-000000000001';
  IF v IS DISTINCT FROM 'c8000000-0000-4000-8000-000000000002' THEN
    RAISE EXCEPTION 'ronda libre sobre la manual debía quedar en la canónica, quedó %', v;
  END IF;

  INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status, course_id)
  VALUES ('d8d00000-0000-4000-8000-000000000001', 'Torneo vigente', 'torneo-vigente', 'a8d00000-0000-4000-8000-000000000001',
          current_date, 'draft', 'c8000000-0000-4000-8000-000000000001');
  SELECT course_id INTO v FROM public.tournaments WHERE id = 'd8d00000-0000-4000-8000-000000000001';
  IF v IS DISTINCT FROM 'c8000000-0000-4000-8000-000000000002' THEN
    RAISE EXCEPTION 'torneo sobre la manual debía quedar en la canónica, quedó %', v;
  END IF;

  INSERT INTO public.tournament_rounds (id, tournament_id, round_number, course_id, hole_count)
  VALUES ('f8d00000-0000-4000-8000-000000000001', 'd8d00000-0000-4000-8000-000000000001', 1,
          'c8000000-0000-4000-8000-000000000001', 18);
  SELECT course_id INTO v FROM public.tournament_rounds WHERE id = 'f8d00000-0000-4000-8000-000000000001';
  IF v IS DISTINCT FROM 'c8000000-0000-4000-8000-000000000002' THEN
    RAISE EXCEPTION 'ronda de torneo sobre la manual debía quedar en la canónica, quedó %', v;
  END IF;

  -- Cambiar la cancha a la manual: también se redirige. A una ficha vigente: queda tal cual.
  UPDATE public.tournaments SET course_id = 'c8000000-0000-4000-8000-000000000003' WHERE id = 'd8d00000-0000-4000-8000-000000000001';
  SELECT course_id INTO v FROM public.tournaments WHERE id = 'd8d00000-0000-4000-8000-000000000001';
  IF v IS DISTINCT FROM 'c8000000-0000-4000-8000-000000000003' THEN
    RAISE EXCEPTION 'una ficha vigente no debía cambiar, quedó %', v;
  END IF;
  UPDATE public.tournaments SET course_id = 'c8000000-0000-4000-8000-000000000001' WHERE id = 'd8d00000-0000-4000-8000-000000000001';
  SELECT course_id INTO v FROM public.tournaments WHERE id = 'd8d00000-0000-4000-8000-000000000001';
  IF v IS DISTINCT FROM 'c8000000-0000-4000-8000-000000000002' THEN
    RAISE EXCEPTION 'cambiar el torneo a la manual debía dejarlo en la canónica, quedó %', v;
  END IF;

  -- La fila vieja no se mueve si se actualizan otras columnas, ni aunque el UPDATE repita su course_id.
  UPDATE public.rondas_libres SET course_name = 'Vigente (vieja)', course_id = course_id
   WHERE id = 'b8d00000-0000-4000-8000-000000000009';
  SELECT course_id INTO v FROM public.rondas_libres WHERE id = 'b8d00000-0000-4000-8000-000000000009';
  IF v IS DISTINCT FROM 'c8000000-0000-4000-8000-000000000001' THEN
    RAISE EXCEPTION 'una ronda vieja no debía moverse sola, quedó %', v;
  END IF;
END $$;

-- Como authenticated (el teléfono): la guarda corre igual (SECURITY DEFINER lee courses).
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"a8d00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
DO $$
BEGIN
  INSERT INTO public.rondas_libres (id, codigo, course_id, course_name, fecha, creador_id, formato_juego, modo_juego, holes, estado)
  VALUES ('b8d00000-0000-4000-8000-000000000002', 'VIGE02', 'c8000000-0000-4000-8000-000000000001', 'Vigente', current_date,
          'a8d00000-0000-4000-8000-000000000001', 'stroke_play', 'gross', 18, 'en_curso');
EXCEPTION WHEN insufficient_privilege THEN
  -- Si la RLS no deja crear rondas desde el cliente con estas columnas, el caso no aplica: lo cubre service_role.
  RAISE NOTICE 'authenticated no inserta rondas_libres directo (RLS): se omite el caso';
END $$;
RESET ROLE;

DO $$
DECLARE v uuid;
BEGIN
  SELECT course_id INTO v FROM public.rondas_libres WHERE id = 'b8d00000-0000-4000-8000-000000000002';
  IF FOUND AND v IS DISTINCT FROM 'c8000000-0000-4000-8000-000000000002' THEN
    RAISE EXCEPTION 'ronda creada por authenticated sobre la manual debía quedar en la canónica, quedó %', v;
  END IF;
  RAISE NOTICE 'cancha-vigente-al-guardar: OK';
END $$;

ROLLBACK;
