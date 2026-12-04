-- Rollback de 20261207100000_golpes_tardios_del_torneo.sql: saca las dos RPC, la guarda de enlace y el sello, y devuelve
-- upsert_ronda_libre_scores al cuerpo de 20261203100000. La tabla ronda_libre_golpes_tardios (20261201100000) y sus
-- filas quedan como estaban: lo que llegó tarde sigue guardado, solo que sin quién lo lea.
--
-- 1) Re-aplicar el CREATE OR REPLACE de upsert_ronda_libre_scores de
--    supabase/migrations/20261203100000_quitar_concesion_del_hoyo.sql (con sus REVOKE/GRANT).
-- 2) Lo de abajo.

DROP FUNCTION IF EXISTS public.resolver_golpes_tardios(uuid, uuid, uuid[], boolean);
DROP FUNCTION IF EXISTS public.golpes_tardios_del_torneo(uuid);
DROP TRIGGER IF EXISTS tournament_groups_ronda_solo_por_servidor ON public.tournament_groups;
DROP FUNCTION IF EXISTS public.tournament_groups_ronda_solo_por_servidor();
-- Antes de sacar la columna, el código que la lee debe volver atrás o tolerar su falta (el scorer ya la tolera: relee
-- sin ella, ronda-libre-scorer.ts y anotador-de-tarjeta.ts).
ALTER TABLE public.rondas_libres DROP COLUMN IF EXISTS tardios_usados_at;

NOTIFY pgrst, 'reload schema';
