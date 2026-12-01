-- Pruebas SQL de 20261202110000_resolve_course_prefiere_varones contra el Postgres desechable del check `esquema`
-- (scripts/ci/esquema.mjs), con todas las migraciones aplicadas.
--
-- Qué exige (LB-21, «FedeGolf manda»): con dos fichas FedeGolf VARONES/DAMAS activas del mismo recorrido,
-- resolve_and_link_course elige la del género del jugador y, sin género, la VARONES. La DAMAS tiene el id MENOR a
-- propósito: sin el desempate nuevo ganaría ella (el empate lo resolvía el `id`). Una cancha sin variantes de género
-- se resuelve igual que antes. La manual redirigida lleva a la VARONES, o a la DAMAS si el jugador es de damas. Cada caso es un DO que lanza una excepción si el resultado no es el esperado.
-- Todo termina en ROLLBACK.

BEGIN;

INSERT INTO public.courses (id, nombre, fuente, activa) VALUES
  ('c3000000-0000-4000-8000-000000000001', 'C.G. Pruebazul - Pruebazul (DAMAS)', 'fedegolf', true),
  ('c3000000-0000-4000-8000-000000000002', 'C.G. Pruebazul - Pruebazul (VARONES)', 'fedegolf', true),
  ('c3000000-0000-4000-8000-000000000003', 'Club de Golf Verdemonte', 'manual', true);
-- La manual archivada del mismo club, redirigida a la VARONES (como deja M1 en Los Leones, La Dehesa y Lomas).
INSERT INTO public.courses (id, nombre, fuente, activa, canonical_course_id) VALUES
  ('c3000000-0000-4000-8000-000000000004', 'Club de Golf Pruebazul', 'manual', false, 'c3000000-0000-4000-8000-000000000002');

DO $$
DECLARE r jsonb;
BEGIN
  -- Sin género (perfil sin género, o tarjeta sin jugador): VARONES.
  r := public.resolve_and_link_course('C.G. Pruebazul - Pruebazul', NULL, 0.8, NULL);
  IF r->>'course_id' IS DISTINCT FROM 'c3000000-0000-4000-8000-000000000002' THEN
    RAISE EXCEPTION 'sin género debía ganar VARONES, salió %', r;
  END IF;

  -- Género desconocido ('X', 'mixto'): igual que sin género.
  r := public.resolve_and_link_course('C.G. Pruebazul - Pruebazul', NULL, 0.8, 'mixto');
  IF r->>'course_id' IS DISTINCT FROM 'c3000000-0000-4000-8000-000000000002' THEN
    RAISE EXCEPTION 'género desconocido debía ganar VARONES, salió %', r;
  END IF;

  -- Jugadora: su ficha DAMAS, aunque el desempate prefiera VARONES.
  r := public.resolve_and_link_course('C.G. Pruebazul - Pruebazul', NULL, 0.8, 'F');
  IF r->>'course_id' IS DISTINCT FROM 'c3000000-0000-4000-8000-000000000001' THEN
    RAISE EXCEPTION 'jugadora debía ir a DAMAS, salió %', r;
  END IF;

  -- Jugador: VARONES.
  r := public.resolve_and_link_course('C.G. Pruebazul - Pruebazul', NULL, 0.8, 'masculino');
  IF r->>'course_id' IS DISTINCT FROM 'c3000000-0000-4000-8000-000000000002' THEN
    RAISE EXCEPTION 'jugador debía ir a VARONES, salió %', r;
  END IF;

  -- Fallback trigram (B, typo: similitud 10/12 = 0,83): mismo desempate.
  r := public.resolve_and_link_course('C.G. Pruebazul - Pruebazull', NULL, 0.8, NULL);
  IF r->>'course_id' IS DISTINCT FROM 'c3000000-0000-4000-8000-000000000002' THEN
    RAISE EXCEPTION 'trigram sin género debía ganar VARONES, salió %', r;
  END IF;

  -- Nombre de la manual archivada: se redirige a la VARONES; una jugadora va a la DAMAS.
  r := public.resolve_and_link_course('Club de Golf Pruebazul', NULL, 0.8, NULL);
  IF r->>'course_id' IS DISTINCT FROM 'c3000000-0000-4000-8000-000000000002' THEN
    RAISE EXCEPTION 'manual sin género debía redirigir a VARONES, salió %', r;
  END IF;
  r := public.resolve_and_link_course('Club de Golf Pruebazul', NULL, 0.8, 'Femenino');
  IF r->>'course_id' IS DISTINCT FROM 'c3000000-0000-4000-8000-000000000001' THEN
    RAISE EXCEPTION 'manual con jugadora debía ir a DAMAS, salió %', r;
  END IF;

  -- Cancha sin variantes de género: sin cambio.
  r := public.resolve_and_link_course('Verdemonte', NULL, 0.8, 'F');
  IF r->>'course_id' IS DISTINCT FROM 'c3000000-0000-4000-8000-000000000003' THEN
    RAISE EXCEPTION 'cancha sin género debía resolverse a sí misma, salió %', r;
  END IF;

  -- Sin género del jugador, el marcador del nombre externo manda (como findBestCourseMatch).
  r := public.resolve_and_link_course('C.G. Pruebazul - Pruebazul (DAMAS)', NULL, 0.8, NULL);
  IF r->>'course_id' IS DISTINCT FROM 'c3000000-0000-4000-8000-000000000001' THEN
    RAISE EXCEPTION 'nombre con (DAMAS) sin género debía ir a DAMAS, salió %', r;
  END IF;
  -- Pero el género del jugador le gana al marcador.
  r := public.resolve_and_link_course('C.G. Pruebazul - Pruebazul (DAMAS)', NULL, 0.8, 'M');
  IF r->>'course_id' IS DISTINCT FROM 'c3000000-0000-4000-8000-000000000002' THEN
    RAISE EXCEPTION 'jugador con nombre (DAMAS) debía ir a VARONES, salió %', r;
  END IF;

  RAISE NOTICE 'resolve-course-prefiere-varones: OK';
