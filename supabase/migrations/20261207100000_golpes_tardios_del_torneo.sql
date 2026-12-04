-- Hoyos que llegaron tarde (LB Open, jue 10-dic-2026). Diseño aprobado v26 «Hoyos que llegaron tarde».
--
-- Problema: cuando el organizador cambia el anotador de un grupo en plena ronda (cambiar_anotador_de_grupo,
-- 20261201100000), lo que anota el teléfono desactivado cae en ronda_libre_golpes_tardios. Esa tabla es privada y
-- nadie la leía ni la resolvía: los golpes quedaban invisibles.
--
-- Qué agrega:
--
--   · Guarda tournament_groups_ronda_solo_por_servidor: anon/authenticated no enlazan un grupo a una tarjeta
--     (INSERT con ronda_libre_id, o UPDATE que lo cambia a otro no nulo). La policy «Organizer manage
--     tournament_groups» es FOR ALL sin WITH CHECK sobre ronda_libre_id y la columna no es UNIQUE: sin la guarda, un
--     intruso creaba su torneo con un grupo apuntando a la tarjeta ajena y pasaba por su organizador. El único que
--     enlaza es el inicio del torneo (service_role, startTournament.ts); también lo hacen los fixtures con service_role.
--     Respaldo en las RPC: si ALGÚN grupo de la ronda es de un torneo de otro organizador, P0003.
--
--   · golpes_tardios_del_torneo(p_tournament_id) → jsonb {filas, tarjetas}. Solo lectura.
--       filas:    una por golpe tardío: id, grupo (id, nombre), ronda_id, codigo y estado, jugador_id o equipo_id con
--                 su nombre, hoyo, golpes (lo que llegó), golpes_actuales (null = vacío), de_user_id y de_nombre,
--                 llego_at.
--       tarjetas: las filas de jugador/equipo de cada ronda con tardíos, con sus golpes actuales, para que la hoja
--                 muestre el hoyo completo («Pérez 4 · Ross 5») y no solo la fila que difiere.
--
--   · resolver_golpes_tardios(p_ronda_id, p_de_user_id, p_ids, p_usar) → jsonb {estado, filas, omitidos}. Resuelve
--     SOLO los tardíos que la hoja mostró (p_ids) de esa tarjeta y ese teléfono: lo que llegó después queda para la
--     próxima.
--       p_usar = false → descarta: borra esas filas. Vale también con la tarjeta ya cerrada (no toca la tarjeta).
--       p_usar = true  → aplica y borra. Ronda no en_curso → P0002. Equipo ya terminado → P0003 'equipo_terminado'
--                        (nada se aplica; ronda_equipos_terminado_guard es el respaldo).
--                        Un hoyo dado no se reabre: si alguna tarjeta de la ronda (= el match) tiene CONCEDE (-1) en
--                        ese hoyo, o lo que llegó trae dos −1 en el mismo hoyo, las filas de ESE hoyo no se aplican,
--                        quedan pendientes (para descartarlas) y vuelven en `omitidos`; el resto se aplica.
--     Escritura: la misma expresión que upsert_ronda_libre_scores y upsert_ronda_equipos_scores aplican a un delta de
--     golpes: `scores || delta` y, en jugadores, los golpes borran la X (fuera_del_hoyo) de su hoyo. No se llama a esas
--     RPC: su compuerta (escritura_de_tarjeta_de_torneo) responde 'ajeno' al organizador que no tomó la tarjeta, que es
--     quien resuelve. Un tardío nunca trae X ni "sin_conceder" (la rama 'tarde' guarda solo golpes numéricos). La
--     prueba SQL compara el resultado con el del upsert canónico para el mismo delta.
--     Locks: el orden de los upsert de golpes: la ronda FOR SHARE y después las filas de la tarjeta FOR UPDATE (todas
--     las de la ronda, por id: el chequeo de concesión no cruza con un golpe en vuelo).
--
--   · rondas_libres.tardios_usados_at (timestamptz, null = nunca): el sello que el resolver pone al USAR algo. El
--     anotador vigente no relee los golpes del servidor mientras tiene señal, y al Finalizar reenvía la tarjeta completa
--     de su pantalla: sin aviso pisaba lo usado. Su sondeo del anotador (leerAnotadorVigente, 20 s) lee el sello; si
--     cambió respecto de lo que pintó, repinta desde el servidor (BD manda, sus pendientes encima), y la compuerta de
--     Finalizar / «Terminar mi equipo» corta y repinta si el sello no es el pintado. authenticated lo lee por su grant de
--     tabla; anon no (no está en su grant de columnas ni lo necesita).
--     Locks: al usar, la ronda se toma FOR NO KEY UPDATE (en vez de FOR SHARE) para marcar el sello sin escalar el lock
--     a mitad de camino (un upsert con la ronda FOR SHARE esperando la fila del jugador sería un deadlock).
--
--   · upsert_ronda_libre_scores (cuerpo de 20261203100000, un solo cambio): en la rama 'tarde', "sin_conceder" borra
--     también el −1 que ESE teléfono había dejado en tardíos en ese hoyo (antes quedaba vivo y al usarlo daba un hoyo
--     ya deshecho). Firma, dueño y GRANT iguales.
--
--   Un match play decidido con la tarjeta abierta NO se detecta acá: decidirlo es del motor
--   (src/golf/ronda-libre/match-de-la-ronda.ts, `matchDecidido`); duplicarlo en SQL rompe «un concepto, una fuente».
--
-- Permisos: EXECUTE de las RPC nuevas a authenticated y service_role; anon no. SECURITY DEFINER con search_path fijo.
-- Prueba con roles reales: scripts/ci/pruebas-sql/golpes-tardios.sql.
-- Rollback: supabase/migrations/rollback/20261207_golpes_tardios_del_torneo_rollback.sql.

