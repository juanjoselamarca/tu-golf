-- Rollback de 20261219120000_tournaments_stableford_points.sql: saca los puntos Stableford propios. El código tolera la
-- columna ausente: publica sin ella y todos los torneos vuelven a puntuar con la tabla oficial R&A.
-- Si ya se aplicó 20261219130000 (rondas_libres.stableford_points), correr antes su rollback: su CHECK usa la función.

DROP TRIGGER IF EXISTS tournaments_stableford_fijo_en_juego ON public.tournaments;
DROP FUNCTION IF EXISTS public.tournaments_stableford_fijo_en_juego();
ALTER TABLE public.tournaments DROP CONSTRAINT IF EXISTS tournaments_stableford_points_check;
ALTER TABLE public.tournaments DROP COLUMN IF EXISTS stableford_points;
DROP FUNCTION IF EXISTS public.es_tabla_stableford_valida(jsonb);

NOTIFY pgrst, 'reload schema';
