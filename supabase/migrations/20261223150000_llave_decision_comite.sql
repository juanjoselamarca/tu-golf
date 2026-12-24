-- Llaves de match play: la decisión 'comite' (decisión D1 de Juanjo). Un match cuya tarjeta cerró SIN terminar, sin
-- AS al último hoyo y sin nadie retirado lo resuelve el comité, y el ganador lo asigna solo el organizador. Hasta
-- ahora el panel lo guardaba como 'retiro', que es falso: nadie se retiró. 'comite' dice lo que pasó.
--
--   1. El CHECK de `tournament_bracket_matches.decision` acepta 'comite' (la lista es DECISIONES_DEL_CRUCE de
--      src/golf/torneo/llave.ts: el canario canary-llave-match-play lee esta migración).
--   2. `avanzar_llave` la acepta como adjudicación del comité, igual que walkover y retiro (sin texto de resultado:
--      la adjudicación manda sobre los golpes) y la exige con quién decidió (`p_por`): nunca la da algo automático.
--      El resto del cuerpo, idéntico al de 20261220120000_llaves_match_play.sql.
--   3. `adjudicar_con_la_tarjeta` acepta 'comite' (revisión Fable v1, P1): su premisa es que la tarjeta CERRÓ sin
--      terminar, así que se guarda como el desempate: bajo candado, con la tarjeta del cruce todavía cerrada y con la
--      MISMA huella que se leyó antes de correr el motor. Si alguien la reabrió y siguió jugando entretanto, P0003 y el
--      servidor relee (y si ahora da ganador o AS, 409). Que el motor dé «sin terminar» lo decide el servidor (TS,
--      `decisionCalzaConElCruce`), igual que el AS del desempate. Sin texto de resultado. El resto del cuerpo,
--      idéntico al de 20261221150000_llave_decidir.sql.
--
-- No cambia: `adjudicar_por_retiro` (walkover o retiro) ni `adjudicacion_automatica_en_contra` (un 'comite' siempre
-- lleva `decidido_por`: nunca es automático). Deshacer un 'comite' va por `deshacer_decision_del_cruce`, como un
-- desempate. No escribe filas.
-- Prueba: scripts/ci/pruebas-sql/llave-decision-comite.sql. Rollback: supabase/migrations/rollback/20261223_llave_decision_comite_rollback.sql

-- ── 1. El CHECK de decision ─────────────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.tournament_bracket_matches DROP CONSTRAINT IF EXISTS tournament_bracket_matches_decision_check;
ALTER TABLE public.tournament_bracket_matches ADD CONSTRAINT tournament_bracket_matches_decision_check
  CHECK (decision IN ('jugado', 'bye', 'walkover', 'retiro', 'desempate', 'comite'));