END $$;

-- Revisión Fable #948 (P2-1a, P2-2): sin género, una DAMAS verificada no le gana a una VARONES sin verificar; y la
-- redirección de una jugadora nunca cae en una DAMAS archivada (activa = false).
INSERT INTO public.courses (id, nombre, fuente, activa, datos_verificados) VALUES
  ('c3000000-0000-4000-8000-000000000011', 'C.G. Verifica - Verifica (DAMAS)', 'fedegolf', true, true),
  ('c3000000-0000-4000-8000-000000000012', 'C.G. Verifica - Verifica (VARONES)', 'fedegolf', true, false),
  ('c3000000-0000-4000-8000-000000000021', 'C.G. Apagada - Apagada (DAMAS)', 'fedegolf', false, true),
  ('c3000000-0000-4000-8000-000000000022', 'C.G. Apagada - Apagada (VARONES)', 'fedegolf', true, true);
INSERT INTO public.courses (id, nombre, fuente, activa, canonical_course_id) VALUES
  ('c3000000-0000-4000-8000-000000000023', 'Club de Golf Apagada', 'manual', false, 'c3000000-0000-4000-8000-000000000022');

DO $$
DECLARE r jsonb;
BEGIN
  r := public.resolve_and_link_course('C.G. Verifica - Verifica', NULL, 0.8, NULL);
  IF r->>'course_id' IS DISTINCT FROM 'c3000000-0000-4000-8000-000000000012' THEN
    RAISE EXCEPTION 'sin género, la DAMAS verificada no debía ganarle a la VARONES, salió %', r;
  END IF;
  r := public.resolve_and_link_course('Club de Golf Apagada', NULL, 0.8, 'F');
  IF r->>'course_id' IS DISTINCT FROM 'c3000000-0000-4000-8000-000000000022' THEN
    RAISE EXCEPTION 'jugadora no debía ir a una DAMAS archivada, salió %', r;
  END IF;
  RAISE NOTICE 'resolve-course-prefiere-varones (revisión): OK';
END $$;

ROLLBACK;
