-- Rollback de 20270101120000_interruptores.sql. Sin la tabla, la app responde `apagado`: la pantalla de siempre.
DROP TABLE IF EXISTS public.interruptores;
NOTIFY pgrst, 'reload schema';
