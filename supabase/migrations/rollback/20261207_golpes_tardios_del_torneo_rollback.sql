-- Rollback de 20261207100000_golpes_tardios_del_torneo.sql: saca las dos RPC. La tabla ronda_libre_golpes_tardios
-- (20261201100000) y sus filas quedan como estaban: lo que llegó tarde sigue guardado, solo que sin quién lo lea.

DROP FUNCTION IF EXISTS public.resolver_golpes_tardios(uuid, uuid, boolean);
DROP FUNCTION IF EXISTS public.golpes_tardios_del_torneo(uuid);

NOTIFY pgrst, 'reload schema';
