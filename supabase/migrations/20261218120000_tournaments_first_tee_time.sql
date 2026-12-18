-- Primera salida del torneo (18-dic-2026, crear en 3 pasos: pantalla 1 del diseño v4). La hora a la que sale el primer
-- grupo, «HH:MM» en hora de Chile. El organizador la elige al crear y el panel la usa como «Hora inicio» al generar las
-- salidas (`handleGenerateTeeTimes`, `useArmadoRapido`). Las horas de cada grupo siguen viviendo en
-- `tournament_groups.tee_time`: esta columna es solo el punto de partida.
--
-- Sin valor (torneos de antes, o si no la eligió) = el default de siempre (`HORA_DE_INICIO_POR_DEFECTO`, 08:00).
-- anon ya lee `tournaments` completo (grant de tabla): la hora de salida no es un dato sensible.
--
-- Aditiva e idempotente. El código tolera la columna ausente: al publicar el borrador reintenta el insert sin ella
-- (`insertarTorneoTolerante`) y el panel lee con `*`.
-- Rollback: supabase/migrations/rollback/20261218_tournaments_first_tee_time_rollback.sql

ALTER TABLE public.tournaments ADD COLUMN IF NOT EXISTS first_tee_time text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tournaments_first_tee_time_check' AND conrelid = 'public.tournaments'::regclass) THEN
    ALTER TABLE public.tournaments
      ADD CONSTRAINT tournaments_first_tee_time_check CHECK (first_tee_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
