-- Miembros del torneo con roles y permisos (M1 de docs/superpowers/plans/2026-12-07-miembros-del-torneo.md). Aditiva:
-- ninguna policy ni función existente cambia; eso es M2 (20261207220000) y M3 (20261207230000).
--
-- Problema: un colaborador del borrador perdía todo acceso al crearse el torneo; no existe co-organizador de un torneo
-- creado.
--
-- Qué agrega:
--   · tournament_permission (enum) y tournament_roles (rol → permisos). El mapa vive solo aquí: los chequeos preguntan
--     por permiso, nunca por rol. Semilla: 'owner' y 'admin' con todos. Un permiso nuevo: ALTER TYPE ... ADD VALUE en
--     una migración y su uso recién en la siguiente.
--   · tournament_members: el dueño (tournaments.organizer_id) no tiene fila; su rol es 'owner' implícito. Los clientes
--     solo leen; escriben add_tournament_member / remove_tournament_member.
--   · tournament_access_of(torneo, usuario) → (rol, permisos): la única resolución, dueño primero. Solo service_role.
--   · has_tournament_permission(torneo, permiso) con auth.uid(): la usan las policies y las RPC.
--   · add/remove_tournament_member: exigen members.manage; anti-escalada (el rol nuevo y el actual del objetivo ⊆ los
--     permisos del actor); el dueño no es objetivo; tope 4 personas contando al dueño; en un evento de
--     torneos_dos_formatos aplican a los dos torneos y exigen members.manage en ambos.
--   · Guarda: tournaments.organizer_id solo cambia por una vía privilegiada (service_role o conexión directa).
--   · Vincular dos torneos en torneos_dos_formatos (o cambiar uno del vínculo) une sus miembros (en conflicto de rol
--     gana torneo_primero). Desvincular no quita a nadie. El tope al vincular lo exige la coherencia (M2).
--   · Backfill: los colaboradores de un borrador ya creado pasan a 'admin' del torneo (y de su hermano si ya está
--     vinculado). En prod, 07-dic-2026: 1 torneo, 1 fila.
--
-- Candados: add/remove y el vínculo (torneos_dos_formatos_coherencia) toman pg_advisory_xact_lock sobre la misma llave
-- por torneo (hashtextextended(torneo::text, 0)), siempre en orden (menor, mayor): el tope y la unión se serializan
-- sin deadlock.
--
-- Rollback: supabase/migrations/rollback/20261207_miembros_del_torneo_rollback.sql

