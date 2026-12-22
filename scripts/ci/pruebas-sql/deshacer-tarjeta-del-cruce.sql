-- Pruebas SQL de `deshacer_tarjeta_del_cruce` (20261220140000_grupo_del_cruce): soltar la tarjeta de un grupo de cruce
-- que quedó a medio armar, SOLO si nadie pudo jugar con ella. Con ROLES REALES, contra el Postgres desechable del check
-- `esquema`.
--
-- Qué exige:
--   · permisos: solo service_role, SECURITY DEFINER con search_path fijo, `bloquear_llave` antes del candado de grupos
--     y de cualquier FOR UPDATE; authenticated no la ejecuta (42501);
--   · incompleta, en curso, sin golpes y grupo de 2: borra la tarjeta (y sus filas) y deja el grupo sin enlaces;
--   · NO borra nada con golpes en las filas, un golpe tardío en espera, golpes de equipo, un retiro, la marca del
--     primer golpe o una X («con-golpes», `tarjeta_jugada`), cerrada («cerrada»), con un grupo de 3 («jugadores»), ni si el grupo ya
--     no está enlazado a esa tarjeta o ya está completo («resuelto»);
--   · con otra tabla apuntando a la tarjeta sin cascada (sesión del coach): «con-datos», y los enlaces quedan como
--     estaban (el bloque deshace también los UPDATE);
--   · grupo inexistente (P0002), grupo que no es de un cruce (P0003).
-- Todo corre en una transacción que termina en ROLLBACK.

BEGIN;

-- ── Datos (como postgres) ────────────────────────────────────────────────────────────────────────────────────
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a9b00000-0000-4000-8000-000000000001', 'org-deshacer-cruce@prueba.test', '{"name":"Organizador"}');
INSERT INTO auth.users (id, email, raw_user_meta_data)
SELECT ('a9b00000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid, 'j' || n || '-deshacer-cruce@prueba.test', jsonb_build_object('name', 'Jugador ' || n)
FROM generate_series(1, 17) n;

INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status, bracket_mode) VALUES
  ('d9b00000-0000-4000-8000-000000000001', 'Llave en juego', 'deshacer-cruce', 'a9b00000-0000-4000-8000-000000000001', current_date, 'in_progress', 'single_elimination');

