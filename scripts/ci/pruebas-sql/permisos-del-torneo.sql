-- Pruebas SQL de 20261207220000_permisos_del_torneo_en_policies_y_funciones (M2: las policies y funciones del
-- organizador preguntan por permiso) con ROLES REALES (anon / authenticated + su JWT), contra el Postgres desechable
-- del check `esquema`.
--
-- Qué exige:
--   · un admin ve y edita un torneo en borrador, gestiona categorías, grupos, inscritos y premios; un extraño no ve el
--     borrador ni escribe nada; anon sigue viendo solo los públicos;
--   · un admin no cambia organizer_id (guarda de M1);
--   · golpes tardíos y cambiar el anotador: el admin pasa; el extraño, P0003 'solo el organizador';
--   · torneos_dos_formatos: vincula quien tiene tournament.edit y members.manage en los dos (organizer_id sigue siendo
--     el dueño de ambos); sin uno de los dos torneos o sin members.manage → 42501 torneo_ajeno; desvincular exige
--     tournament.edit en ambos;
--   · tournament_ids_with_permission: los torneos del dueño y del miembro, vacío sin sesión;
--   · el dueño sin miembros, igual que antes: crea un borrador con RETURNING, lo ve y edita, gestiona sus categorías,
--     grupos e inscritos; un ajeno no.
-- Todo corre en una transacción que termina en ROLLBACK.

BEGIN;

