-- Rollback de 20261221150000_llave_decidir.sql (llaves de match play, PR 4b). Deja `tarjeta_jugada` y
-- `deshacer_tarjeta_del_cruce` como las dejó 20261220140000_grupo_del_cruce.sql (cuerpo copiado tal cual) y borra las
-- funciones nuevas; `deshacer_retiro` vuelve a la de 20261221130000_deshacer_retiro.sql. Sin datos que deshacer: la
-- migración no escribe filas.
BEGIN;

DROP FUNCTION IF EXISTS public.completar_enlace_del_cruce(uuid, uuid);
DROP FUNCTION IF EXISTS public.adjudicar_por_retiro(uuid, uuid);
DROP FUNCTION IF EXISTS public.deshacer_adjudicacion_por_retiro(uuid, uuid);
DROP FUNCTION IF EXISTS public.adjudicacion_automatica_en_contra(text, uuid, uuid, uuid);
DROP FUNCTION IF EXISTS public.cruce_siguiente_en_juego(uuid);
DROP FUNCTION IF EXISTS public.adjudicar_con_la_tarjeta(uuid, uuid, text, text, uuid, text, uuid);
DROP FUNCTION IF EXISTS public.huella_de_la_tarjeta(uuid);
DROP FUNCTION IF EXISTS public.deshacer_decision_del_cruce(uuid);

CREATE OR REPLACE FUNCTION public.tarjeta_jugada(p_ronda_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j
                  WHERE j.ronda_id = p_ronda_id
                    AND (public.tarjeta_tiene_anotaciones(j.scores) OR COALESCE(j.fuera_del_hoyo, '{}'::jsonb) <> '{}'::jsonb))
      OR EXISTS (SELECT 1 FROM public.ronda_equipos re
                  WHERE re.ronda_id = p_ronda_id
                    AND (public.tarjeta_tiene_anotaciones(re.scores) OR COALESCE(re.drives, '{}'::jsonb) <> '{}'::jsonb))
      OR EXISTS (SELECT 1 FROM public.ronda_libre_golpes_tardios t WHERE t.ronda_id = p_ronda_id)
      OR EXISTS (SELECT 1 FROM public.ronda_libre_retiros r WHERE r.ronda_id = p_ronda_id)
      OR EXISTS (SELECT 1 FROM public.ronda_libre_primer_golpe m WHERE m.ronda_id = p_ronda_id)
      OR EXISTS (SELECT 1 FROM public.ronda_libre_puntitos x WHERE x.ronda_id = p_ronda_id)
      OR EXISTS (SELECT 1 FROM public.ronda_libre_juego_orden o WHERE o.ronda_id = p_ronda_id);
