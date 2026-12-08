-- Permisos del torneo en policies y funciones (M2 de docs/superpowers/plans/2026-12-07-miembros-del-torneo.md).
-- Requiere M1 (20261207210000_miembros_del_torneo.sql). Cambia solo el chequeo de autorización: donde decidía
-- tournaments.organizer_id = auth.uid(), ahora decide has_tournament_permission(torneo, permiso). Sin filas en
-- tournament_members el comportamiento es idéntico (el dueño tiene todos los permisos como 'owner').
--
--   · tournaments: ver → tournament.view (y el dueño, por organizer_id: ve la fila que acaba de insertar, que
--     tournament_ids_with_permission no ve en la misma sentencia), editar → tournament.edit. "Organizador crea
--     torneos" no cambia.
--   · categories, flights, tournament_rounds → tournament.edit. tournament_groups, tournament_group_players →
--     groups.manage. players (inscribe, elimina, actualiza) → players.manage. tournament_prizes (rama del
--     organizador) → tournament.view.
--   · torneos_dos_formatos (crea, edita, borra) → tournament.edit en los dos torneos. La coherencia exige además
--     members.manage en ambos (vincular une los miembros), sigue exigiendo que organizer_id sea dueño de los dos y,
--     al vincular o cambiar un torneo del vínculo, que la unión de miembros quepa en el tope (23514 tope_admins).
--   · golpes_tardios_del_torneo, resolver_golpes_tardios, cambiar_anotador_de_grupo → play.run.
--
-- Mensajes, ERRCODE y DETAIL de las funciones no cambian. Rollback (antes que el de M1):
-- supabase/migrations/rollback/20261207_permisos_del_torneo_en_policies_y_funciones_rollback.sql

-- Los torneos donde auth.uid() tiene un permiso, resuelto con has_tournament_permission (la fuente única). Para las
-- policies de SELECT que recorren muchas filas: envuelta en (SELECT ...) se evalúa una vez por consulta (InitPlan) y
-- no una vez por fila. Medido el 07-dic con 5000 torneos sintéticos: el listado del organizador pasaba de 1,9 ms a
-- 88 ms llamando has_tournament_permission por fila; con esto, 2,6 ms.
CREATE OR REPLACE FUNCTION public.tournament_ids_with_permission(p_permission public.tournament_permission)
RETURNS uuid[]
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(array_agg(c.id), '{}'::uuid[])
  FROM (
    SELECT t.id FROM public.tournaments t WHERE t.organizer_id = auth.uid()
    UNION
    SELECT m.tournament_id FROM public.tournament_members m WHERE m.user_id = auth.uid()
  ) c
  WHERE public.has_tournament_permission(c.id, p_permission);
$$;
REVOKE ALL ON FUNCTION public.tournament_ids_with_permission(public.tournament_permission) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tournament_ids_with_permission(public.tournament_permission) TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "Organizador ve sus torneos" ON public.tournaments;
CREATE POLICY "Organizador ve sus torneos" ON public.tournaments AS PERMISSIVE FOR SELECT TO public
  USING ((SELECT auth.uid()) = organizer_id
    OR id = ANY ((SELECT public.tournament_ids_with_permission('tournament.view'))::uuid[]));

DROP POLICY IF EXISTS "Organizador edita torneos" ON public.tournaments;
CREATE POLICY "Organizador edita torneos" ON public.tournaments AS PERMISSIVE FOR UPDATE TO public
  USING (public.has_tournament_permission(id, 'tournament.edit'));

DROP POLICY IF EXISTS "Organizador gestiona categorias" ON public.categories;
CREATE POLICY "Organizador gestiona categorias" ON public.categories AS PERMISSIVE FOR ALL TO public
  USING (public.has_tournament_permission(tournament_id, 'tournament.edit'));

DROP POLICY IF EXISTS "Organizador gestiona flights" ON public.flights;
CREATE POLICY "Organizador gestiona flights" ON public.flights AS PERMISSIVE FOR ALL TO public
  USING (public.has_tournament_permission(tournament_id, 'tournament.edit'));

