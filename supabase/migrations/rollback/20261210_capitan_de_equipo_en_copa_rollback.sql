-- Rollback de 20261210120000_capitan_de_equipo_en_copa.sql: saca el capitán por equipo. El código tolera la columna
-- ausente (la copa se ve sin la C y designar responde 503). `es_capitanes` no se tocó: sigue como estaba.

-- Primero lo de 20261210200000 (su trigger en players lee esta columna: sin esto, todo DELETE en players falla).
DROP TRIGGER IF EXISTS capitan_de_equipo_al_borrar ON public.players;
DROP FUNCTION IF EXISTS public.capitan_de_equipo_al_borrar();
DROP TRIGGER IF EXISTS capitan_de_equipo_guard ON public.categories;
DROP FUNCTION IF EXISTS public.capitan_de_equipo_guard();
DROP INDEX IF EXISTS public.categories_capitan_player_id_idx;
ALTER TABLE public.categories DROP CONSTRAINT IF EXISTS categories_capitan_player_id_fkey;
ALTER TABLE public.categories DROP COLUMN IF EXISTS capitan_player_id;

NOTIFY pgrst, 'reload schema';
