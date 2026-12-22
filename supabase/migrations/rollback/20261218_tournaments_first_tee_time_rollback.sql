-- Rollback de 20261218120000_tournaments_first_tee_time.sql: saca la primera salida del torneo. El código tolera la
-- columna ausente: publica sin ella y el panel vuelve a partir a las 08:00.

ALTER TABLE public.tournaments DROP CONSTRAINT IF EXISTS tournaments_first_tee_time_check;
ALTER TABLE public.tournaments DROP COLUMN IF EXISTS first_tee_time;

NOTIFY pgrst, 'reload schema';
