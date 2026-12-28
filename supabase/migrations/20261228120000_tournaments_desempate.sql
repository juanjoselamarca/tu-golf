-- Si hay empate (decisión de producto, 28-dic-2026): dos con el mismo resultado quedan EMPATADOS salvo que el
-- organizador elija desempatar por los últimos hoyos (countback). Se lee con `desempateDelTorneo`
-- (src/golf/torneo/desempate-del-torneo.ts).
--
-- Null = queda empate. 'ultimos_hoyos' = desempata por countback (src/golf/core/countback.ts).
-- Los torneos que YA EXISTEN quedan con 'ultimos_hoyos': ningún resultado publicado cambia.
--
-- El valor de los existentes entra con el DEFAULT del ADD COLUMN, que se quita enseguida, y no con un UPDATE:
--   · no dispara triggers: `update_tournaments_updated_at` reescribiría updated_at en todos los torneos;
--   · correrla de nuevo no toca nada: `UPDATE ... WHERE desempate IS NULL` convertiría en «desempatar» a los torneos
--     nuevos que eligieron empate.
-- ADD COLUMN y DROP DEFAULT van en un bloque que solo corre si la columna no existe.
--
-- Aditiva e idempotente. El código tolera la columna ausente (sin ella todos desempatan, como hoy), pero conviene
-- aplicarla ANTES de promover el código: un torneo creado con «Queda empate» entre medio quedaría en 'ultimos_hoyos'.
-- anon ya lee `tournaments` completo (grant de tabla): la opción es pública como el formato.
-- Rollback: supabase/migrations/rollback/20261228_tournaments_desempate_rollback.sql

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public.tournaments'::regclass AND attname = 'desempate' AND NOT attisdropped) THEN
    ALTER TABLE public.tournaments ADD COLUMN desempate text DEFAULT 'ultimos_hoyos';
    ALTER TABLE public.tournaments ALTER COLUMN desempate DROP DEFAULT;
  END IF;
END $$;

COMMENT ON COLUMN public.tournaments.desempate IS
  'Si hay empate: null = queda empate; ultimos_hoyos = desempata por countback. Ver desempateDelTorneo.';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tournaments_desempate_check' AND conrelid = 'public.tournaments'::regclass) THEN
    ALTER TABLE public.tournaments
      ADD CONSTRAINT tournaments_desempate_check CHECK (desempate IS NULL OR desempate = 'ultimos_hoyos');
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
