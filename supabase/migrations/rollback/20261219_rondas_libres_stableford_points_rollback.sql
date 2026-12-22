-- Rollback de 20261219130000_rondas_libres_stableford_points.sql: saca los puntos Stableford de la tarjeta del grupo.
-- El código tolera la columna ausente: las vistas de ronda libre vuelven a puntuar con la tabla oficial R&A.
-- Correr ANTES de 20261219_tournaments_stableford_points_rollback.sql (que borra es_tabla_stableford_valida).

DROP TRIGGER IF EXISTS rondas_libres_stableford_solo_servidor ON public.rondas_libres;
DROP FUNCTION IF EXISTS public.rondas_libres_stableford_solo_servidor();
ALTER TABLE public.rondas_libres DROP CONSTRAINT IF EXISTS rondas_libres_stableford_points_check;
ALTER TABLE public.rondas_libres DROP COLUMN IF EXISTS stableford_points;

NOTIFY pgrst, 'reload schema';
