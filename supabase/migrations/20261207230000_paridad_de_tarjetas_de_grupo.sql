-- Paridad de tarjetas de grupo (M3 de docs/superpowers/plans/2026-12-07-miembros-del-torneo.md). Requiere M1 y M2.
-- Donde decidía el creador de la ronda (rondas_libres.creador_id = auth.uid()), ahora decide is_ronda_manager: el
-- creador, o quien tiene play.run en el torneo de los grupos de los que cuelga la ronda. En una ronda libre (sin
-- grupos de torneo) el comportamiento es idéntico.
--
--   · puede_anotar_ronda (la usan upsert_ronda_equipos_scores, upsert_ronda_libre_scores, marcar_drive_equipo,
--     finalizar_ronda_libre y timba_ronda_para_escribir), liberar_equipo_de_ronda, reabrir_equipo_de_ronda.
--   · Policies de match_pairings, ronda_equipo_jugadores, ronda_equipos, ronda_libre_jugadores y rondas_libres
--     (actualizar y eliminar). crear_ronda no cambia (la fila aún no cuelga de ningún grupo). Un cliente sigue sin
--     poder cambiar rondas_libres.creador_id (trigger rondas_libres_creador_solo_servidor).
--   · Sin cambio: descartar_ronda_libre, terminar_equipo_de_ronda y escribir_handicap_de_equipo_de_club rechazan
--     antes las rondas de torneo (DETAIL 'ronda de torneo'), así que ahí el creador es el único que gestiona.
--
--   · Índice parcial tournament_groups (ronda_libre_id): is_ronda_manager busca los grupos de la ronda y, sin él,
--     cada golpe de un anotador que no es el creador recorría la tabla. Medido el 07-dic con 20000 grupos, 1000
--     llamadas a puede_anotar_ronda de un jugador anotador: 1482 ms sin índice; 8,6 ms con él e is_ronda_manager al
--     final del OR.
--
-- Mensajes, ERRCODE y DETAIL no cambian. Rollback (antes que el de M2):
-- supabase/migrations/rollback/20261207_paridad_de_tarjetas_de_grupo_rollback.sql

CREATE INDEX IF NOT EXISTS idx_tournament_groups_ronda_libre ON public.tournament_groups (ronda_libre_id)
  WHERE ronda_libre_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.is_ronda_manager(p_ronda_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.rondas_libres r WHERE r.id = p_ronda_id AND r.creador_id = auth.uid())
    OR (
      EXISTS (SELECT 1 FROM public.tournament_groups g WHERE g.ronda_libre_id = p_ronda_id)
      AND NOT EXISTS (
        SELECT 1 FROM public.tournament_groups g
        WHERE g.ronda_libre_id = p_ronda_id
          AND NOT public.has_tournament_permission(g.tournament_id, 'play.run')
      )
    )
  );
