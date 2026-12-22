-- Rollback de 20261220130000_armar_llave.sql: saca la función que arma la llave. No toca datos: los cruces y grupos
-- ya armados quedan como están (los borra, si hace falta, el rollback de 20261220120000).

DROP FUNCTION IF EXISTS public.armar_llave(uuid, jsonb, jsonb);

NOTIFY pgrst, 'reload schema';
