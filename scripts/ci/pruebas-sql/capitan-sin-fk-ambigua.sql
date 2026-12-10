-- Pruebas SQL de 20261210200000_capitan_sin_fk_ambigua, contra el Postgres desechable del check `esquema`
-- (scripts/ci/esquema.mjs), con todas las migraciones aplicadas.
--
-- Qué exige:
--   · entre players y categories hay UNA sola FK (players.category_id): con dos, PostgREST rechaza el embed
--     players→categories y se caen el leaderboard, el scorer y la inscripción (10-dic-2026);
--   · borrar la inscripción del capitán deja su equipo sin capitán (lo que hacía el ON DELETE SET NULL);
--   · el guard sigue rechazando un capitán que no existe.
-- Cada caso es un DO que lanza una excepción si el resultado no es el esperado. Todo termina en ROLLBACK.

BEGIN;

DO $$ DECLARE n int; BEGIN
  SELECT count(*) INTO n FROM pg_constraint
   WHERE contype = 'f'
     AND ((conrelid = 'public.players'::regclass AND confrelid = 'public.categories'::regclass)
       OR (conrelid = 'public.categories'::regclass AND confrelid = 'public.players'::regclass));
  IF n <> 1 THEN
    RAISE EXCEPTION 'FALLA: hay % FK entre players y categories (debe haber 1: el embed se vuelve ambiguo)', n;
  END IF;
  RAISE NOTICE 'OK una sola relación players↔categories';
END $$;

-- ── Datos (como postgres) ────────────────────────────────────────────────────────────────────────────────────
INSERT INTO auth.users (id, email) VALUES ('a9400000-0000-4000-8000-000000000000', 'organizador-copa@prueba.test');

INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status) VALUES
  ('b9400000-0000-4000-8000-000000000001', 'Ryder', 'copa-capitan-sin-fk', 'a9400000-0000-4000-8000-000000000000',
   current_date, 'open');

INSERT INTO public.categories (id, tournament_id, name) VALUES
  ('c9400000-0000-4000-8000-000000000001', 'b9400000-0000-4000-8000-000000000001', 'Junior');

INSERT INTO public.players (id, tournament_id, category_id, player_name, pending_user_id) VALUES
  ('d9400000-0000-4000-8000-000000000001', 'b9400000-0000-4000-8000-000000000001',
   'c9400000-0000-4000-8000-000000000001', 'Capitán', gen_random_uuid());

UPDATE public.categories SET capitan_player_id = 'd9400000-0000-4000-8000-000000000001'
 WHERE id = 'c9400000-0000-4000-8000-000000000001';

DO $$ BEGIN
  UPDATE public.categories SET capitan_player_id = 'd9400000-0000-4000-8000-0000000000ff'
   WHERE id = 'c9400000-0000-4000-8000-000000000001';
  RAISE EXCEPTION 'FALLA: aceptó de capitán un inscrito que no existe';
EXCEPTION WHEN raise_exception THEN
  IF SQLERRM LIKE 'FALLA:%' THEN RAISE; END IF;
  RAISE NOTICE 'OK capitán inexistente -> rechazado por el guard';
END $$;

DELETE FROM public.players WHERE id = 'd9400000-0000-4000-8000-000000000001';

DO $$ BEGIN
  IF (SELECT capitan_player_id FROM public.categories WHERE id = 'c9400000-0000-4000-8000-000000000001') IS NOT NULL THEN
    RAISE EXCEPTION 'FALLA: borrar la inscripción del capitán dejó el id colgando en el equipo';
  END IF;
  RAISE NOTICE 'OK borrar al capitán deja el equipo sin capitán';
END $$;

ROLLBACK;
