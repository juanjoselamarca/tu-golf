-- Pruebas SQL de 20261230120000_ronda_libre_jugadores_hcp_a_mano con ROLES REALES, contra el Postgres desechable del
-- check `esquema` (scripts/ci/esquema.mjs), con todas las migraciones aplicadas.
--
-- Qué exige:
--   - El creador (authenticated) graba hcp_a_mano e indice_propio al crear la ronda y los vuelve a leer.
--   - anon no los lee (no son públicos: el espectador ve el índice de juego, nunca el propio).
--   - Cambiar el handicap sin una marca nueva borra las dos (trigger ronda_libre_jugadores_hcp_a_mano_vigente);
--     tocar otra columna, o el mismo handicap, no.
--   - authenticated no ejecuta la función del trigger ni reescribe las marcas (sin UPDATE de columna: solo las borra
--     el trigger; un GRANT futuro dejaría reescribir el índice propio sin que salte nada más).
--
-- Cada caso es un DO que lanza una excepción si el resultado no es el esperado. Todo termina en ROLLBACK.

BEGIN;

INSERT INTO auth.users (id, email) VALUES ('a3000000-0000-4000-8000-000000000000', 'creador-ham@prueba.test');
INSERT INTO public.rondas_libres (id, codigo, course_name, fecha, creador_id, formato_juego, holes, estado) VALUES
  ('d3000000-0000-4000-8000-000000000001', 'HAMR01', 'Cancha', current_date, 'a3000000-0000-4000-8000-000000000000', 'stroke_play', 18, 'en_curso');

-- ── El creador escribe y lee las marcas ──────────────────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a3000000-0000-4000-8000-000000000000","role":"authenticated"}';

INSERT INTO public.ronda_libre_jugadores (id, ronda_id, nombre, handicap, hcp_a_mano, indice_propio) VALUES
  ('f3000000-0000-4000-8000-00000000000a', 'd3000000-0000-4000-8000-000000000001', 'Pedro', 9.3, 11, 15.2),
  ('f3000000-0000-4000-8000-00000000000b', 'd3000000-0000-4000-8000-000000000001', 'Ana', 7.1, 9, NULL);

DO $$
DECLARE f record;
BEGIN
  SELECT hcp_a_mano, indice_propio INTO f FROM public.ronda_libre_jugadores WHERE id = 'f3000000-0000-4000-8000-00000000000a';
  IF f.hcp_a_mano IS DISTINCT FROM 11 OR f.indice_propio IS DISTINCT FROM 15.2 THEN
    RAISE EXCEPTION 'FALLA: el creador lee hcp_a_mano % / indice_propio %', f.hcp_a_mano, f.indice_propio;
  END IF;
  RAISE NOTICE 'OK el creador graba y lee hcp_a_mano e indice_propio';
END $$;

DO $$
BEGIN
  PERFORM public.ronda_libre_jugadores_hcp_a_mano_vigente();
  RAISE EXCEPTION 'FALLA: authenticated ejecuta la función del trigger';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'OK authenticated no ejecuta ronda_libre_jugadores_hcp_a_mano_vigente()';
END $$;

DO $$
BEGIN
  UPDATE public.ronda_libre_jugadores SET hcp_a_mano = 5 WHERE id = 'f3000000-0000-4000-8000-00000000000a';
  RAISE EXCEPTION 'FALLA: authenticated reescribe hcp_a_mano';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'OK authenticated no reescribe hcp_a_mano';
END $$;

DO $$
BEGIN
  UPDATE public.ronda_libre_jugadores SET indice_propio = 1.0 WHERE id = 'f3000000-0000-4000-8000-00000000000a';
  RAISE EXCEPTION 'FALLA: authenticated reescribe indice_propio';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'OK authenticated no reescribe indice_propio';
END $$;

-- ── anon no las lee ──────────────────────────────────────────────────────────────────────────────────────────
RESET ROLE;
SET LOCAL ROLE anon;
SET LOCAL request.jwt.claims = '{"role":"anon"}';

