-- Llaves de match play, migración A (plan docs/superpowers/plans/2026-12-19-llaves-match-play.md §3, 20-dic-2026).
--
-- Un match de la llave sigue siendo un grupo con su tarjeta (anotador único, golpes tardíos, SI del que recibe, 4&3 y
-- en vivo se reutilizan). Lo nuevo es el árbol: una fila por cruce en `tournament_bracket_matches`.
--
-- 1. `tournaments.bracket_mode`: NULL = como hoy (match play uno contra uno sin llave); 'one_vs_one' | 'single_elimination'.
-- 2. `tournament_bracket_matches`: el cuadro de N lugares (potencia de 2, hasta 64 = JUGADORES_MAX_DE_LA_LLAVE de
--    src/golf/torneo/llave.ts) tiene N − 1 cruces. El cruce siguiente se deriva: (ronda + 1, posicion / 2), lado a si la
--    posición es par. Los CHECK son el espejo, por fila, de `llaveDesdeFilas` (a ≠ b, siembra con su jugador, bye solo
--    en ronda 1 con un lado vacío, ganador ∈ {a, b}, ganador y decisión juntos); los topes de posición y siembra son
--    los del cuadro máximo (64). Lo que depende del tamaño REAL de la llave (posición < tamaño / 2^ronda, siembra ≤
--    tamaño, ningún cruce faltante) el esquema no lo ve: quien inserta valida con `llaveDesdeFilas` antes (PR 3).
--    `decision` lleva exactamente DECISIONES_DEL_CRUCE (lo compara src/__tests__/canary-llave-match-play.test.ts).
--    Un guard (trigger) exige además que los jugadores y el grupo sean del mismo torneo y que nadie esté en dos cruces
--    de la misma ronda.
-- 3. RLS: SELECT con el mismo criterio que `tournament_groups` (lectura pública, `using (true)`); sin policies de
--    escritura. authenticated solo SELECT; anon sin permisos de tabla (como dejó 20261029120000: lo sin sesión lee por
--    las rutas del servidor). Escribe solo service_role (las rutas de la llave, PR 3 y 4).
-- 4. `avanzar_llave` y `deshacer_avance_llave`: SECURITY DEFINER, search_path vacío, EXECUTE solo service_role.
--    Errores: 22023 = entrada inválida, P0002 = el cruce no existe, P0003 = choca con lo ya decidido o anotado.
--
-- Aditiva e idempotente. El código de hoy no la lee (flag apagado hasta el PR 7).
-- Rollback: supabase/migrations/rollback/20261220_llaves_match_play_rollback.sql

-- ── 1. Modo de la llave en el torneo ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.tournaments ADD COLUMN IF NOT EXISTS bracket_mode text;
ALTER TABLE public.tournaments DROP CONSTRAINT IF EXISTS tournaments_bracket_mode_check;
ALTER TABLE public.tournaments ADD CONSTRAINT tournaments_bracket_mode_check
  CHECK (bracket_mode IS NULL OR bracket_mode IN ('one_vs_one', 'single_elimination'));

