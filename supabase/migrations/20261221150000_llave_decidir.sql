-- Llaves de match play, PR 4b: el comité decide, el retiro adjudica y una tarjeta de cruce se reabre sin dejar la
-- llave contradiciendo a la tarjeta (plan docs/superpowers/plans/2026-12-19-llaves-match-play.md §3, §5, D1, D4 y las
-- notas «4b» de la revisión del 4a). Aditiva: el código de hoy no la llama (flag apagado hasta el PR 7).
--
--   1. `tarjeta_jugada(r)` se reescribe sobre `skins_ronda_empezada(r)` (golpes y X en las filas, primer golpe,
--      puntitos, retiros) más lo que Skins no mira: golpes o drives de un equipo, golpes tardíos y `juego_orden`. Una
--      forma nueva de registrar juego en Skins/timbas cuenta sola. Mismo resultado que la del 4a (misma lista).
--   2. `soltar_tarjeta_del_cruce(grupo, tarjeta, solo_incompleta)`: el núcleo que suelta (borra) la tarjeta de un grupo
--      de cruce solo si nadie jugó con ella. `deshacer_tarjeta_del_cruce` (4a) pasa a llamarlo con `solo_incompleta`;
--      la reconciliación lo llama sin esa condición cuando falla la tabla de SI de una tarjeta recién armada (antes
--      la borraba el servidor sin mirar golpes ni FK).
--   3. `deshacer_decision_del_cruce(cruce)`: `deshacer_avance_llave` y, en la misma transacción, descarta el grupo y
--      la tarjeta (sin juego) que quedaron sueltos en el cruce siguiente. Lo usan reabrir una tarjeta de cruce y el
--      comité al deshacer una adjudicación.
--   4. `huella_de_la_tarjeta(tarjeta)` y `adjudicar_con_la_tarjeta(cruce, ganador, decision, resultado, tarjeta,
--      huella, por)`: el comité decide sobre lo que el motor leyó de la tarjeta CERRADA: el desempate de un AS (D1) o
--      confirmar el ganador que el motor da y la llave no avanzó sola ('jugado'). El motor corre en el servidor (TS):
--      aquí, bajo candado, la tarjeta sigue siendo la del cruce, cerrada, y con la MISMA huella que se leyó antes de
--      correr el motor (control optimista: si alguien la reabrió y corrigió entretanto, P0003 y se reintenta).
--   4b. `cruce_siguiente_en_juego(cruce)`: solo lee. ¿El cruce siguiente ya está decidido o se jugó con su tarjeta? El
--      pre-chequeo de «Reabrir tarjeta» (no reabre lo que no va a poder deshacer); el candado lo repite al deshacer.
--   5. `adjudicar_por_retiro(cruce, retirado)`: el rival del retirado (WD o DQ) pasa. 'retiro' si se jugó con la
--      tarjeta (`tarjeta_jugada`), 'walkover' si no. Quien espera rival no se adjudica (`espera-rival`).
--   6. `completar_enlace_del_cruce(grupo, tarjeta)`: una tarjeta de cruce que se cerró con un jugador sin enlace (armado
--      cortado y después jugado) se completa, nunca se borra; solo si la fila de cada uno no es ambigua.
--   7. `deshacer_adjudicacion_por_retiro(cruce, jugador)`: deshacer «Se retiró» deshace la adjudicación AUTOMÁTICA que
--      ese retiro produjo (walkover o retiro sin `decidido_por`), solo si el jugador volvió a competir. Lo del comité
--      no se toca.
--
-- Candados en el orden de la llave: `bloquear_llave` → grupos del torneo → filas. SECURITY DEFINER (los guardas
-- `grupos_fijos_*` miran current_user), search_path vacío, EXECUTE solo service_role.
-- Errores: 22023 entrada inválida, P0002 no existe, P0003 el cruce o la tarjeta no están para esto.
-- Prueba: scripts/ci/pruebas-sql/llave-decidir.sql. Rollback: supabase/migrations/rollback/20261221_llave_decidir_rollback.sql