-- ── 2. avanzar_llave acepta 'comite' ────────────────────────────────────────────────────────────────────────────
-- Fija el ganador de un cruce y lo pone, con su siembra, en su lado del cruce siguiente. Idempotente: el mismo ganador
-- otra vez no cambia nada (tampoco la decisión: la adjudicación del comité manda); otro ganador = P0003. Un bye no
-- se avanza por aquí: nace decidido al armar la llave. Devuelve {cruce_siguiente, completo, cambio}; cruce_siguiente
-- NULL = era la final.
CREATE OR REPLACE FUNCTION public.avanzar_llave(
  p_match_id uuid, p_ganador uuid, p_decision text, p_resultado text, p_por uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_t uuid;
  v_m public.tournament_bracket_matches%ROWTYPE;
  v_s public.tournament_bracket_matches%ROWTYPE;
  v_siembra smallint;
  v_lado_a boolean;
  v_cambio boolean := false;
BEGIN
  IF p_decision IS NULL OR p_decision NOT IN ('jugado', 'walkover', 'retiro', 'desempate', 'comite') THEN
    RAISE EXCEPTION 'avanzar_llave: decisión inválida (%)', COALESCE(p_decision, 'null') USING ERRCODE = '22023';
  END IF;
  IF p_ganador IS NULL THEN
    RAISE EXCEPTION 'avanzar_llave: falta el ganador' USING ERRCODE = '22023';
  END IF;
  -- 'comite' lo asigna solo el organizador (D1): sin quién decidió no es del comité.
  IF p_decision = 'comite' AND p_por IS NULL THEN
    RAISE EXCEPTION 'avanzar_llave: comite sin quién decidió' USING ERRCODE = '22023';
  END IF;

  -- Primero el candado del torneo (leído sin candado de fila), después los de fila: el orden del guard.
  SELECT tournament_id INTO v_t FROM public.tournament_bracket_matches WHERE id = p_match_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'avanzar_llave: el cruce no existe' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.bloquear_llave(v_t);
  SELECT * INTO v_m FROM public.tournament_bracket_matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'avanzar_llave: el cruce no existe' USING ERRCODE = 'P0002';
  END IF;
  IF p_ganador IS DISTINCT FROM v_m.player_a_id AND p_ganador IS DISTINCT FROM v_m.player_b_id THEN
    RAISE EXCEPTION 'avanzar_llave: el ganador no juega este cruce' USING ERRCODE = '22023';
  END IF;

  IF v_m.ganador_player_id IS NULL THEN
    -- Toda decisión exige a los dos jugadores (CHECK decidido_con_rival): un cruce desierto son dos adjudicaciones.
    IF v_m.player_a_id IS NULL OR v_m.player_b_id IS NULL THEN
      RAISE EXCEPTION 'avanzar_llave: % sin rival', p_decision USING ERRCODE = '22023';
    END IF;
    UPDATE public.tournament_bracket_matches
       SET ganador_player_id = p_ganador, decision = p_decision, resultado = p_resultado,
           decidido_at = now(), decidido_por = p_por
     WHERE id = p_match_id;
    v_cambio := true;
  ELSIF v_m.ganador_player_id <> p_ganador THEN
    RAISE EXCEPTION 'avanzar_llave: el cruce ya tiene otro ganador' USING ERRCODE = 'P0003';
  END IF;

  SELECT * INTO v_s FROM public.tournament_bracket_matches
   WHERE tournament_id = v_m.tournament_id AND ronda = v_m.ronda + 1 AND posicion = v_m.posicion / 2
   FOR UPDATE;
  IF NOT FOUND THEN
    IF EXISTS (SELECT 1 FROM public.tournament_bracket_matches
                WHERE tournament_id = v_m.tournament_id AND ronda > v_m.ronda) THEN
      RAISE EXCEPTION 'avanzar_llave: llave inconsistente, falta el cruce siguiente' USING ERRCODE = 'P0003';
    END IF;
    RETURN jsonb_build_object('cruce_siguiente', NULL, 'completo', false, 'cambio', v_cambio);
  END IF;

  v_siembra := CASE WHEN p_ganador = v_m.player_a_id THEN v_m.siembra_a ELSE v_m.siembra_b END;
  v_lado_a := v_m.posicion % 2 = 0;
  IF v_lado_a THEN
    IF v_s.player_a_id IS NULL THEN
      -- Defensa: un cruce decidido no recibe jugador (el CHECK ya lo impide; esto da el error claro).
      IF v_s.ganador_player_id IS NOT NULL THEN
        RAISE EXCEPTION 'avanzar_llave: el cruce siguiente ya está decidido' USING ERRCODE = 'P0003';
      END IF;
      UPDATE public.tournament_bracket_matches SET player_a_id = p_ganador, siembra_a = v_siembra WHERE id = v_s.id;
      v_s.player_a_id := p_ganador;
      v_cambio := true;
    ELSIF v_s.player_a_id <> p_ganador THEN
      RAISE EXCEPTION 'avanzar_llave: el lado del cruce siguiente ya tiene otro jugador' USING ERRCODE = 'P0003';
    END IF;
  ELSE
    IF v_s.player_b_id IS NULL THEN
      -- Defensa: un cruce decidido no recibe jugador (el CHECK ya lo impide; esto da el error claro).
      IF v_s.ganador_player_id IS NOT NULL THEN
        RAISE EXCEPTION 'avanzar_llave: el cruce siguiente ya está decidido' USING ERRCODE = 'P0003';
      END IF;
      UPDATE public.tournament_bracket_matches SET player_b_id = p_ganador, siembra_b = v_siembra WHERE id = v_s.id;
      v_s.player_b_id := p_ganador;
      v_cambio := true;
    ELSIF v_s.player_b_id <> p_ganador THEN
      RAISE EXCEPTION 'avanzar_llave: el lado del cruce siguiente ya tiene otro jugador' USING ERRCODE = 'P0003';
    END IF;
  END IF;

  RETURN jsonb_build_object('cruce_siguiente', v_s.id,
                            'completo', v_s.player_a_id IS NOT NULL AND v_s.player_b_id IS NOT NULL,
                            'cambio', v_cambio);
END;
$$;
REVOKE ALL ON FUNCTION public.avanzar_llave(uuid, uuid, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.avanzar_llave(uuid, uuid, text, text, uuid) TO service_role;


-- ── 3. adjudicar_con_la_tarjeta acepta 'comite' ─────────────────────────────────────────────────────────────────
-- El servidor leyó la huella, corrió el motor sobre la tarjeta cerrada y decidió: 'desempate' (el motor dio AS al
-- último hoyo; D1), 'comite' (el motor dio el match sin terminar y nadie está fuera; D1) o 'jugado' (el comité
-- confirma el ganador que da el motor, con su texto). Aquí, bajo candado: es la tarjeta del grupo del cruce, sigue
-- cerrada (FOR SHARE: reabrirla espera a que esto confirme) y su huella es la que se leyó antes del motor; si no,
-- P0003 sin tocar nada (DETAIL 'huella' cuando la tarjeta cambió). Después, `avanzar_llave` (idempotente).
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
  IF p_decision IS NULL OR p_decision NOT IN ('desempate', 'jugado', 'comite') THEN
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

NOTIFY pgrst, 'reload schema';
