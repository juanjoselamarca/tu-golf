-- Rollback de 20261201100000_tarjeta_de_torneo_un_anotador. Solo si la migración rompe algo.
-- ORDEN: si 20261203100000_quitar_concesion_del_hoyo está aplicada, primero su rollback
-- (rollback/20261203_quitar_concesion_del_hoyo_rollback.sql): esta borra la versión de 6 argumentos que aquella redefine.
-- ANTES: el código que manda p_turno, llama a cambiar_anotador_de_grupo o lee ronda_libre_golpes_tardios /
-- anotador_turno / anotadores_previos tiene que estar fuera de prod (con p_turno, el cliente fallaría PGRST202).
-- Se pierden los golpes tardíos sin resolver y el historial de anotadores desactivados. Las tarjetas quedan con el
-- anotador vigente (admin_user_id), que vuelve a regirse por puede_anotar_ronda como antes.
-- finalizar_ronda_libre vuelve como la dejó 20261129100000 (misma firma, GRANT intactos).
-- Las tres RPC vuelven tal como las dejaron 20261125200000 (marcar_drive_equipo) y 20261123200000 / 20261125100000
-- (upserts): copiadas de supabase/schema.sql previo a esta migración. Todo o nada.

BEGIN;

DROP FUNCTION IF EXISTS public.cambiar_anotador_de_grupo(uuid, uuid, uuid);

-- ── RPC con su firma anterior ────────────────────────────────────────────────────────────────────────────────────
DROP FUNCTION IF EXISTS public.upsert_ronda_libre_scores(uuid, text, jsonb, bigint, uuid, integer);
DROP FUNCTION IF EXISTS public.upsert_ronda_equipos_scores(uuid, text, jsonb, bigint, uuid, integer);
DROP FUNCTION IF EXISTS public.marcar_drive_equipo(uuid, text, integer, smallint, integer);