-- ── 1. tarjeta_jugada ──────────────────────────────────────────────────────────────────────────────────────────
-- ¿Quedó algún rastro de juego real en esta tarjeta? LA definición para todo lo que suelta, borra o rehace una
-- tarjeta de cruce. Conservadora: ante la duda, «jugada» (lo resuelve el comité). Quien llama bloquea antes la tarjeta
-- (FOR UPDATE): los golpes entran con la tarjeta FOR SHARE, así que uno en vuelo confirma antes y se ve aquí.
CREATE OR REPLACE FUNCTION public.tarjeta_jugada(p_ronda_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT public.skins_ronda_empezada(p_ronda_id)
      OR EXISTS (SELECT 1 FROM public.ronda_equipos re
                  WHERE re.ronda_id = p_ronda_id
                    AND (public.tarjeta_tiene_anotaciones(re.scores) OR COALESCE(re.drives, '{}'::jsonb) <> '{}'::jsonb))
      OR EXISTS (SELECT 1 FROM public.ronda_libre_golpes_tardios t WHERE t.ronda_id = p_ronda_id)
      OR EXISTS (SELECT 1 FROM public.ronda_libre_juego_orden o WHERE o.ronda_id = p_ronda_id);
$$;
REVOKE ALL ON FUNCTION public.tarjeta_jugada(uuid) FROM PUBLIC, anon, authenticated;

-- ── 2. Soltar la tarjeta de un grupo de cruce ──────────────────────────────────────────────────────────────────
-- Borra la tarjeta (y sus filas en cascada) y deja el grupo sin enlaces, SOLO si, bajo candado y en la misma
-- transacción del borrado: la tarjeta sigue enlazada a ese grupo (y, con `p_solo_incompleta`, el grupo sigue con un
-- jugador sin fila; si no, «resuelto»), sigue en curso («cerrada»), nadie jugó con ella (`tarjeta_jugada`,
-- «con-golpes»), el grupo es de 2 («jugadores») y nada más apunta a ella sin cascada («con-datos», sin tocar nada).
-- Devuelve {deshecho, motivo}.
CREATE OR REPLACE FUNCTION public.soltar_tarjeta_del_cruce(p_group_id uuid, p_ronda_id uuid, p_solo_incompleta boolean)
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
  IF p_solo_incompleta IS NULL THEN
    RAISE EXCEPTION 'soltar_tarjeta_del_cruce: falta solo_incompleta' USING ERRCODE = '22023';
  END IF;
  SELECT tournament_id INTO v_t FROM public.tournament_groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'soltar_tarjeta_del_cruce: el grupo no existe' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.bloquear_llave(v_t);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('grupos:' || v_t::text, 0));

  IF NOT EXISTS (SELECT 1 FROM public.tournament_bracket_matches m WHERE m.group_id = p_group_id) THEN
    RAISE EXCEPTION 'soltar_tarjeta_del_cruce: el grupo no es de un cruce' USING ERRCODE = 'P0003';
  END IF;
  SELECT ronda_libre_id INTO v_ronda FROM public.tournament_groups WHERE id = p_group_id FOR UPDATE;
  PERFORM 1 FROM public.tournament_group_players gp WHERE gp.group_id = p_group_id ORDER BY gp.player_id FOR UPDATE;
  IF v_ronda IS DISTINCT FROM p_ronda_id
     OR (p_solo_incompleta AND NOT EXISTS (
           SELECT 1 FROM public.tournament_group_players gp WHERE gp.group_id = p_group_id AND gp.jugador_ronda_id IS NULL)) THEN
    RETURN jsonb_build_object('deshecho', false, 'motivo', 'resuelto');
  END IF;

  SELECT estado INTO v_estado FROM public.rondas_libres WHERE id = p_ronda_id FOR UPDATE;
  PERFORM 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = p_ronda_id ORDER BY j.id FOR UPDATE;
  IF v_estado IS DISTINCT FROM 'en_curso' THEN
    RETURN jsonb_build_object('deshecho', false, 'motivo', 'cerrada');
  END IF;
  IF public.tarjeta_jugada(p_ronda_id) THEN
    RETURN jsonb_build_object('deshecho', false, 'motivo', 'con-golpes');
  END IF;
  SELECT count(*) INTO v_n FROM public.tournament_group_players gp WHERE gp.group_id = p_group_id;
  IF v_n <> 2 THEN
    RETURN jsonb_build_object('deshecho', false, 'motivo', 'jugadores');
  END IF;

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
REVOKE ALL ON FUNCTION public.soltar_tarjeta_del_cruce(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.soltar_tarjeta_del_cruce(uuid, uuid, boolean) TO service_role;

-- La de 4a (armado cortado: el grupo con un jugador sin fila) es el mismo núcleo con `solo_incompleta`.
CREATE OR REPLACE FUNCTION public.deshacer_tarjeta_del_cruce(p_group_id uuid, p_ronda_id uuid)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.soltar_tarjeta_del_cruce(p_group_id, p_ronda_id, true);
$$;
REVOKE ALL ON FUNCTION public.deshacer_tarjeta_del_cruce(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deshacer_tarjeta_del_cruce(uuid, uuid) TO service_role;

-- ── 3. Deshacer la decisión de un cruce ────────────────────────────────────────────────────────────────────────
-- `deshacer_avance_llave` (falla con P0003 si el cruce siguiente está decidido o se jugó con su tarjeta) y, en la
-- misma transacción, descarta el grupo que soltó en el cruce siguiente con su tarjeta (que esa función ya comprobó sin
-- juego, bajo candado). Si otra tabla apunta a esa tarjeta sin cascada, no cambia NADA: {cambio: false, motivo:
-- 'con-datos'}. Devuelve {cambio, grupo_descartado, motivo}.
CREATE OR REPLACE FUNCTION public.deshacer_decision_del_cruce(p_match_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_t     uuid;
  v_res   jsonb;
  v_grupo uuid;
  v_card  uuid;
BEGIN
  SELECT tournament_id INTO v_t FROM public.tournament_bracket_matches WHERE id = p_match_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'deshacer_decision_del_cruce: el cruce no existe' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.bloquear_llave(v_t);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('grupos:' || v_t::text, 0));

  BEGIN
    v_res := public.deshacer_avance_llave(p_match_id);
    v_grupo := NULLIF(v_res->>'grupo_liberado', '')::uuid;
    IF v_grupo IS NOT NULL THEN
      SELECT ronda_libre_id INTO v_card FROM public.tournament_groups WHERE id = v_grupo FOR UPDATE;
      -- `deshacer_avance_llave` ya lo comprobó bajo este mismo candado; se repite junto al borrado para que esta
      -- función no dependa de cómo lo haga la otra: una tarjeta con juego nunca se borra.
      IF v_card IS NOT NULL THEN
        PERFORM 1 FROM public.rondas_libres WHERE id = v_card FOR UPDATE;
        IF public.tarjeta_jugada(v_card) THEN
          RAISE EXCEPTION 'deshacer_decision_del_cruce: la tarjeta del cruce siguiente tiene juego' USING ERRCODE = 'P0003';
        END IF;
      END IF;
      UPDATE public.tournament_group_players SET jugador_ronda_id = NULL WHERE group_id = v_grupo;
      UPDATE public.tournament_groups SET ronda_libre_id = NULL WHERE id = v_grupo;
      IF v_card IS NOT NULL THEN
        DELETE FROM public.rondas_libres WHERE id = v_card;
      END IF;
      DELETE FROM public.tournament_group_players WHERE group_id = v_grupo;
      DELETE FROM public.tournament_groups WHERE id = v_grupo;
    END IF;
  EXCEPTION WHEN foreign_key_violation THEN
    RETURN jsonb_build_object('cambio', false, 'grupo_descartado', NULL, 'motivo', 'con-datos');
  END;
  RETURN jsonb_build_object('cambio', COALESCE((v_res->>'cambio')::boolean, false), 'grupo_descartado', v_grupo, 'motivo', NULL);
END;
$$;
REVOKE ALL ON FUNCTION public.deshacer_decision_del_cruce(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deshacer_decision_del_cruce(uuid) TO service_role;

-- ── 4. Decidir sobre la tarjeta cerrada: desempate (D1) y confirmar ───────────────────────────────────────────
-- La huella de lo que el motor del match (`resultadoDeLaTarjeta` → `cargarRondaLibreEnVivo` → `buildMatchResult`) lee
-- de una tarjeta, columna por columna, nunca la fila entera: lo que se anota de paso (tarjeta_aceptada, anotador_turno,
-- anotadores_previos, push_hoyos_avisados, tardios_usados_at, updated_at…) no la cambia, o un decidir chocaría sin
-- motivo. De la tarjeta: cancha y carta de SI del match (course_id, si_course_id, recorridos), tee, hoyos (holes,
-- hoyo_inicio), % de hándicap, formato, modo (gross/neto) y estado. De cada jugador: quién es (id, user_id: sin hándicap
-- fijo, el índice sale de su perfil), hándicap (handicap, handicap_de_inscripcion), tee, golpes y la X del hoyo. Una
-- tarjeta reabierta y corregida cambia de huella. Los datos de la cancha no entran: corregir no los toca.
-- Columna nueva que lea el motor → va aquí también.
CREATE OR REPLACE FUNCTION public.huella_de_la_tarjeta(p_ronda_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT pg_catalog.md5(
           COALESCE((SELECT jsonb_build_array(r.id, r.course_id, r.si_course_id, r.recorridos, r.tees, r.holes, r.hoyo_inicio,
                                              r.hcp_pct, r.formato_juego, r.modo_juego, r.estado)::text
                       FROM public.rondas_libres r WHERE r.id = p_ronda_id), '')
           || '|' ||
           COALESCE((SELECT jsonb_agg(jsonb_build_array(j.id, j.user_id, j.handicap, j.handicap_de_inscripcion, j.tees, j.scores,
                                                        j.fuera_del_hoyo) ORDER BY j.id)::text
                       FROM public.ronda_libre_jugadores j WHERE j.ronda_id = p_ronda_id), ''));
$$;
REVOKE ALL ON FUNCTION public.huella_de_la_tarjeta(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.huella_de_la_tarjeta(uuid) TO service_role;

-- El servidor leyó la huella, corrió el motor sobre la tarjeta cerrada y decidió: 'desempate' (el motor dio AS al
-- último hoyo; D1, sin texto de resultado) o 'jugado' (el comité confirma el ganador que da el motor, con su texto).
-- Aquí, bajo candado: es la tarjeta del grupo del cruce, sigue cerrada (FOR SHARE: reabrirla espera a que esto
-- confirme) y su huella es la que se leyó antes del motor; si no, P0003 sin tocar nada (DETAIL 'huella' cuando la
-- tarjeta cambió). Después, `avanzar_llave` (idempotente: el mismo ganador y la misma decisión otra vez no cambian nada).
CREATE OR REPLACE FUNCTION public.adjudicar_con_la_tarjeta(
  p_match_id uuid, p_ganador uuid, p_decision text, p_resultado text, p_ronda_id uuid, p_huella text, p_por uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_t      uuid;
  v_m      public.tournament_bracket_matches%ROWTYPE;
  v_card   uuid;
  v_estado text;
BEGIN
  IF p_ronda_id IS NULL OR p_ganador IS NULL OR p_huella IS NULL OR p_por IS NULL THEN
    RAISE EXCEPTION 'adjudicar_con_la_tarjeta: falta la tarjeta, la huella, el ganador o quién decide' USING ERRCODE = '22023';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('desempate', 'jugado') THEN
    RAISE EXCEPTION 'adjudicar_con_la_tarjeta: decisión inválida (%)', COALESCE(p_decision, 'null') USING ERRCODE = '22023';
  END IF;
  SELECT tournament_id INTO v_t FROM public.tournament_bracket_matches WHERE id = p_match_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'adjudicar_con_la_tarjeta: el cruce no existe' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.bloquear_llave(v_t);
  SELECT * INTO v_m FROM public.tournament_bracket_matches WHERE id = p_match_id FOR UPDATE;
  IF v_m.group_id IS NULL THEN
    RAISE EXCEPTION 'adjudicar_con_la_tarjeta: el cruce no tiene tarjeta' USING ERRCODE = 'P0003';
  END IF;
  SELECT g.ronda_libre_id INTO v_card FROM public.tournament_groups g WHERE g.id = v_m.group_id;
  IF v_card IS DISTINCT FROM p_ronda_id THEN
    RAISE EXCEPTION 'adjudicar_con_la_tarjeta: la tarjeta no es la del cruce' USING ERRCODE = 'P0003';
  END IF;
  SELECT estado INTO v_estado FROM public.rondas_libres WHERE id = v_card FOR SHARE;
  IF v_estado IS NULL OR v_estado = 'en_curso' THEN
    RAISE EXCEPTION 'adjudicar_con_la_tarjeta: la tarjeta del cruce no está cerrada' USING ERRCODE = 'P0003';
  END IF;
  IF public.huella_de_la_tarjeta(v_card) IS DISTINCT FROM p_huella THEN
    RAISE EXCEPTION 'adjudicar_con_la_tarjeta: la tarjeta cambió desde que se leyó' USING ERRCODE = 'P0003', DETAIL = 'huella';
  END IF;
  RETURN public.avanzar_llave(p_match_id, p_ganador, p_decision,
                              CASE WHEN p_decision = 'jugado' THEN p_resultado END, p_por);
END;
$$;
REVOKE ALL ON FUNCTION public.adjudicar_con_la_tarjeta(uuid, uuid, text, text, uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.adjudicar_con_la_tarjeta(uuid, uuid, text, text, uuid, text, uuid) TO service_role;

-- ¿El cruce siguiente ya está decidido o se jugó con su tarjeta (`tarjeta_jugada`)? Solo lee, sin candado: es el
-- pre-chequeo de «Reabrir tarjeta» para no reabrir lo que no se va a poder deshacer. `deshacer_avance_llave` lo vuelve
-- a mirar bajo candado (la carrera). Sin cruce siguiente (la final): false.
CREATE OR REPLACE FUNCTION public.cruce_siguiente_en_juego(p_match_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.tournament_bracket_matches m
      JOIN public.tournament_bracket_matches s
        ON s.tournament_id = m.tournament_id AND s.ronda = m.ronda + 1 AND s.posicion = m.posicion / 2
      LEFT JOIN public.tournament_groups g ON g.id = s.group_id
     WHERE m.id = p_match_id
       AND (s.ganador_player_id IS NOT NULL OR (g.ronda_libre_id IS NOT NULL AND public.tarjeta_jugada(g.ronda_libre_id))));
$$;
REVOKE ALL ON FUNCTION public.cruce_siguiente_en_juego(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cruce_siguiente_en_juego(uuid) TO service_role;

-- ── 5. El retiro adjudica ──────────────────────────────────────────────────────────────────────────────────────
-- `p_retirado` dejó de competir (WD o DQ: su inscripción ya no está 'approved', leída bajo candado de fila, así que un
-- «deshacer el retiro» simultáneo espera o gana). Su cruce por jugarse pasa a su rival: 'retiro' si alguien jugó con la
-- tarjeta del cruce, 'walkover' si no. Sin rival todavía: no se adjudica (D4 y §3: el WD de quien espera rival espera
-- a que el rival exista). Los dos retirados: no se adjudica («los-dos»: el comité, en dos adjudicaciones).
-- Devuelve {adjudicado, decision, motivo} (+ lo de `avanzar_llave` si adjudicó).
CREATE OR REPLACE FUNCTION public.adjudicar_por_retiro(p_match_id uuid, p_retirado uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_t        uuid;
  v_m        public.tournament_bracket_matches%ROWTYPE;
  v_rival    uuid;
  v_st_ret   text;
  v_st_rival text;
  v_card     uuid;
  v_decision text;
  v_res      jsonb;
BEGIN
  IF p_retirado IS NULL THEN
    RAISE EXCEPTION 'adjudicar_por_retiro: falta el retirado' USING ERRCODE = '22023';
  END IF;
  SELECT tournament_id INTO v_t FROM public.tournament_bracket_matches WHERE id = p_match_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'adjudicar_por_retiro: el cruce no existe' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.bloquear_llave(v_t);
  SELECT * INTO v_m FROM public.tournament_bracket_matches WHERE id = p_match_id FOR UPDATE;
  IF p_retirado IS DISTINCT FROM v_m.player_a_id AND p_retirado IS DISTINCT FROM v_m.player_b_id THEN
    RAISE EXCEPTION 'adjudicar_por_retiro: el retirado no juega este cruce' USING ERRCODE = '22023';
  END IF;
  IF v_m.ganador_player_id IS NOT NULL THEN
    RETURN jsonb_build_object('adjudicado', false, 'decision', v_m.decision, 'motivo', 'decidido');
  END IF;
  v_rival := CASE WHEN p_retirado = v_m.player_a_id THEN v_m.player_b_id ELSE v_m.player_a_id END;
  IF v_rival IS NULL THEN
    RETURN jsonb_build_object('adjudicado', false, 'decision', NULL, 'motivo', 'espera-rival');
  END IF;

  SELECT status INTO v_st_ret FROM public.players WHERE id = p_retirado FOR SHARE;
  SELECT status INTO v_st_rival FROM public.players WHERE id = v_rival FOR SHARE;
  IF v_st_ret IS NOT DISTINCT FROM 'approved' THEN
    RETURN jsonb_build_object('adjudicado', false, 'decision', NULL, 'motivo', 'compite');
  END IF;
  IF v_st_rival IS DISTINCT FROM 'approved' THEN
    RETURN jsonb_build_object('adjudicado', false, 'decision', NULL, 'motivo', 'los-dos');
  END IF;

  IF v_m.group_id IS NOT NULL THEN
    SELECT g.ronda_libre_id INTO v_card FROM public.tournament_groups g WHERE g.id = v_m.group_id;
  END IF;
  IF v_card IS NOT NULL THEN
    PERFORM 1 FROM public.rondas_libres WHERE id = v_card FOR UPDATE;
  END IF;
  v_decision := CASE WHEN v_card IS NOT NULL AND public.tarjeta_jugada(v_card) THEN 'retiro' ELSE 'walkover' END;
  v_res := public.avanzar_llave(p_match_id, v_rival, v_decision, NULL, NULL);
  RETURN v_res || jsonb_build_object('adjudicado', true, 'decision', v_decision, 'motivo', NULL);
END;
$$;
REVOKE ALL ON FUNCTION public.adjudicar_por_retiro(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.adjudicar_por_retiro(uuid, uuid) TO service_role;

-- ── 6. Completar el enlace de una tarjeta de cruce que se cerró a medio enlazar ─────────────────────────────────
-- El armado crea las dos filas de la tarjeta, enlaza el grupo y después a cada jugador con su fila. Si se cortó entre
-- esos pasos y alguien jugó con la tarjeta (no se puede soltar), al cerrarse le falta el enlace de un jugador: su fila
-- existe, solo no está apuntada. Nunca se borra: se completa, SOLO si no hay ambigüedad. Bajo candado: la tarjeta
-- sigue enlazada al grupo («resuelto»), el grupo es de 2 («jugadores»), la tarjeta tiene exactamente 2 filas y la ya
-- enlazada es de esta tarjeta («no-calza»), y cada jugador sin enlace tiene UNA fila suelta que es suya: la de su
-- usuario, o la única fila suelta sin usuario si es el único sin enlace (el armado solo crea filas para los del grupo,
-- con el usuario del inscrito). Dos sin enlace sin usuarios que los distingan, o una fila de otro usuario: «ambiguo»,
-- sin tocar nada (el comité). Ya completo: {completado: true}. Devuelve {completado, motivo}.
CREATE OR REPLACE FUNCTION public.completar_enlace_del_cruce(p_group_id uuid, p_ronda_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_t      uuid;
  v_ronda  uuid;
  v_sin    integer;
  v_n      integer;
  v_gp     record;
  v_fila   uuid;
BEGIN
  SELECT tournament_id INTO v_t FROM public.tournament_groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'completar_enlace_del_cruce: el grupo no existe' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.bloquear_llave(v_t);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('grupos:' || v_t::text, 0));

  IF NOT EXISTS (SELECT 1 FROM public.tournament_bracket_matches m WHERE m.group_id = p_group_id) THEN
    RAISE EXCEPTION 'completar_enlace_del_cruce: el grupo no es de un cruce' USING ERRCODE = 'P0003';
  END IF;
  SELECT ronda_libre_id INTO v_ronda FROM public.tournament_groups WHERE id = p_group_id FOR UPDATE;
  PERFORM 1 FROM public.tournament_group_players gp WHERE gp.group_id = p_group_id ORDER BY gp.player_id FOR UPDATE;
  IF v_ronda IS DISTINCT FROM p_ronda_id THEN
    RETURN jsonb_build_object('completado', false, 'motivo', 'resuelto');
  END IF;
  PERFORM 1 FROM public.rondas_libres WHERE id = p_ronda_id FOR UPDATE;
  PERFORM 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = p_ronda_id ORDER BY j.id FOR UPDATE;

  SELECT count(*) INTO v_n FROM public.tournament_group_players gp WHERE gp.group_id = p_group_id;
  IF v_n <> 2 THEN
    RETURN jsonb_build_object('completado', false, 'motivo', 'jugadores');
  END IF;
  SELECT count(*) INTO v_n FROM public.ronda_libre_jugadores j WHERE j.ronda_id = p_ronda_id;
  IF v_n <> 2 OR EXISTS (
       SELECT 1 FROM public.tournament_group_players gp
        WHERE gp.group_id = p_group_id AND gp.jugador_ronda_id IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j WHERE j.id = gp.jugador_ronda_id AND j.ronda_id = p_ronda_id)) THEN
    RETURN jsonb_build_object('completado', false, 'motivo', 'no-calza');
  END IF;
  SELECT count(*) INTO v_sin FROM public.tournament_group_players gp WHERE gp.group_id = p_group_id AND gp.jugador_ronda_id IS NULL;
  IF v_sin = 0 THEN
    RETURN jsonb_build_object('completado', true, 'motivo', null);
  END IF;

  -- Todo o nada: si un jugador no tiene su fila sin ambigüedad, se deshacen los enlaces que esta llamada ya puso.
  BEGIN
    FOR v_gp IN
      SELECT gp.id, p.user_id FROM public.tournament_group_players gp JOIN public.players p ON p.id = gp.player_id
       WHERE gp.group_id = p_group_id AND gp.jugador_ronda_id IS NULL ORDER BY gp.player_id
    LOOP
      SELECT count(*), min(j.id::text)::uuid INTO v_n, v_fila
        FROM public.ronda_libre_jugadores j
       WHERE j.ronda_id = p_ronda_id
         AND NOT EXISTS (SELECT 1 FROM public.tournament_group_players o WHERE o.group_id = p_group_id AND o.jugador_ronda_id = j.id)
         AND ((v_gp.user_id IS NOT NULL AND j.user_id = v_gp.user_id) OR (j.user_id IS NULL AND v_sin = 1));
      IF v_n <> 1 THEN
        RAISE EXCEPTION 'ambiguo' USING ERRCODE = 'P0004';
      END IF;
      UPDATE public.tournament_group_players SET jugador_ronda_id = v_fila WHERE id = v_gp.id;
    END LOOP;
  EXCEPTION WHEN SQLSTATE 'P0004' THEN
    RETURN jsonb_build_object('completado', false, 'motivo', 'ambiguo');
  END;
  RETURN jsonb_build_object('completado', true, 'motivo', null);
END;
$$;
REVOKE ALL ON FUNCTION public.completar_enlace_del_cruce(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.completar_enlace_del_cruce(uuid, uuid) TO service_role;

-- ── 7. Deshacer «Se retiró»: la adjudicación automática se deshace ─────────────────────────────────────────────
-- `p_jugador` volvió a competir (deshacer el WD). Si su cruce lo perdió por una adjudicación AUTOMÁTICA de ese retiro
-- (`adjudicar_por_retiro`: walkover o retiro, sin `decidido_por`) y ya está aprobado, bajo candado, se deshace
-- (`deshacer_decision_del_cruce`: P0003 si el cruce siguiente ya se jugó o está decidido). Lo que decidió el comité
-- (`decidido_por`) no se toca: «comite». Devuelve lo de `deshacer_decision_del_cruce` o {cambio: false, motivo}.
CREATE OR REPLACE FUNCTION public.deshacer_adjudicacion_por_retiro(p_match_id uuid, p_jugador uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_t      uuid;
  v_m      public.tournament_bracket_matches%ROWTYPE;
  v_status text;
BEGIN
  IF p_jugador IS NULL THEN
    RAISE EXCEPTION 'deshacer_adjudicacion_por_retiro: falta el jugador' USING ERRCODE = '22023';
  END IF;
  SELECT tournament_id INTO v_t FROM public.tournament_bracket_matches WHERE id = p_match_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'deshacer_adjudicacion_por_retiro: el cruce no existe' USING ERRCODE = 'P0002';
  END IF;
  -- Los dos candados del orden de la llave ANTES de cualquier fila: `deshacer_decision_del_cruce` los vuelve a pedir
  -- (son reentrantes) y una fila tomada antes del de grupos invertiría el orden.
  PERFORM public.bloquear_llave(v_t);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('grupos:' || v_t::text, 0));
  SELECT * INTO v_m FROM public.tournament_bracket_matches WHERE id = p_match_id FOR UPDATE;
  IF p_jugador IS DISTINCT FROM v_m.player_a_id AND p_jugador IS DISTINCT FROM v_m.player_b_id THEN
    RAISE EXCEPTION 'deshacer_adjudicacion_por_retiro: el jugador no juega este cruce' USING ERRCODE = '22023';
  END IF;
  IF v_m.ganador_player_id IS NULL OR v_m.ganador_player_id = p_jugador
     OR v_m.decision IS NULL OR v_m.decision NOT IN ('walkover', 'retiro') THEN
    RETURN jsonb_build_object('cambio', false, 'grupo_descartado', NULL, 'motivo', 'sin-adjudicacion');
  END IF;
  IF v_m.decidido_por IS NOT NULL THEN
    RETURN jsonb_build_object('cambio', false, 'grupo_descartado', NULL, 'motivo', 'comite');
  END IF;
  SELECT status INTO v_status FROM public.players WHERE id = p_jugador FOR SHARE;
  IF v_status IS DISTINCT FROM 'approved' THEN
    RETURN jsonb_build_object('cambio', false, 'grupo_descartado', NULL, 'motivo', 'retirado');
  END IF;
  RETURN public.deshacer_decision_del_cruce(p_match_id);
END;
$$;
REVOKE ALL ON FUNCTION public.deshacer_adjudicacion_por_retiro(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deshacer_adjudicacion_por_retiro(uuid, uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
