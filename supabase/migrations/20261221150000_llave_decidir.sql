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
--   7. `adjudicacion_automatica_en_contra(decision, decidido_por, ganador, jugador)`: LA regla de «perdió el cruce por
--      la adjudicación automática de su retiro» (walkover o retiro sin `decidido_por`, ganado por otro). La usan 7 y 8.
--      `deshacer_adjudicacion_por_retiro(cruce, jugador)`: deshacer «Se retiró» deshace esa adjudicación AUTOMÁTICA,
--      solo si el jugador volvió a competir. Lo del comité no se toca.
--   8. `deshacer_retiro` (20261221130000) acepta, con la tarjeta vigente en un grupo, a quien no tiene fila de grupo
--      pero sigue vivo en la llave (cruce sin ganador: el bye que espera rival) o perdió por la adjudicación automática
--      de su retiro. El resto, idéntico.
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
-- fijo, el índice sale de su perfil), hándicap (handicap, handicap_de_inscripcion), tee y golpes. La X del hoyo
-- (`fuera_del_hoyo`) no entra: es de Skins y el motor del match no la lee (`cargarRondaLibreEnVivo` la trae solo en un
-- Skins). Una tarjeta reabierta y corregida cambia de huella. Los datos de la cancha no entran: corregir no los toca.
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
           COALESCE((SELECT jsonb_agg(jsonb_build_array(j.id, j.user_id, j.handicap, j.handicap_de_inscripcion, j.tees, j.scores)
                                       ORDER BY j.id)::text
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
--
-- ¿`p_jugador` perdió este cruce por la adjudicación AUTOMÁTICA de su retiro? Walkover o retiro que dio
-- `adjudicar_por_retiro` (sin `decidido_por`) y lo ganó otro. FUENTE ÚNICA en SQL: la usan
-- `deshacer_adjudicacion_por_retiro` y `deshacer_retiro` (§8). Su espejo en TS es `adjudicacionAutomaticaEnContra`
-- (src/golf/torneo/llave.ts): la misma regla; si cambia una, cambia la otra. Solo la llaman funciones SECURITY DEFINER
-- (corren como su dueño): ningún rol del cliente la ejecuta.
CREATE OR REPLACE FUNCTION public.adjudicacion_automatica_en_contra(
  p_decision text, p_decidido_por uuid, p_ganador uuid, p_jugador uuid)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT COALESCE(p_decision IN ('walkover', 'retiro') AND p_decidido_por IS NULL
                  AND p_ganador IS NOT NULL AND p_ganador <> p_jugador, false);
$$;
REVOKE ALL ON FUNCTION public.adjudicacion_automatica_en_contra(text, uuid, uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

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
  IF NOT public.adjudicacion_automatica_en_contra(v_m.decision, v_m.decidido_por, v_m.ganador_player_id, p_jugador) THEN
    -- «comite»: un walkover/retiro en su contra que adjudicó el comité (no se toca). «sin-adjudicacion»: cualquier otro.
    RETURN jsonb_build_object('cambio', false, 'grupo_descartado', NULL,
                              'motivo', CASE WHEN v_m.decidido_por IS NOT NULL AND v_m.decision IN ('walkover', 'retiro')
                                                 AND v_m.ganador_player_id IS DISTINCT FROM p_jugador
                                            THEN 'comite' ELSE 'sin-adjudicacion' END);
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

-- ── 8. Deshacer «Se retiró» en la llave ────────────────────────────────────────────────────────────────────────
-- `deshacer_retiro` (20261221130000), idéntica salvo un bloque: con la tarjeta vigente en un grupo, quien no tiene
-- fila de grupo vuelve igual si un cruce suyo de la llave sigue sin ganador (el bye que espera rival) o lo perdió por
-- la adjudicación automática de su retiro. Sin esto, el bye que se retiró no podía volver (409 sin_tarjeta) y el
-- walkover automático que viene después quedaba sin salida. El rollback deja la de 20261221130000.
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
      -- Al menos una fila válida por jugador (puede estar en dos grupos: la llave). En la llave, también vale un cruce
      -- suyo sin ganador (el bye que espera rival nunca tuvo grupo: su tarjeta nace cuando el rival exista) o uno que
      -- perdió por la adjudicación automática de su retiro (`adjudicacion_automatica_en_contra`: la ruta la deshace
      -- después). Sin candado de la llave: tomarlo aquí invertiría su orden (llave → grupos).
      IF (SELECT count(DISTINCT x.player_id) FROM (
            SELECT gp.player_id
              FROM public.tournament_group_players gp
              JOIN public.tournament_groups g ON g.id = gp.group_id AND g.tournament_id = p_tournament_id
              JOIN public.ronda_libre_jugadores j ON j.id = gp.jugador_ronda_id AND j.ronda_id = g.ronda_libre_id
             WHERE gp.player_id = ANY (p_player_ids)
            UNION ALL
            SELECT m.player_id
              FROM unnest(p_player_ids) AS m(player_id)
             WHERE EXISTS (SELECT 1 FROM public.tournament_bracket_matches b
                            WHERE b.tournament_id = p_tournament_id
                              AND m.player_id IN (b.player_a_id, b.player_b_id)
                              AND (b.ganador_player_id IS NULL
                                   OR public.adjudicacion_automatica_en_contra(
                                        b.decision, b.decidido_por, b.ganador_player_id, m.player_id)))
          ) x) <> v_n THEN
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
