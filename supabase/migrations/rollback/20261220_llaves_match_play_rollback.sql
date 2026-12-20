-- Rollback de 20261220120000_llaves_match_play.sql: saca las llaves de match play. BORRA los cruces de todas las
-- llaves (la tabla entera) y el modo de llave de los torneos: antes de correrlo, confirmar que ningún torneo con
-- bracket_mode = 'single_elimination' está en juego. El código con el flag apagado no lee nada de esto.

DROP FUNCTION IF EXISTS public.deshacer_avance_llave(uuid);
DROP FUNCTION IF EXISTS public.avanzar_llave(uuid, uuid, text, text, uuid);
DROP TABLE IF EXISTS public.tournament_bracket_matches;
DROP FUNCTION IF EXISTS public.tournament_bracket_matches_guard();
DROP FUNCTION IF EXISTS public.bloquear_llave(uuid);
ALTER TABLE public.tournaments DROP CONSTRAINT IF EXISTS tournaments_bracket_mode_check;
ALTER TABLE public.tournaments DROP COLUMN IF EXISTS bracket_mode;

NOTIFY pgrst, 'reload schema';
