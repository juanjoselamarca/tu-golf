-- Puntos Stableford propios del torneo (19-dic-2026). El editor ya dejaba armar una tabla propia
-- (`stableford_config.points_table` del borrador), pero publicar no la guardaba y el motor puntuaba siempre con la
-- oficial R&A. Esta columna la guarda; todo el puntaje del torneo sale de `tablaStablefordDelTorneo`
-- (src/golf/formats/tabla-stableford.ts).
--
-- Null (todos los torneos de antes, y los que juegan la oficial) = tabla oficial R&A 5/4/3/2/1/0.
-- Forma: {"albatross_or_better", "eagle", "birdie", "par", "bogey", "double_or_worse"}, enteros de −99 a 99 y
-- estrictamente crecientes de «doble o peor» a «albatros o mejor». La misma regla que `esTablaStablefordValida`
-- (src/golf/core/stableford-score.ts) y el validador del borrador. Admite negativos: Stableford modificado.
-- anon ya lee `tournaments` completo (grant de tabla): la tabla de puntos es pública como el formato.
--
-- Aditiva e idempotente. El código tolera la columna ausente: con la oficial publicar y editar no la nombran y las
-- lecturas que puntúan usan `*`; con una tabla propia, publicar y editar fallan a la vista (nunca se publica en
-- silencio con la oficial).
-- Rollback: supabase/migrations/rollback/20261219_tournaments_stableford_points_rollback.sql

CREATE OR REPLACE FUNCTION public.es_tabla_stableford_valida(t jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  claves text[] := ARRAY['double_or_worse', 'bogey', 'par', 'birdie', 'eagle', 'albatross_or_better'];
  k text;
  v numeric;
  anterior numeric := NULL;
BEGIN
  IF t IS NULL OR jsonb_typeof(t) <> 'object' THEN
    RETURN false;
  END IF;
  FOREACH k IN ARRAY claves LOOP
    IF jsonb_typeof(t -> k) IS DISTINCT FROM 'number' THEN
      RETURN false;
    END IF;
    v := (t ->> k)::numeric;
    IF v <> trunc(v) OR v < -99 OR v > 99 THEN
      RETURN false;
    END IF;
    IF anterior IS NOT NULL AND v <= anterior THEN
      RETURN false;
    END IF;
    anterior := v;
  END LOOP;
  RETURN true;
END;
$$;

-- La evalúan los CHECK de tournaments y rondas_libres en inserts de cualquier rol (una ronda libre la crea el
-- jugador con su sesión): es pura e inmutable, así que la ejecutan todos los roles de forma explícita.
REVOKE ALL ON FUNCTION public.es_tabla_stableford_valida(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.es_tabla_stableford_valida(jsonb) TO anon, authenticated, service_role;

COMMENT ON FUNCTION public.es_tabla_stableford_valida(jsonb) IS
  'CHECK de tournaments.stableford_points: 6 enteros −99..99, estrictamente crecientes. Espejo de esTablaStablefordValida.';

ALTER TABLE public.tournaments ADD COLUMN IF NOT EXISTS stableford_points jsonb;

COMMENT ON COLUMN public.tournaments.stableford_points IS
  'Puntos Stableford propios del torneo. Null = tabla oficial R&A. Ver tablaStablefordDelTorneo.';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tournaments_stableford_points_check' AND conrelid = 'public.tournaments'::regclass) THEN
    ALTER TABLE public.tournaments
      ADD CONSTRAINT tournaments_stableford_points_check
      CHECK (stableford_points IS NULL OR public.es_tabla_stableford_valida(stableford_points));
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
