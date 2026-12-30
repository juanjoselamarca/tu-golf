-- Rollback de 20261230120000_ronda_libre_jugadores_hcp_a_mano.sql. El código tolera las columnas ausentes: el HCP a
-- mano vuelve a quedar como el índice de la fila (sugerencias, repetir y tope WHS lo leen como antes). Se pierde el
-- índice propio de los jugadores a los que se les escribió el HCP.

DROP TRIGGER IF EXISTS ronda_libre_jugadores_hcp_a_mano_vigente ON public.ronda_libre_jugadores;
DROP FUNCTION IF EXISTS public.ronda_libre_jugadores_hcp_a_mano_vigente();
ALTER TABLE public.ronda_libre_jugadores DROP COLUMN IF EXISTS indice_propio;
ALTER TABLE public.ronda_libre_jugadores DROP COLUMN IF EXISTS hcp_a_mano;

NOTIFY pgrst, 'reload schema';
