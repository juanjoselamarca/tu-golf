-- Rollback de 20261210210000_quitar_fk_ambigua_del_capitan.sql: devuelve la FK del capitán. Ojo: con ella vuelve el
-- PGRST201 en todo embed `categories(...)` desde players, salvo que el código ya nombre la FK
-- (`categories!players_category_id_fkey(...)`). Un capitán que apunte a un inscrito borrado hace fallar el ADD: se
-- limpia antes.

UPDATE public.categories c SET capitan_player_id = NULL
 WHERE c.capitan_player_id IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM public.players p WHERE p.id = c.capitan_player_id);

ALTER TABLE public.categories DROP CONSTRAINT IF EXISTS categories_capitan_player_id_fkey;
ALTER TABLE public.categories ADD CONSTRAINT categories_capitan_player_id_fkey
  FOREIGN KEY (capitan_player_id) REFERENCES public.players(id) ON DELETE SET NULL;

NOTIFY pgrst, 'reload schema';
