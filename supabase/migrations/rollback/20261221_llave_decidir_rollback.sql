-- Rollback de 20261221100000_llave_decidir.sql (llaves de match play, PR 4b). Deja `tarjeta_jugada` y
-- `deshacer_tarjeta_del_cruce` como las dejó 20261220140000_grupo_del_cruce.sql (cuerpo copiado tal cual) y borra las
-- funciones nuevas. Sin datos que deshacer: la migración no escribe filas.
BEGIN;

DROP FUNCTION IF EXISTS public.completar_enlace_del_cruce(uuid, uuid);
DROP FUNCTION IF EXISTS public.adjudicar_por_retiro(uuid, uuid);
DROP FUNCTION IF EXISTS public.deshacer_adjudicacion_por_retiro(uuid, uuid);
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

NOTIFY pgrst, 'reload schema';
COMMIT;