-- ── Sello de «se usó lo que llegó tarde» ─────────────────────────────────────────────────────────────────────────
ALTER TABLE public.rondas_libres ADD COLUMN IF NOT EXISTS tardios_usados_at timestamptz;
COMMENT ON COLUMN public.rondas_libres.tardios_usados_at IS
  'Último uso de golpes tardíos (resolver_golpes_tardios). El scorer del anotador vigente repinta si cambia.';

-- ── Solo el servidor enlaza un grupo a una tarjeta ───────────────────────────────────────────────────────────────
-- SECURITY INVOKER: mira current_user (el rol de quien escribe), como grupos_fijos_guard_grupo.
CREATE OR REPLACE FUNCTION public.tournament_groups_ronda_solo_por_servidor()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  IF current_user IN ('anon', 'authenticated')
     AND NEW.ronda_libre_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.ronda_libre_id IS DISTINCT FROM OLD.ronda_libre_id) THEN
    RAISE EXCEPTION 'La tarjeta de un grupo la enlaza el inicio del torneo'
      USING ERRCODE = '42501', DETAIL = 'ronda_solo_por_servidor';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.tournament_groups_ronda_solo_por_servidor() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS tournament_groups_ronda_solo_por_servidor ON public.tournament_groups;
CREATE TRIGGER tournament_groups_ronda_solo_por_servidor
  BEFORE INSERT OR UPDATE OF ronda_libre_id ON public.tournament_groups
  FOR EACH ROW EXECUTE FUNCTION public.tournament_groups_ronda_solo_por_servidor();

-- La firma sin ids (borrador previo a la revisión) no debe quedar en ninguna base.
DROP FUNCTION IF EXISTS public.resolver_golpes_tardios(uuid, uuid, boolean);