CREATE OR REPLACE FUNCTION public.upsert_ronda_libre_scores(p_jugador_id uuid, p_codigo text, p_delta jsonb, p_seq bigint DEFAULT NULL::bigint, p_dispositivo uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ronda_id uuid;
  v_estado text;
  v_es_demo boolean;
  v_formato text;
  v_user_id uuid;
  v_scores jsonb;
  v_uid uuid := auth.uid();
  v_is_service boolean := COALESCE(auth.role(), '') = 'service_role';
  v_new_scores jsonb;
  v_x text[] := ARRAY[]::text[];
  v_golpes jsonb := p_delta;
BEGIN
  -- "X" (Fuera del hoyo, solo skins) se separa de los golpes. Las claves de la X pasan por el mismo validador que
  -- las de golpes (canónicas, 1..27). Un delta que no es objeto lo rechaza validate_score_delta como siempre.
  IF p_delta IS NOT NULL AND jsonb_typeof(p_delta) = 'object' THEN
    SELECT COALESCE(array_agg(e.key), ARRAY[]::text[]) INTO v_x
    FROM jsonb_each(p_delta) e
    WHERE e.value = '"X"'::jsonb;
    v_golpes := p_delta - v_x;
    PERFORM public.validate_score_delta((SELECT jsonb_object_agg(k, 1) FROM unnest(v_x) k));
  END IF;
  PERFORM public.validate_score_delta(v_golpes);

  -- Primero la ronda (FOR SHARE), después el jugador (FOR UPDATE), en dos sentencias: el mismo orden que el cierre
  -- y los borrados de ronda (descartar_ronda_libre, DELETE con CASCADE), para que no se crucen en un deadlock.
  -- El cierre (finalizar_ronda_libre, FOR UPDATE; o un UPDATE directo) espera a que esta escritura confirme, y una
  -- que llega después ve el estado ya cerrado. Varias escrituras a la vez no se bloquean (SHARE con SHARE).
  SELECT rl.id, rl.estado, rl.es_demo, rl.formato_juego
    INTO v_ronda_id, v_estado, v_es_demo, v_formato
  FROM public.rondas_libres rl
  WHERE rl.codigo = p_codigo
  FOR SHARE;

  IF v_ronda_id IS NOT NULL THEN
    SELECT rlj.user_id, rlj.scores
      INTO v_user_id, v_scores
    FROM public.ronda_libre_jugadores rlj
    WHERE rlj.id = p_jugador_id AND rlj.ronda_id = v_ronda_id
    FOR UPDATE;
    IF NOT FOUND THEN
      v_ronda_id := NULL;
    END IF;
  END IF;

  IF v_ronda_id IS NULL THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_es_demo THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
  END IF;
  IF v_estado IS DISTINCT FROM 'en_curso' THEN  -- con estado NULL, <> no cortaría
    RAISE EXCEPTION 'RONDA_FINALIZED' USING ERRCODE = 'P0002';
  END IF;

  -- La X existe solo en skins: en cualquier otro formato el delta se rechaza entero, como antes.
  IF cardinality(v_x) > 0 AND v_formato IS DISTINCT FROM 'skins' THEN
    RAISE EXCEPTION 'INVALID_DELTA: "X" solo vale en una ronda de skins' USING ERRCODE = 'P0004';
  END IF;

  IF NOT (
    v_is_service
    OR (v_uid IS NOT NULL AND (v_user_id IS NOT DISTINCT FROM v_uid OR public.puede_anotar_ronda(v_ronda_id)))
    -- Tarjeta de un invitado sin cuenta: cualquiera con el código la anota, salvo en la Timba y el Skins (hay plata
    -- en juego y los ids de los jugadores salen en /juego/publico): ahí solo quien anota la ronda (rama de arriba).
    -- Decisión de Juanjo 18-nov (Timba, 20261121120000); Skins desde 20261125100000.
    OR (v_user_id IS NULL AND v_formato IS DISTINCT FROM 'personalizado' AND v_formato IS DISTINCT FROM 'skins')
  ) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003';
  END IF;

  IF p_seq IS NOT NULL AND p_dispositivo IS NOT NULL THEN
    INSERT INTO public.ronda_libre_scores_orden AS o (jugador_id, dispositivo, seq)
    VALUES (p_jugador_id, p_dispositivo, p_seq)
    ON CONFLICT (jugador_id, dispositivo) DO UPDATE SET seq = EXCLUDED.seq WHERE o.seq < EXCLUDED.seq;
    -- Ese dispositivo ya guardó una tarjeta más nueva: ésta no la pisa.
    IF NOT FOUND THEN
      RETURN COALESCE(v_scores, '{}'::jsonb);
    END IF;
  END IF;

  -- Golpes y X en la misma sentencia: la X borra los golpes de su hoyo y los golpes borran la X del suyo.
  UPDATE public.ronda_libre_jugadores
  SET scores = (COALESCE(scores, '{}'::jsonb) - v_x) || COALESCE(v_golpes, '{}'::jsonb),
      fuera_del_hoyo = (fuera_del_hoyo - ARRAY(SELECT jsonb_object_keys(COALESCE(v_golpes, '{}'::jsonb))))
        || COALESCE((SELECT jsonb_object_agg(k, true) FROM unnest(v_x) k), '{}'::jsonb)
  WHERE id = p_jugador_id
  RETURNING scores INTO v_new_scores;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003';
  END IF;

  RETURN v_new_scores;
END;
$function$;

REVOKE ALL ON FUNCTION public.upsert_ronda_libre_scores(uuid, text, jsonb, bigint, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_ronda_libre_scores(uuid, text, jsonb, bigint, uuid) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.upsert_ronda_equipos_scores(p_equipo_id uuid, p_codigo text, p_delta jsonb, p_seq bigint DEFAULT NULL::bigint, p_dispositivo uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ronda_id uuid;
  v_estado text;
  v_es_demo boolean;
  v_scores jsonb;
  v_anotador uuid;
  v_origen text;
  v_admin_mode boolean;
  v_is_service boolean := COALESCE(auth.role(), '') = 'service_role';
  v_new_scores jsonb;
BEGIN
  PERFORM public.validate_score_delta(p_delta);

  IF p_delta IS NULL OR p_delta = '{}'::jsonb THEN
    RETURN NULL;
  END IF;

  SELECT rl.id, rl.estado, rl.es_demo, rl.admin_mode, re.scores, re.anotador_user_id, re.handicap_origen
    INTO v_ronda_id, v_estado, v_es_demo, v_admin_mode, v_scores, v_anotador, v_origen
  FROM public.rondas_libres rl
  INNER JOIN public.ronda_equipos re ON re.ronda_id = rl.id
  WHERE re.id = p_equipo_id AND rl.codigo = p_codigo
  FOR UPDATE OF re;

  IF v_ronda_id IS NULL THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_es_demo THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
  END IF;
  IF v_estado <> 'en_curso' THEN
    RAISE EXCEPTION 'RONDA_FINALIZED' USING ERRCODE = 'P0002';
  END IF;

  -- El anotador de un equipo (un celular por equipo) escribe SOLO ese equipo: v_anotador es el de esta fila, leído
  -- bajo su lock. puede_anotar_ronda (creador, marcador, jugadores) escribe los equipos SIN anotador (ver abajo).
  -- IS NOT DISTINCT FROM y no `=`: con el equipo sin anotador, `NULL = uid` es NULL y NOT (false OR NULL) también,
  -- y el IF no cortaría. La rama del anotador vale solo en un equipo de club de una ronda de un celular por equipo
  -- (admin_mode no TRUE). Rondas de torneo y demo no llegan acá con anotador: reclamar_equipo_de_ronda las rechaza
  -- y ronda_equipos_anotador_guard impide asignarlo desde el cliente (la demo, además, corta arriba).
  IF NOT (
    v_is_service
    OR (auth.uid() IS NOT NULL AND (
      public.puede_anotar_ronda(v_ronda_id)
      OR (v_origen = 'club' AND v_admin_mode IS NOT TRUE AND v_anotador IS NOT DISTINCT FROM auth.uid())
    ))
  ) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003';
  END IF;

  -- Un equipo con anotador lo escribe SOLO su anotador: tampoco el creador ni los jugadores (puede_anotar_ronda).
  -- Sin esto, el celular del creador y el del equipo podían pisarse el mismo hoyo (gana el último en llegar).
  -- Para anotarlo él, el creador lo libera primero (liberar_equipo_de_ronda). v_anotador se leyó bajo el FOR UPDATE.
  -- Mismo predicado que la rama del anotador de arriba (equipo de club, ronda sin admin_mode): fuera de él un
  -- anotador no da derechos, así que tampoco los quita (el creador sigue anotando, como en toda ronda de un celular).
  IF NOT v_is_service AND v_origen = 'club' AND v_admin_mode IS NOT TRUE
     AND v_anotador IS NOT NULL AND v_anotador IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'equipo_de_otro_anotador';
  END IF;

  IF p_seq IS NOT NULL AND p_dispositivo IS NOT NULL THEN
    INSERT INTO public.ronda_equipos_scores_orden AS o (equipo_id, dispositivo, seq)
    VALUES (p_equipo_id, p_dispositivo, p_seq)
    ON CONFLICT (equipo_id, dispositivo) DO UPDATE SET seq = EXCLUDED.seq WHERE o.seq < EXCLUDED.seq;
    -- Ese dispositivo ya guardó una tarjeta más nueva: ésta no la pisa.
    IF NOT FOUND THEN
      RETURN COALESCE(v_scores, '{}'::jsonb);
    END IF;
  END IF;

  UPDATE public.ronda_equipos
  SET scores = COALESCE(scores, '{}'::jsonb) || p_delta
  WHERE id = p_equipo_id
  RETURNING scores INTO v_new_scores;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003';
  END IF;

  RETURN v_new_scores;
END;
$function$;

REVOKE ALL ON FUNCTION public.upsert_ronda_equipos_scores(uuid, text, jsonb, bigint, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_ronda_equipos_scores(uuid, text, jsonb, bigint, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.marcar_drive_equipo(p_equipo_id uuid, p_codigo text, p_hoyo integer, p_jugador smallint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ronda_id uuid;
  v_estado text;
  v_es_demo boolean;
  v_holes integer;
  v_drive_jugadores text[];
  v_anotador uuid;
  v_origen text;
  v_admin_mode boolean;
  v_is_service boolean := COALESCE(auth.role(), '') = 'service_role';
  v_new_drives jsonb;
BEGIN
  -- Lock, existencia y estados: los de upsert_ronda_equipos_scores.
  SELECT rl.id, rl.estado, rl.es_demo, rl.admin_mode, rl.holes, re.drive_jugadores, re.anotador_user_id, re.handicap_origen
    INTO v_ronda_id, v_estado, v_es_demo, v_admin_mode, v_holes, v_drive_jugadores, v_anotador, v_origen
  FROM public.rondas_libres rl
  INNER JOIN public.ronda_equipos re ON re.ronda_id = rl.id
  WHERE re.id = p_equipo_id AND rl.codigo = p_codigo
  FOR UPDATE OF re;

  IF v_ronda_id IS NULL THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_es_demo THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
  END IF;
  IF v_estado <> 'en_curso' THEN
    RAISE EXCEPTION 'RONDA_FINALIZED' USING ERRCODE = 'P0002';
  END IF;

  -- Autorización: el mismo predicado de upsert_ronda_equipos_scores (20261123200000), copiado tal cual.
  IF NOT (
    v_is_service
    OR (auth.uid() IS NOT NULL AND (
      public.puede_anotar_ronda(v_ronda_id)
      OR (v_origen = 'club' AND v_admin_mode IS NOT TRUE AND v_anotador IS NOT DISTINCT FROM auth.uid())
    ))
  ) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003';
  END IF;

  IF NOT v_is_service AND v_origen = 'club' AND v_admin_mode IS NOT TRUE
     AND v_anotador IS NOT NULL AND v_anotador IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'equipo_de_otro_anotador';
  END IF;

  -- El valor (después del permiso: a quien no puede escribir no se le cuenta cómo es el equipo).
  IF v_drive_jugadores IS NULL THEN
    RAISE EXCEPTION 'INVALID_DELTA: el equipo no anota drives' USING ERRCODE = 'P0004';
  END IF;
  IF p_hoyo IS NULL OR p_hoyo < 1 OR p_hoyo > GREATEST(v_holes, 18) THEN
    RAISE EXCEPTION 'INVALID_DELTA: hoyo % fuera de la ronda', p_hoyo USING ERRCODE = 'P0004';
  END IF;
  IF p_jugador IS NOT NULL AND (p_jugador < 0 OR p_jugador >= cardinality(v_drive_jugadores)) THEN
    RAISE EXCEPTION 'INVALID_DELTA: jugador % fuera del equipo', p_jugador USING ERRCODE = 'P0004';
  END IF;

  UPDATE public.ronda_equipos
  SET drives = CASE
    WHEN p_jugador IS NULL THEN drives - p_hoyo::text
    ELSE drives || jsonb_build_object(p_hoyo::text, p_jugador)
  END
  WHERE id = p_equipo_id
  RETURNING drives INTO v_new_drives;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003';
  END IF;

  RETURN v_new_drives;
END;
$function$;

REVOKE ALL ON FUNCTION public.marcar_drive_equipo(uuid, text, integer, smallint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marcar_drive_equipo(uuid, text, integer, smallint) TO authenticated, service_role;

-- ── finalizar_ronda_libre como la dejó 20261129100000 (antes de que llamara a la compuerta) ──────────────────────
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
    -- Sin autoría sobre la ronda: solo se acepta cerrar una ronda completa (regla de ronda_libre_tarjeta_completa,
    -- espejo de `tarjetaCompleta` en src/lib/ronda/helpers.ts).
    SELECT bool_and(public.ronda_libre_tarjeta_completa(j.scores, v_holes)) INTO v_completa
    FROM public.ronda_libre_jugadores j
    WHERE j.ronda_id = v_id;

    IF NOT COALESCE(v_completa, false) THEN
      RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003';
    END IF;
  END IF;

  -- Un equipo de club de una ronda neto sin su hándicap: el resultado neto no existe todavía.
  IF public.ronda_libre_falta_handicap_de_club(v_id) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'falta_handicap_equipo';
  END IF;

  UPDATE public.rondas_libres
  SET estado = 'finalizada'
  WHERE id = v_id AND estado = 'en_curso';

  RETURN FOUND;
END;
$function$;

-- ── Lo nuevo ─────────────────────────────────────────────────────────────────────────────────────────────────────
DROP FUNCTION IF EXISTS public.escritura_de_tarjeta_de_torneo(uuid, integer);
DROP TABLE IF EXISTS public.ronda_libre_golpes_tardios;
DROP TRIGGER IF EXISTS rondas_libres_anotador_solo_por_rpc ON public.rondas_libres;
DROP FUNCTION IF EXISTS public.rondas_libres_anotador_solo_por_rpc();
ALTER TABLE public.rondas_libres
  DROP COLUMN IF EXISTS anotador_turno,
  DROP COLUMN IF EXISTS anotadores_previos;

COMMIT;

NOTIFY pgrst, 'reload schema';