DROP POLICY IF EXISTS "tournament_rounds_organizer_all" ON public.tournament_rounds;
CREATE POLICY "tournament_rounds_organizer_all" ON public.tournament_rounds AS PERMISSIVE FOR ALL TO public
  USING (public.has_tournament_permission(tournament_id, 'tournament.edit'))
  WITH CHECK (public.has_tournament_permission(tournament_id, 'tournament.edit'));

DROP POLICY IF EXISTS "Organizer manage tournament_groups" ON public.tournament_groups;
CREATE POLICY "Organizer manage tournament_groups" ON public.tournament_groups AS PERMISSIVE FOR ALL TO public
  USING (public.has_tournament_permission(tournament_id, 'groups.manage'));

DROP POLICY IF EXISTS "Organizer manage tournament_group_players" ON public.tournament_group_players;
CREATE POLICY "Organizer manage tournament_group_players" ON public.tournament_group_players AS PERMISSIVE FOR ALL TO public
  USING (EXISTS (SELECT 1 FROM public.tournament_groups tg
    WHERE tg.id = tournament_group_players.group_id AND public.has_tournament_permission(tg.tournament_id, 'groups.manage')));

DROP POLICY IF EXISTS "Organizador inscribe jugador" ON public.players;
CREATE POLICY "Organizador inscribe jugador" ON public.players AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (public.has_tournament_permission(tournament_id, 'players.manage'));

DROP POLICY IF EXISTS "Organizador elimina jugador" ON public.players;
CREATE POLICY "Organizador elimina jugador" ON public.players AS PERMISSIVE FOR DELETE TO public
  USING (public.has_tournament_permission(tournament_id, 'players.manage'));

DROP POLICY IF EXISTS "Organizador actualiza jugador" ON public.players;
CREATE POLICY "Organizador actualiza jugador" ON public.players AS PERMISSIVE FOR UPDATE TO public
  USING (public.has_tournament_permission(tournament_id, 'players.manage'));

DROP POLICY IF EXISTS "tp_select" ON public.tournament_prizes;
CREATE POLICY "tp_select" ON public.tournament_prizes AS PERMISSIVE FOR SELECT TO public
  USING (tournament_id = ANY ((SELECT public.tournament_ids_with_permission('tournament.view'))::uuid[])
    OR tournament_id IN (SELECT players.tournament_id FROM public.players WHERE players.user_id = auth.uid()));

DROP POLICY IF EXISTS "Organizador crea sus dos formatos" ON public.torneos_dos_formatos;
CREATE POLICY "Organizador crea sus dos formatos" ON public.torneos_dos_formatos AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (public.has_tournament_permission(torneo_primero, 'tournament.edit')
    AND public.has_tournament_permission(torneo_segundo, 'tournament.edit'));

DROP POLICY IF EXISTS "Organizador edita sus dos formatos" ON public.torneos_dos_formatos;
CREATE POLICY "Organizador edita sus dos formatos" ON public.torneos_dos_formatos AS PERMISSIVE FOR UPDATE TO public
  USING (public.has_tournament_permission(torneo_primero, 'tournament.edit')
    AND public.has_tournament_permission(torneo_segundo, 'tournament.edit'))
  WITH CHECK (public.has_tournament_permission(torneo_primero, 'tournament.edit')
    AND public.has_tournament_permission(torneo_segundo, 'tournament.edit'));

