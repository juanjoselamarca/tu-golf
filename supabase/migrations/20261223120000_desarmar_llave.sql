-- Llaves de match play, PR 6: desarmar la llave y borrar a un inscrito antes de iniciar (plan
-- docs/superpowers/plans/2026-12-19-llaves-match-play.md, línea 111: borrar a un inscrito que está en la llave).
--
-- `desarmar_llave(p_torneo)` borra, en UNA transacción, la llave de un torneo que no ha empezado: sus cruces y los
-- grupos de ronda 1 que eran suyos (sus integrantes caen por el FK CASCADE). Los grupos que no son de la llave quedan.
-- Mismos candados y mismo predicado que `armar_llave` (20261220130000): `bloquear_llave` PRIMERA sentencia, el
-- candado de los grupos del torneo, FOR UPDATE de sus filas antes de `torneo_con_grupos_fijos`.
-- Quien llama: `borrar_inscrito` (abajo, misma migración), en la misma transacción del borrado.
--
-- `borrar_inscrito(p_torneo, p_player)` borra una inscripción antes de iniciar, en UNA transacción: con los mismos
-- candados valida `torneo_con_grupos_fijos` (P0003: el torneo ya empezó o algún grupo ya tiene tarjeta), desarma la
-- llave si el jugador está en un cruce y borra la fila de players por id + tournament_id. La llama el servidor con
-- service_role (src/lib/data/tournaments/borrar-inscrito.ts), que se salta el guarda `grupos_fijos_guard_inscrito`
-- (solo actúa con anon/authenticated): por eso el predicado se valida adentro, bajo candado.
-- Devuelve {borrado, llave_desarmada}; borrado = false si el jugador no es de ese torneo (no toca nada).
--
-- SECURITY DEFINER (los guardas `grupos_fijos_*` no la frenan: valida el predicado adentro), search_path vacío,
-- EXECUTE solo service_role. Errores: P0002 = el torneo no existe, P0003 = el torneo ya empezó.
-- Idempotente: sin llave no hace nada y devuelve {cruces: 0, grupos: 0}.
-- Prueba: scripts/ci/pruebas-sql/desarmar-llave.sql (las dos funciones). Rollback: supabase/migrations/rollback/20261223_desarmar_llave_rollback.sql

CREATE OR REPLACE FUNCTION public.desarmar_llave(p_torneo uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_grupos_llave uuid[];
  v_cruces       integer;
  v_grupos       integer;
BEGIN
  PERFORM public.bloquear_llave(p_torneo);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('grupos:' || p_torneo::text, 0));

  PERFORM 1 FROM public.tournaments t WHERE t.id = p_torneo FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'desarmar_llave: el torneo no existe' USING ERRCODE = 'P0002';
  END IF;
  -- Las filas de los grupos bajo candado ANTES del predicado (como en armar_llave: no se cruza con un inicio).
  PERFORM 1 FROM public.tournament_groups g WHERE g.tournament_id = p_torneo ORDER BY g.id FOR UPDATE;
  IF public.torneo_con_grupos_fijos(p_torneo) THEN
    RAISE EXCEPTION 'desarmar_llave: el torneo ya empezó' USING ERRCODE = 'P0003';
  END IF;

  SELECT COALESCE(array_agg(m.group_id), '{}') INTO v_grupos_llave
    FROM public.tournament_bracket_matches m WHERE m.tournament_id = p_torneo AND m.group_id IS NOT NULL;
  DELETE FROM public.tournament_bracket_matches WHERE tournament_id = p_torneo;
  GET DIAGNOSTICS v_cruces = ROW_COUNT;
  DELETE FROM public.tournament_groups WHERE id = ANY (v_grupos_llave) AND tournament_id = p_torneo;
  GET DIAGNOSTICS v_grupos = ROW_COUNT;

  RETURN jsonb_build_object('cruces', v_cruces, 'grupos', v_grupos);
END;
$$;
REVOKE ALL ON FUNCTION public.desarmar_llave(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.desarmar_llave(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.borrar_inscrito(p_torneo uuid, p_player uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_en_llave boolean;
BEGIN
  PERFORM public.bloquear_llave(p_torneo);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('grupos:' || p_torneo::text, 0));

  PERFORM 1 FROM public.tournaments t WHERE t.id = p_torneo FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'borrar_inscrito: el torneo no existe' USING ERRCODE = 'P0002';
  END IF;
  PERFORM 1 FROM public.tournament_groups g WHERE g.tournament_id = p_torneo ORDER BY g.id FOR UPDATE;
  IF public.torneo_con_grupos_fijos(p_torneo) THEN
    RAISE EXCEPTION 'borrar_inscrito: el torneo ya empezó' USING ERRCODE = 'P0003';
  END IF;

  PERFORM 1 FROM public.players p WHERE p.id = p_player AND p.tournament_id = p_torneo FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('borrado', false, 'llave_desarmada', false);
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.tournament_bracket_matches m
     WHERE m.tournament_id = p_torneo AND (m.player_a_id = p_player OR m.player_b_id = p_player)
  ) INTO v_en_llave;
  -- Los candados de desarmar_llave son los mismos (advisory de transacción y FOR UPDATE): reentrantes aquí.
  IF v_en_llave THEN
    PERFORM public.desarmar_llave(p_torneo);
  END IF;

  DELETE FROM public.players WHERE id = p_player AND tournament_id = p_torneo;
  RETURN jsonb_build_object('borrado', true, 'llave_desarmada', v_en_llave);
END;
$$;
REVOKE ALL ON FUNCTION public.borrar_inscrito(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.borrar_inscrito(uuid, uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