$$;
REVOKE ALL ON FUNCTION public.tarjeta_jugada(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.deshacer_tarjeta_del_cruce(p_group_id uuid, p_ronda_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_t       uuid;
  v_ronda   uuid;
  v_estado  text;
  v_n       integer;
BEGIN
  SELECT tournament_id INTO v_t FROM public.tournament_groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'deshacer_tarjeta_del_cruce: el grupo no existe' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.bloquear_llave(v_t);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('grupos:' || v_t::text, 0));

  IF NOT EXISTS (SELECT 1 FROM public.tournament_bracket_matches m WHERE m.group_id = p_group_id) THEN
    RAISE EXCEPTION 'deshacer_tarjeta_del_cruce: el grupo no es de un cruce' USING ERRCODE = 'P0003';
  END IF;
  SELECT ronda_libre_id INTO v_ronda FROM public.tournament_groups WHERE id = p_group_id FOR UPDATE;
  PERFORM 1 FROM public.tournament_group_players gp WHERE gp.group_id = p_group_id ORDER BY gp.player_id FOR UPDATE;
  IF v_ronda IS DISTINCT FROM p_ronda_id
     OR NOT EXISTS (SELECT 1 FROM public.tournament_group_players gp WHERE gp.group_id = p_group_id AND gp.jugador_ronda_id IS NULL) THEN
    RETURN jsonb_build_object('deshecho', false, 'motivo', 'resuelto');
  END IF;

  SELECT estado INTO v_estado FROM public.rondas_libres WHERE id = p_ronda_id FOR UPDATE;
  PERFORM 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = p_ronda_id ORDER BY j.id FOR UPDATE;
  IF v_estado IS DISTINCT FROM 'en_curso' THEN
    RETURN jsonb_build_object('deshecho', false, 'motivo', 'cerrada');
  END IF;
  -- Cualquier rastro de juego (`tarjeta_jugada`, la única definición) la deja para el comité.
  IF public.tarjeta_jugada(p_ronda_id) THEN
    RETURN jsonb_build_object('deshecho', false, 'motivo', 'con-golpes');
  END IF;
  SELECT count(*) INTO v_n FROM public.tournament_group_players gp WHERE gp.group_id = p_group_id;
  IF v_n <> 2 THEN
    RETURN jsonb_build_object('deshecho', false, 'motivo', 'jugadores');
  END IF;

  -- Otra tabla que apunta a la tarjeta sin cascada (p. ej. una sesión del coach): no se borra y lo ve el comité. El
  -- bloque deshace también los dos UPDATE (como descartar_ronda_libre).
  BEGIN
    UPDATE public.tournament_group_players SET jugador_ronda_id = NULL WHERE group_id = p_group_id;
    UPDATE public.tournament_groups SET ronda_libre_id = NULL WHERE id = p_group_id;
    DELETE FROM public.rondas_libres WHERE id = p_ronda_id;
  EXCEPTION WHEN foreign_key_violation THEN
    RETURN jsonb_build_object('deshecho', false, 'motivo', 'con-datos');
  END;
  RETURN jsonb_build_object('deshecho', true, 'motivo', null);
END;
$$;
REVOKE ALL ON FUNCTION public.deshacer_tarjeta_del_cruce(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deshacer_tarjeta_del_cruce(uuid, uuid) TO service_role;

DROP FUNCTION IF EXISTS public.soltar_tarjeta_del_cruce(uuid, uuid, boolean);

-- deshacer_retiro: la de 20261221130000_deshacer_retiro.sql (cuerpo copiado tal cual).
CREATE OR REPLACE FUNCTION public.deshacer_retiro(p_tournament_id uuid, p_player_ids uuid[], p_tope_equipo integer DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_n          integer := cardinality(p_player_ids);
  v_tstatus    text;
  v_en_juego   boolean;
  v_por_grupos boolean := false;
  v_en_grupo   boolean := false;   -- la tarjeta vigente es la del grupo (ronda 1 de un torneo por grupos)
  v_cards      uuid[] := '{}';
  v_vigente    integer;
  v_sin_vig    uuid[] := '{}';   -- ids sin tarjeta de la ronda vigente (pero con una anterior): se les crea
  v_r          jsonb;
  v_id         uuid;
  v_grupo      record;
BEGIN
  IF p_tournament_id IS NULL OR p_player_ids IS NULL OR cardinality(p_player_ids) = 0
     OR array_position(p_player_ids, NULL) IS NOT NULL OR (p_tope_equipo IS NOT NULL AND p_tope_equipo < 1) THEN
    RAISE EXCEPTION 'deshacer_retiro: p_tournament_id y p_player_ids son obligatorios' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(DISTINCT x) FROM unnest(p_player_ids) AS x) <> v_n THEN
    RAISE EXCEPTION 'deshacer_retiro: p_player_ids repetidos' USING ERRCODE = '22023';
  END IF;

  -- ── Locks 1-2: torneo ─────────────────────────────────────────────────────────────────────────────────────
  PERFORM pg_advisory_xact_lock(hashtextextended('grupos:' || p_tournament_id::text, 0));
  SELECT t.status INTO v_tstatus FROM public.tournaments t WHERE t.id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'deshacer_retiro: el torneo no existe' USING ERRCODE = 'P0002';
  END IF;
  IF v_tstatus IN ('closed', 'published', 'finished') THEN
    RAISE EXCEPTION 'deshacer_retiro: el torneo está cerrado' USING ERRCODE = 'P0003', HINT = 'torneo_cerrado';
  END IF;
  v_en_juego := COALESCE(public.torneo_con_grupos_fijos(p_tournament_id), false);

  -- ── Lock 3: las tarjetas de grupo de los ids (en juego, ronda 1 de un torneo que se anota por grupos) ─────
  -- tournament_group_players no cambia en juego fuera de colocar (triggers grupos_fijos_*), que espera el advisory.
  IF v_en_juego THEN
    v_por_grupos := EXISTS (SELECT 1 FROM public.tournament_groups g
                             WHERE g.tournament_id = p_tournament_id AND g.ronda_libre_id IS NOT NULL);
    -- Ronda vigente = la mayor con tarjetas (startNextRound); sin tarjetas, la 1. round_number null = 1.
    SELECT COALESCE(max(COALESCE(r.round_number, 1)), 1) INTO v_vigente
      FROM public.rounds r WHERE r.tournament_id = p_tournament_id;
    -- Las tarjetas de grupo son de la ronda 1: desde la 2 la vigente es su fila de `rounds`.
    v_en_grupo := v_por_grupos AND v_vigente = 1;
    IF v_en_grupo THEN
      v_cards := ARRAY(SELECT DISTINCT g.ronda_libre_id
                         FROM public.tournament_group_players gp
                         JOIN public.tournament_groups g ON g.id = gp.group_id AND g.tournament_id = p_tournament_id
                        WHERE gp.player_id = ANY (p_player_ids) AND g.ronda_libre_id IS NOT NULL);
      PERFORM 1 FROM public.rondas_libres rl WHERE rl.id = ANY (v_cards) ORDER BY rl.id FOR NO KEY UPDATE;
    END IF;
  END IF;

  -- ── Lock 4: players ───────────────────────────────────────────────────────────────────────────────────────
  PERFORM 1 FROM public.players p
   WHERE p.tournament_id = p_tournament_id AND p.id = ANY (p_player_ids)
   ORDER BY p.id FOR NO KEY UPDATE;
  IF (SELECT count(*) FROM public.players p
       WHERE p.tournament_id = p_tournament_id AND p.id = ANY (p_player_ids) AND p.status = 'withdrawn') <> v_n THEN
    RAISE EXCEPTION 'deshacer_retiro: no todos están retirados' USING ERRCODE = 'P0003', HINT = 'estado_cambio';
  END IF;

  IF v_en_juego THEN
    -- ── Su tarjeta vigente ──────────────────────────────────────────────────────────────────────────────────
    IF v_en_grupo THEN
      -- Al menos una fila válida por jugador (puede estar en dos grupos: la llave).
      IF (SELECT count(DISTINCT gp.player_id)
            FROM public.tournament_group_players gp
            JOIN public.tournament_groups g ON g.id = gp.group_id AND g.tournament_id = p_tournament_id
            JOIN public.ronda_libre_jugadores j ON j.id = gp.jugador_ronda_id AND j.ronda_id = g.ronda_libre_id
           WHERE gp.player_id = ANY (p_player_ids)) <> v_n THEN
        RAISE EXCEPTION 'deshacer_retiro: alguno no tiene su fila en la tarjeta de un grupo'
          USING ERRCODE = 'P0003', HINT = 'sin_tarjeta';
      END IF;
    ELSE
      -- Torneo por grupos desde la ronda 2: antes que su `rounds`, que siga en un grupo del torneo con su fila. El WD
      -- que D13 soltó del grupo (foursome) conserva su `rounds` de la 1, y asegurar_tarjeta_vigente le daría la
      -- vigente sin pasar por colocar.
      IF v_por_grupos AND (SELECT count(DISTINCT gp.player_id)
                             FROM public.tournament_group_players gp
                             JOIN public.tournament_groups g ON g.id = gp.group_id AND g.tournament_id = p_tournament_id
                            WHERE gp.player_id = ANY (p_player_ids) AND gp.jugador_ronda_id IS NOT NULL) <> v_n THEN
        RAISE EXCEPTION 'deshacer_retiro: alguno ya no está en un grupo del torneo'
          USING ERRCODE = 'P0003', HINT = 'sin_tarjeta';
      END IF;
      PERFORM 1 FROM public.rounds r
       WHERE r.tournament_id = p_tournament_id AND r.player_id = ANY (p_player_ids)
         AND COALESCE(r.round_number, 1) = v_vigente
       ORDER BY r.id FOR UPDATE;
      -- Una tarjeta en alguna ronda hasta la vigente: quien nunca tuvo tarjeta no vuelve.
      IF (SELECT count(DISTINCT r.player_id) FROM public.rounds r
           WHERE r.tournament_id = p_tournament_id AND r.player_id = ANY (p_player_ids)
             AND COALESCE(r.round_number, 1) <= v_vigente) <> v_n THEN
        RAISE EXCEPTION 'deshacer_retiro: alguno nunca tuvo tarjeta en este torneo'
          USING ERRCODE = 'P0003', HINT = 'sin_tarjeta';
      END IF;
      -- Los que no tienen la de la vigente (retirados entre rondas): se les crea después del UPDATE.
      v_sin_vig := ARRAY(SELECT x FROM unnest(p_player_ids) AS x
                          WHERE NOT EXISTS (SELECT 1 FROM public.rounds r
                                             WHERE r.tournament_id = p_tournament_id AND r.player_id = x
                                               AND COALESCE(r.round_number, 1) = v_vigente)
                          ORDER BY x);
    END IF;

    -- ── Tope del equipo: el mismo predicado que colocar (el cupo del torneo no se mira; ver arriba) ─────────
    IF v_por_grupos AND p_tope_equipo IS NOT NULL THEN
      FOR v_grupo IN
        SELECT gp.group_id, count(*)::integer AS entran
          FROM public.tournament_group_players gp
          JOIN public.tournament_groups g ON g.id = gp.group_id AND g.tournament_id = p_tournament_id
         WHERE gp.player_id = ANY (p_player_ids) GROUP BY gp.group_id
      LOOP
        IF public.equipo_excede_su_tope(v_grupo.group_id, v_grupo.entran, p_tope_equipo) THEN
          RAISE EXCEPTION 'deshacer_retiro: el equipo ya está completo' USING ERRCODE = 'P0003', HINT = 'equipo_lleno';
        END IF;
      END LOOP;
    END IF;
  END IF;

  UPDATE public.players
     SET status = 'approved', status_reason = NULL, status_changed_at = now()
   WHERE tournament_id = p_tournament_id AND id = ANY (p_player_ids) AND status = 'withdrawn';

  -- Tarjeta de la ronda vigente para quien volvió sin ella (misma transacción: todo o nada).
  FOREACH v_id IN ARRAY v_sin_vig LOOP
    v_r := public.asegurar_tarjeta_vigente(p_tournament_id, v_id);
    IF (v_r->>'ok')::boolean IS DISTINCT FROM true AND v_r->>'reason' IS DISTINCT FROM 'round_not_in_play' THEN
      -- Inalcanzable con los locks de arriba (aprobado recién, torneo abierto); si pasa, no vuelve sin tarjeta. Solo el
      -- motivo (un código fijo) va al detalle, nunca el jsonb.
      RAISE EXCEPTION 'deshacer_retiro: no se pudo dar la tarjeta de la ronda vigente'
        USING ERRCODE = 'P0003', HINT = 'sin_tarjeta', DETAIL = COALESCE(v_r->>'reason', 'sin motivo');
    END IF;
  END LOOP;
  RETURN v_n;
END;
$$;

REVOKE ALL ON FUNCTION public.deshacer_retiro(uuid, uuid[], integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deshacer_retiro(uuid, uuid[], integer) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
