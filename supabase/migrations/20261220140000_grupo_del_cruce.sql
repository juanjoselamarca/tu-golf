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
-- Y `deshacer_tarjeta_del_cruce` (abajo): suelta la tarjeta de un armado cortado solo si nadie jugó con ella.
--
-- Y `tarjeta_jugada(p_ronda_id)` (abajo): LA definición de «alguien jugó con esta tarjeta», que usan las dos funciones
-- que sueltan o borran una tarjeta de cruce (`deshacer_tarjeta_del_cruce` y `deshacer_avance_llave`, que se redefine
-- aquí solo para usarla: antes miraba filas y equipos pero no los golpes tardíos, y el comité podía liberar un cruce
-- cuyos golpes en espera después se perdían en cascada).
--
-- Aditiva e idempotente. El código de hoy no la llama (flag apagado hasta el PR 7).
-- Prueba: scripts/ci/pruebas-sql/grupo-del-cruce.sql. Rollback: supabase/migrations/rollback/20261220_grupo_del_cruce_rollback.sql

-- `tarjeta_jugada(p_ronda_id)`: ¿quedó algún rastro de juego real en esta tarjeta? UNA sola definición para todo lo
-- que suelta o borra una tarjeta de cruce (`deshacer_tarjeta_del_cruce`, `deshacer_avance_llave`). Criterio
-- conservador: ante la duda es «jugada» y no se borra sola; lo resuelve el comité (equivocarse hacia «jugada» cuesta
-- una decisión del comité; hacia «no jugada», golpes reales perdidos en cascada).
-- Entra (cada una apunta a la tarjeta con ON DELETE CASCADE, o sea, borrarla las pierde):
--   · ronda_libre_jugadores.scores con algún número (`tarjeta_tiene_anotaciones`): golpes anotados.
--   · ronda_libre_jugadores.fuera_del_hoyo no vacío: una X (bola levantada) es un hoyo jugado sin golpes en scores.
--   · ronda_equipos.scores con algún número o drives elegidos: golpes / drives de un equipo (scramble, fourball).
--   · ronda_libre_golpes_tardios: golpes que llegaron con el hoyo ya escrito y esperan al anotador.
--   · ronda_libre_retiros: un jugador se retiró desde un hoyo (WD en cancha: decisión de juego).
--   · ronda_libre_primer_golpe: marca permanente de que se jugó (Skins); queda aunque después se borren los golpes.
--   · ronda_libre_puntitos: puntitos ganados en un hoyo (timba): se anotan jugando.
--   · ronda_libre_juego_orden: secuencia de escrituras de juego desde un dispositivo (timba); existe solo si alguien
--     anotó desde el celular, aunque después lo deshiciera.
-- Quedan fuera (no registran juego): match_pairings (configuración de la tarjeta, se arma al crearla),
-- plan_outcomes (coach, ON DELETE SET NULL: no se pierde), taiger_sessions (coach, sin cascada: el borrado choca con la
-- FK y quien borra lo trata como «con-datos»), tournament_groups (el enlace del grupo, no juego).
-- Quien llama bloquea antes la tarjeta (FOR UPDATE): los golpes entran con la tarjeta FOR SHARE, así que un golpe en
-- vuelo confirma antes y se ve aquí. Sin SECURITY DEFINER: la llaman funciones que ya corren como su dueño.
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

-- `deshacer_tarjeta_del_cruce(p_group_id, p_ronda_id)` suelta la tarjeta de un grupo de cruce que quedó a medio armar
-- (el grupo enlazado a la tarjeta y algún jugador sin su fila: el armado se cortó). Borra la tarjeta (y sus filas en
-- cascada) y deja el grupo sin tarjeta para que la reconciliación la arme de nuevo. Como borra, lo hace SOLO si nadie
-- pudo haber jugado con ella, comprobado bajo candado y en la misma transacción que el borrado:
--   · la tarjeta sigue enlazada a ese grupo y el grupo sigue incompleto (si no, otra pasada ya la resolvió: no-op);
--   · la tarjeta sigue `en_curso` (cerrada: «cerrada»);
--   · nadie jugó con ella (`tarjeta_jugada`: golpes, X, golpes tardíos, retiros, primer golpe, puntitos...; si no,
--     «con-golpes»);
--   · el grupo tiene exactamente 2 jugadores (otro número: «jugadores»).
--   · nada más apunta a la tarjeta sin cascada (FK: «con-datos», sin tocar nada).
-- Con cualquier motivo no borra nada: lo resuelve el comité. Candados en el orden de la llave: `bloquear_llave` →
-- grupos del torneo → grupo → tarjeta → filas (un golpe que llega a la vez espera y después no encuentra la fila; uno
-- que llegó antes se ve y la tarjeta no se borra).
-- Errores: P0002 = el grupo no existe, P0003 = el grupo no es de un cruce. Devuelve {deshecho, motivo}.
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

-- `deshacer_avance_llave` (de 20261220120000, #1207) redefinida con el cuerpo idéntico salvo el chequeo de golpes, que
-- pasa a `tarjeta_jugada`: así «el cruce siguiente ya tiene golpes» y «la tarjeta no se puede soltar» son el mismo
-- predicado (antes este no veía los golpes tardíos, ni retiros, X o primer golpe). Mismo search_path, grants y comentario.
--
-- Deshace el avance de un cruce (reabrir su tarjeta): saca al ganador de su lado del cruce siguiente y borra la
-- decisión. Solo si el cruce siguiente no está decidido ni se jugó con la tarjeta de su grupo (`tarjeta_jugada`). Si
-- el siguiente ya tenía grupo (sin juego), lo suelta (group_id = NULL) y lo devuelve en `grupo_liberado`: quien llama
-- lo descarta.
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
      IF v_card IS NOT NULL AND public.tarjeta_jugada(v_card) THEN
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

NOTIFY pgrst, 'reload schema';