DO $$
BEGIN
  PERFORM hcp_a_mano FROM public.ronda_libre_jugadores LIMIT 1;
  RAISE EXCEPTION 'FALLA: anon lee hcp_a_mano';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'OK anon no lee hcp_a_mano';
END $$;

DO $$
BEGIN
  PERFORM indice_propio FROM public.ronda_libre_jugadores LIMIT 1;
  RAISE EXCEPTION 'FALLA: anon lee indice_propio';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'OK anon no lee indice_propio';
END $$;

-- ── El trigger: un handicap nuevo borra la marca; lo demás no ────────────────────────────────────────────────
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a3000000-0000-4000-8000-000000000000","role":"authenticated"}';

UPDATE public.ronda_libre_jugadores SET tees = 'azul' WHERE id = 'f3000000-0000-4000-8000-00000000000a';
UPDATE public.ronda_libre_jugadores SET handicap = 7.1 WHERE id = 'f3000000-0000-4000-8000-00000000000b';

DO $$
DECLARE a record; b record;
BEGIN
  SELECT hcp_a_mano, indice_propio INTO a FROM public.ronda_libre_jugadores WHERE id = 'f3000000-0000-4000-8000-00000000000a';
  SELECT hcp_a_mano, indice_propio INTO b FROM public.ronda_libre_jugadores WHERE id = 'f3000000-0000-4000-8000-00000000000b';
  IF a.hcp_a_mano IS DISTINCT FROM 11 OR a.indice_propio IS DISTINCT FROM 15.2 THEN
    RAISE EXCEPTION 'FALLA: cambiar el tee borró la marca (% / %)', a.hcp_a_mano, a.indice_propio;
  END IF;
  IF b.hcp_a_mano IS DISTINCT FROM 9 THEN
    RAISE EXCEPTION 'FALLA: escribir el mismo handicap borró la marca (%)', b.hcp_a_mano;
  END IF;
  RAISE NOTICE 'OK el tee o el mismo handicap no tocan la marca';
END $$;

UPDATE public.ronda_libre_jugadores SET handicap = 12.0 WHERE id = 'f3000000-0000-4000-8000-00000000000a';

DO $$
DECLARE a record;
BEGIN
  SELECT handicap, hcp_a_mano, indice_propio INTO a FROM public.ronda_libre_jugadores WHERE id = 'f3000000-0000-4000-8000-00000000000a';
  IF a.handicap IS DISTINCT FROM 12.0 OR a.hcp_a_mano IS NOT NULL OR a.indice_propio IS NOT NULL THEN
    RAISE EXCEPTION 'FALLA: un handicap nuevo dejó handicap % / hcp_a_mano % / indice_propio %', a.handicap, a.hcp_a_mano, a.indice_propio;
  END IF;
  RAISE NOTICE 'OK un handicap nuevo borra hcp_a_mano e indice_propio';
END $$;

-- service_role (editar el Skins, torneos): el mismo trigger.
RESET ROLE;
SET LOCAL ROLE service_role;
UPDATE public.ronda_libre_jugadores SET handicap = 3.0 WHERE id = 'f3000000-0000-4000-8000-00000000000b';

DO $$
DECLARE b record;
BEGIN
  SELECT hcp_a_mano, indice_propio INTO b FROM public.ronda_libre_jugadores WHERE id = 'f3000000-0000-4000-8000-00000000000b';
  IF b.hcp_a_mano IS NOT NULL OR b.indice_propio IS NOT NULL THEN
    RAISE EXCEPTION 'FALLA: el handicap nuevo por service_role dejó la marca (% / %)', b.hcp_a_mano, b.indice_propio;
  END IF;
  RAISE NOTICE 'OK service_role: un handicap nuevo también borra la marca';
END $$;

RESET ROLE;
ROLLBACK;
