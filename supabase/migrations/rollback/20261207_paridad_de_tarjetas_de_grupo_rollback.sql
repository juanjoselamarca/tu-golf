-- Rollback de 20261207230000_paridad_de_tarjetas_de_grupo.sql: restaura textualmente las policies y funciones previas
-- (decide rondas_libres.creador_id = auth.uid()) y borra is_ronda_manager y la guarda del creador. Va antes del rollback de M2.

DROP POLICY IF EXISTS "manage_match_pairings" ON public.match_pairings;
create policy "manage_match_pairings" on "public"."match_pairings" as permissive for all to public using ((EXISTS ( SELECT 1
   FROM public.rondas_libres r
  WHERE ((r.id = match_pairings.ronda_id) AND (r.creador_id = auth.uid())))));

DROP POLICY IF EXISTS "manage_ronda_equipo_jugadores" ON public.ronda_equipo_jugadores;
create policy "manage_ronda_equipo_jugadores" on "public"."ronda_equipo_jugadores" as permissive for all to public using ((EXISTS ( SELECT 1
   FROM (public.ronda_equipos e
     JOIN public.rondas_libres r ON ((r.id = e.ronda_id)))
  WHERE ((e.id = ronda_equipo_jugadores.equipo_id) AND (r.creador_id = auth.uid())))));

DROP POLICY IF EXISTS "manage_ronda_equipos" ON public.ronda_equipos;
create policy "manage_ronda_equipos" on "public"."ronda_equipos" as permissive for all to public using ((EXISTS ( SELECT 1
   FROM public.rondas_libres r
  WHERE ((r.id = ronda_equipos.ronda_id) AND (r.creador_id = auth.uid())))));

DROP POLICY IF EXISTS "gestionar_jugadores" ON public.ronda_libre_jugadores;
create policy "gestionar_jugadores" on "public"."ronda_libre_jugadores" as permissive for all to public using ((EXISTS ( SELECT 1
   FROM public.rondas_libres r
  WHERE ((r.id = ronda_libre_jugadores.ronda_id) AND (r.creador_id = auth.uid())))));

DROP POLICY IF EXISTS "actualizar_ronda" ON public.rondas_libres;
create policy "actualizar_ronda" on "public"."rondas_libres" as permissive for update to public using ((auth.uid() = creador_id));

DROP POLICY IF EXISTS "eliminar_ronda" ON public.rondas_libres;
create policy "eliminar_ronda" on "public"."rondas_libres" as permissive for delete to "authenticated" using ((auth.uid() = creador_id));

CREATE OR REPLACE FUNCTION public.puede_anotar_ronda(p_ronda_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (
    -- creador o marcador designado (admin_mode: admin_user_id anota por todos)
    EXISTS (SELECT 1 FROM public.rondas_libres r
            WHERE r.id = p_ronda_id
              AND (r.creador_id = auth.uid() OR r.admin_user_id = auth.uid()))
    OR EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j
               WHERE j.ronda_id = p_ronda_id AND j.user_id = auth.uid())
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
  IF NOT (v_creador IS NOT DISTINCT FROM v_uid OR v_anotador IS NOT DISTINCT FROM v_uid) THEN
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
    OR (v_anotador IS NULL AND v_creador IS NOT DISTINCT FROM v_uid)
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

DROP TRIGGER IF EXISTS rondas_libres_creador_solo_servidor ON public.rondas_libres;
DROP FUNCTION IF EXISTS public.rondas_libres_creador_solo_servidor();
DROP FUNCTION IF EXISTS public.is_ronda_manager(uuid);
DROP INDEX IF EXISTS public.idx_tournament_groups_ronda_libre;
