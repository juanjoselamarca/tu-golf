-- Rollback de 20261219120000_tournaments_stableford_points.sql: saca los puntos Stableford propios. El código tolera la
-- columna ausente: publica sin ella y todos los torneos vuelven a puntuar con la tabla oficial R&A.

ALTER TABLE public.tournaments DROP CONSTRAINT IF EXISTS tournaments_stableford_points_check;
ALTER TABLE public.tournaments DROP COLUMN IF EXISTS stableford_points;
DROP FUNCTION IF EXISTS public.es_tabla_stableford_valida(jsonb);

NOTIFY pgrst, 'reload schema';
