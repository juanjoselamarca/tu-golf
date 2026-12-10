-- La FK categories.capitan_player_id → players (20261210120000) creó una segunda relación entre players y categories.
-- Desde ese momento PostgREST no sabe cuál usar y todo embed `categories(...)` desde players responde PGRST201 (HTTP
-- 300): leaderboard del torneo, inscritos, scoring, inicio del torneo, tabla SI del match, GWI e historial.
--
-- Se saca solo la FK; la columna, su índice y el trigger capitan_de_equipo_guard quedan. El código del capitán lee la
-- columna directo (capitanes-de-copa.ts), sin embed. Se pierde el ON DELETE SET NULL: un capitán cuya inscripción se
-- borra queda apuntando a un players.id que no existe, y el equipo se ve sin capitán (nadie calza con ese id).
--
-- Rollback: supabase/migrations/rollback/20261210_quitar_fk_ambigua_del_capitan_rollback.sql (vuelve el PGRST201).

ALTER TABLE public.categories DROP CONSTRAINT IF EXISTS categories_capitan_player_id_fkey;

NOTIFY pgrst, 'reload schema';
