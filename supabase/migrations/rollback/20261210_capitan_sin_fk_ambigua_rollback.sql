-- Rollback de 20261210200000_capitan_sin_fk_ambigua.sql: saca el trigger que deja el equipo sin capitán al borrar la
-- inscripción. NO vuelve a poner la FK categories.capitan_player_id → players: con ella PostgREST no puede embeber
-- players↔categories y se caen el leaderboard, el scorer y la inscripción. Para sacar el capitán entero, usar el
-- rollback de 20261210120000 (borra la columna).

DROP TRIGGER IF EXISTS capitan_de_equipo_al_borrar ON public.players;
DROP FUNCTION IF EXISTS public.capitan_de_equipo_al_borrar();

NOTIFY pgrst, 'reload schema';
