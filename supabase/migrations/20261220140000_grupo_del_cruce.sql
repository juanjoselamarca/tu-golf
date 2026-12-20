-- Llaves de match play, PR 4: el grupo de un cruce que se completa con el torneo en juego (plan
-- docs/superpowers/plans/2026-12-19-llaves-match-play.md §5, «Avanzar», 20-dic-2026).
--
-- `crear_grupo_del_cruce(p_match_id, p_nombre, p_sort_order)` crea el grupo de un cruce que ya tiene a sus dos
-- jugadores (los de ronda 1 nacen con el suyo en `armar_llave`; los siguientes, cuando `avanzar_llave` completa el
-- cruce) y lo enlaza al cruce (`group_id`). La tarjeta del grupo la arma después el servidor
-- (`materializarGrupoDelTorneo`, la misma del inicio): si eso falla, el grupo queda sin tarjeta y la reconciliación
-- la arma en la próxima pasada.
--
--   1. Candados en el orden de la llave: `bloquear_llave` (antes de todo FOR UPDATE de cruces), después el de los
--      grupos del torneo (el mismo de `armar_llave` y `colocar_inscrito_en_grupo`), después la fila del cruce.
--   2. Idempotente: si el cruce ya tiene grupo, lo devuelve sin crear nada (`creado: false`). Dos reconciliaciones a
--      la vez crean UN grupo.
--   3. Exige el cruce listo para jugarse (dos jugadores, sin decisión), el torneo de llave y ya empezado
--      (`torneo_con_grupos_fijos`: antes de iniciar, los grupos de ronda 1 los arma `armar_llave`).
--
-- SECURITY DEFINER (corre como su dueño: los guardas `grupos_fijos_*` miran current_user y no la frenan; por eso valida
-- adentro), search_path vacío, EXECUTE solo service_role.
-- Errores: 22023 = entrada inválida, P0002 = el cruce no existe, P0003 = el cruce o el torneo no están para esto.
-- Devuelve {group_id, creado}.
--
-- Aditiva e idempotente. El código de hoy no la llama (flag apagado hasta el PR 7).
-- Prueba: scripts/ci/pruebas-sql/grupo-del-cruce.sql. Rollback: supabase/migrations/rollback/20261220_grupo_del_cruce_rollback.sql

CREATE OR REPLACE FUNCTION public.crear_grupo_del_cruce(p_match_id uuid, p_nombre text, p_sort_order integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_t    uuid;
  v_m    public.tournament_bracket_matches%ROWTYPE;
  v_modo text;
  v_id   uuid;
BEGIN
  IF p_nombre IS NULL OR btrim(p_nombre) = '' OR p_sort_order IS NULL THEN
    RAISE EXCEPTION 'crear_grupo_del_cruce: falta el nombre o el orden del grupo' USING ERRCODE = '22023';
  END IF;

  -- Primero el candado del torneo (leído sin candado de fila), después los de fila: el orden del guard.
  SELECT tournament_id INTO v_t FROM public.tournament_bracket_matches WHERE id = p_match_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'crear_grupo_del_cruce: el cruce no existe' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.bloquear_llave(v_t);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('grupos:' || v_t::text, 0));

  SELECT * INTO v_m FROM public.tournament_bracket_matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'crear_grupo_del_cruce: el cruce no existe' USING ERRCODE = 'P0002';
  END IF;
  IF v_m.group_id IS NOT NULL THEN
    RETURN jsonb_build_object('group_id', v_m.group_id, 'creado', false);
  END IF;
  IF v_m.player_a_id IS NULL OR v_m.player_b_id IS NULL OR v_m.ganador_player_id IS NOT NULL THEN
    RAISE EXCEPTION 'crear_grupo_del_cruce: el cruce no está listo para jugarse' USING ERRCODE = 'P0003';
  END IF;

  SELECT t.bracket_mode INTO v_modo FROM public.tournaments t WHERE t.id = v_t;
  IF v_modo IS DISTINCT FROM 'single_elimination' THEN
    RAISE EXCEPTION 'crear_grupo_del_cruce: el torneo no se juega con llave' USING ERRCODE = 'P0003';
  END IF;
  IF NOT public.torneo_con_grupos_fijos(v_t) THEN
    RAISE EXCEPTION 'crear_grupo_del_cruce: el torneo no ha empezado' USING ERRCODE = 'P0003';
  END IF;

  INSERT INTO public.tournament_groups (tournament_id, name, sort_order)
  VALUES (v_t, btrim(p_nombre), p_sort_order)
  RETURNING id INTO v_id;
  INSERT INTO public.tournament_group_players (group_id, player_id)
  VALUES (v_id, v_m.player_a_id), (v_id, v_m.player_b_id);
  UPDATE public.tournament_bracket_matches SET group_id = v_id WHERE id = p_match_id;

  RETURN jsonb_build_object('group_id', v_id, 'creado', true);
END;
$$;
REVOKE ALL ON FUNCTION public.crear_grupo_del_cruce(uuid, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crear_grupo_del_cruce(uuid, text, integer) TO service_role;

NOTIFY pgrst, 'reload schema';
