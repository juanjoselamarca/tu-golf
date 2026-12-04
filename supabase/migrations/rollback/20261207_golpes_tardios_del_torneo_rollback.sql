-- Rollback de 20261207100000_golpes_tardios_del_torneo.sql: saca las dos RPC, la guarda de enlace y el sello, y devuelve
-- upsert_ronda_libre_scores al cuerpo de 20261203100000 y finalizar_ronda_libre a la firma y el cuerpo de
-- 20261201100000. La tabla ronda_libre_golpes_tardios (20261201100000) y sus filas quedan como estaban: lo que llegó
-- tarde sigue guardado, solo que sin quién lo lea.
-- Antes de sacar la columna y el parámetro, el código que los usa debe volver atrás o tolerar su falta (el scorer ya
-- tolera la columna: relee sin ella, ronda-libre-scorer.ts y anotador-de-tarjeta.ts; finalizarRondaLibre reintenta
-- sin p_sello_tardios ante PGRST202).

DROP FUNCTION IF EXISTS public.resolver_golpes_tardios(uuid, uuid, jsonb, boolean);
DROP FUNCTION IF EXISTS public.resolver_golpes_tardios(uuid, uuid, uuid[], boolean);
DROP FUNCTION IF EXISTS public.golpes_tardios_del_torneo(uuid);
DROP TRIGGER IF EXISTS tournament_groups_ronda_solo_por_servidor ON public.tournament_groups;
DROP FUNCTION IF EXISTS public.tournament_groups_ronda_solo_por_servidor();

-- upsert_ronda_libre_scores: cuerpo de 20261203100000 (sin borrar el −1 tardío con "sin_conceder").
CREATE OR REPLACE FUNCTION public.upsert_ronda_libre_scores(p_jugador_id uuid, p_codigo text, p_delta jsonb, p_seq bigint DEFAULT NULL::bigint, p_dispositivo uuid DEFAULT NULL::uuid, p_turno integer DEFAULT NULL::integer)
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
  v_quitar text[] := ARRAY[]::text[];
  v_golpes jsonb := p_delta;
  v_escritura text;
