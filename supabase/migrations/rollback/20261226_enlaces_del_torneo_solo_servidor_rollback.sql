-- Rollback de 20261226030000_enlaces_del_torneo_solo_servidor.sql: saca las dos guardas. No toca datos.

DROP TRIGGER IF EXISTS tournament_drafts_publicacion_solo_servidor ON public.tournament_drafts;
DROP FUNCTION IF EXISTS public.tournament_drafts_publicacion_solo_servidor();
DROP TRIGGER IF EXISTS tournament_group_players_tarjeta_solo_servidor ON public.tournament_group_players;
DROP FUNCTION IF EXISTS public.tournament_group_players_tarjeta_solo_servidor();
