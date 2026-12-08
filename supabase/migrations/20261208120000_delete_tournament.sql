-- delete_tournament: deletes a tournament and everything that hangs from it, in one transaction. It backs the
-- organizer's «Eliminar torneo» before the start and while the tournament is being played; a closed tournament is
-- not deleted. Until now the API deleted table by table without checking errors and only knew pre-start data.
--
-- What goes, besides the FK cascade of tournaments (categories, flights, players, rounds, hole_scores and their
-- orders, groups and their players, prizes, tournament rounds, members, the two-format link):
--   · the group cards (rondas_libres) the start created, unless a group of another tournament still uses one
--     (two-format event). They have no tournament column and would be left orphaned; their players, teams, strokes,
--     orders, puntitos, withdrawals and match pairings cascade;
--   · who followed those cards (round_watchers, by code, no FK);
--   · the cards that already went to the players' history (historical_rounds from a round of the tournament or from
--     a player of those cards), with their metrics and observations by cascade. The function returns the user_id of
--     their owners: the caller recalculates their Índice Golfers+;
--   · plan_outcomes measured only on what is deleted: plan_outcomes_one_round_source does not let both sources end
--     NULL, so the SET NULL of their FKs would abort the delete;
--   · the drafts that published the tournament (with SET NULL they would stay "created" without a tournament).
-- Coach conversations (taiger_sessions) are unlinked, never deleted: their FKs have no ON DELETE and would block.
--
-- Runs as service_role only: the API checks tournament.delete before calling it. The fixed-groups guards (#810)
-- only stop anon/authenticated. Test: scripts/ci/pruebas-sql/delete-tournament.sql.
-- Rollback: supabase/migrations/rollback/20261208_delete_tournament_rollback.sql

CREATE OR REPLACE FUNCTION public.delete_tournament(p_tournament_id uuid)
RETURNS uuid[]
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_status text;
  v_cards uuid[];
  v_codes text[];
  v_round_keys text[];
  v_player_keys text[];
  v_history uuid[];
  v_users uuid[];
BEGIN
  SELECT t.status INTO v_status FROM public.tournaments t WHERE t.id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN '{}'::uuid[];
  END IF;
  IF v_status NOT IN ('draft', 'open', 'in_progress') THEN
    RAISE EXCEPTION 'A closed tournament cannot be deleted' USING DETAIL = 'tournament_closed';
  END IF;

  -- Lock the cards before deciding which are exclusive: deleting both formats of an event at once, each delete would
  -- still see the other's groups and the shared card would be left behind. The second one waits and then sees it alone.
  PERFORM 1 FROM public.rondas_libres r
  WHERE r.id IN (SELECT g.ronda_libre_id FROM public.tournament_groups g WHERE g.tournament_id = p_tournament_id)
  ORDER BY r.id
  FOR UPDATE;

  SELECT coalesce(array_agg(DISTINCT g.ronda_libre_id), '{}') INTO v_cards
  FROM public.tournament_groups g
  WHERE g.tournament_id = p_tournament_id
    AND g.ronda_libre_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.tournament_groups o
      WHERE o.ronda_libre_id = g.ronda_libre_id AND o.tournament_id <> p_tournament_id
    );

  SELECT coalesce(array_agg(r.codigo), '{}') INTO v_codes FROM public.rondas_libres r WHERE r.id = ANY (v_cards);
  -- History keys, kept as text: the rounds and card players are gone after the delete.
  SELECT coalesce(array_agg(r.id::text), '{}') INTO v_round_keys FROM public.rounds r WHERE r.tournament_id = p_tournament_id;
  SELECT coalesce(array_agg(j.id::text), '{}') INTO v_player_keys
  FROM public.ronda_libre_jugadores j WHERE j.ronda_id = ANY (v_cards);

  SELECT coalesce(array_agg(hr.id), '{}') INTO v_history
  FROM public.historical_rounds hr
  WHERE (hr.metadata ? 'tournament_round_id' AND hr.metadata->>'tournament_round_id' = ANY (v_round_keys))
     OR (hr.metadata ? 'ronda_libre_jugador_id' AND hr.metadata->>'ronda_libre_jugador_id' = ANY (v_player_keys));

  DELETE FROM public.plan_outcomes po
  WHERE (po.historical_round_id = ANY (v_history) OR po.ronda_libre_id = ANY (v_cards))
    AND (po.historical_round_id IS NULL OR po.historical_round_id = ANY (v_history))
    AND (po.ronda_libre_id IS NULL OR po.ronda_libre_id = ANY (v_cards));

  UPDATE public.taiger_sessions SET tournament_id = NULL WHERE tournament_id = p_tournament_id;
  UPDATE public.taiger_sessions SET ronda_libre_id = NULL WHERE ronda_libre_id = ANY (v_cards);

  DELETE FROM public.tournament_drafts
  WHERE tournament_id = p_tournament_id OR pending_tournament_id = p_tournament_id;
  DELETE FROM public.tournaments WHERE id = p_tournament_id;
  -- After the tournament: tournament_groups.ronda_libre_id has no ON DELETE.
  DELETE FROM public.rondas_libres WHERE id = ANY (v_cards);
  DELETE FROM public.round_watchers WHERE ronda_codigo = ANY (v_codes);

  -- Last, by key: it also takes history that a tournament round finalized while this ran has already committed (group
  -- cards wait on the lock above). If a plan outcome hangs from such a row, its CHECK aborts the whole delete (nothing
  -- half-deleted) and a retry takes it.
  WITH gone AS (
    DELETE FROM public.historical_rounds hr
    WHERE (hr.metadata ? 'tournament_round_id' AND hr.metadata->>'tournament_round_id' = ANY (v_round_keys))
       OR (hr.metadata ? 'ronda_libre_jugador_id' AND hr.metadata->>'ronda_libre_jugador_id' = ANY (v_player_keys))
    RETURNING hr.user_id
  )
  SELECT coalesce(array_agg(DISTINCT gone.user_id), '{}') INTO v_users FROM gone;

  RETURN v_users;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_tournament(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_tournament(uuid) TO service_role;
