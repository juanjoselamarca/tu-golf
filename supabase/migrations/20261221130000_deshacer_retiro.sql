-- Deshacer «Se retiró» (WD → approved) por una RPC, también con el torneo en juego.
--
-- Bug en prod: el trigger aprobar_en_juego (20261122110000) corta a service_role cuando un inscrito pasa a 'approved'
-- en un torneo con grupos fijos. La ruta /api/game `reinstate_player` hacía ese UPDATE con service_role, así que en un
-- torneo ya iniciado respondía 500 y el anotador reintentaba sin fin: un toque errado en «Se retiró» dejaba al jugador
-- fuera del ranking sin vuelta atrás. No se relaja el trigger (authenticated podría reaprobar a un retirado saltándose
-- el permiso de la ruta): deshacer pasa por esta RPC, que corre como su dueño (postgres) y queda exenta, igual que
-- colocar_inscrito_en_grupo.
--
-- Qué hace: solo devuelve a 'approved' a quien está en 'withdrawn' (un DQ, un pendiente o uno ya aprobado no cambian),
-- limpia status_reason y marca status_changed_at. Todo o nada: si no están TODOS los ids en WD dentro de este torneo
-- (la pareja de bola compartida se deshace junta), no escribe nada (RAISE P0003, hint 'estado_cambio' → 409).
-- Torneo finalizado (= FINALIZADO_STATUSES de src/golf/tournament-live-status.ts; lo vigila un canario) → P0003,
-- hint 'torneo_cerrado' → 409. La ruta valida permisos (organizador o anotador de la tarjeta) antes de llamarla.
--
-- Por qué basta con el estado: el WD (`withdraw_player`) solo escribe players.status / status_reason /
-- status_changed_at. No saca al jugador de su grupo (tournament_group_players queda igual: los triggers grupos_fijos_*
-- impiden tocarlo en juego), no borra su fila de la tarjeta ni sus golpes, y no recalcula el hándicap de equipo de bola
-- compartida (ronda_equipos no cambia: con un miembro fuera la pareja sigue con el otro, `retiros-de-torneo.ts`). El
-- «desde el hoyo N» del retiro tampoco se guarda: se deriva del estado. Así que volver a 'approved' deja todo como
-- antes del retiro; no hay nada más que revertir. No se mira el cupo: el WD vuelve a su lugar en su mismo grupo, que
-- es lo que hacía la ruta antes del inicio.
--
-- Locks, en el orden de colocar_inscrito_en_grupo (20261122100000): advisory 'grupos:'||torneo → tournaments FOR
-- UPDATE (serializa con las altas, la gestión de grupos y el cierre del torneo) → players ORDER BY id FOR NO KEY UPDATE.
--
-- Solo la ejecuta service_role (la ruta). Prueba: scripts/ci/pruebas-sql/deshacer-retiro.sql.
-- Idempotente. Rollback: supabase/migrations/rollback/20261221_deshacer_retiro_rollback.sql

CREATE OR REPLACE FUNCTION public.deshacer_retiro(p_tournament_id uuid, p_player_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tstatus text;
  v_unicos integer;
  v_n integer;
BEGIN
  IF p_tournament_id IS NULL OR p_player_ids IS NULL OR cardinality(p_player_ids) = 0
     OR array_position(p_player_ids, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'deshacer_retiro: p_tournament_id y p_player_ids son obligatorios' USING ERRCODE = '22023';
  END IF;
  SELECT count(DISTINCT x) INTO v_unicos FROM unnest(p_player_ids) AS x;
  IF v_unicos <> cardinality(p_player_ids) THEN
    RAISE EXCEPTION 'deshacer_retiro: p_player_ids repetidos' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('grupos:' || p_tournament_id::text, 0));
  SELECT t.status INTO v_tstatus FROM public.tournaments t WHERE t.id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'deshacer_retiro: el torneo no existe' USING ERRCODE = 'P0002';
  END IF;
  IF v_tstatus IN ('closed', 'published', 'finished') THEN
    RAISE EXCEPTION 'deshacer_retiro: el torneo está cerrado' USING ERRCODE = 'P0003', HINT = 'torneo_cerrado';
  END IF;
  PERFORM 1 FROM public.players p
   WHERE p.tournament_id = p_tournament_id AND p.id = ANY (p_player_ids)
   ORDER BY p.id FOR NO KEY UPDATE;

  UPDATE public.players
     SET status = 'approved', status_reason = NULL, status_changed_at = now()
   WHERE tournament_id = p_tournament_id AND id = ANY (p_player_ids) AND status = 'withdrawn';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  -- La pareja nunca queda a medias: si alguno no estaba en WD, el RAISE deshace también los que sí cambiaron.
  IF v_n <> cardinality(p_player_ids) THEN
    RAISE EXCEPTION 'deshacer_retiro: no todos están retirados' USING ERRCODE = 'P0003', HINT = 'estado_cambio';
  END IF;
  RETURN v_n;
END;
$$;

REVOKE ALL ON FUNCTION public.deshacer_retiro(uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deshacer_retiro(uuid, uuid[]) TO service_role;

NOTIFY pgrst, 'reload schema';
