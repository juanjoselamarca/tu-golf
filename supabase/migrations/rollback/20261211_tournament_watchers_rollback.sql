-- Rollback of 20261211120000_tournament_watchers.sql: drops the tournament, player and team follows. The code tolerates
-- the table missing: the board hides «Seguir» and the group follow (round_watchers) keeps working.

DROP TABLE IF EXISTS public.tournament_watchers;

NOTIFY pgrst, 'reload schema';
