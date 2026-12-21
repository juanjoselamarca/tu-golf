-- Rollback de 20261202120000_rondas_libres_tabla_si_del_match. Solo si la migración rompe algo.
-- El código actual sigue funcionando sin la columna (lee si_course_id aparte; 42703 → rige course_id). Los matches
-- mixtos en juego vuelven a repartir los golpes con la carta de la ronda.

BEGIN;

DROP TRIGGER IF EXISTS rondas_libres_si_solo_servidor ON public.rondas_libres;
DROP FUNCTION IF EXISTS public.rondas_libres_si_solo_servidor();
ALTER TABLE public.rondas_libres DROP CONSTRAINT IF EXISTS rondas_libres_si_course_id_fkey;
ALTER TABLE public.rondas_libres DROP COLUMN IF EXISTS si_course_id;

COMMIT;