$$;
REVOKE ALL ON FUNCTION public.is_ronda_manager(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_ronda_manager(uuid) TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "manage_match_pairings" ON public.match_pairings;
CREATE POLICY "manage_match_pairings" ON public.match_pairings AS PERMISSIVE FOR ALL TO public
  USING (public.is_ronda_manager(ronda_id));

DROP POLICY IF EXISTS "manage_ronda_equipo_jugadores" ON public.ronda_equipo_jugadores;
CREATE POLICY "manage_ronda_equipo_jugadores" ON public.ronda_equipo_jugadores AS PERMISSIVE FOR ALL TO public
  USING (EXISTS (SELECT 1 FROM public.ronda_equipos e
                 WHERE e.id = ronda_equipo_jugadores.equipo_id AND public.is_ronda_manager(e.ronda_id)));

DROP POLICY IF EXISTS "manage_ronda_equipos" ON public.ronda_equipos;
CREATE POLICY "manage_ronda_equipos" ON public.ronda_equipos AS PERMISSIVE FOR ALL TO public
  USING (public.is_ronda_manager(ronda_id));

DROP POLICY IF EXISTS "gestionar_jugadores" ON public.ronda_libre_jugadores;
CREATE POLICY "gestionar_jugadores" ON public.ronda_libre_jugadores AS PERMISSIVE FOR ALL TO public
  USING (public.is_ronda_manager(ronda_id));

-- Antes el chequeo de "actualizar_ronda" (auth.uid() = creador_id sobre la fila nueva) impedía cambiar el creador desde
-- un cliente. Ahora actualiza también quien no es el creador, así que esa guarda pasa a un trigger (mismo patrón que
-- rondas_libres_anotador_solo_por_rpc).
CREATE OR REPLACE FUNCTION public.rondas_libres_creador_solo_servidor()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') AND NEW.creador_id IS DISTINCT FROM OLD.creador_id THEN
    RAISE EXCEPTION 'El creador de la ronda no se cambia' USING ERRCODE = '42501', DETAIL = 'creador_solo_servidor';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.rondas_libres_creador_solo_servidor() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.rondas_libres_creador_solo_servidor() TO postgres;
DROP TRIGGER IF EXISTS rondas_libres_creador_solo_servidor ON public.rondas_libres;
CREATE TRIGGER rondas_libres_creador_solo_servidor BEFORE UPDATE OF creador_id ON public.rondas_libres
  FOR EACH ROW EXECUTE FUNCTION public.rondas_libres_creador_solo_servidor();

DROP POLICY IF EXISTS "actualizar_ronda" ON public.rondas_libres;
CREATE POLICY "actualizar_ronda" ON public.rondas_libres AS PERMISSIVE FOR UPDATE TO public
  USING (public.is_ronda_manager(id));

DROP POLICY IF EXISTS "eliminar_ronda" ON public.rondas_libres;
CREATE POLICY "eliminar_ronda" ON public.rondas_libres AS PERMISSIVE FOR DELETE TO authenticated
  USING (public.is_ronda_manager(id));

CREATE OR REPLACE FUNCTION public.puede_anotar_ronda(p_ronda_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (
    -- el marcador designado (admin_mode: admin_user_id anota por todos), un jugador de la ronda o quien la gestiona
    -- (creador o play.run en su torneo); este último, el más caro, al final: corre en cada golpe
    EXISTS (SELECT 1 FROM public.rondas_libres r
            WHERE r.id = p_ronda_id AND r.admin_user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j
               WHERE j.ronda_id = p_ronda_id AND j.user_id = auth.uid())
    OR public.is_ronda_manager(p_ronda_id)
  );
$function$;
REVOKE ALL ON FUNCTION public.puede_anotar_ronda(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.puede_anotar_ronda(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.liberar_equipo_de_ronda(p_codigo text, p_equipo_id uuid)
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
  v_creador uuid;
  v_equipo_id uuid;
  v_anotador uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'sin sesión';
  END IF;

  SELECT rl.id, rl.estado, rl.es_demo, rl.creador_id
    INTO v_ronda_id, v_estado, v_es_demo, v_creador
  FROM public.rondas_libres rl
  WHERE rl.codigo = p_codigo
  FOR SHARE;

  IF v_ronda_id IS NOT NULL THEN
    SELECT re.id, re.anotador_user_id
      INTO v_equipo_id, v_anotador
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
  IF v_estado IS DISTINCT FROM 'en_curso' THEN
    RAISE EXCEPTION 'RONDA_FINALIZED' USING ERRCODE = 'P0002';
  END IF;
  -- IS NOT DISTINCT FROM: con anotador NULL, `=` daría NULL y el IF no cortaría.
  IF NOT (public.is_ronda_manager(v_ronda_id) OR v_anotador IS NOT DISTINCT FROM v_uid) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003';
  END IF;

  -- anotador_nombre lo borra el trigger.
  UPDATE public.ronda_equipos SET anotador_user_id = NULL WHERE id = v_equipo_id AND anotador_user_id IS NOT NULL;

  RETURN jsonb_build_object('estado', 'ok');
END;
$function$;
REVOKE ALL ON FUNCTION public.liberar_equipo_de_ronda(text, uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.liberar_equipo_de_ronda(text, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.reabrir_equipo_de_ronda(p_codigo text, p_equipo_id uuid)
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
  v_equipo_id uuid;
  v_origen text;
  v_anotador uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'sin sesión';
  END IF;

  -- FOR UPDATE como terminar: un reabrir y el «terminar» del último equipo no se cruzan.
  SELECT rl.id, rl.estado, rl.es_demo, rl.admin_mode, rl.creador_id
    INTO v_ronda_id, v_estado, v_es_demo, v_admin_mode, v_creador
  FROM public.rondas_libres rl
  WHERE rl.codigo = p_codigo
  FOR UPDATE;

  IF v_ronda_id IS NOT NULL THEN
    SELECT re.id, re.handicap_origen, re.anotador_user_id
      INTO v_equipo_id, v_origen, v_anotador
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
  IF v_admin_mode IS TRUE THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda de un celular';
  END IF;
  IF v_origen IS DISTINCT FROM 'club' THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'equipo no es de club';
  END IF;
  IF NOT (
    v_anotador IS NOT DISTINCT FROM v_uid
    OR (v_anotador IS NULL AND public.is_ronda_manager(v_ronda_id))
  ) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'equipo_de_otro_anotador';
  END IF;
  IF v_estado IS DISTINCT FROM 'en_curso' THEN
    RAISE EXCEPTION 'RONDA_FINALIZED' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.ronda_equipos SET terminado_at = NULL WHERE id = v_equipo_id AND terminado_at IS NOT NULL;

  RETURN jsonb_build_object('estado', 'ok');
END;
$function$;
REVOKE ALL ON FUNCTION public.reabrir_equipo_de_ronda(text, uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reabrir_equipo_de_ronda(text, uuid) TO authenticated, service_role;