BEGIN
  -- "X" (Fuera del hoyo, solo skins) se separa de los golpes. Las claves de la X pasan por el mismo validador que
  -- las de golpes (canónicas, 1..27). Un delta que no es objeto lo rechaza validate_score_delta como siempre.
  IF p_delta IS NOT NULL AND jsonb_typeof(p_delta) = 'object' THEN
    SELECT COALESCE(array_agg(e.key), ARRAY[]::text[]) INTO v_x
    FROM jsonb_each(p_delta) e
    WHERE e.value = '"X"'::jsonb;
    v_golpes := p_delta - v_x;
    PERFORM public.validate_score_delta((SELECT jsonb_object_agg(k, 1) FROM unnest(v_x) k));
    -- "sin_conceder" (deshacer «Gana el hoyo», QUITAR_CONCESION en src/golf/formats/match-play.ts): borra el CONCEDE
    -- (-1) de ese hoyo y nada más. Nunca se guarda; sus claves pasan por el mismo validador (20261203100000).
    SELECT COALESCE(array_agg(e.key), ARRAY[]::text[]) INTO v_quitar
    FROM jsonb_each(p_delta) e
    WHERE e.value = '"sin_conceder"'::jsonb;
    v_golpes := v_golpes - v_quitar;
    PERFORM public.validate_score_delta((SELECT jsonb_object_agg(k, 1) FROM unnest(v_quitar) k));
  END IF;
  PERFORM public.validate_score_delta(v_golpes);

  -- Primero la ronda (FOR SHARE), después el jugador (FOR UPDATE), en dos sentencias: el mismo orden que el cierre
  -- y los borrados de ronda (descartar_ronda_libre, DELETE con CASCADE), para que no se crucen en un deadlock.
  -- El cierre (finalizar_ronda_libre, FOR UPDATE; o un UPDATE directo) espera a que esta escritura confirme, y una
  -- que llega después ve el estado ya cerrado. Varias escrituras a la vez no se bloquean (SHARE con SHARE).
  -- cambiar_anotador_de_grupo toma la ronda FOR NO KEY UPDATE: espera a esta escritura, y la siguiente ve el cambio.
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
  -- (Un torneo no puede ser skins: la X nunca llega a una tarjeta de torneo.)
  IF cardinality(v_x) > 0 AND v_formato IS DISTINCT FROM 'skins' THEN
    RAISE EXCEPTION 'INVALID_DELTA: "X" solo vale en una ronda de skins' USING ERRCODE = 'P0004';
  END IF;

  -- Tarjeta de torneo con anotador: la escribe solo su anotador vigente (20261201100000).
  v_escritura := CASE WHEN v_is_service THEN 'libre'
                      ELSE public.escritura_de_tarjeta_de_torneo(v_ronda_id, p_turno) END;

  IF v_escritura = 'ajeno' THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'tarjeta_de_otro_anotador';
  END IF;

  IF v_escritura = 'tarde' THEN
    -- Un anotador desactivado (o el mismo con un turno viejo): no toca la tarjeta. Guarda solo los hoyos que
    -- difieren de lo anotado, reemplazando lo que él ya había dejado en esos hoyos (bajo el FOR UPDATE del jugador).
    DELETE FROM public.ronda_libre_golpes_tardios t
    WHERE t.jugador_id = p_jugador_id
      AND t.de_user_id = v_uid
      AND t.hoyo IN (SELECT k::smallint FROM jsonb_object_keys(COALESCE(v_golpes, '{}'::jsonb)) k);
    INSERT INTO public.ronda_libre_golpes_tardios (ronda_id, jugador_id, hoyo, golpes, de_user_id, turno)
    SELECT v_ronda_id, p_jugador_id, e.key::smallint, ((e.value #>> '{}')::numeric)::smallint, v_uid, p_turno
    FROM jsonb_each(COALESCE(v_golpes, '{}'::jsonb)) e
    WHERE (COALESCE(v_scores, '{}'::jsonb) -> e.key) IS DISTINCT FROM e.value;
    -- Sin RAISE: el teléfono viejo no reintenta. La clave no choca con las de hoyo ("1".."27").
    RETURN jsonb_build_object('anotador_desactivado', true);
  END IF;

  IF v_escritura = 'libre' AND NOT (
    v_is_service
    OR (v_uid IS NOT NULL AND (v_user_id IS NOT DISTINCT FROM v_uid OR public.puede_anotar_ronda(v_ronda_id)))
    -- Tarjeta de un invitado sin cuenta: cualquiera con el código la anota, salvo en la Timba y el Skins (hay plata
    -- en juego y los ids de los jugadores salen en /juego/publico): ahí solo quien anota la ronda (rama de arriba).
    -- Decisión de Juanjo 18-nov (Timba, 20261121120000); Skins desde 20261125100000.
    -- En una tarjeta de torneo con anotador no se llega acá: la compuerta ya decidió.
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
  -- "sin_conceder" quita la clave solo si vale CONCEDE (-1): unos golpes anotados no se borran nunca por acá.
  UPDATE public.ronda_libre_jugadores
  SET scores = ((COALESCE(scores, '{}'::jsonb) - v_x)
      - ARRAY(SELECT k FROM unnest(v_quitar) k WHERE COALESCE(scores, '{}'::jsonb) -> k = '-1'::jsonb))
      || COALESCE(v_golpes, '{}'::jsonb),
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

-- Privilegios explícitos (canario privado-por-defecto): los mismos que ya tiene la función.
REVOKE ALL ON FUNCTION public.upsert_ronda_libre_scores(uuid, text, jsonb, bigint, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_ronda_libre_scores(uuid, text, jsonb, bigint, uuid, integer)
  TO anon, authenticated, service_role;

-- finalizar_ronda_libre: firma y cuerpo de 20261201100000 (sin p_sello_tardios).
DROP FUNCTION IF EXISTS public.finalizar_ronda_libre(text, timestamp with time zone);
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
  v_escritura text;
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

  -- Tarjeta de torneo con anotador: la cierra solo su anotador vigente (20261201100000). Sin turno: el cliente no lo
  -- manda al cerrar, y un anotador desactivado ('tarde') tampoco cierra. service_role (cierre del torneo, admin) salta la compuerta,
  -- no la regla de ronda completa de más abajo.
  v_escritura := CASE WHEN COALESCE(auth.role(), '') = 'service_role' THEN 'libre'
                      ELSE public.escritura_de_tarjeta_de_torneo(v_id, NULL) END;
  -- Sin sesión no es «otro anotador»: el vigente que perdió la sesión debe ver «inicia sesión», no un rechazo firme.
  IF v_escritura = 'ajeno' AND auth.uid() IS NULL THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'sin sesión';
  END IF;
  IF v_escritura IN ('ajeno', 'tarde') THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'tarjeta_de_otro_anotador';
  END IF;

  IF v_escritura = 'libre' AND NOT public.puede_anotar_ronda(v_id) THEN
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

-- Los mismos que ya tenía (schema.sql): anon, authenticated y service_role.
REVOKE ALL ON FUNCTION public.finalizar_ronda_libre(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finalizar_ronda_libre(text) TO anon, authenticated, service_role;

ALTER TABLE public.rondas_libres DROP COLUMN IF EXISTS tardios_usados_at;

NOTIFY pgrst, 'reload schema';