-- ── golpes_tardios_del_torneo ────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.golpes_tardios_del_torneo(p_tournament_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_organizador uuid;
  v_filas jsonb;
  v_tarjetas jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'sin sesión';
  END IF;

  SELECT t.organizer_id INTO v_organizador FROM public.tournaments t WHERE t.id = p_tournament_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'TORNEO_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_organizador IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'solo el organizador';
  END IF;
  -- Respaldo de la guarda: una tarjeta que también cuelga de un grupo de otro organizador no se muestra a nadie.
  IF EXISTS (SELECT 1 FROM public.tournament_groups g
             INNER JOIN public.tournament_groups otro ON otro.ronda_libre_id = g.ronda_libre_id
             INNER JOIN public.tournaments t ON t.id = otro.tournament_id
             WHERE g.tournament_id = p_tournament_id AND g.ronda_libre_id IS NOT NULL
               AND t.organizer_id IS DISTINCT FROM v_uid) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'solo el organizador';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', gt.id,
           'grupo_id', g.id,
           'grupo_nombre', g.name,
           'ronda_id', gt.ronda_id,
           'codigo', rl.codigo,
           'ronda_estado', rl.estado,
           'jugador_id', gt.jugador_id,
           'equipo_id', gt.equipo_id,
           'nombre', COALESCE(j.nombre, e.nombre),
           'hoyo', gt.hoyo,
           'golpes', gt.golpes,
           'golpes_actuales', COALESCE(j.scores, e.scores) -> gt.hoyo::text,
           'de_user_id', gt.de_user_id,
           'de_nombre', p.name,
           'llego_at', gt.llego_at
         ) ORDER BY g.sort_order, g.name, gt.ronda_id, gt.de_user_id, gt.hoyo, COALESCE(j.nombre, e.nombre)), '[]'::jsonb)
    INTO v_filas
  FROM public.ronda_libre_golpes_tardios gt
  INNER JOIN public.tournament_groups g ON g.ronda_libre_id = gt.ronda_id AND g.tournament_id = p_tournament_id
  INNER JOIN public.rondas_libres rl ON rl.id = gt.ronda_id
  LEFT JOIN public.ronda_libre_jugadores j ON j.id = gt.jugador_id
  LEFT JOIN public.ronda_equipos e ON e.id = gt.equipo_id
  LEFT JOIN public.profiles p ON p.id = gt.de_user_id;

  SELECT COALESCE(jsonb_agg(c.tarjeta ORDER BY c.ronda_id, c.tipo, c.creado, c.id), '[]'::jsonb)
    INTO v_tarjetas
  FROM (
    SELECT j.ronda_id, 'jugador' AS tipo, j.created_at AS creado, j.id,
           jsonb_build_object('ronda_id', j.ronda_id, 'tipo', 'jugador', 'id', j.id, 'nombre', j.nombre,
                              'scores', COALESCE(j.scores, '{}'::jsonb)) AS tarjeta
    FROM public.ronda_libre_jugadores j
    WHERE j.ronda_id IN (SELECT gt.ronda_id FROM public.ronda_libre_golpes_tardios gt
                         INNER JOIN public.tournament_groups g
                           ON g.ronda_libre_id = gt.ronda_id AND g.tournament_id = p_tournament_id)
    UNION ALL
    SELECT e.ronda_id, 'equipo', e.created_at, e.id,
           jsonb_build_object('ronda_id', e.ronda_id, 'tipo', 'equipo', 'id', e.id, 'nombre', e.nombre,
                              'scores', COALESCE(e.scores, '{}'::jsonb))
    FROM public.ronda_equipos e
    WHERE e.ronda_id IN (SELECT gt.ronda_id FROM public.ronda_libre_golpes_tardios gt
                         INNER JOIN public.tournament_groups g
                           ON g.ronda_libre_id = gt.ronda_id AND g.tournament_id = p_tournament_id)
  ) c;

  RETURN jsonb_build_object('filas', v_filas, 'tarjetas', v_tarjetas);
END;
$function$;

