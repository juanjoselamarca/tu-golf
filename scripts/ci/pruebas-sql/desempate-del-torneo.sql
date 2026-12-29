-- Pruebas SQL de 20261228120000_tournaments_desempate, contra el Postgres desechable del check `esquema`
-- (scripts/ci/esquema.mjs), con todas las migraciones aplicadas.
--
-- Qué exige:
--   · quien no nombra la columna (la versión anterior de la app) queda en 'ultimos_hoyos'; NULL explícito = empate;
--   · solo se guarda NULL o 'ultimos_hoyos' (CHECK);
--   · al agregar la columna, los torneos existentes quedan en 'ultimos_hoyos' sin que cambie su updated_at;
--   · el organizador (authenticated) elige la opción de su torneo y anon la lee (la ficha pública ordena con ella).
-- Cada caso es un DO que lanza una excepción si el resultado no es el esperado. Todo termina en ROLLBACK.

BEGIN;

INSERT INTO auth.users (id, email) VALUES
  ('a9280000-0000-4000-8000-000000000000', 'organizador-desempate@prueba.test');

INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status, format, updated_at) VALUES
  ('b9280000-0000-4000-8000-000000000001', 'Nuevo', 'desempate-sql-nuevo', 'a9280000-0000-4000-8000-000000000000',
   current_date, 'open', 'stroke_play', '2020-01-01T00:00:00Z');

DO $$ BEGIN
  IF (SELECT desempate FROM public.tournaments WHERE id = 'b9280000-0000-4000-8000-000000000001') IS DISTINCT FROM 'ultimos_hoyos' THEN
    RAISE EXCEPTION 'FALLA: sin nombrar la columna no quedó desempatando';
  END IF;
  RAISE NOTICE 'OK sin nombrar la columna: ultimos_hoyos';
END $$;

INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status, format, desempate) VALUES
  ('b9280000-0000-4000-8000-000000000003', 'Empate', 'desempate-sql-empate', 'a9280000-0000-4000-8000-000000000000',
   current_date, 'open', 'stroke_play', NULL);
DO $$ BEGIN
  IF (SELECT desempate FROM public.tournaments WHERE id = 'b9280000-0000-4000-8000-000000000003') IS NOT NULL THEN
    RAISE EXCEPTION 'FALLA: el NULL explícito (queda empate) no se respetó';
  END IF;
  RAISE NOTICE 'OK NULL explícito: empate';
END $$;

DO $$ BEGIN
  UPDATE public.tournaments SET desempate = 'empate' WHERE id = 'b9280000-0000-4000-8000-000000000001';
  RAISE EXCEPTION 'FALLA: aceptó un valor desconocido';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK valor desconocido -> 23514';
END $$;

-- ── El organizador la elige y anon la lee ─────────────────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a9280000-0000-4000-8000-000000000000","role":"authenticated"}';
DO $$ BEGIN
  UPDATE public.tournaments SET desempate = 'ultimos_hoyos' WHERE id = 'b9280000-0000-4000-8000-000000000001';
  IF NOT FOUND THEN RAISE EXCEPTION 'FALLA: el organizador no cambia la opción de su torneo'; END IF;
  RAISE NOTICE 'OK authenticated: el organizador la elige';
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
  IF (SELECT desempate FROM public.tournaments WHERE id = 'b9280000-0000-4000-8000-000000000001') IS DISTINCT FROM 'ultimos_hoyos' THEN
    RAISE EXCEPTION 'FALLA: anon no lee la opción';
  END IF;
  RAISE NOTICE 'OK anon: la lee';
END $$;
RESET ROLE;

-- ── Los torneos existentes: se quita la columna y se vuelve a agregar igual que en la migración ───────────────────
ALTER TABLE public.tournaments DROP COLUMN desempate;
INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status, format, updated_at) VALUES
  ('b9280000-0000-4000-8000-000000000002', 'Existente', 'desempate-sql-existente', 'a9280000-0000-4000-8000-000000000000',
   current_date, 'closed', 'stroke_play', '2020-01-01T00:00:00Z');
ALTER TABLE public.tournaments ADD COLUMN desempate text DEFAULT 'ultimos_hoyos';

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.tournaments WHERE desempate IS DISTINCT FROM 'ultimos_hoyos') THEN
    RAISE EXCEPTION 'FALLA: un torneo existente no conservó el desempate';
  END IF;
  IF (SELECT updated_at FROM public.tournaments WHERE id = 'b9280000-0000-4000-8000-000000000002') <> '2020-01-01T00:00:00Z'::timestamptz THEN
    RAISE EXCEPTION 'FALLA: la migración reescribió updated_at';
  END IF;
  RAISE NOTICE 'OK torneos existentes: ultimos_hoyos, con su updated_at intacto';
END $$;

ROLLBACK;