CREATE FUNCTION pg_temp.como(p_uid uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
$$;
CREATE FUNCTION pg_temp.debe_fallar(p_sql text, p_estado text, p_detalle text, p_caso text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_estado text; v_hint text; v_detalle text; v_msg text;
BEGIN
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_estado = RETURNED_SQLSTATE, v_hint = PG_EXCEPTION_HINT, v_detalle = PG_EXCEPTION_DETAIL,
                            v_msg = MESSAGE_TEXT;
    IF v_estado IS DISTINCT FROM p_estado
       OR (p_detalle IS NOT NULL AND p_detalle IS DISTINCT FROM v_hint AND p_detalle IS DISTINCT FROM v_detalle) THEN
      RAISE EXCEPTION 'FALLA %: se esperaba % %, llegó % % % (%)', p_caso, p_estado, p_detalle, v_estado, v_hint, v_detalle, v_msg;
    END IF;
    RAISE NOTICE 'OK %', p_caso;
    RETURN;
  END;
  RAISE EXCEPTION 'FALLA %: no falló', p_caso;
END $$;

-- ── Datos (como postgres) ────────────────────────────────────────────────────────────────────────────────────
-- O dueño de T1 y T2 (borradores); A admin de los dos; S admin solo de T1; E 'editor' (sin members.manage) de los
-- dos; X extraño (dueño de TX); B anotador; P inscrito.
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a9200000-0000-4000-8000-000000000001', 'o-permisos@prueba.test', '{"name":"Dueño"}'),
  ('a9200000-0000-4000-8000-000000000002', 'a-permisos@prueba.test', '{"name":"Admin A"}'),
  ('a9200000-0000-4000-8000-000000000003', 's-permisos@prueba.test', '{"name":"Admin solo T1"}'),
  ('a9200000-0000-4000-8000-000000000004', 'e-permisos@prueba.test', '{"name":"Editor"}'),
  ('a9200000-0000-4000-8000-000000000005', 'x-permisos@prueba.test', '{"name":"Extraño"}'),
  ('a9200000-0000-4000-8000-000000000006', 'b-permisos@prueba.test', '{"name":"Anotador"}'),
  ('a9200000-0000-4000-8000-000000000007', 'p-permisos@prueba.test', '{"name":"Inscrito"}');
INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status) VALUES
  ('b9200000-0000-4000-8000-000000000001', 'T1', 'permisos-t1', 'a9200000-0000-4000-8000-000000000001', current_date, 'draft'),
  ('b9200000-0000-4000-8000-000000000002', 'T2', 'permisos-t2', 'a9200000-0000-4000-8000-000000000001', current_date, 'draft'),
  ('b9200000-0000-4000-8000-000000000009', 'TX', 'permisos-tx', 'a9200000-0000-4000-8000-000000000005', current_date, 'draft');
INSERT INTO public.tournament_roles (role, permissions) VALUES ('editor', '{tournament.view,tournament.edit}');
INSERT INTO public.tournament_members (tournament_id, user_id, role) VALUES
  ('b9200000-0000-4000-8000-000000000001', 'a9200000-0000-4000-8000-000000000002', 'admin'),
  ('b9200000-0000-4000-8000-000000000002', 'a9200000-0000-4000-8000-000000000002', 'admin'),
  ('b9200000-0000-4000-8000-000000000001', 'a9200000-0000-4000-8000-000000000003', 'admin'),
  ('b9200000-0000-4000-8000-000000000001', 'a9200000-0000-4000-8000-000000000004', 'editor'),
  ('b9200000-0000-4000-8000-000000000002', 'a9200000-0000-4000-8000-000000000004', 'editor');
-- Tarjeta de torneo de T1 con anotador B.
INSERT INTO public.rondas_libres (id, codigo, course_name, fecha, creador_id, formato_juego, modo_juego, holes, estado,
                                  admin_mode, admin_user_id, anotador_turno, anotadores_previos) VALUES
  ('c9200000-0000-4000-8000-000000000001', 'PERM01', 'Cancha', current_date, 'a9200000-0000-4000-8000-000000000001',
   'stroke_play', 'gross', 18, 'en_curso', true, 'a9200000-0000-4000-8000-000000000006', 1, '{}');
INSERT INTO public.tournament_groups (id, tournament_id, name, ronda_libre_id, anotador_user_id, sort_order) VALUES
  ('d9200000-0000-4000-8000-000000000001', 'b9200000-0000-4000-8000-000000000001', 'Salida 1',
   'c9200000-0000-4000-8000-000000000001', 'a9200000-0000-4000-8000-000000000006', 1);
INSERT INTO public.tournament_prizes (id, tournament_id, type, description) VALUES
  ('e9200000-0000-4000-8000-000000000001', 'b9200000-0000-4000-8000-000000000001', 'general', 'Copa');

-- ── Privilegios ──────────────────────────────────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT has_function_privilege('anon', 'public.tournament_ids_with_permission(public.tournament_permission)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.tournament_ids_with_permission(public.tournament_permission)', 'EXECUTE')
     OR NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.tournament_ids_with_permission(public.tournament_permission)'::regprocedure)
     OR has_function_privilege('anon', 'public.golpes_tardios_del_torneo(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.cambiar_anotador_de_grupo(uuid,uuid,uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.torneos_dos_formatos_coherencia()', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALLA privilegios de M2';
  END IF;
  RAISE NOTICE 'OK privilegios';
END $$;

-- ── Ver y editar ─────────────────────────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.tournaments WHERE slug LIKE 'permisos-%')
     OR cardinality(public.tournament_ids_with_permission('tournament.view')) <> 0 THEN
    RAISE EXCEPTION 'FALLA anon ve un borrador';
  END IF;
  RAISE NOTICE 'OK anon no ve borradores';
END $$;

RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT pg_temp.como('a9200000-0000-4000-8000-000000000002');
DO $$
DECLARE v_n int;
BEGIN
  IF (SELECT count(*) FROM public.tournaments WHERE slug IN ('permisos-t1', 'permisos-t2')) <> 2
     OR (SELECT count(*) FROM public.tournaments WHERE slug = 'permisos-tx') <> 0 THEN
    RAISE EXCEPTION 'FALLA el admin ve sus dos borradores y no el ajeno';
  END IF;
  IF (SELECT array_agg(x ORDER BY x) FROM unnest(public.tournament_ids_with_permission('members.manage')) x)
     IS DISTINCT FROM '{b9200000-0000-4000-8000-000000000001,b9200000-0000-4000-8000-000000000002}'::uuid[] THEN
    RAISE EXCEPTION 'FALLA tournament_ids_with_permission del admin';
  END IF;
  UPDATE public.tournaments SET name = 'T1 editado' WHERE id = 'b9200000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FALLA el admin no editó el torneo'; END IF;
  INSERT INTO public.categories (tournament_id, name) VALUES ('b9200000-0000-4000-8000-000000000001', 'Damas');
  INSERT INTO public.tournament_groups (tournament_id, name, sort_order) VALUES ('b9200000-0000-4000-8000-000000000001', 'Salida 2', 2);
  INSERT INTO public.players (tournament_id, user_id, player_name) VALUES
    ('b9200000-0000-4000-8000-000000000001', 'a9200000-0000-4000-8000-000000000007', 'Inscrito');
  UPDATE public.players SET handicap_at_registration = 10 WHERE tournament_id = 'b9200000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FALLA el admin no actualizó al inscrito'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tournament_prizes WHERE id = 'e9200000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'FALLA el admin no ve los premios';
  END IF;
  RAISE NOTICE 'OK el admin ve y edita el borrador, categorías, grupos, inscritos y premios';
END $$;
SELECT pg_temp.debe_fallar($$UPDATE public.tournaments SET organizer_id = 'a9200000-0000-4000-8000-000000000002'
                             WHERE id = 'b9200000-0000-4000-8000-000000000001'$$, '42501', 'organizer_id_privilegiado',
                           'el admin cambia organizer_id');

SELECT pg_temp.como('a9200000-0000-4000-8000-000000000005');
DO $$
DECLARE v_n int;
BEGIN
  IF EXISTS (SELECT 1 FROM public.tournaments WHERE slug IN ('permisos-t1', 'permisos-t2'))
     OR EXISTS (SELECT 1 FROM public.tournament_prizes WHERE id = 'e9200000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'FALLA el extraño ve el borrador o sus premios';
  END IF;
  UPDATE public.tournaments SET name = 'robado' WHERE id = 'b9200000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALLA el extraño editó el torneo'; END IF;
  DELETE FROM public.players WHERE tournament_id = 'b9200000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALLA el extraño borró un inscrito'; END IF;
  RAISE NOTICE 'OK el extraño no ve ni edita';
END $$;
SELECT pg_temp.debe_fallar($$INSERT INTO public.categories (tournament_id, name) VALUES ('b9200000-0000-4000-8000-000000000001', 'X')$$,
                           '42501', NULL, 'el extraño crea una categoría');
SELECT pg_temp.debe_fallar($$INSERT INTO public.tournament_groups (tournament_id, name) VALUES ('b9200000-0000-4000-8000-000000000001', 'X')$$,
                           '42501', NULL, 'el extraño crea un grupo');

-- ── Funciones de juego (play.run) ────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.debe_fallar($$SELECT public.golpes_tardios_del_torneo('b9200000-0000-4000-8000-000000000001')$$,
                           'P0003', 'solo el organizador', 'el extraño lee los golpes tardíos');
SELECT pg_temp.debe_fallar($$SELECT public.resolver_golpes_tardios('c9200000-0000-4000-8000-000000000001',
                             'a9200000-0000-4000-8000-000000000006', '[]'::jsonb, false)$$,
                           'P0003', 'solo el organizador', 'el extraño resuelve golpes tardíos');
SELECT pg_temp.debe_fallar($$SELECT public.cambiar_anotador_de_grupo('d9200000-0000-4000-8000-000000000001',
                             'a9200000-0000-4000-8000-000000000005', 'a9200000-0000-4000-8000-000000000006')$$,
                           'P0003', 'solo el organizador', 'el extraño cambia el anotador');

SELECT pg_temp.como('a9200000-0000-4000-8000-000000000002');
DO $$
DECLARE v_r jsonb;
BEGIN
  PERFORM public.golpes_tardios_del_torneo('b9200000-0000-4000-8000-000000000001');
  PERFORM public.resolver_golpes_tardios('c9200000-0000-4000-8000-000000000001',
                                         'a9200000-0000-4000-8000-000000000006', '[]'::jsonb, false);
  v_r := public.cambiar_anotador_de_grupo('d9200000-0000-4000-8000-000000000001',
                                          'a9200000-0000-4000-8000-000000000007', 'a9200000-0000-4000-8000-000000000006');
  IF v_r ->> 'estado' IS DISTINCT FROM 'ok' THEN
    RAISE EXCEPTION 'FALLA el admin no cambió el anotador: %', v_r;
  END IF;
  RAISE NOTICE 'OK el admin lee y resuelve golpes tardíos y cambia el anotador';
END $$;

-- ── torneos_dos_formatos ─────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.como('a9200000-0000-4000-8000-000000000003');
SELECT pg_temp.debe_fallar($$INSERT INTO public.torneos_dos_formatos (slug, nombre, organizer_id, torneo_primero, torneo_segundo)
                             VALUES ('permisos-evento', 'Evento', 'a9200000-0000-4000-8000-000000000001',
                                     'b9200000-0000-4000-8000-000000000001', 'b9200000-0000-4000-8000-000000000002')$$,
                           '42501', 'torneo_ajeno', 'admin de uno solo vincula');
SELECT pg_temp.como('a9200000-0000-4000-8000-000000000004');
SELECT pg_temp.debe_fallar($$INSERT INTO public.torneos_dos_formatos (slug, nombre, organizer_id, torneo_primero, torneo_segundo)
                             VALUES ('permisos-evento', 'Evento', 'a9200000-0000-4000-8000-000000000001',
                                     'b9200000-0000-4000-8000-000000000001', 'b9200000-0000-4000-8000-000000000002')$$,
                           '42501', 'torneo_ajeno', 'editor sin members.manage vincula');
SELECT pg_temp.como('a9200000-0000-4000-8000-000000000002');
SELECT pg_temp.debe_fallar($$INSERT INTO public.torneos_dos_formatos (slug, nombre, organizer_id, torneo_primero, torneo_segundo)
                             VALUES ('permisos-evento', 'Evento', 'a9200000-0000-4000-8000-000000000002',
                                     'b9200000-0000-4000-8000-000000000001', 'b9200000-0000-4000-8000-000000000002')$$,
                           '42501', 'torneo_ajeno', 'admin vincula a su nombre torneos que no son suyos');
DO $$
DECLARE v_n int;
BEGIN
  INSERT INTO public.torneos_dos_formatos (slug, nombre, organizer_id, torneo_primero, torneo_segundo)
  VALUES ('permisos-evento', 'Evento', 'a9200000-0000-4000-8000-000000000001',
          'b9200000-0000-4000-8000-000000000001', 'b9200000-0000-4000-8000-000000000002');
  UPDATE public.torneos_dos_formatos SET nombre = 'Evento editado' WHERE slug = 'permisos-evento';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FALLA el admin no editó el evento'; END IF;
  RAISE NOTICE 'OK el admin de los dos vincula (organizer_id = dueño) y edita el evento';
END $$;
-- Vincular unió los miembros (S quedó admin de T2): para probar «admin de uno solo», postgres lo saca de T2.
RESET ROLE;
DELETE FROM public.tournament_members
WHERE tournament_id = 'b9200000-0000-4000-8000-000000000002' AND user_id = 'a9200000-0000-4000-8000-000000000003';
SET LOCAL ROLE authenticated;
SELECT pg_temp.como('a9200000-0000-4000-8000-000000000003');
DO $$
DECLARE v_n int;
BEGIN
  DELETE FROM public.torneos_dos_formatos WHERE slug = 'permisos-evento';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALLA el admin de uno solo desvinculó'; END IF;
  RAISE NOTICE 'OK el admin de uno solo no desvincula';
END $$;
SELECT pg_temp.como('a9200000-0000-4000-8000-000000000002');
DO $$
DECLARE v_n int;
BEGIN
  DELETE FROM public.torneos_dos_formatos WHERE slug = 'permisos-evento';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FALLA el admin de los dos no desvinculó'; END IF;
  RAISE NOTICE 'OK el admin de los dos desvincula';
END $$;

-- ── El dueño sin miembros: igual que antes ───────────────────────────────────────────────────────────────────
SELECT pg_temp.como('a9200000-0000-4000-8000-000000000005');
DO $$
DECLARE v_n int; v_id uuid;
BEGIN
  INSERT INTO public.tournaments (name, slug, organizer_id, date_start, status)
  VALUES ('TX nuevo', 'permisos-tx-nuevo', 'a9200000-0000-4000-8000-000000000005', current_date, 'draft')
  RETURNING id INTO v_id;
  IF v_id IS NULL OR (SELECT count(*) FROM public.tournaments WHERE slug IN ('permisos-tx', 'permisos-tx-nuevo')) <> 2 THEN
    RAISE EXCEPTION 'FALLA el dueño no ve sus borradores';
  END IF;
  UPDATE public.tournaments SET name = 'TX editado' WHERE id = 'b9200000-0000-4000-8000-000000000009';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FALLA el dueño no editó su torneo'; END IF;
  INSERT INTO public.categories (tournament_id, name) VALUES ('b9200000-0000-4000-8000-000000000009', 'Damas TX');
  UPDATE public.categories SET name = 'Damas X' WHERE tournament_id = 'b9200000-0000-4000-8000-000000000009';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FALLA el dueño no editó su categoría'; END IF;
  INSERT INTO public.tournament_groups (tournament_id, name, sort_order) VALUES ('b9200000-0000-4000-8000-000000000009', 'Salida TX', 1);
  UPDATE public.tournament_groups SET name = 'Salida X' WHERE tournament_id = 'b9200000-0000-4000-8000-000000000009';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FALLA el dueño no editó su grupo'; END IF;
  INSERT INTO public.players (tournament_id, user_id, player_name) VALUES
    ('b9200000-0000-4000-8000-000000000009', 'a9200000-0000-4000-8000-000000000007', 'Inscrito TX');
  UPDATE public.players SET handicap_at_registration = 12 WHERE tournament_id = 'b9200000-0000-4000-8000-000000000009';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FALLA el dueño no actualizó a su inscrito'; END IF;
  RAISE NOTICE 'OK el dueño sin miembros crea con RETURNING, ve y edita, y gestiona categorías, grupos e inscritos';
END $$;

-- Un ajeno (admin de otros torneos) no toca lo del dueño sin miembros.
SELECT pg_temp.como('a9200000-0000-4000-8000-000000000003');
DO $$
DECLARE v_n int;
BEGIN
  IF EXISTS (SELECT 1 FROM public.tournaments WHERE slug IN ('permisos-tx', 'permisos-tx-nuevo')) THEN
    RAISE EXCEPTION 'FALLA el ajeno ve los borradores del dueño';
  END IF;
  UPDATE public.categories SET name = 'robada' WHERE tournament_id = 'b9200000-0000-4000-8000-000000000009';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALLA el ajeno editó una categoría'; END IF;
  DELETE FROM public.tournament_groups WHERE tournament_id = 'b9200000-0000-4000-8000-000000000009';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALLA el ajeno borró un grupo'; END IF;
  UPDATE public.players SET handicap_at_registration = 30 WHERE tournament_id = 'b9200000-0000-4000-8000-000000000009';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALLA el ajeno actualizó un inscrito'; END IF;
  DELETE FROM public.players WHERE tournament_id = 'b9200000-0000-4000-8000-000000000009';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALLA el ajeno borró un inscrito'; END IF;
  RAISE NOTICE 'OK el ajeno no ve ni toca lo del dueño sin miembros';
END $$;
SELECT pg_temp.debe_fallar($$INSERT INTO public.categories (tournament_id, name) VALUES ('b9200000-0000-4000-8000-000000000009', 'X')$$,
                           '42501', NULL, 'el ajeno crea una categoría en TX');
SELECT pg_temp.debe_fallar($$INSERT INTO public.tournament_groups (tournament_id, name) VALUES ('b9200000-0000-4000-8000-000000000009', 'X')$$,
                           '42501', NULL, 'el ajeno crea un grupo en TX');
SELECT pg_temp.debe_fallar($$INSERT INTO public.players (tournament_id, user_id, player_name) VALUES
                             ('b9200000-0000-4000-8000-000000000009', 'a9200000-0000-4000-8000-000000000003', 'Yo')$$,
                           '42501', NULL, 'el ajeno inscribe en TX');

-- El dueño borra lo suyo (después del ajeno, para que haya qué intentar borrar).
SELECT pg_temp.como('a9200000-0000-4000-8000-000000000005');
DO $$
DECLARE v_c int; v_g int; v_p int;
BEGIN
  DELETE FROM public.players WHERE tournament_id = 'b9200000-0000-4000-8000-000000000009';
  GET DIAGNOSTICS v_p = ROW_COUNT;
  DELETE FROM public.tournament_groups WHERE tournament_id = 'b9200000-0000-4000-8000-000000000009';
  GET DIAGNOSTICS v_g = ROW_COUNT;
  DELETE FROM public.categories WHERE tournament_id = 'b9200000-0000-4000-8000-000000000009';
  GET DIAGNOSTICS v_c = ROW_COUNT;
  IF (v_p, v_g, v_c) IS DISTINCT FROM (1, 1, 1) THEN
    RAISE EXCEPTION 'FALLA el dueño no borró inscrito/grupo/categoría: % % %', v_p, v_g, v_c;
  END IF;
  RAISE NOTICE 'OK el dueño sin miembros borra inscritos, grupos y categorías';
END $$;

RESET ROLE;
ROLLBACK;
