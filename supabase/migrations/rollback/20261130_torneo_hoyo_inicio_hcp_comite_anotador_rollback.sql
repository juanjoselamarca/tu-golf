-- Rollback de 20261130120000_torneo_hoyo_inicio_hcp_comite_anotador. Solo si la migración rompe algo.
-- ANTES: el código que lee o escribe estas columnas (startTournament, panel del torneo) tiene que estar fuera de prod.
-- Se pierden el hoyo de salida, el hándicap del comité y el anotador escritos: las tarjetas ya iniciadas no cambian
-- (rondas_libres guarda su propio hoyo_inicio, admin_user_id y hándicap de equipo).

BEGIN;

DROP INDEX IF EXISTS public.idx_tournament_groups_anotador;
ALTER TABLE public.tournament_groups DROP CONSTRAINT IF EXISTS tournament_groups_anotador_user_id_fkey;
ALTER TABLE public.tournament_groups DROP CONSTRAINT IF EXISTS tournament_groups_handicap_comite_check;
ALTER TABLE public.tournament_groups
  DROP COLUMN IF EXISTS anotador_user_id,
  DROP COLUMN IF EXISTS handicap_comite;

ALTER TABLE public.tournaments DROP CONSTRAINT IF EXISTS tournaments_hoyo_inicio_check;
ALTER TABLE public.tournaments DROP COLUMN IF EXISTS hoyo_inicio;

COMMIT;