-- ── 2. Los cruces ────────────────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.tournament_bracket_matches (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id     uuid        NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  -- 1 = primera ronda; con 64 lugares hay 6. La posición cabe en el cuadro: 64 / 2^ronda cruces por ronda.
  ronda             smallint    NOT NULL CHECK (ronda BETWEEN 1 AND 6),
  posicion          smallint    NOT NULL,
  -- NULL = por definir (sale del cruce anterior) o el lado vacío de un bye. Un jugador retirado no se borra de la
  -- llave: el FK (NO ACTION) impide borrar su fila de players mientras figure en un cruce.
  player_a_id       uuid        REFERENCES public.players(id),
  player_b_id       uuid        REFERENCES public.players(id),
  siembra_a         smallint    CHECK (siembra_a BETWEEN 1 AND 64),
  siembra_b         smallint    CHECK (siembra_b BETWEEN 1 AND 64),
  -- La tarjeta del match. Nace cuando el cruce tiene sus dos jugadores (un bye no tiene).
  group_id          uuid        UNIQUE REFERENCES public.tournament_groups(id) ON DELETE SET NULL,
  ganador_player_id uuid        REFERENCES public.players(id),
  decision          text        CHECK (decision IN ('jugado', 'bye', 'walkover', 'retiro', 'desempate')),
  resultado         text,
  decidido_at       timestamptz,
  decidido_por      uuid        REFERENCES public.profiles(id) ON DELETE SET NULL,
  -- Informativo: nunca da walkover solo.
  plazo             date,
  created_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tournament_bracket_matches_lugar_key UNIQUE (tournament_id, ronda, posicion),
  CONSTRAINT tournament_bracket_matches_posicion_en_el_cuadro CHECK (posicion >= 0 AND posicion < (64 >> ronda)),
  CONSTRAINT tournament_bracket_matches_no_contra_si_mismo CHECK (player_a_id <> player_b_id),
  -- Jugador y siembra van juntos (más estricto que el lector, que ignora una siembra sin jugador).
  CONSTRAINT tournament_bracket_matches_siembra_a CHECK ((player_a_id IS NULL) = (siembra_a IS NULL)),
  CONSTRAINT tournament_bracket_matches_siembra_b CHECK ((player_b_id IS NULL) = (siembra_b IS NULL)),
  CONSTRAINT tournament_bracket_matches_bye CHECK (
    decision IS DISTINCT FROM 'bye' OR (ronda = 1 AND ((player_a_id IS NULL) <> (player_b_id IS NULL)))),
  -- IS NOT DISTINCT FROM: con un lado nulo, `ganador = lado` daría NULL y el CHECK pasaría.
  CONSTRAINT tournament_bracket_matches_ganador_juega CHECK (
    ganador_player_id IS NULL
    OR ganador_player_id IS NOT DISTINCT FROM player_a_id
    OR ganador_player_id IS NOT DISTINCT FROM player_b_id),
  CONSTRAINT tournament_bracket_matches_ganador_y_decision CHECK ((ganador_player_id IS NULL) = (decision IS NULL)),
  -- Toda decisión que no es bye se toma con los dos jugadores puestos (también walkover y retiro). Así un cruce
  -- decidido nunca tiene un lado por llenar. El cruce desierto (los dos se retiran) son dos adjudicaciones: el comité
  -- adjudica el cruce anterior a uno de los dos y después da walkover a su rival.
  CONSTRAINT tournament_bracket_matches_decidido_con_rival CHECK (
    decision IS NULL OR decision = 'bye' OR (player_a_id IS NOT NULL AND player_b_id IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_tournament_bracket_matches_tournament ON public.tournament_bracket_matches (tournament_id);

-- El candado de una llave (la clave vive solo aquí). El orden «torneo, después filas» lo garantizan avanzar_llave y
-- deshacer_avance_llave (lo toman ANTES de su primer FOR UPDATE) y los INSERT (el guard corre antes de que exista la
-- fila). Un UPDATE directo NO: Postgres bloquea la fila antes de que corra el trigger BEFORE, y el guard pide el
-- candado del torneo con la fila ya tomada. Por eso todo UPDATE de la tabla va por una RPC que llame a bloquear_llave
-- antes de tocar filas (plan, notas para PR 2–4); el guard queda como respaldo de los INSERT.
CREATE OR REPLACE FUNCTION public.bloquear_llave(p_tournament_id uuid)
RETURNS void
LANGUAGE sql
SET search_path = ''
AS $$
  SELECT pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('tournament_bracket_matches:' || p_tournament_id::text, 0));
$$;
REVOKE ALL ON FUNCTION public.bloquear_llave(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bloquear_llave(uuid) TO service_role;

-- Lo que un CHECK no ve: jugadores y grupo del mismo torneo; nadie en dos cruces de la misma ronda. El candado por
-- torneo serializa dos escrituras concurrentes del mismo cuadro.
CREATE OR REPLACE FUNCTION public.tournament_bracket_matches_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  PERFORM public.bloquear_llave(NEW.tournament_id);
  IF EXISTS (SELECT 1 FROM public.players p
              WHERE p.id IN (NEW.player_a_id, NEW.player_b_id) AND p.tournament_id IS DISTINCT FROM NEW.tournament_id) THEN
    RAISE EXCEPTION 'llave: un jugador del cruce no es del torneo' USING ERRCODE = '23514';
  END IF;
  IF NEW.group_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.tournament_groups g WHERE g.id = NEW.group_id AND g.tournament_id = NEW.tournament_id) THEN
    RAISE EXCEPTION 'llave: el grupo del cruce no es del torneo' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT 1 FROM public.tournament_bracket_matches m
              WHERE m.tournament_id = NEW.tournament_id AND m.ronda = NEW.ronda AND m.id <> NEW.id
                AND (m.player_a_id IN (NEW.player_a_id, NEW.player_b_id) OR m.player_b_id IN (NEW.player_a_id, NEW.player_b_id))) THEN
    RAISE EXCEPTION 'llave: un jugador está en dos cruces de la ronda %', NEW.ronda USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.tournament_bracket_matches_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tournament_bracket_matches_guard ON public.tournament_bracket_matches;
CREATE TRIGGER tournament_bracket_matches_guard
  BEFORE INSERT OR UPDATE ON public.tournament_bracket_matches
  FOR EACH ROW EXECUTE FUNCTION public.tournament_bracket_matches_guard();

-- ── 3. RLS y permisos ───────────────────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.tournament_bracket_matches ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public read tournament_bracket_matches" ON public.tournament_bracket_matches;
CREATE POLICY "Public read tournament_bracket_matches" ON public.tournament_bracket_matches
  AS PERMISSIVE FOR SELECT TO public USING (true);

REVOKE ALL ON TABLE public.tournament_bracket_matches FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.tournament_bracket_matches TO authenticated;
GRANT ALL ON TABLE public.tournament_bracket_matches TO service_role;

-- ── 4. Avanzar y deshacer ───────────────────────────────────────────────────────────────────────────────────────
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
  IF p_decision IS NULL OR p_decision NOT IN ('jugado', 'walkover', 'retiro', 'desempate') THEN
    RAISE EXCEPTION 'avanzar_llave: decisión inválida (%)', COALESCE(p_decision, 'null') USING ERRCODE = '22023';
  END IF;
  IF p_ganador IS NULL THEN
    RAISE EXCEPTION 'avanzar_llave: falta el ganador' USING ERRCODE = '22023';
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

NOTIFY pgrst, 'reload schema';
