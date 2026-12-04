-- Hoyos que llegaron tarde (LB Open, jue 10-dic-2026). Diseño aprobado v26 «Hoyos que llegaron tarde».
--
-- Problema: cuando el organizador cambia el anotador de un grupo en plena ronda (cambiar_anotador_de_grupo,
-- 20261201100000), lo que anota el teléfono desactivado cae en ronda_libre_golpes_tardios. Esa tabla es privada y
-- nadie la leía ni la resolvía: los golpes quedaban invisibles.
--
-- Qué agrega (dos RPC, solo para el organizador del torneo: tournaments.organizer_id, el mismo chequeo que
-- cambiar_anotador_de_grupo; ajeno → P0003 DETAIL 'solo el organizador'; sin sesión → P0003 DETAIL 'sin sesión'):
--
--   · golpes_tardios_del_torneo(p_tournament_id) → jsonb {filas, tarjetas}. Solo lectura.
--       filas:    una por golpe tardío: grupo (id, nombre), ronda_id y su estado, jugador_id o equipo_id con su
--                 nombre, hoyo, golpes (lo que llegó), golpes_actuales (lo que tiene la tarjeta ahora; null = vacío),
--                 de_user_id y de_nombre (quien lo anotó), llego_at.
--       tarjetas: las filas de jugador/equipo de cada ronda con tardíos, con sus golpes actuales, para que la hoja
--                 muestre el hoyo completo («Pérez 4 · Ross 5») y no solo la fila que difiere.
--
--   · resolver_golpes_tardios(p_ronda_id, p_de_user_id, p_usar) → jsonb {estado, filas}. Resuelve TODO lo que ese
--     teléfono dejó en esa tarjeta (la hoja muestra una salida + un teléfono a la vez):
--       p_usar = false → descarta: borra las filas. Vale también con la tarjeta ya cerrada (no toca la tarjeta; sin
--                        esto, lo que llegó a una tarjeta cerrada quedaba para siempre sin poder resolverse).
--       p_usar = true  → aplica y borra. Rechaza (sin aplicar nada: todo o nada):
--           ronda no en_curso                         → P0002 RONDA_FINALIZED
--           hoyo dado (CONCEDE -1 en alguna tarjeta)  → P0003 DETAIL 'hoyo_concedido', HINT los hoyos ("7,8")
--           equipo ya terminado (terminar_equipo...)  → P0003 DETAIL 'equipo_terminado' (ronda_equipos_terminado_guard
--                                                       es el respaldo: el UPDATE de scores también lo cortaría)
--     Escritura: la misma expresión que upsert_ronda_libre_scores (20261203100000) y upsert_ronda_equipos_scores
--     (20261201100000) aplican a un delta de golpes: `scores || delta` y, en jugadores, los golpes borran la X
--     (fuera_del_hoyo) de su hoyo. No se llama a esas RPC: su compuerta (escritura_de_tarjeta_de_torneo) responde
--     'ajeno' al organizador que no tomó la tarjeta, que es justo quien resuelve. Un tardío nunca trae X ni
--     "sin_conceder" (la rama 'tarde' de los upsert guarda solo golpes numéricos), así que no hay más caminos que
--     replicar. El −1 de concesión de una tarjeta nunca se pisa: es el rechazo 'hoyo_concedido'.
--     Locks: el orden de los upsert de golpes: la ronda FOR SHARE y después las filas de la tarjeta FOR UPDATE
--     (todas las de la ronda, por id: así el chequeo de concesión no cruza con un golpe en vuelo). Los tardíos se leen
--     bajo esos locks (la rama 'tarde' inserta con la fila de la tarjeta tomada) y se borran por id: uno que llega
--     después queda para la próxima.
--
--   Un match play ya decidido NO se detecta acá: decidirlo es del motor (src/golf/ronda-libre/match-de-la-ronda.ts,
--   `matchDecidido`) y duplicarlo en SQL rompe «un concepto, una fuente». La tarjeta cerrada sí (P0002).
--
-- Permisos: EXECUTE a authenticated y service_role; anon no. Las dos son SECURITY DEFINER con search_path fijo.
-- Aditiva (solo funciones nuevas). Prueba con roles reales: scripts/ci/pruebas-sql/golpes-tardios.sql.
-- Rollback: supabase/migrations/rollback/20261207_golpes_tardios_del_torneo_rollback.sql (mismo contenido que el
-- bloque comentado al final).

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

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'grupo_id', g.id,
           'grupo_nombre', g.name,
           'ronda_id', gt.ronda_id,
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
CREATE OR REPLACE FUNCTION public.resolver_golpes_tardios(p_ronda_id uuid, p_de_user_id uuid, p_usar boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_tid uuid;
  v_organizador uuid;
  v_estado text;
  v_es_demo boolean;
  v_ids uuid[];
  v_concedidos text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'sin sesión';
  END IF;
  IF p_usar IS NULL OR p_de_user_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_INPUT' USING ERRCODE = 'P0004';
  END IF;

  -- La tarjeta es de un grupo de torneo y quien resuelve es su organizador.
  SELECT g.tournament_id, t.organizer_id INTO v_tid, v_organizador
  FROM public.tournament_groups g
  INNER JOIN public.tournaments t ON t.id = g.tournament_id
  WHERE g.ronda_libre_id = p_ronda_id;
  IF v_tid IS NULL THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_organizador IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'solo el organizador';
  END IF;

  -- Mismo orden que los upsert de golpes: la ronda FOR SHARE, después las filas de la tarjeta FOR UPDATE.
  SELECT rl.estado, rl.es_demo INTO v_estado, v_es_demo
  FROM public.rondas_libres rl
  WHERE rl.id = p_ronda_id
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_es_demo THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
  END IF;
  IF p_usar AND v_estado IS DISTINCT FROM 'en_curso' THEN  -- con estado NULL, <> no cortaría
    RAISE EXCEPTION 'RONDA_FINALIZED' USING ERRCODE = 'P0002';
  END IF;

  -- Todas las filas de la ronda, por id (orden fijo entre resoluciones; un upsert toma una sola): bajo estos locks
  -- ningún golpe ni tardío de esta tarjeta entra a medio camino.
  PERFORM 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = p_ronda_id ORDER BY j.id FOR UPDATE;
  PERFORM 1 FROM public.ronda_equipos e WHERE e.ronda_id = p_ronda_id ORDER BY e.id FOR UPDATE;

  SELECT COALESCE(array_agg(gt.id), ARRAY[]::uuid[]) INTO v_ids
  FROM public.ronda_libre_golpes_tardios gt
  WHERE gt.ronda_id = p_ronda_id AND gt.de_user_id = p_de_user_id;

  IF cardinality(v_ids) = 0 THEN
    RETURN jsonb_build_object('estado', 'nada', 'filas', 0);
  END IF;

  IF p_usar THEN
    -- Un hoyo dado (Regla 3.2b: CONCEDE -1 en alguna tarjeta de la ronda) no se reabre con lo que llegó tarde.
    SELECT string_agg(h::text, ',' ORDER BY h) INTO v_concedidos
    FROM (
      SELECT DISTINCT gt.hoyo AS h
      FROM public.ronda_libre_golpes_tardios gt
      WHERE gt.id = ANY (v_ids)
        AND (EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j
                     WHERE j.ronda_id = p_ronda_id AND j.scores -> gt.hoyo::text = '-1'::jsonb)
             OR EXISTS (SELECT 1 FROM public.ronda_equipos e
                        WHERE e.ronda_id = p_ronda_id AND e.scores -> gt.hoyo::text = '-1'::jsonb))
    ) c;
    IF v_concedidos IS NOT NULL THEN
      RAISE EXCEPTION 'HOYO_CONCEDIDO' USING ERRCODE = 'P0003', DETAIL = 'hoyo_concedido', HINT = v_concedidos;
    END IF;

    -- Un equipo ya terminado no se reabre (ronda_equipos_terminado_guard lo corta igual; acá con su motivo).
    IF EXISTS (SELECT 1 FROM public.ronda_libre_golpes_tardios gt
               INNER JOIN public.ronda_equipos e ON e.id = gt.equipo_id
               WHERE gt.id = ANY (v_ids) AND e.terminado_at IS NOT NULL) THEN
      RAISE EXCEPTION 'EQUIPO_TERMINADO' USING ERRCODE = 'P0003', DETAIL = 'equipo_terminado';
    END IF;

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
      WHERE gt.id = ANY (v_ids) AND gt.jugador_id IS NOT NULL
      GROUP BY gt.jugador_id
    ) d
    WHERE j.id = d.jugador_id AND j.ronda_id = p_ronda_id;

    -- La misma escritura que upsert_ronda_equipos_scores: `scores || delta`.
    UPDATE public.ronda_equipos e
    SET scores = COALESCE(e.scores, '{}'::jsonb) || d.delta
    FROM (
      SELECT gt.equipo_id, jsonb_object_agg(gt.hoyo::text, gt.golpes) AS delta
      FROM public.ronda_libre_golpes_tardios gt
      WHERE gt.id = ANY (v_ids) AND gt.equipo_id IS NOT NULL
      GROUP BY gt.equipo_id
    ) d
    WHERE e.id = d.equipo_id AND e.ronda_id = p_ronda_id;
  END IF;

  DELETE FROM public.ronda_libre_golpes_tardios gt WHERE gt.id = ANY (v_ids);

  RETURN jsonb_build_object('estado', CASE WHEN p_usar THEN 'usado' ELSE 'descartado' END,
                            'filas', cardinality(v_ids));
END;
$function$;

REVOKE ALL ON FUNCTION public.resolver_golpes_tardios(uuid, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolver_golpes_tardios(uuid, uuid, boolean) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

-- ── Rollback (también en rollback/20261207_golpes_tardios_del_torneo_rollback.sql) ───────────────────────────────
-- DROP FUNCTION IF EXISTS public.resolver_golpes_tardios(uuid, uuid, boolean);
-- DROP FUNCTION IF EXISTS public.golpes_tardios_del_torneo(uuid);
-- NOTIFY pgrst, 'reload schema';