REVOKE ALL ON FUNCTION public.golpes_tardios_del_torneo(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.golpes_tardios_del_torneo(uuid) TO authenticated, service_role;

-- ── resolver_golpes_tardios ──────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.resolver_golpes_tardios(p_ronda_id uuid, p_de_user_id uuid, p_ids uuid[], p_usar boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_estado text;
  v_es_demo boolean;
  v_ids uuid[];
  v_omitidos smallint[];
  v_aplicar uuid[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'sin sesión';
  END IF;
  IF p_usar IS NULL OR p_de_user_id IS NULL OR p_ids IS NULL THEN
    RAISE EXCEPTION 'INVALID_INPUT' USING ERRCODE = 'P0004';
  END IF;

  -- La tarjeta es de un grupo de torneo y TODOS los grupos que apuntan a ella son de torneos de quien resuelve (la
  -- guarda tournament_groups_ronda_solo_por_servidor impide el enlace ajeno; esto es su respaldo).
  IF NOT EXISTS (SELECT 1 FROM public.tournament_groups g WHERE g.ronda_libre_id = p_ronda_id) THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM public.tournament_groups g
             INNER JOIN public.tournaments t ON t.id = g.tournament_id
             WHERE g.ronda_libre_id = p_ronda_id AND t.organizer_id IS DISTINCT FROM v_uid) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'solo el organizador';
  END IF;

  -- Mismo orden que los upsert de golpes: la ronda primero, después las filas de la tarjeta FOR UPDATE. Al usar se
  -- marca el sello en la ronda: se toma FOR NO KEY UPDATE desde el principio (subirlo después, con un upsert esperando
  -- con la ronda FOR SHARE, sería un deadlock). Descartar no escribe la ronda: FOR SHARE.
  IF p_usar THEN
    SELECT rl.estado, rl.es_demo INTO v_estado, v_es_demo
    FROM public.rondas_libres rl WHERE rl.id = p_ronda_id FOR NO KEY UPDATE;
  ELSE
    SELECT rl.estado, rl.es_demo INTO v_estado, v_es_demo
    FROM public.rondas_libres rl WHERE rl.id = p_ronda_id FOR SHARE;
  END IF;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_es_demo THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
  END IF;
  IF p_usar AND v_estado IS DISTINCT FROM 'en_curso' THEN  -- con estado NULL, <> no cortaría
    RAISE EXCEPTION 'RONDA_FINALIZED' USING ERRCODE = 'P0002';
  END IF;

  -- Todas las filas de la ronda, por id (orden fijo entre resoluciones; un upsert toma una sola).
  PERFORM 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = p_ronda_id ORDER BY j.id FOR UPDATE;
  PERFORM 1 FROM public.ronda_equipos e WHERE e.ronda_id = p_ronda_id ORDER BY e.id FOR UPDATE;

  -- Solo lo que la hoja mostró, de esta tarjeta y este teléfono.
  SELECT COALESCE(array_agg(gt.id), ARRAY[]::uuid[]) INTO v_ids
  FROM public.ronda_libre_golpes_tardios gt
  WHERE gt.ronda_id = p_ronda_id AND gt.de_user_id = p_de_user_id AND gt.id = ANY (p_ids);

  IF cardinality(v_ids) = 0 THEN
    RETURN jsonb_build_object('estado', 'nada', 'filas', 0, 'omitidos', '[]'::jsonb);
  END IF;

  IF NOT p_usar THEN
    DELETE FROM public.ronda_libre_golpes_tardios gt WHERE gt.id = ANY (v_ids);
    RETURN jsonb_build_object('estado', 'descartado', 'filas', cardinality(v_ids), 'omitidos', '[]'::jsonb);
  END IF;

  -- Un equipo ya terminado no se reabre (ronda_equipos_terminado_guard lo corta igual; acá con su motivo).
  IF EXISTS (SELECT 1 FROM public.ronda_libre_golpes_tardios gt
             INNER JOIN public.ronda_equipos e ON e.id = gt.equipo_id
             WHERE gt.id = ANY (v_ids) AND e.terminado_at IS NOT NULL) THEN
    RAISE EXCEPTION 'EQUIPO_TERMINADO' USING ERRCODE = 'P0003', DETAIL = 'equipo_terminado';
  END IF;

  -- Hoyos que no se reabren (Regla 3.2b): dado en alguna tarjeta de la ronda (la ronda es el match), o lo que llegó
  -- trae dos −1 en el mismo hoyo. Sus filas no se aplican y quedan pendientes.
  SELECT COALESCE(array_agg(DISTINCT gt.hoyo ORDER BY gt.hoyo), ARRAY[]::smallint[]) INTO v_omitidos
  FROM public.ronda_libre_golpes_tardios gt
  WHERE gt.id = ANY (v_ids)
    AND (EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j
                 WHERE j.ronda_id = p_ronda_id AND j.scores -> gt.hoyo::text = '-1'::jsonb)
         OR EXISTS (SELECT 1 FROM public.ronda_equipos e
                    WHERE e.ronda_id = p_ronda_id AND e.scores -> gt.hoyo::text = '-1'::jsonb)
         OR (SELECT count(*) FROM public.ronda_libre_golpes_tardios o
             WHERE o.id = ANY (v_ids) AND o.hoyo = gt.hoyo AND o.golpes = -1) > 1);

  SELECT COALESCE(array_agg(gt.id), ARRAY[]::uuid[]) INTO v_aplicar
  FROM public.ronda_libre_golpes_tardios gt
  WHERE gt.id = ANY (v_ids) AND NOT (gt.hoyo = ANY (v_omitidos));

  -- La misma escritura que upsert_ronda_libre_scores con un delta de golpes: `scores || delta` y los golpes
  -- borran la X de su hoyo.
  UPDATE public.ronda_libre_jugadores j
  SET scores = COALESCE(j.scores, '{}'::jsonb) || d.delta,
      fuera_del_hoyo = j.fuera_del_hoyo - d.hoyos
  FROM (
    SELECT gt.jugador_id,
           jsonb_object_agg(gt.hoyo::text, gt.golpes) AS delta,
           array_agg(gt.hoyo::text) AS hoyos
    FROM public.ronda_libre_golpes_tardios gt
    WHERE gt.id = ANY (v_aplicar) AND gt.jugador_id IS NOT NULL
    GROUP BY gt.jugador_id
  ) d
  WHERE j.id = d.jugador_id AND j.ronda_id = p_ronda_id;

  -- La misma escritura que upsert_ronda_equipos_scores: `scores || delta`.
  UPDATE public.ronda_equipos e
  SET scores = COALESCE(e.scores, '{}'::jsonb) || d.delta
  FROM (
    SELECT gt.equipo_id, jsonb_object_agg(gt.hoyo::text, gt.golpes) AS delta
    FROM public.ronda_libre_golpes_tardios gt
    WHERE gt.id = ANY (v_aplicar) AND gt.equipo_id IS NOT NULL
    GROUP BY gt.equipo_id
  ) d
  WHERE e.id = d.equipo_id AND e.ronda_id = p_ronda_id;

  DELETE FROM public.ronda_libre_golpes_tardios gt WHERE gt.id = ANY (v_aplicar);

  -- El sello: el anotador vigente repinta (su pantalla y su reenvío de Finalizar no pisan lo usado).
  IF cardinality(v_aplicar) > 0 THEN
    UPDATE public.rondas_libres SET tardios_usados_at = clock_timestamp() WHERE id = p_ronda_id;
  END IF;

  RETURN jsonb_build_object('estado', 'usado', 'filas', cardinality(v_aplicar), 'omitidos', to_jsonb(v_omitidos));
END;
$function$;

REVOKE ALL ON FUNCTION public.resolver_golpes_tardios(uuid, uuid, uuid[], boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolver_golpes_tardios(uuid, uuid, uuid[], boolean) TO authenticated, service_role;

-- ── upsert_ronda_libre_scores: "sin_conceder" también deshace el −1 tardío de ese teléfono ───────────────────────
-- Cuerpo de 20261203100000 con un solo cambio en la rama 'tarde' (marcado con 20261207100000).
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
    -- "sin_conceder" (deshacer «Gana el hoyo») también deshace lo que ESTE teléfono dejó dado en tardíos: sin esto el
    -- −1 tardío quedaba vivo y, al usarlo, daba un hoyo que el anotador ya había deshecho (20261207100000).
    DELETE FROM public.ronda_libre_golpes_tardios t
    WHERE t.jugador_id = p_jugador_id
      AND t.de_user_id = v_uid
      AND t.golpes = -1
      AND t.hoyo IN (SELECT k::smallint FROM unnest(v_quitar) k);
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
REVOKE ALL ON FUNCTION public.upsert_ronda_libre_scores(uuid, text, jsonb, bigint, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_ronda_libre_scores(uuid, text, jsonb, bigint, uuid, integer)
  TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
