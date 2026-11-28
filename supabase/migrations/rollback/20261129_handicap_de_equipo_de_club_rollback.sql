-- Rollback de 20261129100000_handicap_de_equipo_de_club. Solo si la migración rompe algo.
-- ANTES: el código que llama a escribir_handicap_de_equipo_de_club o espera {estado:'falta_handicap'} tiene que estar
-- fuera de prod, y el validador tiene que volver a exigir el hándicap en neto: sin la RPC, un equipo de club neto
-- creado sin número no tiene cómo recibirlo y la ronda se cerraría jugando ese equipo con 0 golpes.
-- Los hándicaps ya escritos por la RPC quedan (son el número del club, igual que si se hubiera puesto al crear).
-- Todo o nada. Orden: primero se restauran terminar/finalizar (usan los predicados), después se borra lo nuevo.

BEGIN;

-- ── terminar_equipo_de_ronda tal como la dejó 20261127150000 ────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.terminar_equipo_de_ronda(p_codigo text, p_equipo_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_ronda_id uuid;
  v_estado text;
  v_es_demo boolean;
  v_admin_mode boolean;
  v_creador uuid;
  v_holes integer;
  v_equipo_id uuid;
  v_origen text;
  v_anotador uuid;
  v_scores jsonb;
  v_pendientes integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'sin sesión';
  END IF;

  -- La ronda FOR UPDATE (no FOR SHARE): dos «terminar» a la vez se ordenan aquí y el segundo ve la marca del primero.
  SELECT rl.id, rl.estado, rl.es_demo, rl.admin_mode, rl.creador_id, COALESCE(rl.holes, 18)
    INTO v_ronda_id, v_estado, v_es_demo, v_admin_mode, v_creador, v_holes
  FROM public.rondas_libres rl
  WHERE rl.codigo = p_codigo
  FOR UPDATE;

  IF v_ronda_id IS NOT NULL THEN
    SELECT re.id, re.handicap_origen, re.anotador_user_id, re.scores
      INTO v_equipo_id, v_origen, v_anotador, v_scores
    FROM public.ronda_equipos re
    WHERE re.id = p_equipo_id AND re.ronda_id = v_ronda_id
    FOR UPDATE;
  END IF;

  IF v_ronda_id IS NULL OR v_equipo_id IS NULL THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_es_demo THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
  END IF;
  -- Mismos predicados de modo que reclamar_equipo_de_ronda: solo equipos de club de una ronda de un celular por equipo.
  IF v_admin_mode IS TRUE THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda de un celular';
  END IF;
  IF EXISTS (SELECT 1 FROM public.tournament_groups tg WHERE tg.ronda_libre_id = v_ronda_id) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda de torneo';
  END IF;
  IF v_origen IS DISTINCT FROM 'club' THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'equipo no es de club';
  END IF;
  -- IS NOT DISTINCT FROM: con anotador NULL, `=` daría NULL y el IF no cortaría.
  IF NOT (
    v_anotador IS NOT DISTINCT FROM v_uid
    OR (v_anotador IS NULL AND v_creador IS NOT DISTINCT FROM v_uid)
  ) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'equipo_de_otro_anotador';
  END IF;

  IF v_estado IS DISTINCT FROM 'en_curso' THEN
    RETURN jsonb_build_object('estado', 'ok', 'ronda_cerrada', true);
  END IF;

  IF NOT public.ronda_libre_tarjeta_completa(v_scores, v_holes) THEN
    RETURN jsonb_build_object('estado', 'incompleto');
  END IF;

  UPDATE public.ronda_equipos
  SET terminado_at = COALESCE(terminado_at, now())
  WHERE id = v_equipo_id;

  SELECT count(*) INTO v_pendientes
  FROM public.ronda_equipos re
  WHERE re.ronda_id = v_ronda_id AND re.terminado_at IS NULL;

  IF v_pendientes = 0 THEN
    UPDATE public.rondas_libres SET estado = 'finalizada' WHERE id = v_ronda_id AND estado = 'en_curso';
    RETURN jsonb_build_object('estado', 'ok', 'ronda_cerrada', true);
  END IF;

  RETURN jsonb_build_object('estado', 'ok', 'ronda_cerrada', false);
END;
$function$;

REVOKE ALL ON FUNCTION public.terminar_equipo_de_ronda(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.terminar_equipo_de_ronda(text, uuid) TO authenticated;

-- ── finalizar_ronda_libre tal como la dejó el baseline (20261019200001, l.1346) ─────────────────────────────────
CREATE OR REPLACE FUNCTION public.finalizar_ronda_libre(p_codigo text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_id uuid;
  v_estado text;
  v_es_demo boolean;
  v_holes int;
  v_completa boolean;
BEGIN
  SELECT id, estado, es_demo, COALESCE(holes, 18)
    INTO v_id, v_estado, v_es_demo, v_holes
  FROM public.rondas_libres
  WHERE codigo = p_codigo
  FOR UPDATE;

  IF v_id IS NULL THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_es_demo THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
  END IF;
  IF v_estado <> 'en_curso' THEN
    RETURN false;
  END IF;

  IF NOT public.puede_anotar_ronda(v_id) THEN
    -- Sin autoría sobre la ronda: solo se acepta cerrar una ronda completa.
    -- Regla espejo de `tarjetaCompleta` (src/lib/ronda/helpers.ts): claves
    -- numéricas positivas >= holes (una ronda de 9 desde el 10 usa 10..18).
    SELECT bool_and(
      (SELECT count(*) FROM jsonb_object_keys(COALESCE(j.scores, '{}'::jsonb)) k
       WHERE k ~ '^[0-9]+$' AND k::int >= 1) >= v_holes
    ) INTO v_completa
    FROM public.ronda_libre_jugadores j
    WHERE j.ronda_id = v_id;

    IF NOT COALESCE(v_completa, false) THEN
      RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003';
    END IF;
  END IF;

  UPDATE public.rondas_libres
  SET estado = 'finalizada'
  WHERE id = v_id AND estado = 'en_curso';

  RETURN FOUND;
END;
$function$;

-- ── Lo nuevo ─────────────────────────────────────────────────────────────────────────────────────────────────────
DROP TRIGGER IF EXISTS ronda_equipos_handicap_de_club_solo_por_rpc ON public.ronda_equipos;
DROP FUNCTION IF EXISTS public.ronda_equipos_handicap_de_club_solo_por_rpc();
DROP FUNCTION IF EXISTS public.escribir_handicap_de_equipo_de_club(text, uuid, integer);
DROP FUNCTION IF EXISTS public.ronda_libre_falta_handicap_de_club(uuid);
DROP FUNCTION IF EXISTS public.ronda_libre_equipo_falta_handicap(text, text, numeric);

COMMIT;
