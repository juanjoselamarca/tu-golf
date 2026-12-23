-- Rollback de 20261223120000_desarmar_llave.sql: saca las dos funciones. No toca datos.

DROP FUNCTION IF EXISTS public.borrar_inscrito(uuid, uuid);
DROP FUNCTION IF EXISTS public.desarmar_llave(uuid);

NOTIFY pgrst, 'reload schema';