DROP POLICY IF EXISTS "Organizador borra sus dos formatos" ON public.torneos_dos_formatos;
CREATE POLICY "Organizador borra sus dos formatos" ON public.torneos_dos_formatos AS PERMISSIVE FOR DELETE TO public
  USING (public.has_tournament_permission(torneo_primero, 'tournament.edit')
    AND public.has_tournament_permission(torneo_segundo, 'tournament.edit'));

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
  IF NOT public.has_tournament_permission(p_tournament_id, 'play.run') THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'solo el organizador';
  END IF;
  -- Respaldo de la guarda: una tarjeta que también cuelga de un grupo de otro organizador no se muestra a nadie.
  IF EXISTS (SELECT 1 FROM public.tournament_groups g
             INNER JOIN public.tournament_groups otro ON otro.ronda_libre_id = g.ronda_libre_id
             INNER JOIN public.tournaments t ON t.id = otro.tournament_id
             WHERE g.tournament_id = p_tournament_id AND g.ronda_libre_id IS NOT NULL
               AND NOT public.has_tournament_permission(t.id, 'play.run')) THEN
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
REVOKE ALL ON FUNCTION public.golpes_tardios_del_torneo(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.golpes_tardios_del_torneo(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.resolver_golpes_tardios(p_ronda_id uuid, p_de_user_id uuid, p_vistos jsonb, p_usar boolean)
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
  v_cambiados smallint[];
  v_aplicar uuid[];
  v_visto_ids uuid[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'sin sesión';
  END IF;
  IF p_usar IS NULL OR p_de_user_id IS NULL OR p_vistos IS NULL OR jsonb_typeof(p_vistos) <> 'array' THEN
    RAISE EXCEPTION 'INVALID_INPUT' USING ERRCODE = 'P0004';
  END IF;
  -- Cada visto: {"id": uuid, "actual": golpes | null}. Un id que no es uuid es un cliente roto: P0004, no 22P02.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_vistos) v
             WHERE jsonb_typeof(v) <> 'object' OR jsonb_typeof(v -> 'id') IS DISTINCT FROM 'string'
                OR (v ->> 'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') THEN
    RAISE EXCEPTION 'INVALID_INPUT' USING ERRCODE = 'P0004';
  END IF;
  SELECT COALESCE(array_agg((v ->> 'id')::uuid), ARRAY[]::uuid[]) INTO v_visto_ids
  FROM jsonb_array_elements(p_vistos) v;

  -- La tarjeta es de un grupo de torneo y TODOS los grupos que apuntan a ella son de torneos de quien resuelve (la
  -- guarda tournament_groups_ronda_solo_por_servidor impide el enlace ajeno; esto es su respaldo).
  IF NOT EXISTS (SELECT 1 FROM public.tournament_groups g WHERE g.ronda_libre_id = p_ronda_id) THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM public.tournament_groups g
             INNER JOIN public.tournaments t ON t.id = g.tournament_id
             WHERE g.ronda_libre_id = p_ronda_id AND NOT public.has_tournament_permission(t.id, 'play.run')) THEN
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
  WHERE gt.ronda_id = p_ronda_id AND gt.de_user_id = p_de_user_id AND gt.id = ANY (v_visto_ids);

  IF cardinality(v_ids) = 0 THEN
    RETURN jsonb_build_object('estado', 'nada', 'filas', 0, 'omitidos', '[]'::jsonb, 'cambiados', '[]'::jsonb);
  END IF;

  -- Descartar no toca la tarjeta: lo visto no importa.
  IF NOT p_usar THEN
    DELETE FROM public.ronda_libre_golpes_tardios gt WHERE gt.id = ANY (v_ids);
    RETURN jsonb_build_object('estado', 'descartado', 'filas', cardinality(v_ids), 'omitidos', '[]'::jsonb,
                              'cambiados', '[]'::jsonb);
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

  -- Hoyos que cambiaron en la tarjeta desde que la hoja los mostró (bajo el FOR UPDATE de arriba: nadie escribe la
  -- tarjeta entre esta comparación y el UPDATE). JSON null y ausente valen lo mismo: vacío. Un dado ya está en
  -- `omitidos` y no se repite acá.
  SELECT COALESCE(array_agg(DISTINCT gt.hoyo ORDER BY gt.hoyo), ARRAY[]::smallint[]) INTO v_cambiados
  FROM public.ronda_libre_golpes_tardios gt
  INNER JOIN jsonb_array_elements(p_vistos) v ON (v ->> 'id')::uuid = gt.id
  LEFT JOIN public.ronda_libre_jugadores j ON j.id = gt.jugador_id AND j.ronda_id = p_ronda_id
  LEFT JOIN public.ronda_equipos e ON e.id = gt.equipo_id AND e.ronda_id = p_ronda_id
  WHERE gt.id = ANY (v_ids) AND NOT (gt.hoyo = ANY (v_omitidos))
    AND NULLIF(COALESCE(j.scores, e.scores) -> gt.hoyo::text, 'null'::jsonb)
        IS DISTINCT FROM NULLIF(v -> 'actual', 'null'::jsonb);

  SELECT COALESCE(array_agg(gt.id), ARRAY[]::uuid[]) INTO v_aplicar
  FROM public.ronda_libre_golpes_tardios gt
  WHERE gt.id = ANY (v_ids) AND NOT (gt.hoyo = ANY (v_omitidos)) AND NOT (gt.hoyo = ANY (v_cambiados));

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

  RETURN jsonb_build_object('estado', 'usado', 'filas', cardinality(v_aplicar), 'omitidos', to_jsonb(v_omitidos),
                            'cambiados', to_jsonb(v_cambiados));
END;
$function$;
REVOKE ALL ON FUNCTION public.resolver_golpes_tardios(uuid, uuid, jsonb, boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.resolver_golpes_tardios(uuid, uuid, jsonb, boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.cambiar_anotador_de_grupo(p_group_id uuid, p_anotador uuid, p_esperado uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_tid uuid;
  v_organizador uuid;
  v_grupo_anotador uuid;
  v_ronda_id uuid;
  v_estado text;
  v_es_demo boolean;
  v_admin_mode boolean;
  v_admin uuid;
  v_turno integer;
  v_actual uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'sin sesión';
  END IF;
  IF p_anotador IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_anotador) THEN
    RAISE EXCEPTION 'ANOTADOR_INVALIDO' USING ERRCODE = 'P0004';
  END IF;

  SELECT g.tournament_id, t.organizer_id INTO v_tid, v_organizador
  FROM public.tournament_groups g
  INNER JOIN public.tournaments t ON t.id = g.tournament_id
  WHERE g.id = p_group_id;
  IF v_tid IS NULL THEN
    RAISE EXCEPTION 'GRUPO_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF NOT public.has_tournament_permission(v_tid, 'play.run') THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'solo el organizador';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('grupos:' || v_tid::text, 0));
  SELECT g.anotador_user_id, g.ronda_libre_id INTO v_grupo_anotador, v_ronda_id
  FROM public.tournament_groups g
  WHERE g.id = p_group_id AND g.tournament_id = v_tid
  FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GRUPO_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_ronda_id IS NOT NULL THEN
    SELECT rl.estado, rl.es_demo, rl.admin_mode, rl.admin_user_id, rl.anotador_turno
      INTO v_estado, v_es_demo, v_admin_mode, v_admin, v_turno
    FROM public.rondas_libres rl
    WHERE rl.id = v_ronda_id
    FOR NO KEY UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
    END IF;
    IF v_es_demo THEN
      RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
    END IF;
    IF v_estado IS DISTINCT FROM 'en_curso' THEN
      RAISE EXCEPTION 'RONDA_FINALIZED' USING ERRCODE = 'P0002';
    END IF;
    -- Lo que de verdad decide quién escribe es la tarjeta (sin admin_mode, nadie anota por todos).
    v_actual := CASE WHEN v_admin_mode IS TRUE THEN v_admin END;
  ELSE
    v_actual := v_grupo_anotador;
  END IF;

  -- Control optimista: el panel vio otro anotador (alguien lo cambió entre medio).
  IF p_esperado IS DISTINCT FROM v_actual THEN
    RETURN jsonb_build_object('estado', 'cambio', 'anotador', v_actual, 'turno', v_turno);
  END IF;

  UPDATE public.tournament_groups SET anotador_user_id = p_anotador
  WHERE id = p_group_id AND anotador_user_id IS DISTINCT FROM p_anotador;

  -- Mismo anotador: nada que desactivar, el turno no sube (su cola sigue valiendo).
  IF p_anotador IS NOT DISTINCT FROM v_actual THEN
    RETURN jsonb_build_object('estado', 'ok', 'anotador', p_anotador, 'turno', v_turno);
  END IF;

  IF v_ronda_id IS NOT NULL THEN
    UPDATE public.rondas_libres
    SET admin_mode = true,
        admin_user_id = p_anotador,
        anotador_turno = anotador_turno + 1,
        -- El saliente pasa a desactivado; el entrante deja de estarlo (A→B→A).
        anotadores_previos = CASE
          WHEN v_actual IS NULL OR v_actual = ANY (array_remove(anotadores_previos, p_anotador))
            THEN array_remove(anotadores_previos, p_anotador)
          ELSE array_append(array_remove(anotadores_previos, p_anotador), v_actual)
        END
    WHERE id = v_ronda_id
    RETURNING anotador_turno INTO v_turno;
  END IF;

  RETURN jsonb_build_object('estado', 'ok', 'anotador', p_anotador, 'turno', v_turno);
END;
$function$;
REVOKE ALL ON FUNCTION public.cambiar_anotador_de_grupo(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cambiar_anotador_de_grupo(uuid, uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.torneos_dos_formatos_coherencia()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  -- Los BEFORE ROW corren antes del WITH CHECK de la RLS: sin esto, un organizer_id ajeno pasaría la propiedad
  -- y el error (23505 vs 42501) revelaría vínculos ajenos. service_role (auth.uid() NULL) sigue pasando.
  -- Vincular une los miembros de los dos torneos: el actor necesita tournament.edit y members.manage en ambos.
  IF auth.uid() IS NOT NULL AND NOT (
       public.has_tournament_permission(NEW.torneo_primero, 'tournament.edit')
       AND public.has_tournament_permission(NEW.torneo_primero, 'members.manage')
       AND public.has_tournament_permission(NEW.torneo_segundo, 'tournament.edit')
       AND public.has_tournament_permission(NEW.torneo_segundo, 'members.manage')) THEN
    RAISE EXCEPTION 'Solo el organizador vincula sus torneos'
      USING ERRCODE = '42501', HINT = 'torneo_ajeno';
  END IF;
  -- Propiedad antes que «ya vinculado»: un torneo ajeno da 403 antes que 409.
  IF (SELECT count(*) FROM public.tournaments t
      WHERE t.id IN (NEW.torneo_primero, NEW.torneo_segundo) AND t.organizer_id = NEW.organizer_id) <> 2 THEN
    RAISE EXCEPTION 'Solo se vinculan dos torneos del mismo organizador'
      USING ERRCODE = '42501', HINT = 'torneo_ajeno';
  END IF;
  -- Serializa vínculos concurrentes que comparten un torneo: (A,B) y (B,C) desde dos pestañas no ven la fila
  -- de la otra transacción y los UNIQUE por columna no cubren el cruce. Orden fijo (menor, mayor) = sin deadlock.
  PERFORM pg_advisory_xact_lock(hashtextextended(LEAST(NEW.torneo_primero, NEW.torneo_segundo)::text, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended(GREATEST(NEW.torneo_primero, NEW.torneo_segundo)::text, 0));
  IF EXISTS (
    SELECT 1 FROM public.torneos_dos_formatos e
    WHERE e.id <> NEW.id
      AND (e.torneo_primero IN (NEW.torneo_primero, NEW.torneo_segundo)
           OR e.torneo_segundo IN (NEW.torneo_primero, NEW.torneo_segundo))
  ) THEN
    RAISE EXCEPTION 'Ese torneo ya se juega junto a otro'
      USING ERRCODE = '23505', HINT = 'torneo_ya_vinculado';
  END IF;
  -- Vincular une los miembros (torneos_dos_formatos_unir_miembros): la unión cabe en el tope o no se vincula.
  IF (TG_OP = 'INSERT' OR NEW.torneo_primero IS DISTINCT FROM OLD.torneo_primero
                       OR NEW.torneo_segundo IS DISTINCT FROM OLD.torneo_segundo)
     AND (SELECT count(DISTINCT m.user_id) FROM public.tournament_members m
          WHERE m.tournament_id IN (NEW.torneo_primero, NEW.torneo_segundo)) > public.tournament_member_cap() THEN
    RAISE EXCEPTION 'TOPE_ADMINS' USING ERRCODE = '23514', HINT = 'tope_admins';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.torneos_dos_formatos_coherencia() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.torneos_dos_formatos_coherencia() TO postgres;
