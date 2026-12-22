-- Pruebas SQL de 20261207210000_miembros_del_torneo (M1: roles, miembros, RPC, guarda de organizer_id, unión al
-- vincular, backfill) con ROLES REALES (anon / authenticated + su JWT), contra el Postgres desechable del check `esquema`.
--
-- Qué exige:
--   · privilegios: has_tournament_permission para anon y authenticated; tournament_access_of solo service_role;
--     add/remove para authenticated y no anon; los clientes no escriben tournament_members;
--   · add/remove: sin members.manage → 42501 sin_permiso; el dueño no es objetivo (es_el_dueno); rol inválido o
--     usuario inexistente → 22023; nadie da ni quita un rol con más permisos que el suyo (rol_superior); tope 4
--     contando al dueño (tope_admins), y un miembro que ya está no suma; en un evento, el hermano lleno también frena;
--   · en un evento de torneos_dos_formatos, invitar y quitar escriben en los dos torneos y exigen members.manage en ambos;
--   · vincular (o cambiar un torneo del vínculo) une los miembros (en conflicto gana torneo_primero) si la unión cabe
--     en el tope (3 pasa, 4 → 23514 tope_admins); desvincular no quita a nadie;
--   · organizer_id: un cliente no lo cambia (ni el dueño); postgres sí;
--   · backfill (el statement que la CLI guardó en supabase_migrations.schema_migrations al aplicar la migración, no
--     una copia): colaboradores de un borrador creado → admin del torneo y de su hermano; idempotente; el dueño no entra.
-- Todo corre en una transacción que termina en ROLLBACK.

BEGIN;

-- ── Ayudas (pg_temp, mueren con la sesión) ───────────────────────────────────────────────────────────────────
CREATE FUNCTION pg_temp.como(p_uid uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
$$;
CREATE FUNCTION pg_temp.debe_fallar(p_sql text, p_estado text, p_hint text, p_caso text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_estado text; v_hint text; v_msg text;
BEGIN
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_estado = RETURNED_SQLSTATE, v_hint = PG_EXCEPTION_HINT, v_msg = MESSAGE_TEXT;
    IF v_estado IS DISTINCT FROM p_estado OR (p_hint IS NOT NULL AND v_hint IS DISTINCT FROM p_hint) THEN
      RAISE EXCEPTION 'FALLA %: se esperaba % %, llegó % % (%)', p_caso, p_estado, p_hint, v_estado, v_hint, v_msg;
    END IF;
    RAISE NOTICE 'OK %', p_caso;
    RETURN;
  END;
  RAISE EXCEPTION 'FALLA %: no falló', p_caso;
END $$;
CREATE FUNCTION pg_temp.miembros(p_tid uuid) RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(right(m.user_id::text, 2) || ':' || m.role, ',' ORDER BY m.user_id), '')
  FROM public.tournament_members m WHERE m.tournament_id = p_tid;
$$;

-- ── Datos (como postgres) ────────────────────────────────────────────────────────────────────────────────────
-- O dueño de T1..T7; A, B, C, D, L, P, Q invitables; X extraño (dueño de TX).
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a9100000-0000-4000-8000-000000000001', 'o-miembros@prueba.test', '{"name":"Dueño"}'),
  ('a9100000-0000-4000-8000-000000000002', 'a-miembros@prueba.test', '{"name":"Admin A"}'),
  ('a9100000-0000-4000-8000-000000000003', 'b-miembros@prueba.test', '{"name":"B"}'),
  ('a9100000-0000-4000-8000-000000000004', 'c-miembros@prueba.test', '{"name":"C"}'),
  ('a9100000-0000-4000-8000-000000000005', 'd-miembros@prueba.test', '{"name":"D"}'),
  ('a9100000-0000-4000-8000-000000000006', 'x-miembros@prueba.test', '{"name":"Extraño"}'),
  ('a9100000-0000-4000-8000-000000000007', 'l-miembros@prueba.test', '{"name":"Lector"}'),
  ('a9100000-0000-4000-8000-000000000008', 'p-miembros@prueba.test', '{"name":"P"}'),
  ('a9100000-0000-4000-8000-000000000009', 'q-miembros@prueba.test', '{"name":"Q"}');
INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status) VALUES
  ('b9100000-0000-4000-8000-000000000001', 'T1', 'miembros-t1', 'a9100000-0000-4000-8000-000000000001', current_date, 'draft'),
  ('b9100000-0000-4000-8000-000000000002', 'T2', 'miembros-t2', 'a9100000-0000-4000-8000-000000000001', current_date, 'draft'),
  ('b9100000-0000-4000-8000-000000000003', 'T3', 'miembros-t3', 'a9100000-0000-4000-8000-000000000001', current_date, 'draft'),
  ('b9100000-0000-4000-8000-000000000004', 'T4', 'miembros-t4', 'a9100000-0000-4000-8000-000000000001', current_date, 'draft'),
  ('b9100000-0000-4000-8000-000000000005', 'T5', 'miembros-t5', 'a9100000-0000-4000-8000-000000000001', current_date, 'draft'),
  ('b9100000-0000-4000-8000-000000000006', 'T6', 'miembros-t6', 'a9100000-0000-4000-8000-000000000001', current_date, 'open'),
  ('b9100000-0000-4000-8000-000000000007', 'T7', 'miembros-t7', 'a9100000-0000-4000-8000-000000000001', current_date, 'open'),
  ('b9100000-0000-4000-8000-000000000009', 'TX', 'miembros-tx', 'a9100000-0000-4000-8000-000000000006', current_date, 'draft');
