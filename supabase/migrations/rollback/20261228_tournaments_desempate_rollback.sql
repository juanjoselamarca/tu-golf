-- Rollback de 20261228120000_tournaments_desempate.sql: saca la opción «Si hay empate». El código tolera la columna
-- ausente: todos los torneos vuelven a desempatar por los últimos hoyos. SE PIERDE qué torneos eligieron «Queda
-- empate»: si alguno está cerrado, su resultado publicado cambiaría. Anotarlos antes:
--   SELECT slug, status FROM public.tournaments WHERE desempate IS NULL;

ALTER TABLE public.tournaments DROP CONSTRAINT IF EXISTS tournaments_desempate_check;
ALTER TABLE public.tournaments DROP COLUMN IF EXISTS desempate;

NOTIFY pgrst, 'reload schema';