INSERT INTO public.players (id, tournament_id, player_name, handicap_at_registration, status, user_id)
SELECT ('c9b00000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'd9b00000-0000-4000-8000-000000000001', 'Jugador ' || n, n, 'approved',
       ('a9b00000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid
FROM generate_series(1, 17) n;

-- Una tarjeta por grupo: 1 limpia, 2 con golpes, 3 cerrada, 4 limpia con un grupo de 3, 5 completa, 6 de un grupo sin cruce,
-- 7 filas sin golpes pero con un golpe tardío en espera, 8 filas sin golpes pero con golpes en un equipo, 9 limpia pero
-- con una sesión del coach que apunta a ella (FK sin cascada).
INSERT INTO public.rondas_libres (id, codigo, course_name, fecha, formato_juego, holes, estado)
SELECT ('d9b10000-0000-4000-8000-00000000000' || n)::uuid, 'DC910' || n, 'Cancha', current_date, 'match_play', 18,
       CASE WHEN n = 3 THEN 'finalizada' ELSE 'en_curso' END
FROM generate_series(1, 9) n;

-- Cada tarjeta con la fila del primer jugador del grupo (la del segundo no llegó: el armado se cortó), salvo la 5.
INSERT INTO public.ronda_libre_jugadores (id, ronda_id, nombre, handicap, scores) VALUES
  ('f9b10000-0000-4000-8000-000000000001', 'd9b10000-0000-4000-8000-000000000001', 'Jugador 1', 1, '{}'),
  ('f9b10000-0000-4000-8000-000000000002', 'd9b10000-0000-4000-8000-000000000002', 'Jugador 3', 3, '{"1": 4}'),
  ('f9b10000-0000-4000-8000-000000000003', 'd9b10000-0000-4000-8000-000000000003', 'Jugador 5', 5, '{}'),
  ('f9b10000-0000-4000-8000-000000000004', 'd9b10000-0000-4000-8000-000000000004', 'Jugador 7', 7, '{"1": null}'),
  ('f9b10000-0000-4000-8000-000000000051', 'd9b10000-0000-4000-8000-000000000005', 'Jugador 10', 10, '{}'),
  ('f9b10000-0000-4000-8000-000000000052', 'd9b10000-0000-4000-8000-000000000005', 'Jugador 11', 11, '{}'),
  ('f9b10000-0000-4000-8000-000000000006', 'd9b10000-0000-4000-8000-000000000006', 'Jugador 9', 9, '{}'),
  ('f9b10000-0000-4000-8000-000000000007', 'd9b10000-0000-4000-8000-000000000007', 'Jugador 12', 12, '{}'),
  ('f9b10000-0000-4000-8000-000000000008', 'd9b10000-0000-4000-8000-000000000008', 'Jugador 14', 14, '{}'),
  ('f9b10000-0000-4000-8000-000000000009', 'd9b10000-0000-4000-8000-000000000009', 'Jugador 16', 16, '{}');

INSERT INTO public.taiger_sessions (session_type, ronda_libre_id) VALUES ('post_round', 'd9b10000-0000-4000-8000-000000000009');

INSERT INTO public.ronda_libre_golpes_tardios (ronda_id, jugador_id, hoyo, golpes, de_user_id) VALUES
  ('d9b10000-0000-4000-8000-000000000007', 'f9b10000-0000-4000-8000-000000000007', 1, 4, 'a9b00000-0000-4000-8000-000000000001');
INSERT INTO public.ronda_equipos (ronda_id, nombre, scores) VALUES
  ('d9b10000-0000-4000-8000-000000000008', 'Equipo', '{"1": 4}');

INSERT INTO public.tournament_groups (id, tournament_id, name, ronda_libre_id)
SELECT ('e9b00000-0000-4000-8000-00000000000' || n)::uuid, 'd9b00000-0000-4000-8000-000000000001', 'G' || n,
       ('d9b10000-0000-4000-8000-00000000000' || n)::uuid
FROM generate_series(1, 9) n;

INSERT INTO public.tournament_group_players (group_id, player_id, jugador_ronda_id) VALUES
  ('e9b00000-0000-4000-8000-000000000001', 'c9b00000-0000-4000-8000-000000000001', 'f9b10000-0000-4000-8000-000000000001'),
  ('e9b00000-0000-4000-8000-000000000001', 'c9b00000-0000-4000-8000-000000000002', NULL),
  ('e9b00000-0000-4000-8000-000000000002', 'c9b00000-0000-4000-8000-000000000003', 'f9b10000-0000-4000-8000-000000000002'),
  ('e9b00000-0000-4000-8000-000000000002', 'c9b00000-0000-4000-8000-000000000004', NULL),
  ('e9b00000-0000-4000-8000-000000000003', 'c9b00000-0000-4000-8000-000000000005', 'f9b10000-0000-4000-8000-000000000003'),
  ('e9b00000-0000-4000-8000-000000000003', 'c9b00000-0000-4000-8000-000000000006', NULL),
  ('e9b00000-0000-4000-8000-000000000004', 'c9b00000-0000-4000-8000-000000000007', 'f9b10000-0000-4000-8000-000000000004'),
  ('e9b00000-0000-4000-8000-000000000004', 'c9b00000-0000-4000-8000-000000000008', NULL),
  ('e9b00000-0000-4000-8000-000000000004', 'c9b00000-0000-4000-8000-000000000009', NULL),
  ('e9b00000-0000-4000-8000-000000000005', 'c9b00000-0000-4000-8000-000000000010', 'f9b10000-0000-4000-8000-000000000051'),
  ('e9b00000-0000-4000-8000-000000000005', 'c9b00000-0000-4000-8000-000000000011', 'f9b10000-0000-4000-8000-000000000052'),
  ('e9b00000-0000-4000-8000-000000000006', 'c9b00000-0000-4000-8000-000000000009', 'f9b10000-0000-4000-8000-000000000006'),
  ('e9b00000-0000-4000-8000-000000000007', 'c9b00000-0000-4000-8000-000000000012', 'f9b10000-0000-4000-8000-000000000007'),
  ('e9b00000-0000-4000-8000-000000000007', 'c9b00000-0000-4000-8000-000000000013', NULL),
  ('e9b00000-0000-4000-8000-000000000008', 'c9b00000-0000-4000-8000-000000000014', 'f9b10000-0000-4000-8000-000000000008'),
  ('e9b00000-0000-4000-8000-000000000008', 'c9b00000-0000-4000-8000-000000000015', NULL),
  ('e9b00000-0000-4000-8000-000000000009', 'c9b00000-0000-4000-8000-000000000016', 'f9b10000-0000-4000-8000-000000000009'),
  ('e9b00000-0000-4000-8000-000000000009', 'c9b00000-0000-4000-8000-000000000017', NULL);

-- Cruces de ronda 1 con los grupos 1 a 5, 7, 8 y 9 (el 6 es un grupo sin cruce).
INSERT INTO public.tournament_bracket_matches (id, tournament_id, ronda, posicion, player_a_id, siembra_a, player_b_id, siembra_b, group_id) VALUES
  ('f9b00000-0000-4000-8000-000000000001', 'd9b00000-0000-4000-8000-000000000001', 1, 0, 'c9b00000-0000-4000-8000-000000000001', 1, 'c9b00000-0000-4000-8000-000000000002', 16, 'e9b00000-0000-4000-8000-000000000001'),
  ('f9b00000-0000-4000-8000-000000000002', 'd9b00000-0000-4000-8000-000000000001', 1, 1, 'c9b00000-0000-4000-8000-000000000003', 2, 'c9b00000-0000-4000-8000-000000000004', 15, 'e9b00000-0000-4000-8000-000000000002'),
  ('f9b00000-0000-4000-8000-000000000003', 'd9b00000-0000-4000-8000-000000000001', 1, 2, 'c9b00000-0000-4000-8000-000000000005', 3, 'c9b00000-0000-4000-8000-000000000006', 14, 'e9b00000-0000-4000-8000-000000000003'),
  ('f9b00000-0000-4000-8000-000000000004', 'd9b00000-0000-4000-8000-000000000001', 1, 3, 'c9b00000-0000-4000-8000-000000000007', 4, 'c9b00000-0000-4000-8000-000000000008', 13, 'e9b00000-0000-4000-8000-000000000004'),
  ('f9b00000-0000-4000-8000-000000000005', 'd9b00000-0000-4000-8000-000000000001', 1, 4, 'c9b00000-0000-4000-8000-000000000010', 5, 'c9b00000-0000-4000-8000-000000000011', 12, 'e9b00000-0000-4000-8000-000000000005'),
  ('f9b00000-0000-4000-8000-000000000007', 'd9b00000-0000-4000-8000-000000000001', 1, 5, 'c9b00000-0000-4000-8000-000000000012', 6, 'c9b00000-0000-4000-8000-000000000013', 11, 'e9b00000-0000-4000-8000-000000000007'),
  ('f9b00000-0000-4000-8000-000000000008', 'd9b00000-0000-4000-8000-000000000001', 1, 6, 'c9b00000-0000-4000-8000-000000000014', 7, 'c9b00000-0000-4000-8000-000000000015', 10, 'e9b00000-0000-4000-8000-000000000008'),
  ('f9b00000-0000-4000-8000-000000000009', 'd9b00000-0000-4000-8000-000000000001', 1, 7, 'c9b00000-0000-4000-8000-000000000016', 8, 'c9b00000-0000-4000-8000-000000000017', 9, 'e9b00000-0000-4000-8000-000000000009');

-- ── Permisos y forma ─────────────────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE v_src text;
BEGIN
  IF has_function_privilege('authenticated', 'public.deshacer_tarjeta_del_cruce(uuid,uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.deshacer_tarjeta_del_cruce(uuid,uuid)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.deshacer_tarjeta_del_cruce(uuid,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALLA: deshacer_tarjeta_del_cruce no es solo de service_role';
  END IF;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.deshacer_tarjeta_del_cruce(uuid,uuid)'::regprocedure)
     OR NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid = 'public.deshacer_tarjeta_del_cruce(uuid,uuid)'::regprocedure AND 'search_path=""' = ANY (proconfig)) THEN
    RAISE EXCEPTION 'FALLA: deshacer_tarjeta_del_cruce no es SECURITY DEFINER con search_path fijo';
  END IF;
  -- Desde 20261221150000 es un envoltorio de soltar_tarjeta_del_cruce (el núcleo): el orden de candados se mira ahí.
  IF (SELECT prosrc FROM pg_proc WHERE oid = 'public.deshacer_tarjeta_del_cruce(uuid,uuid)'::regprocedure) NOT LIKE '%soltar_tarjeta_del_cruce(p_group_id, p_ronda_id, true)%' THEN
    RAISE EXCEPTION 'FALLA: deshacer_tarjeta_del_cruce no llama al núcleo con solo_incompleta';
  END IF;
  SELECT prosrc INTO v_src FROM pg_proc WHERE oid = 'public.soltar_tarjeta_del_cruce(uuid,uuid,boolean)'::regprocedure;
  IF NOT (strpos(v_src, 'PERFORM public.bloquear_llave(v_t)') > 0
          AND strpos(v_src, 'PERFORM public.bloquear_llave(v_t)') < strpos(v_src, '''grupos:''')
          AND strpos(v_src, 'PERFORM public.bloquear_llave(v_t)') < strpos(v_src, 'FOR UPDATE')) THEN
    RAISE EXCEPTION 'FALLA: deshacer_tarjeta_del_cruce no toma bloquear_llave antes que los otros candados';
  END IF;
  RAISE NOTICE 'OK permisos: deshacer_tarjeta_del_cruce solo service_role, DEFINER, search_path fijo, bloquear_llave primero';
  IF has_function_privilege('authenticated', 'public.tarjeta_jugada(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.tarjeta_jugada(uuid)', 'EXECUTE')
     OR NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid = 'public.tarjeta_jugada(uuid)'::regprocedure AND 'search_path=""' = ANY (proconfig)) THEN
    RAISE EXCEPTION 'FALLA: tarjeta_jugada la ejecuta anon/authenticated o no tiene search_path fijo';
  END IF;
  RAISE NOTICE 'OK permisos: tarjeta_jugada sin anon ni authenticated, search_path fijo';
END $$;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a9b00000-0000-4000-8000-000000000001","role":"authenticated"}';
DO $$ BEGIN
  PERFORM public.deshacer_tarjeta_del_cruce('e9b00000-0000-4000-8000-000000000001', 'd9b10000-0000-4000-8000-000000000001');
  RAISE EXCEPTION 'FALLA: authenticated deshizo una tarjeta';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK authenticated: deshacer_tarjeta_del_cruce -> 42501';
END $$;
RESET ROLE;

-- La tarjeta 1 (limpia, la que se deshace más abajo) con un solo rastro de juego fuera de las filas tampoco se borra:
-- `tarjeta_jugada` es la misma definición que usa `deshacer_avance_llave`. Cada caso corre en un sub-bloque que se
-- deshace al final (P0001 propio), así la tarjeta 1 sigue limpia para el caso que sí borra.
DO $$
DECLARE caso text[]; v jsonb;
BEGIN
  FOREACH caso SLICE 1 IN ARRAY ARRAY[
    ['un retiro', $q$INSERT INTO public.ronda_libre_retiros (ronda_id, jugador_id, desde_hoyo)
       VALUES ('d9b10000-0000-4000-8000-000000000001', 'f9b10000-0000-4000-8000-000000000001', 5)$q$],
    ['la marca del primer golpe', $q$INSERT INTO public.ronda_libre_primer_golpe (ronda_id) VALUES ('d9b10000-0000-4000-8000-000000000001')$q$],
    ['una X (bola levantada)', $q$UPDATE public.ronda_libre_jugadores SET fuera_del_hoyo = '{"1":true}' WHERE id = 'f9b10000-0000-4000-8000-000000000001'$q$]
  ] LOOP
    BEGIN
      EXECUTE caso[2];
      v := public.deshacer_tarjeta_del_cruce('e9b00000-0000-4000-8000-000000000001', 'd9b10000-0000-4000-8000-000000000001');
      IF (v->>'deshecho')::boolean OR v->>'motivo' IS DISTINCT FROM 'con-golpes'
         OR NOT EXISTS (SELECT 1 FROM public.rondas_libres WHERE id = 'd9b10000-0000-4000-8000-000000000001') THEN
        RAISE EXCEPTION 'FALLA: con % la tarjeta debía quedar «con-golpes» (%)', caso[1], v;
      END IF;
      RAISE EXCEPTION 'deshacer el caso' USING ERRCODE = 'P0001', DETAIL = 'ok';
    EXCEPTION WHEN SQLSTATE 'P0001' THEN
      IF SQLERRM <> 'deshacer el caso' THEN RAISE; END IF;
      RAISE NOTICE 'OK no deshace con % -> con-golpes', caso[1];
    END;
  END LOOP;
END $$;

-- ── Como service_role ────────────────────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE service_role;
DO $$
DECLARE
  v jsonb;
  g text;
  motivo text;
BEGIN
  -- Lo que NO se borra: cada caso devuelve su motivo y deja la tarjeta, sus filas y los enlaces como estaban.
  FOR g, motivo IN VALUES ('2', 'con-golpes'), ('3', 'cerrada'), ('4', 'jugadores'), ('5', 'resuelto'), ('7', 'con-golpes'), ('8', 'con-golpes'), ('9', 'con-datos') LOOP
    v := public.deshacer_tarjeta_del_cruce(('e9b00000-0000-4000-8000-00000000000' || g)::uuid, ('d9b10000-0000-4000-8000-00000000000' || g)::uuid);
    IF (v->>'deshecho')::boolean OR v->>'motivo' IS DISTINCT FROM motivo THEN
      RAISE EXCEPTION 'FALLA: el grupo % debía quedar con motivo % (%)', g, motivo, v;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.rondas_libres WHERE id = ('d9b10000-0000-4000-8000-00000000000' || g)::uuid)
       OR (SELECT ronda_libre_id FROM public.tournament_groups WHERE id = ('e9b00000-0000-4000-8000-00000000000' || g)::uuid)
          IS DISTINCT FROM ('d9b10000-0000-4000-8000-00000000000' || g)::uuid
       OR NOT EXISTS (SELECT 1 FROM public.tournament_group_players
                       WHERE group_id = ('e9b00000-0000-4000-8000-00000000000' || g)::uuid AND jugador_ronda_id IS NOT NULL) THEN
      RAISE EXCEPTION 'FALLA: el grupo % (motivo %) perdió su tarjeta o sus enlaces', g, motivo;
    END IF;
    RAISE NOTICE 'OK no deshace: grupo % -> %', g, motivo;
  END LOOP;

  -- La tarjeta limpia, en curso, de un grupo de 2 incompleto: se borra con sus filas y el grupo queda sin enlaces.
  v := public.deshacer_tarjeta_del_cruce('e9b00000-0000-4000-8000-000000000001', 'd9b10000-0000-4000-8000-000000000001');
  IF NOT (v->>'deshecho')::boolean THEN
    RAISE EXCEPTION 'FALLA: no deshizo la tarjeta limpia (%)', v;
  END IF;
  IF EXISTS (SELECT 1 FROM public.rondas_libres WHERE id = 'd9b10000-0000-4000-8000-000000000001')
     OR EXISTS (SELECT 1 FROM public.ronda_libre_jugadores WHERE ronda_id = 'd9b10000-0000-4000-8000-000000000001')
     OR (SELECT ronda_libre_id FROM public.tournament_groups WHERE id = 'e9b00000-0000-4000-8000-000000000001') IS NOT NULL
     OR EXISTS (SELECT 1 FROM public.tournament_group_players WHERE group_id = 'e9b00000-0000-4000-8000-000000000001' AND jugador_ronda_id IS NOT NULL)
     OR (SELECT count(*) FROM public.tournament_group_players WHERE group_id = 'e9b00000-0000-4000-8000-000000000001') <> 2
     OR (SELECT group_id FROM public.tournament_bracket_matches WHERE id = 'f9b00000-0000-4000-8000-000000000001') IS DISTINCT FROM 'e9b00000-0000-4000-8000-000000000001'::uuid THEN
    RAISE EXCEPTION 'FALLA: la tarjeta limpia no quedó borrada o el grupo no quedó libre y enlazado a su cruce';
  END IF;
  RAISE NOTICE 'OK deshace la tarjeta limpia en curso de un grupo de 2 y deja el grupo libre';

  -- Repetir con la tarjeta vieja: ya no está enlazada, no hace nada.
  v := public.deshacer_tarjeta_del_cruce('e9b00000-0000-4000-8000-000000000001', 'd9b10000-0000-4000-8000-000000000001');
  IF (v->>'deshecho')::boolean OR v->>'motivo' IS DISTINCT FROM 'resuelto' THEN
    RAISE EXCEPTION 'FALLA: la segunda llamada no fue no-op (%)', v;
  END IF;
  RAISE NOTICE 'OK segunda llamada -> resuelto';

  BEGIN
    PERFORM public.deshacer_tarjeta_del_cruce('e9b00000-0000-4000-8000-000000000006', 'd9b10000-0000-4000-8000-000000000006');
    RAISE EXCEPTION 'FALLA: deshizo la tarjeta de un grupo sin cruce';
  EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK grupo sin cruce -> P0003';
  END;
  IF NOT EXISTS (SELECT 1 FROM public.rondas_libres WHERE id = 'd9b10000-0000-4000-8000-000000000006') THEN
    RAISE EXCEPTION 'FALLA: borró la tarjeta de un grupo sin cruce';
  END IF;
  BEGIN
    PERFORM public.deshacer_tarjeta_del_cruce('e9b00000-0000-4000-8000-0000000000ff', 'd9b10000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'FALLA: aceptó un grupo inexistente';
  EXCEPTION WHEN SQLSTATE 'P0002' THEN RAISE NOTICE 'OK grupo inexistente -> P0002';
  END;
END $$;

RESET ROLE;
ROLLBACK;