-- Un rol con menos permisos, para la anti-escalada (solo en esta transacción).
INSERT INTO public.tournament_roles (role, permissions) VALUES ('lector', '{tournament.view,members.manage}');

-- ── Privilegios ──────────────────────────────────────────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT has_function_privilege('anon', 'public.has_tournament_permission(uuid,public.tournament_permission)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.has_tournament_permission(uuid,public.tournament_permission)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.tournament_access_of(uuid,uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.tournament_access_of(uuid,uuid)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.tournament_access_of(uuid,uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.tournament_member_scope(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.add_tournament_member(uuid,uuid,text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.add_tournament_member(uuid,uuid,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.remove_tournament_member(uuid,uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.remove_tournament_member(uuid,uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.tournaments_organizer_id_solo_privilegiado()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.torneos_dos_formatos_unir_miembros()', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALLA: los GRANT de las funciones de miembros no son los esperados';
  END IF;
  IF has_table_privilege('anon', 'public.tournament_members', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.tournament_members', 'SELECT')
     OR has_table_privilege('authenticated', 'public.tournament_members', 'INSERT')
     OR has_table_privilege('authenticated', 'public.tournament_members', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.tournament_members', 'DELETE')
     OR NOT has_table_privilege('service_role', 'public.tournament_members', 'INSERT')
     OR has_table_privilege('anon', 'public.tournament_roles', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.tournament_roles', 'SELECT')
     OR has_table_privilege('authenticated', 'public.tournament_roles', 'INSERT') THEN
    RAISE EXCEPTION 'FALLA: los GRANT de tournament_members / tournament_roles no son los esperados';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.tournament_members'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.tournament_roles'::regclass) THEN
    RAISE EXCEPTION 'FALLA: tournament_members o tournament_roles sin RLS';
  END IF;
  IF (SELECT array_agg(r.role ORDER BY r.role) FROM public.tournament_roles r
      WHERE r.permissions = enum_range(NULL::public.tournament_permission)) IS DISTINCT FROM '{admin,owner}'::text[] THEN
    RAISE EXCEPTION 'FALLA: la semilla no deja owner y admin con todos los permisos';
  END IF;
  RAISE NOTICE 'OK privilegios y semilla';
END $$;

-- ── Backfill (el de la migración, tal como lo aplicó la CLI; T6 y T7 vinculados) ────────────────────────────
INSERT INTO public.torneos_dos_formatos (slug, nombre, organizer_id, torneo_primero, torneo_segundo) VALUES
  ('miembros-evento-67', 'Evento 67', 'a9100000-0000-4000-8000-000000000001', 'b9100000-0000-4000-8000-000000000006', 'b9100000-0000-4000-8000-000000000007');
INSERT INTO public.tournament_drafts (id, owner_id, name, status, tournament_id) VALUES
  ('c9100000-0000-4000-8000-000000000006', 'a9100000-0000-4000-8000-000000000001', 'Borrador T6', 'created', 'b9100000-0000-4000-8000-000000000006');
INSERT INTO public.tournament_draft_collaborators (draft_id, user_id, role, added_by) VALUES
  ('c9100000-0000-4000-8000-000000000006', 'a9100000-0000-4000-8000-000000000001', 'owner', 'a9100000-0000-4000-8000-000000000001'),
  ('c9100000-0000-4000-8000-000000000006', 'a9100000-0000-4000-8000-000000000002', 'collaborator', 'a9100000-0000-4000-8000-000000000001')
ON CONFLICT (draft_id, user_id) DO NOTHING;
DO $$
DECLARE v_backfill text[];
BEGIN
  SELECT array_agg(st) INTO v_backfill
  FROM supabase_migrations.schema_migrations sm, unnest(sm.statements) st
  WHERE sm.version = '20261207210000' AND st ~ 'INSERT INTO public\.tournament_members' AND st ~ 'public\.tournament_drafts';
  IF cardinality(v_backfill) IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION 'FALLA backfill: se esperaba 1 statement en schema_migrations, hay %', cardinality(v_backfill);
  END IF;
  EXECUTE v_backfill[1];
  EXECUTE v_backfill[1];
  IF pg_temp.miembros('b9100000-0000-4000-8000-000000000006') <> '02:admin'
     OR pg_temp.miembros('b9100000-0000-4000-8000-000000000007') <> '02:admin' THEN
    RAISE EXCEPTION 'FALLA backfill: T6=% T7=%', pg_temp.miembros('b9100000-0000-4000-8000-000000000006'),
      pg_temp.miembros('b9100000-0000-4000-8000-000000000007');
  END IF;
  RAISE NOTICE 'OK backfill: el colaborador queda admin del torneo y de su hermano, dos veces = una, sin el dueño';
END $$;

-- ── Tope con el hermano lleno (T7 con 3 filas puestas por una vía privilegiada; T6 con 1) ──────────────────────
INSERT INTO public.tournament_members (tournament_id, user_id, role) VALUES
  ('b9100000-0000-4000-8000-000000000007', 'a9100000-0000-4000-8000-000000000008', 'admin'),
  ('b9100000-0000-4000-8000-000000000007', 'a9100000-0000-4000-8000-000000000009', 'admin');
SET LOCAL ROLE authenticated;
SELECT pg_temp.como('a9100000-0000-4000-8000-000000000001');
DO $$ BEGIN
  PERFORM pg_temp.debe_fallar($q$SELECT public.add_tournament_member('b9100000-0000-4000-8000-000000000006',
    'a9100000-0000-4000-8000-000000000004', 'admin')$q$, '23514', 'tope_admins', 'el hermano del evento está lleno');
  IF pg_temp.miembros('b9100000-0000-4000-8000-000000000006') <> '02:admin' THEN
    RAISE EXCEPTION 'FALLA tope del hermano: T6=%', pg_temp.miembros('b9100000-0000-4000-8000-000000000006');
  END IF;
  RAISE NOTICE 'OK tope: si el hermano del evento está lleno, no entra nadie';
END $$;

-- ── Alta, lectura y negaciones ───────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.como('a9100000-0000-4000-8000-000000000001');
SELECT public.add_tournament_member('b9100000-0000-4000-8000-000000000001', 'a9100000-0000-4000-8000-000000000002', 'admin');
DO $$ BEGIN
  IF pg_temp.miembros('b9100000-0000-4000-8000-000000000001') <> '02:admin' THEN
    RAISE EXCEPTION 'FALLA: el dueño no agregó a A';
  END IF;
  PERFORM pg_temp.debe_fallar($q$INSERT INTO public.tournament_members (tournament_id, user_id, role)
    VALUES ('b9100000-0000-4000-8000-000000000001', 'a9100000-0000-4000-8000-000000000003', 'admin')$q$,
    '42501', NULL, 'un cliente no escribe tournament_members directo');
  PERFORM pg_temp.debe_fallar($q$SELECT public.add_tournament_member('b9100000-0000-4000-8000-000000000001',
    'a9100000-0000-4000-8000-000000000001', 'admin')$q$, '42501', 'es_el_dueno', 'agregar al dueño');
  PERFORM pg_temp.debe_fallar($q$SELECT public.add_tournament_member('b9100000-0000-4000-8000-000000000001',
    'a9100000-0000-4000-8000-000000000003', 'owner')$q$, '22023', 'rol_invalido', 'rol owner');
  PERFORM pg_temp.debe_fallar($q$SELECT public.add_tournament_member('b9100000-0000-4000-8000-000000000001',
    'a9100000-0000-4000-8000-000000000003', 'nada')$q$, '22023', 'rol_invalido', 'rol inexistente');
  PERFORM pg_temp.debe_fallar($q$SELECT public.add_tournament_member('b9100000-0000-4000-8000-000000000001',
    'a9100000-0000-4000-8000-000000000003', NULL)$q$, '22023', 'rol_invalido', 'rol NULL');
  PERFORM pg_temp.debe_fallar($q$SELECT public.add_tournament_member('b9100000-0000-4000-8000-000000000001',
    'a91fffff-0000-4000-8000-000000000003', 'admin')$q$, '22023', 'usuario_no_existe', 'usuario inexistente');
  PERFORM pg_temp.debe_fallar($q$SELECT public.add_tournament_member('b91fffff-0000-4000-8000-000000000001',
    'a9100000-0000-4000-8000-000000000003', 'admin')$q$, '42501', 'sin_permiso', 'torneo inexistente');
  PERFORM pg_temp.debe_fallar($q$UPDATE public.tournaments SET organizer_id = 'a9100000-0000-4000-8000-000000000002'
    WHERE id = 'b9100000-0000-4000-8000-000000000001'$q$, '42501', 'organizer_id_privilegiado', 'el dueño cambia organizer_id');
END $$;

SELECT pg_temp.como('a9100000-0000-4000-8000-000000000006');
DO $$ BEGIN
  PERFORM pg_temp.debe_fallar($q$SELECT public.add_tournament_member('b9100000-0000-4000-8000-000000000001',
    'a9100000-0000-4000-8000-000000000006', 'admin')$q$, '42501', 'sin_permiso', 'un extraño se agrega');
  PERFORM pg_temp.debe_fallar($q$SELECT public.remove_tournament_member('b9100000-0000-4000-8000-000000000001',
    'a9100000-0000-4000-8000-000000000002')$q$, '42501', 'sin_permiso', 'un extraño quita a A');
  IF EXISTS (SELECT 1 FROM public.tournament_members WHERE tournament_id = 'b9100000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'FALLA: un extraño ve los miembros de T1';
  END IF;
  IF public.has_tournament_permission('b9100000-0000-4000-8000-000000000001', 'tournament.view') THEN
    RAISE EXCEPTION 'FALLA: un extraño tiene tournament.view en T1';
  END IF;
  RAISE NOTICE 'OK el extraño no ve ni toca';
END $$;

SELECT pg_temp.como('a9100000-0000-4000-8000-000000000002');
DO $$ BEGIN
  IF pg_temp.miembros('b9100000-0000-4000-8000-000000000001') <> '02:admin'
     OR NOT public.has_tournament_permission('b9100000-0000-4000-8000-000000000001', 'members.manage')
     OR public.has_tournament_permission('b9100000-0000-4000-8000-000000000009', 'tournament.view') THEN
    RAISE EXCEPTION 'FALLA: A no ve su fila o sus permisos no son los de admin';
  END IF;
  PERFORM pg_temp.debe_fallar($q$SELECT public.remove_tournament_member('b9100000-0000-4000-8000-000000000001',
    'a9100000-0000-4000-8000-000000000001')$q$, '42501', 'es_el_dueno', 'un admin quita al dueño');
  RAISE NOTICE 'OK el admin ve a los miembros y no quita al dueño';
END $$;

-- ── Anti-escalada y tope ─────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.como('a9100000-0000-4000-8000-000000000001');
SELECT public.add_tournament_member('b9100000-0000-4000-8000-000000000001', 'a9100000-0000-4000-8000-000000000007', 'lector');
SELECT pg_temp.como('a9100000-0000-4000-8000-000000000007');
DO $$ BEGIN
  PERFORM pg_temp.debe_fallar($q$SELECT public.add_tournament_member('b9100000-0000-4000-8000-000000000001',
    'a9100000-0000-4000-8000-000000000003', 'admin')$q$, '42501', 'rol_superior', 'un lector da admin');
  PERFORM pg_temp.debe_fallar($q$SELECT public.remove_tournament_member('b9100000-0000-4000-8000-000000000001',
    'a9100000-0000-4000-8000-000000000002')$q$, '42501', 'rol_superior', 'un lector quita a un admin');
  PERFORM pg_temp.debe_fallar($q$SELECT public.add_tournament_member('b9100000-0000-4000-8000-000000000001',
    'a9100000-0000-4000-8000-000000000002', 'lector')$q$, '42501', 'rol_superior', 'un lector baja a un admin');
END $$;
SELECT public.add_tournament_member('b9100000-0000-4000-8000-000000000001', 'a9100000-0000-4000-8000-000000000003', 'lector');
-- T1: dueño + A + L + B = 4.
DO $$ BEGIN
  PERFORM pg_temp.debe_fallar($q$SELECT public.add_tournament_member('b9100000-0000-4000-8000-000000000001',
    'a9100000-0000-4000-8000-000000000004', 'lector')$q$, '23514', 'tope_admins', 'quinta persona');
  PERFORM public.add_tournament_member('b9100000-0000-4000-8000-000000000001', 'a9100000-0000-4000-8000-000000000003', 'lector');
  IF pg_temp.miembros('b9100000-0000-4000-8000-000000000001') <> '02:admin,03:lector,07:lector' THEN
    RAISE EXCEPTION 'FALLA tope: T1=%', pg_temp.miembros('b9100000-0000-4000-8000-000000000001');
  END IF;
  RAISE NOTICE 'OK tope: la quinta persona no entra; repetir a quien ya está no suma';
END $$;
SELECT pg_temp.como('a9100000-0000-4000-8000-000000000002');
SELECT public.remove_tournament_member('b9100000-0000-4000-8000-000000000001', 'a9100000-0000-4000-8000-000000000003');
SELECT public.remove_tournament_member('b9100000-0000-4000-8000-000000000001', 'a9100000-0000-4000-8000-000000000003');
SELECT public.add_tournament_member('b9100000-0000-4000-8000-000000000001', 'a9100000-0000-4000-8000-000000000007', 'admin');
DO $$ BEGIN
  IF pg_temp.miembros('b9100000-0000-4000-8000-000000000001') <> '02:admin,07:admin' THEN
    RAISE EXCEPTION 'FALLA: el admin no quitó a B (dos veces) ni subió a L: T1=%', pg_temp.miembros('b9100000-0000-4000-8000-000000000001');
  END IF;
  RAISE NOTICE 'OK el admin quita (idempotente) y cambia roles dentro de los suyos';
END $$;

-- ── Evento de dos formatos: invitar y quitar escriben en ambos ───────────────────────────────────────────────
SELECT pg_temp.como('a9100000-0000-4000-8000-000000000001');
INSERT INTO public.torneos_dos_formatos (slug, nombre, organizer_id, torneo_primero, torneo_segundo) VALUES
  ('miembros-evento-23', 'Evento 23', 'a9100000-0000-4000-8000-000000000001', 'b9100000-0000-4000-8000-000000000002', 'b9100000-0000-4000-8000-000000000003');
SELECT public.add_tournament_member('b9100000-0000-4000-8000-000000000003', 'a9100000-0000-4000-8000-000000000002', 'admin');
DO $$ BEGIN
  IF pg_temp.miembros('b9100000-0000-4000-8000-000000000002') <> '02:admin'
     OR pg_temp.miembros('b9100000-0000-4000-8000-000000000003') <> '02:admin' THEN
    RAISE EXCEPTION 'FALLA evento: invitar no escribió en los dos';
  END IF;
END $$;
RESET ROLE;
DELETE FROM public.tournament_members WHERE tournament_id = 'b9100000-0000-4000-8000-000000000003';
SET LOCAL ROLE authenticated;
SELECT pg_temp.como('a9100000-0000-4000-8000-000000000002');
DO $$ BEGIN
  PERFORM pg_temp.debe_fallar($q$SELECT public.add_tournament_member('b9100000-0000-4000-8000-000000000002',
    'a9100000-0000-4000-8000-000000000003', 'admin')$q$, '42501', 'sin_permiso', 'admin de uno solo de los dos');
END $$;
SELECT pg_temp.como('a9100000-0000-4000-8000-000000000001');
SELECT public.add_tournament_member('b9100000-0000-4000-8000-000000000002', 'a9100000-0000-4000-8000-000000000003', 'admin');
SELECT public.remove_tournament_member('b9100000-0000-4000-8000-000000000003', 'a9100000-0000-4000-8000-000000000003');
DO $$ BEGIN
  IF pg_temp.miembros('b9100000-0000-4000-8000-000000000002') <> '02:admin'
     OR pg_temp.miembros('b9100000-0000-4000-8000-000000000003') <> '' THEN
    RAISE EXCEPTION 'FALLA evento: quitar no sacó de los dos (T2=%, T3=%)', pg_temp.miembros('b9100000-0000-4000-8000-000000000002'),
      pg_temp.miembros('b9100000-0000-4000-8000-000000000003');
  END IF;
  RAISE NOTICE 'OK evento: invitar y quitar escriben en los dos; exige members.manage en ambos';
END $$;
DELETE FROM public.torneos_dos_formatos WHERE slug = 'miembros-evento-23';
DO $$ BEGIN
  IF pg_temp.miembros('b9100000-0000-4000-8000-000000000002') <> '02:admin' THEN
    RAISE EXCEPTION 'FALLA: desvincular quitó miembros';
  END IF;
  RAISE NOTICE 'OK desvincular no quita a nadie';
END $$;

-- ── Vincular une los miembros (gana torneo_primero) ──────────────────────────────────────────────────────────
RESET ROLE;
INSERT INTO public.tournament_members (tournament_id, user_id, role) VALUES
  ('b9100000-0000-4000-8000-000000000004', 'a9100000-0000-4000-8000-000000000008', 'admin'),
  ('b9100000-0000-4000-8000-000000000004', 'a9100000-0000-4000-8000-000000000007', 'lector'),
  ('b9100000-0000-4000-8000-000000000005', 'a9100000-0000-4000-8000-000000000009', 'admin'),
  ('b9100000-0000-4000-8000-000000000005', 'a9100000-0000-4000-8000-000000000007', 'admin'),
  ('b9100000-0000-4000-8000-000000000005', 'a9100000-0000-4000-8000-000000000003', 'admin');
SET LOCAL ROLE authenticated;
SELECT pg_temp.como('a9100000-0000-4000-8000-000000000001');
-- Unión de 4 (07, 08, 09, 03): no se vincula.
SELECT pg_temp.debe_fallar($q$INSERT INTO public.torneos_dos_formatos (slug, nombre, organizer_id, torneo_primero, torneo_segundo)
  VALUES ('miembros-evento-45', 'Evento 45', 'a9100000-0000-4000-8000-000000000001', 'b9100000-0000-4000-8000-000000000004',
          'b9100000-0000-4000-8000-000000000005')$q$, '23514', 'tope_admins', 'vincular con una unión de 4 miembros');
RESET ROLE;
DELETE FROM public.tournament_members
WHERE tournament_id = 'b9100000-0000-4000-8000-000000000005' AND user_id = 'a9100000-0000-4000-8000-000000000003';
SET LOCAL ROLE authenticated;
-- Unión de 3: se vincula.
INSERT INTO public.torneos_dos_formatos (slug, nombre, organizer_id, torneo_primero, torneo_segundo) VALUES
  ('miembros-evento-45', 'Evento 45', 'a9100000-0000-4000-8000-000000000001', 'b9100000-0000-4000-8000-000000000004', 'b9100000-0000-4000-8000-000000000005');
DO $$ BEGIN
  IF pg_temp.miembros('b9100000-0000-4000-8000-000000000004') <> '07:lector,08:admin,09:admin'
     OR pg_temp.miembros('b9100000-0000-4000-8000-000000000005') <> '07:lector,08:admin,09:admin' THEN
    RAISE EXCEPTION 'FALLA vincular: T4=% T5=%', pg_temp.miembros('b9100000-0000-4000-8000-000000000004'),
      pg_temp.miembros('b9100000-0000-4000-8000-000000000005');
  END IF;
  RAISE NOTICE 'OK vincular une los miembros y el rol de torneo_primero gana';
END $$;
-- Cambiar el segundo torneo del vínculo (T5 → T3, vacío) también une.
UPDATE public.torneos_dos_formatos SET torneo_segundo = 'b9100000-0000-4000-8000-000000000003' WHERE slug = 'miembros-evento-45';
DO $$ BEGIN
  IF pg_temp.miembros('b9100000-0000-4000-8000-000000000003') <> '07:lector,08:admin,09:admin' THEN
    RAISE EXCEPTION 'FALLA cambiar el vínculo no unió: T3=%', pg_temp.miembros('b9100000-0000-4000-8000-000000000003');
  END IF;
  RAISE NOTICE 'OK cambiar un torneo del vínculo une los miembros';
END $$;
-- T3 → T2 (02:admin): la unión sería 4.
SELECT pg_temp.debe_fallar($q$UPDATE public.torneos_dos_formatos SET torneo_segundo = 'b9100000-0000-4000-8000-000000000002'
  WHERE slug = 'miembros-evento-45'$q$, '23514', 'tope_admins', 'cambiar el vínculo a una unión de 4 miembros');

-- ── organizer_id: postgres sí lo cambia ──────────────────────────────────────────────────────────────────────
RESET ROLE;
SAVEPOINT dueno;
UPDATE public.tournaments SET organizer_id = 'a9100000-0000-4000-8000-000000000002' WHERE id = 'b9100000-0000-4000-8000-000000000001';
ROLLBACK TO SAVEPOINT dueno;
DO $$ BEGIN RAISE NOTICE 'OK organizer_id: la vía privilegiada lo cambia'; END $$;

ROLLBACK;
