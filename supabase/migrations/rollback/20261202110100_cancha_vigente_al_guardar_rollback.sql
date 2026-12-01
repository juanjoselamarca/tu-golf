-- Rollback de 20261202110100_cancha_vigente_al_guardar.sql. Las filas que el trigger redirigió quedan en la canónica
-- (es la ficha vigente; no hay cómo saber cuál mandó el cliente).
DROP TRIGGER IF EXISTS cancha_vigente_al_guardar ON public.rondas_libres;
DROP TRIGGER IF EXISTS cancha_vigente_al_guardar ON public.tournaments;
DROP TRIGGER IF EXISTS cancha_vigente_al_guardar ON public.tournament_rounds;
DROP FUNCTION IF EXISTS public.cancha_vigente_al_guardar();
