-- Rollback of 20261208120000_delete_tournament.sql. Roll back the code that calls it first (cancelTournament in
-- src/app/api/game/tournament-lifecycle-actions.ts), or «Eliminar torneo» fails.
DROP FUNCTION IF EXISTS public.delete_tournament(uuid);