DO $$ BEGIN
  CREATE TYPE public.tournament_permission AS ENUM (
    'tournament.view', 'tournament.edit', 'tournament.delete', 'players.manage', 'groups.manage', 'play.run',
    'members.manage'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ── Roles ─────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.tournament_roles (
  role text PRIMARY KEY,
  permissions public.tournament_permission[] NOT NULL
);
INSERT INTO public.tournament_roles (role, permissions) VALUES
  ('owner', enum_range(NULL::public.tournament_permission)),
  ('admin', enum_range(NULL::public.tournament_permission))
ON CONFLICT (role) DO NOTHING;

ALTER TABLE public.tournament_roles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Roles de torneo visibles" ON public.tournament_roles;
CREATE POLICY "Roles de torneo visibles" ON public.tournament_roles FOR SELECT TO authenticated USING (true);
REVOKE ALL ON TABLE public.tournament_roles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.tournament_roles TO authenticated, service_role;

-- ── Miembros ──────────────────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.tournament_members (
  tournament_id uuid NOT NULL REFERENCES public.tournaments (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  role text NOT NULL REFERENCES public.tournament_roles (role),
  added_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tournament_id, user_id),
  CONSTRAINT tournament_members_role_no_owner CHECK (role <> 'owner')
);
CREATE INDEX IF NOT EXISTS tournament_members_user_id_idx ON public.tournament_members (user_id);
ALTER TABLE public.tournament_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tournament_members FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.tournament_members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.tournament_members TO service_role;

-- Tope de miembros por torneo: filas de tournament_members (el dueño no tiene fila), o sea 4 personas con él. Lo usan
-- add_tournament_member y la coherencia de torneos_dos_formatos (M2).
CREATE OR REPLACE FUNCTION public.tournament_member_cap()
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT 3;
$function$;
REVOKE ALL ON FUNCTION public.tournament_member_cap() FROM PUBLIC, anon, authenticated;

-- ── Resolución rol → permisos ─────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.tournament_access_of(p_tournament_id uuid, p_user_id uuid)
RETURNS TABLE (role text, permissions public.tournament_permission[])
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT r.role, r.permissions
  FROM public.tournaments t
  INNER JOIN public.tournament_roles r ON r.role = CASE
    WHEN t.organizer_id = p_user_id THEN 'owner'
    ELSE (SELECT m.role FROM public.tournament_members m WHERE m.tournament_id = t.id AND m.user_id = p_user_id)
  END
  WHERE t.id = p_tournament_id AND p_user_id IS NOT NULL;
$function$;
-- Recibe cualquier usuario: los clientes no la llaman (verían el rol de otros); la usan las funciones de abajo y el
-- servidor con service_role.
REVOKE ALL ON FUNCTION public.tournament_access_of(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tournament_access_of(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.has_tournament_permission(p_tournament_id uuid, p_permission public.tournament_permission)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.tournament_access_of(p_tournament_id, auth.uid()) a WHERE p_permission = ANY (a.permissions)
  );
$function$;
-- anon también: las policies de tablas `to public` la evalúan con su rol (y da false).
REVOKE ALL ON FUNCTION public.has_tournament_permission(uuid, public.tournament_permission) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_tournament_permission(uuid, public.tournament_permission) TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "Miembros visibles para el torneo" ON public.tournament_members;
CREATE POLICY "Miembros visibles para el torneo" ON public.tournament_members FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_tournament_permission(tournament_id, 'tournament.view'));

-- ── Alta y baja de miembros ───────────────────────────────────────────────────────────────────────────────────
-- Torneos a los que aplica una alta o baja: el torneo y, si está en un evento de torneos_dos_formatos, su hermano.
-- Los deja con candado en orden (menor, mayor), la misma llave que el vínculo, y exige members.manage en todos.
-- Si entre leer el hermano y tomar los candados se confirmó un vínculo nuevo, su candado habría que pedirlo fuera de
-- orden (un pg_advisory_xact_lock no se suelta antes del fin de la transacción): falla con 40001 y el cliente
-- reintenta. Un vínculo que se deshizo en ese intervalo no molesta: sus candados ya están tomados.
CREATE OR REPLACE FUNCTION public.tournament_member_scope(p_tournament_id uuid)
RETURNS uuid[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tomados uuid[];
  v_torneos uuid[];
  v_tid uuid;
BEGIN
  -- Dos lecturas: la primera decide qué candados tomar (en orden); la segunda, ya con ellos, es la que vale.
  LOOP
    SELECT COALESCE(array_agg(x.tid ORDER BY x.tid), '{}') INTO v_torneos FROM (
      SELECT p_tournament_id AS tid
      UNION
      SELECT CASE WHEN e.torneo_primero = p_tournament_id THEN e.torneo_segundo ELSE e.torneo_primero END
      FROM public.torneos_dos_formatos e WHERE p_tournament_id IN (e.torneo_primero, e.torneo_segundo)
    ) x WHERE x.tid IS NOT NULL;
    EXIT WHEN v_tomados IS NOT NULL;
    v_tomados := v_torneos;
    FOREACH v_tid IN ARRAY v_tomados LOOP
      PERFORM pg_advisory_xact_lock(hashtextextended(v_tid::text, 0));
    END LOOP;
  END LOOP;

  IF v_torneos = '{}' OR EXISTS (
    SELECT 1 FROM unnest(v_torneos) AS u(tid) WHERE NOT public.has_tournament_permission(u.tid, 'members.manage')
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501', HINT = 'sin_permiso';
  END IF;
  IF NOT v_torneos <@ v_tomados THEN
    RAISE EXCEPTION 'CONFLICT' USING ERRCODE = '40001', HINT = 'vinculo_cambio';
  END IF;
  RETURN v_torneos;
END;
$function$;
REVOKE ALL ON FUNCTION public.tournament_member_scope(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.add_tournament_member(p_tournament_id uuid, p_user_id uuid, p_role text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_torneos uuid[] := public.tournament_member_scope(p_tournament_id);
  v_nuevos public.tournament_permission[];
BEGIN
  SELECT r.permissions INTO v_nuevos FROM public.tournament_roles r WHERE r.role = p_role AND r.role <> 'owner';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_INPUT' USING ERRCODE = '22023', HINT = 'rol_invalido';
  END IF;
  IF p_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_user_id) THEN
    RAISE EXCEPTION 'INVALID_INPUT' USING ERRCODE = '22023', HINT = 'usuario_no_existe';
  END IF;
  IF EXISTS (SELECT 1 FROM public.tournaments t WHERE t.id = ANY (v_torneos) AND t.organizer_id = p_user_id) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501', HINT = 'es_el_dueno';
  END IF;
  -- Anti-escalada: nadie da (ni cambia a alguien que tiene) permisos que él no tiene.
  IF EXISTS (
    SELECT 1 FROM unnest(v_torneos) AS u(tid)
    LEFT JOIN public.tournament_access_of(u.tid, v_uid) mio ON true
    LEFT JOIN public.tournament_members m ON m.tournament_id = u.tid AND m.user_id = p_user_id
    LEFT JOIN public.tournament_roles actual ON actual.role = m.role
    WHERE mio.permissions IS NULL OR NOT v_nuevos <@ mio.permissions OR NOT COALESCE(actual.permissions <@ mio.permissions, true)
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501', HINT = 'rol_superior';
  END IF;
  -- Tope: 4 personas contando al dueño. Un cambio de rol de quien ya es miembro no suma.
  IF EXISTS (
    SELECT 1 FROM unnest(v_torneos) AS u(tid)
    WHERE NOT EXISTS (SELECT 1 FROM public.tournament_members m WHERE m.tournament_id = u.tid AND m.user_id = p_user_id)
      AND (SELECT count(*) FROM public.tournament_members m WHERE m.tournament_id = u.tid) >= public.tournament_member_cap()
  ) THEN
    RAISE EXCEPTION 'TOPE_ADMINS' USING ERRCODE = '23514', HINT = 'tope_admins';
  END IF;

  INSERT INTO public.tournament_members (tournament_id, user_id, role, added_by)
  SELECT u.tid, p_user_id, p_role, v_uid FROM unnest(v_torneos) AS u(tid)
  ON CONFLICT (tournament_id, user_id) DO UPDATE SET role = EXCLUDED.role
    WHERE public.tournament_members.role IS DISTINCT FROM EXCLUDED.role;
END;
$function$;
REVOKE ALL ON FUNCTION public.add_tournament_member(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_tournament_member(uuid, uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.remove_tournament_member(p_tournament_id uuid, p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_torneos uuid[] := public.tournament_member_scope(p_tournament_id);
BEGIN
  IF EXISTS (SELECT 1 FROM public.tournaments t WHERE t.id = ANY (v_torneos) AND t.organizer_id = p_user_id) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501', HINT = 'es_el_dueno';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.tournament_members m
    INNER JOIN public.tournament_roles actual ON actual.role = m.role
    LEFT JOIN public.tournament_access_of(m.tournament_id, v_uid) mio ON true
    WHERE m.tournament_id = ANY (v_torneos) AND m.user_id = p_user_id
      AND (mio.permissions IS NULL OR NOT actual.permissions <@ mio.permissions)
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501', HINT = 'rol_superior';
  END IF;

  DELETE FROM public.tournament_members m WHERE m.tournament_id = ANY (v_torneos) AND m.user_id = p_user_id;
END;
$function$;
REVOKE ALL ON FUNCTION public.remove_tournament_member(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_tournament_member(uuid, uuid) TO authenticated, service_role;

-- ── organizer_id solo por vía privilegiada ────────────────────────────────────────────────────────────────────
-- Con miembros, la policy de UPDATE deja pasar a un admin: sin esta guarda podría ponerse como dueño. Mismo patrón que
-- guard_tournament_drafts_owner_change (20261026000000), pero la vía privilegiada se mira por current_user (trigger sin
-- SECURITY DEFINER: el rol de la sentencia) y no por session_user: equivale para PostgREST (anon/authenticated vs
-- service_role) y se puede probar en scripts/ci/pruebas-sql, que conecta como postgres. Ninguna función SECURITY
-- DEFINER escribe tournaments hoy; la que lo haga hereda la vía privilegiada y responde por su propio chequeo.
CREATE OR REPLACE FUNCTION public.tournaments_organizer_id_solo_privilegiado()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.organizer_id IS DISTINCT FROM OLD.organizer_id
     AND current_user IN ('anon', 'authenticated') THEN
    RAISE EXCEPTION 'FORBIDDEN: el dueño del torneo solo se cambia por una vía privilegiada'
      USING ERRCODE = '42501', HINT = 'organizer_id_privilegiado';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.tournaments_organizer_id_solo_privilegiado() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS tournaments_organizer_id_solo_privilegiado ON public.tournaments;
CREATE TRIGGER tournaments_organizer_id_solo_privilegiado
  BEFORE UPDATE OF organizer_id ON public.tournaments
  FOR EACH ROW EXECUTE FUNCTION public.tournaments_organizer_id_solo_privilegiado();

-- ── Vincular une los miembros ─────────────────────────────────────────────────────────────────────────────────
-- Corre bajo los candados que tomó torneos_dos_formatos_coherencia (BEFORE) sobre los dos torneos. También al cambiar
-- uno de los torneos del vínculo: el torneo que entra recibe los miembros (y el tope lo revisó la coherencia).
CREATE OR REPLACE FUNCTION public.torneos_dos_formatos_unir_miembros()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  -- Primero los de torneo_primero en el segundo (su rol pisa); después los que solo estaban en el segundo.
  INSERT INTO public.tournament_members (tournament_id, user_id, role, added_by)
  SELECT NEW.torneo_segundo, m.user_id, m.role, m.added_by
  FROM public.tournament_members m WHERE m.tournament_id = NEW.torneo_primero
  ON CONFLICT (tournament_id, user_id) DO UPDATE SET role = EXCLUDED.role
    WHERE public.tournament_members.role IS DISTINCT FROM EXCLUDED.role;
  INSERT INTO public.tournament_members (tournament_id, user_id, role, added_by)
  SELECT NEW.torneo_primero, m.user_id, m.role, m.added_by
  FROM public.tournament_members m WHERE m.tournament_id = NEW.torneo_segundo
  ON CONFLICT (tournament_id, user_id) DO NOTHING;
  RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION public.torneos_dos_formatos_unir_miembros() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS torneos_dos_formatos_unir_miembros ON public.torneos_dos_formatos;
CREATE TRIGGER torneos_dos_formatos_unir_miembros
  AFTER INSERT OR UPDATE OF torneo_primero, torneo_segundo ON public.torneos_dos_formatos
  FOR EACH ROW EXECUTE FUNCTION public.torneos_dos_formatos_unir_miembros();

-- ── Backfill ──────────────────────────────────────────────────────────────────────────────────────────────────
INSERT INTO public.tournament_members (tournament_id, user_id, role, added_by)
SELECT x.tid, c.user_id, 'admin', c.added_by
FROM public.tournament_drafts d
INNER JOIN public.tournaments t ON t.id = d.tournament_id
INNER JOIN public.tournament_draft_collaborators c ON c.draft_id = d.id AND c.user_id <> t.organizer_id
CROSS JOIN LATERAL (
  SELECT d.tournament_id AS tid
  UNION
  SELECT CASE WHEN e.torneo_primero = d.tournament_id THEN e.torneo_segundo ELSE e.torneo_primero END
  FROM public.torneos_dos_formatos e WHERE d.tournament_id IN (e.torneo_primero, e.torneo_segundo)
) x
ON CONFLICT (tournament_id, user_id) DO NOTHING;
