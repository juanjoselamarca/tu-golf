-- Rollback de 20261220140000_grupo_del_cruce.sql: saca las funciones que crean el grupo de un cruce y sueltan su tarjeta
-- a medio armar. No toca datos: los grupos ya creados quedan enlazados a su cruce (los borra, si hace falta, el
-- rollback de 20261220120000).

DROP FUNCTION IF EXISTS public.deshacer_tarjeta_del_cruce(uuid, uuid);
DROP FUNCTION IF EXISTS public.crear_grupo_del_cruce(uuid, text, integer);

NOTIFY pgrst, 'reload schema';
