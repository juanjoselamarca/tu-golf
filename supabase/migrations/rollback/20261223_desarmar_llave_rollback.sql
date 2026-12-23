-- Rollback de 20261223120000_desarmar_llave.sql: saca la función. No toca datos.

DROP FUNCTION IF EXISTS public.desarmar_llave(uuid);

NOTIFY pgrst, 'reload schema';
