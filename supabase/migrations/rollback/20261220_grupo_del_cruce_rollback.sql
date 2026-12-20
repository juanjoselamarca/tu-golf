-- Rollback de 20261220140000_grupo_del_cruce.sql: saca las funciones que crean el grupo de un cruce y sueltan su tarjeta
-- a medio armar, devuelve `deshacer_avance_llave` a su versión de 20261220120000 (#1207) y saca `tarjeta_jugada` (en ese
-- orden: la versión nueva de deshacer_avance_llave la usa). No toca datos: los grupos ya creados quedan enlazados a su
-- cruce (los borra, si hace falta, el rollback de 20261220120000).

DROP FUNCTION IF EXISTS public.deshacer_tarjeta_del_cruce(uuid, uuid);
DROP FUNCTION IF EXISTS public.crear_grupo_del_cruce(uuid, text, integer);

-- Copia literal de 20261220120000_llaves_match_play.sql.
-- Deshace el avance de un cruce (reabrir su tarjeta): saca al ganador de su lado del cruce siguiente y borra la
-- decisión. Solo si el cruce siguiente no está decidido ni tiene golpes en la tarjeta de su grupo. Si el siguiente ya
-- tenía grupo (sin golpes), lo suelta (group_id = NULL) y lo devuelve en `grupo_liberado`: quien llama lo descarta.
-- Un bye no se deshace (se re-arma la llave). Sin ganador = no hace nada. Devuelve {grupo_liberado, cambio}.
CREATE OR REPLACE FUNCTION public.deshacer_avance_llave(p_match_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_t uuid;
  v_m public.tournament_bracket_matches%ROWTYPE;
  v_s public.tournament_bracket_matches%ROWTYPE;
  v_card uuid;
  v_grupo uuid;
BEGIN
  -- Primero el candado del torneo (leído sin candado de fila), después los de fila: el orden del guard.
  SELECT tournament_id INTO v_t FROM public.tournament_bracket_matches WHERE id = p_match_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'deshacer_avance_llave: el cruce no existe' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.bloquear_llave(v_t);
  SELECT * INTO v_m FROM public.tournament_bracket_matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'deshacer_avance_llave: el cruce no existe' USING ERRCODE = 'P0002';
  END IF;
  IF v_m.ganador_player_id IS NULL THEN
    RETURN jsonb_build_object('grupo_liberado', NULL, 'cambio', false);
  END IF;
  IF v_m.decision = 'bye' THEN
    RAISE EXCEPTION 'deshacer_avance_llave: un bye no se deshace' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_s FROM public.tournament_bracket_matches
   WHERE tournament_id = v_m.tournament_id AND ronda = v_m.ronda + 1 AND posicion = v_m.posicion / 2
   FOR UPDATE;
  IF FOUND THEN
    IF v_s.ganador_player_id IS NOT NULL THEN
      RAISE EXCEPTION 'deshacer_avance_llave: el cruce siguiente ya está decidido' USING ERRCODE = 'P0003';
    END IF;
    IF v_s.group_id IS NOT NULL THEN
      SELECT g.ronda_libre_id INTO v_card FROM public.tournament_groups g WHERE g.id = v_s.group_id;
      -- Sin carrera con un golpe en vuelo: upsert_ronda_libre_scores toma la tarjeta FOR SHARE antes de escribir, así
      -- que este FOR UPDATE espera a que ese golpe confirme (y el EXISTS lo ve) y frena los siguientes hasta el commit.
      IF v_card IS NOT NULL THEN
        PERFORM 1 FROM public.rondas_libres WHERE id = v_card FOR UPDATE;
      END IF;
      IF v_card IS NOT NULL AND (
           EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j
                    WHERE j.ronda_id = v_card AND public.tarjeta_tiene_anotaciones(j.scores))
        OR EXISTS (SELECT 1 FROM public.ronda_equipos re
                    WHERE re.ronda_id = v_card AND public.tarjeta_tiene_anotaciones(re.scores))) THEN
        RAISE EXCEPTION 'deshacer_avance_llave: el cruce siguiente ya tiene golpes' USING ERRCODE = 'P0003';
      END IF;
      v_grupo := v_s.group_id;
    END IF;
    IF v_m.posicion % 2 = 0 THEN
      IF v_s.player_a_id IS DISTINCT FROM v_m.ganador_player_id AND v_s.player_a_id IS NOT NULL THEN
        RAISE EXCEPTION 'deshacer_avance_llave: llave inconsistente, el lado siguiente tiene otro jugador' USING ERRCODE = 'P0003';
      END IF;
      UPDATE public.tournament_bracket_matches SET player_a_id = NULL, siembra_a = NULL, group_id = NULL WHERE id = v_s.id;
    ELSE
      IF v_s.player_b_id IS DISTINCT FROM v_m.ganador_player_id AND v_s.player_b_id IS NOT NULL THEN
        RAISE EXCEPTION 'deshacer_avance_llave: llave inconsistente, el lado siguiente tiene otro jugador' USING ERRCODE = 'P0003';
      END IF;
      UPDATE public.tournament_bracket_matches SET player_b_id = NULL, siembra_b = NULL, group_id = NULL WHERE id = v_s.id;
    END IF;
  ELSIF EXISTS (SELECT 1 FROM public.tournament_bracket_matches
                 WHERE tournament_id = v_m.tournament_id AND ronda > v_m.ronda) THEN
    RAISE EXCEPTION 'deshacer_avance_llave: llave inconsistente, falta el cruce siguiente' USING ERRCODE = 'P0003';
  END IF;

  UPDATE public.tournament_bracket_matches
     SET ganador_player_id = NULL, decision = NULL, resultado = NULL, decidido_at = NULL, decidido_por = NULL
   WHERE id = p_match_id;
  RETURN jsonb_build_object('grupo_liberado', v_grupo, 'cambio', true);
END;
$$;
REVOKE ALL ON FUNCTION public.deshacer_avance_llave(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deshacer_avance_llave(uuid) TO service_role;

DROP FUNCTION IF EXISTS public.tarjeta_jugada(uuid);

NOTIFY pgrst, 'reload schema';
