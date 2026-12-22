-- Pruebas SQL de 20261221150000_llave_decidir (llaves de match play, PR 4b), con ROLES REALES, contra el Postgres
-- desechable del check `esquema`.
--
-- Qué exige:
--   · permisos: las cuatro funciones nuevas solo de service_role, SECURITY DEFINER con search_path fijo y
--     `bloquear_llave` antes de todo FOR UPDATE; authenticated no las ejecuta (42501);
--   · `tarjeta_jugada` (sobre `skins_ronda_empezada`): limpia = no; golpes, X, retiro, golpes tardíos, golpes de equipo
--     o secuencia de juego = sí;
--   · `adjudicar_con_la_tarjeta`: con la tarjeta en curso, con otra tarjeta o con una huella vieja (un golpe corregido
--     después de leerla), P0003 sin tocar nada; decisión que no sea desempate/jugado o sin quién decide, 22023;
--     cerrada y con su huella, fija el ganador ('desempate' sin texto, 'jugado' con el del motor) y lo pone en el
--     cruce siguiente;
--   · `cruce_siguiente_en_juego`: true con la tarjeta del siguiente jugada, false sin juego y en la final;
--   · `deshacer_decision_del_cruce`: con el cruce siguiente sin juego, saca al ganador y descarta el grupo y la
--     tarjeta del siguiente; con juego en esa tarjeta, P0003 y nada cambia (y lo comprueba junto al borrado);
--   · `adjudicacion_automatica_en_contra` (la regla de 7 y 8): IMMUTABLE, search_path fijo, sin EXECUTE para ningún
--     rol del cliente (ni service_role); verdadera solo con walkover/retiro sin `decidido_por` ganado por otro;
--   · `deshacer_retiro` en la llave sin grupo: vuelve quien espera rival o perdió por walkover/retiro automático; no
--     vuelve quien perdió por el comité, quien ganó por walkover automático ni quien no está en la llave;
--   · `deshacer_adjudicacion_por_retiro`: deshace el walkover automático de quien volvió a competir; con el jugador
--     todavía retirado («retirado»), una adjudicación del comité («comite») o el siguiente decidido (P0003), nada cambia;
--   · `adjudicar_por_retiro`: espera rival («espera-rival»), inscrito que compite («compite»), los dos retirados
--     («los-dos»); 'walkover' sin juego en la tarjeta y 'retiro' con juego; el rival pasa al cruce siguiente;
--   · `soltar_tarjeta_del_cruce` sin `solo_incompleta`: suelta una tarjeta completa y limpia; con golpes, «con-golpes»;
--     `deshacer_tarjeta_del_cruce` (el envoltorio) sobre una completa: «resuelto»;
--   · `completar_enlace_del_cruce`: completa el enlace de una tarjeta cerrada sin borrarla cuando la fila de cada uno no
--     es ambigua (su usuario, o la única suelta sin usuario); ambiguo, fila de otro usuario o tres filas: nada cambia.
-- Todo corre en una transacción que termina en ROLLBACK.

BEGIN;

-- ── Datos (como postgres) ────────────────────────────────────────────────────────────────────────────────────
-- Llave de 4: R1 pos 0 = J1 v J4 (grupo 1, tarjeta 1), R1 pos 1 = J2 v J3 (grupo 2, tarjeta 2), final vacía.
-- Una segunda llave de 4 (torneo 2) para el retiro.
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a4b00000-0000-4000-8000-000000000001', 'org-llave-decidir@prueba.test', '{"name":"Organizador"}');
INSERT INTO auth.users (id, email, raw_user_meta_data)
SELECT ('a4b00000-0000-4000-8000-0000000001' || t || n)::uuid, 'j' || t || n || '-llave-decidir@prueba.test', jsonb_build_object('name', 'Jugador ' || t || n)
FROM generate_series(1, 2) t, generate_series(1, 4) n;

INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status, bracket_mode) VALUES
  ('d4b00000-0000-4000-8000-000000000001', 'Llave decidir', 'llave-decidir-1', 'a4b00000-0000-4000-8000-000000000001', current_date, 'in_progress', 'single_elimination'),
  ('d4b00000-0000-4000-8000-000000000002', 'Llave retiro', 'llave-decidir-2', 'a4b00000-0000-4000-8000-000000000001', current_date, 'in_progress', 'single_elimination');

INSERT INTO public.players (id, tournament_id, player_name, handicap_at_registration, status, user_id)
SELECT ('c4b00000-0000-4000-8000-0000000000' || t || n)::uuid, ('d4b00000-0000-4000-8000-00000000000' || t)::uuid,
       'Jugador ' || t || n, n, 'approved', ('a4b00000-0000-4000-8000-0000000001' || t || n)::uuid
FROM generate_series(1, 2) t, generate_series(1, 4) n;

INSERT INTO public.rondas_libres (id, codigo, course_name, fecha, formato_juego, holes, estado)
SELECT ('d4b10000-0000-4000-8000-0000000000' || t || n)::uuid, 'LD' || t || n, 'Cancha', current_date, 'match_play', 18, 'en_curso'
FROM generate_series(1, 2) t, generate_series(1, 2) n;

INSERT INTO public.ronda_libre_jugadores (id, ronda_id, nombre, handicap, scores)
SELECT ('f4b10000-0000-4000-8000-000000000' || t || n || j)::uuid, ('d4b10000-0000-4000-8000-0000000000' || t || n)::uuid, 'J', 0, '{}'
FROM generate_series(1, 2) t, generate_series(1, 2) n, generate_series(1, 2) j;

INSERT INTO public.tournament_groups (id, tournament_id, name, ronda_libre_id)
SELECT ('e4b00000-0000-4000-8000-0000000000' || t || n)::uuid, ('d4b00000-0000-4000-8000-00000000000' || t)::uuid, 'G' || n,
       ('d4b10000-0000-4000-8000-0000000000' || t || n)::uuid
FROM generate_series(1, 2) t, generate_series(1, 2) n;

-- Grupo n de cada torneo: J(n) y J(5-n), cada uno enlazado a su fila.
INSERT INTO public.tournament_group_players (group_id, player_id, jugador_ronda_id)
SELECT ('e4b00000-0000-4000-8000-0000000000' || t || n)::uuid,
       ('c4b00000-0000-4000-8000-0000000000' || t || CASE j WHEN 1 THEN n ELSE 5 - n END)::uuid,
       ('f4b10000-0000-4000-8000-000000000' || t || n || j)::uuid
FROM generate_series(1, 2) t, generate_series(1, 2) n, generate_series(1, 2) j;

INSERT INTO public.tournament_bracket_matches (id, tournament_id, ronda, posicion, player_a_id, siembra_a, player_b_id, siembra_b, group_id)
SELECT ('f4b00000-0000-4000-8000-0000000000' || t || p)::uuid, ('d4b00000-0000-4000-8000-00000000000' || t)::uuid, 1, p,
       ('c4b00000-0000-4000-8000-0000000000' || t || (p + 1))::uuid, p + 1,
       ('c4b00000-0000-4000-8000-0000000000' || t || (4 - p))::uuid, 4 - p,
       ('e4b00000-0000-4000-8000-0000000000' || t || (p + 1))::uuid
FROM generate_series(1, 2) t, generate_series(0, 1) p;
INSERT INTO public.tournament_bracket_matches (id, tournament_id, ronda, posicion)
SELECT ('f4b00000-0000-4000-8000-0000000000' || t || '9')::uuid, ('d4b00000-0000-4000-8000-00000000000' || t)::uuid, 2, 0
FROM generate_series(1, 2) t;

-- ── Permisos y forma ─────────────────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE f text; v_src text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.soltar_tarjeta_del_cruce(uuid,uuid,boolean)', 'public.deshacer_decision_del_cruce(uuid)',
                           'public.adjudicar_con_la_tarjeta(uuid,uuid,text,text,uuid,text,uuid)', 'public.adjudicar_por_retiro(uuid,uuid)',
                           'public.completar_enlace_del_cruce(uuid,uuid)', 'public.deshacer_adjudicacion_por_retiro(uuid,uuid)'] LOOP
    IF has_function_privilege('authenticated', f, 'EXECUTE') OR has_function_privilege('anon', f, 'EXECUTE')
       OR NOT has_function_privilege('service_role', f, 'EXECUTE') THEN
      RAISE EXCEPTION 'FALLA: % no es solo de service_role', f;
    END IF;
    IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = f::regprocedure)
       OR NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid = f::regprocedure AND 'search_path=""' = ANY (proconfig)) THEN
      RAISE EXCEPTION 'FALLA: % no es SECURITY DEFINER con search_path fijo', f;
    END IF;
    SELECT prosrc INTO v_src FROM pg_proc WHERE oid = f::regprocedure;
    IF NOT (strpos(v_src, 'PERFORM public.bloquear_llave(v_t)') > 0
            AND strpos(v_src, 'PERFORM public.bloquear_llave(v_t)') < COALESCE(NULLIF(strpos(v_src, 'FOR '), 0), 2147483647)
            AND strpos(v_src, 'PERFORM public.bloquear_llave(v_t)') < COALESCE(NULLIF(strpos(v_src, '''grupos:'''), 0), 2147483647)) THEN
      RAISE EXCEPTION 'FALLA: % no toma bloquear_llave antes que los otros candados', f;
    END IF;
  END LOOP;
  RAISE NOTICE 'OK permisos: 6 funciones solo service_role, DEFINER, search_path fijo, bloquear_llave primero';
  FOREACH f IN ARRAY ARRAY['public.huella_de_la_tarjeta(uuid)', 'public.cruce_siguiente_en_juego(uuid)'] LOOP
    IF has_function_privilege('authenticated', f, 'EXECUTE') OR has_function_privilege('anon', f, 'EXECUTE')
       OR NOT has_function_privilege('service_role', f, 'EXECUTE')
       OR NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid = f::regprocedure AND 'search_path=""' = ANY (proconfig)) THEN
      RAISE EXCEPTION 'FALLA: % no es solo de service_role con search_path fijo', f;
    END IF;
  END LOOP;
  -- deshacer_decision_del_cruce comprueba el juego de la tarjeta del siguiente junto al borrado, no solo en la otra.
  SELECT prosrc INTO v_src FROM pg_proc WHERE oid = 'public.deshacer_decision_del_cruce(uuid)'::regprocedure;
  IF NOT (strpos(v_src, 'public.tarjeta_jugada(v_card)') > 0
          AND strpos(v_src, 'public.tarjeta_jugada(v_card)') < strpos(v_src, 'DELETE FROM public.rondas_libres')
          AND strpos(v_src, 'FROM public.rondas_libres WHERE id = v_card FOR UPDATE') > 0) THEN
    RAISE EXCEPTION 'FALLA: deshacer_decision_del_cruce no bloquea y mira el juego de la tarjeta antes de borrarla';
  END IF;
  RAISE NOTICE 'OK lectores solo service_role; deshacer_decision_del_cruce mira el juego antes de borrar';
END $$;

-- La regla compartida por deshacer_adjudicacion_por_retiro y deshacer_retiro (como postgres: ningún rol del cliente la
-- ejecuta; la llaman funciones SECURITY DEFINER).
DO $$
DECLARE
  f   constant text := 'public.adjudicacion_automatica_en_contra(text,uuid,uuid,uuid)';
  yo  constant uuid := 'c4b00000-0000-4000-8000-0000000000a1';
  otro constant uuid := 'c4b00000-0000-4000-8000-0000000000a2';
  org constant uuid := 'a4b00000-0000-4000-8000-000000000001';
  caso record;
BEGIN
  IF has_function_privilege('authenticated', f, 'EXECUTE') OR has_function_privilege('anon', f, 'EXECUTE')
     OR has_function_privilege('service_role', f, 'EXECUTE')
     OR (SELECT provolatile FROM pg_proc WHERE oid = f::regprocedure) <> 'i'
     OR NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid = f::regprocedure AND 'search_path=""' = ANY (proconfig)) THEN
    RAISE EXCEPTION 'FALLA: % no es IMMUTABLE, privada y con search_path fijo', f;
  END IF;
  FOR caso IN SELECT * FROM (VALUES
      ('walkover'::text, NULL::uuid, otro, true,  'walkover automático ganado por otro'),
      ('retiro',         NULL,       otro, true,  'retiro automático ganado por otro'),
      ('walkover',       org,        otro, false, 'walkover del comité'),
      ('retiro',         org,        otro, false, 'retiro del comité'),
      ('walkover',       NULL,       yo,   false, 'walkover automático ganado por él'),
      ('jugado',         NULL,       otro, false, 'jugado'),
      ('desempate',      NULL,       otro, false, 'desempate'),
      ('bye',            NULL,       otro, false, 'bye'),
      (NULL,             NULL,       NULL, false, 'sin decidir'),
      ('walkover',       NULL,       NULL, false, 'walkover sin ganador')) AS x(decision, por, ganador, esperado, nombre) LOOP
    IF public.adjudicacion_automatica_en_contra(caso.decision, caso.por, caso.ganador, yo) IS DISTINCT FROM caso.esperado THEN
      RAISE EXCEPTION 'FALLA: adjudicacion_automatica_en_contra con % no dio %', caso.nombre, caso.esperado;
    END IF;
  END LOOP;
  RAISE NOTICE 'OK adjudicacion_automatica_en_contra: privada, IMMUTABLE; solo walkover/retiro automático ganado por otro';
END $$;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a4b00000-0000-4000-8000-000000000001","role":"authenticated"}';
DO $$ BEGIN
  PERFORM public.adjudicar_con_la_tarjeta('f4b00000-0000-4000-8000-000000000010', 'c4b00000-0000-4000-8000-000000000011',
                                          'desempate', NULL, 'd4b10000-0000-4000-8000-000000000011', 'x',
                                          'a4b00000-0000-4000-8000-000000000001');
  RAISE EXCEPTION 'FALLA: authenticated adjudicó un desempate';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK authenticated: adjudicar_con_la_tarjeta -> 42501';
END $$;
DO $$ BEGIN
  PERFORM public.deshacer_adjudicacion_por_retiro('f4b00000-0000-4000-8000-000000000010', 'c4b00000-0000-4000-8000-000000000014');
  RAISE EXCEPTION 'FALLA: authenticated deshizo una adjudicación por retiro';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK authenticated: deshacer_adjudicacion_por_retiro -> 42501';
END $$;
DO $$ BEGIN
  PERFORM public.adjudicar_por_retiro('f4b00000-0000-4000-8000-000000000010', 'c4b00000-0000-4000-8000-000000000014');
  RAISE EXCEPTION 'FALLA: authenticated adjudicó un retiro';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK authenticated: adjudicar_por_retiro -> 42501';
END $$;
DO $$ BEGIN
  PERFORM public.deshacer_decision_del_cruce('f4b00000-0000-4000-8000-000000000010');
  RAISE EXCEPTION 'FALLA: authenticated deshizo una decisión';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK authenticated: deshacer_decision_del_cruce -> 42501';
END $$;
RESET ROLE;

-- ── tarjeta_jugada ───────────────────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE caso text[];
BEGIN
  IF public.tarjeta_jugada('d4b10000-0000-4000-8000-000000000011') THEN
    RAISE EXCEPTION 'FALLA: una tarjeta limpia figura jugada';
  END IF;
  FOREACH caso SLICE 1 IN ARRAY ARRAY[
    ['un golpe', $q$UPDATE public.ronda_libre_jugadores SET scores = '{"1":4}' WHERE id = 'f4b10000-0000-4000-8000-000000000111'$q$],
    ['una X', $q$UPDATE public.ronda_libre_jugadores SET fuera_del_hoyo = '{"1":true}' WHERE id = 'f4b10000-0000-4000-8000-000000000111'$q$],
    ['un retiro', $q$INSERT INTO public.ronda_libre_retiros (ronda_id, jugador_id, desde_hoyo) VALUES ('d4b10000-0000-4000-8000-000000000011', 'f4b10000-0000-4000-8000-000000000111', 5)$q$],
    ['un golpe tardío', $q$INSERT INTO public.ronda_libre_golpes_tardios (ronda_id, jugador_id, hoyo, golpes, de_user_id) VALUES ('d4b10000-0000-4000-8000-000000000011', 'f4b10000-0000-4000-8000-000000000111', 1, 4, 'a4b00000-0000-4000-8000-000000000001')$q$],
    ['golpes de equipo', $q$INSERT INTO public.ronda_equipos (ronda_id, nombre, scores) VALUES ('d4b10000-0000-4000-8000-000000000011', 'Equipo', '{"1":4}')$q$],
    ['la marca del primer golpe', $q$INSERT INTO public.ronda_libre_primer_golpe (ronda_id) VALUES ('d4b10000-0000-4000-8000-000000000011')$q$]
  ] LOOP
    BEGIN
      EXECUTE caso[2];
      IF NOT public.tarjeta_jugada('d4b10000-0000-4000-8000-000000000011') THEN
        RAISE EXCEPTION 'FALLA: con % la tarjeta no figura jugada', caso[1];
      END IF;
      RAISE EXCEPTION 'deshacer el caso' USING ERRCODE = 'P0001';
    EXCEPTION WHEN SQLSTATE 'P0001' THEN
      IF SQLERRM <> 'deshacer el caso' THEN RAISE; END IF;
      RAISE NOTICE 'OK tarjeta_jugada con %', caso[1];
    END;
  END LOOP;
END $$;

-- ── Como service_role ────────────────────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE service_role;

-- Desempate (D1) y confirmar ('jugado'), sobre la tarjeta cerrada y con la huella leída antes del motor.
DO $$
DECLARE v jsonb; h text; h0 text; p public.rondas_libres.hcp_pct%TYPE;
BEGIN
  h := public.huella_de_la_tarjeta('d4b10000-0000-4000-8000-000000000011');
  BEGIN
    PERFORM public.adjudicar_con_la_tarjeta('f4b00000-0000-4000-8000-000000000010', 'c4b00000-0000-4000-8000-000000000011',
                                            'desempate', NULL, 'd4b10000-0000-4000-8000-000000000011', h, 'a4b00000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'FALLA: desempate con la tarjeta en curso';
  EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK desempate con la tarjeta en curso -> P0003';
  END;
  UPDATE public.rondas_libres SET estado = 'finalizada' WHERE id = 'd4b10000-0000-4000-8000-000000000011';
  h0 := h;
  h := public.huella_de_la_tarjeta('d4b10000-0000-4000-8000-000000000011');
  IF h = h0 THEN RAISE EXCEPTION 'FALLA: cerrar la tarjeta no cambió su huella'; END IF;
  -- Lo que se anota de paso no lo lee el motor: aceptar la tarjeta, el turno del anotador, los avisos push, los
  -- tardíos usados, el updated_at de las filas y la X de Skins (`fuera_del_hoyo`) no cambian la huella (si no, un
  -- decidir chocaría sin motivo).
  UPDATE public.ronda_libre_jugadores SET tarjeta_aceptada = true, updated_at = now() + interval '1 minute',
                                          fuera_del_hoyo = '{"3":true}'
   WHERE ronda_id = 'd4b10000-0000-4000-8000-000000000011';
  UPDATE public.rondas_libres
     SET anotador_turno = anotador_turno + 1, push_hoyos_avisados = push_hoyos_avisados + 3, tardios_usados_at = now()
   WHERE id = 'd4b10000-0000-4000-8000-000000000011';
  IF public.huella_de_la_tarjeta('d4b10000-0000-4000-8000-000000000011') IS DISTINCT FROM h THEN
    RAISE EXCEPTION 'FALLA: aceptar la tarjeta, el turno, los avisos, los tardíos o la X de Skins cambiaron la huella';
  END IF;
  UPDATE public.ronda_libre_jugadores SET fuera_del_hoyo = '{}' WHERE ronda_id = 'd4b10000-0000-4000-8000-000000000011';
  RAISE NOTICE 'OK huella: tarjeta_aceptada, anotador_turno, push_hoyos_avisados, tardios_usados_at, updated_at y fuera_del_hoyo no la cambian';
  -- Lo que sí lee el motor la cambia: un golpe, el hándicap del jugador, el tee o el % de hándicap (y se vuelve atrás).
  UPDATE public.ronda_libre_jugadores SET scores = '{"2":5}' WHERE id = 'f4b10000-0000-4000-8000-000000000112';
  IF public.huella_de_la_tarjeta('d4b10000-0000-4000-8000-000000000011') = h THEN RAISE EXCEPTION 'FALLA: un golpe no cambió la huella'; END IF;
  UPDATE public.ronda_libre_jugadores SET scores = '{}' WHERE id = 'f4b10000-0000-4000-8000-000000000112';
  UPDATE public.ronda_libre_jugadores SET handicap = 7 WHERE id = 'f4b10000-0000-4000-8000-000000000112';
  IF public.huella_de_la_tarjeta('d4b10000-0000-4000-8000-000000000011') = h THEN RAISE EXCEPTION 'FALLA: el hándicap no cambió la huella'; END IF;
  UPDATE public.ronda_libre_jugadores SET handicap = 0 WHERE id = 'f4b10000-0000-4000-8000-000000000112';
  SELECT hcp_pct INTO p FROM public.rondas_libres WHERE id = 'd4b10000-0000-4000-8000-000000000011';
  UPDATE public.rondas_libres SET hcp_pct = CASE WHEN p = 85 THEN 90 ELSE 85 END WHERE id = 'd4b10000-0000-4000-8000-000000000011';
  IF public.huella_de_la_tarjeta('d4b10000-0000-4000-8000-000000000011') = h THEN RAISE EXCEPTION 'FALLA: el %% de hándicap no cambió la huella'; END IF;
  UPDATE public.rondas_libres SET hcp_pct = p WHERE id = 'd4b10000-0000-4000-8000-000000000011';
  IF public.huella_de_la_tarjeta('d4b10000-0000-4000-8000-000000000011') IS DISTINCT FROM h THEN
    RAISE EXCEPTION 'FALLA: la huella no volvió a la de antes al deshacer los cambios';
  END IF;
  RAISE NOTICE 'OK huella: un golpe, el hándicap y el %% de hándicap la cambian';
  BEGIN
    PERFORM public.adjudicar_con_la_tarjeta('f4b00000-0000-4000-8000-000000000010', 'c4b00000-0000-4000-8000-000000000011',
                                            'desempate', NULL, 'd4b10000-0000-4000-8000-000000000012', h, 'a4b00000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'FALLA: desempate con la tarjeta de otro cruce';
  EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK desempate con otra tarjeta -> P0003';
  END;
  BEGIN
    PERFORM public.adjudicar_con_la_tarjeta('f4b00000-0000-4000-8000-000000000010', 'c4b00000-0000-4000-8000-000000000011',
                                            'walkover', NULL, 'd4b10000-0000-4000-8000-000000000011', h, 'a4b00000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'FALLA: adjudicar_con_la_tarjeta aceptó un walkover';
  EXCEPTION WHEN SQLSTATE '22023' THEN RAISE NOTICE 'OK walkover sobre la tarjeta -> 22023';
  END;
  BEGIN
    PERFORM public.adjudicar_con_la_tarjeta('f4b00000-0000-4000-8000-000000000010', 'c4b00000-0000-4000-8000-000000000011',
                                            'desempate', NULL, 'd4b10000-0000-4000-8000-000000000011', h, NULL);
    RAISE EXCEPTION 'FALLA: adjudicar_con_la_tarjeta sin quién decide';
  EXCEPTION WHEN SQLSTATE '22023' THEN RAISE NOTICE 'OK sin quién decide -> 22023';
  END;
  -- La tarjeta se corrigió (reabrir, golpe, cerrar) después de leer la huella: P0003 con DETAIL 'huella'.
  UPDATE public.ronda_libre_jugadores SET scores = '{"1":4}' WHERE id = 'f4b10000-0000-4000-8000-000000000111';
  BEGIN
    PERFORM public.adjudicar_con_la_tarjeta('f4b00000-0000-4000-8000-000000000010', 'c4b00000-0000-4000-8000-000000000011',
                                            'desempate', NULL, 'd4b10000-0000-4000-8000-000000000011', h, 'a4b00000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'FALLA: desempate con la huella vieja';
  EXCEPTION WHEN SQLSTATE 'P0003' THEN
    DECLARE d text; BEGIN
      GET STACKED DIAGNOSTICS d = PG_EXCEPTION_DETAIL;
      IF d IS DISTINCT FROM 'huella' THEN RAISE EXCEPTION 'FALLA: huella vieja sin DETAIL huella (%)', d; END IF;
    END;
    RAISE NOTICE 'OK desempate con la tarjeta corregida tras leerla -> P0003 huella';
  END;
  IF EXISTS (SELECT 1 FROM public.tournament_bracket_matches WHERE id = 'f4b00000-0000-4000-8000-000000000010' AND ganador_player_id IS NOT NULL) THEN
    RAISE EXCEPTION 'FALLA: un desempate rechazado dejó ganador';
  END IF;
  h := public.huella_de_la_tarjeta('d4b10000-0000-4000-8000-000000000011');
  v := public.adjudicar_con_la_tarjeta('f4b00000-0000-4000-8000-000000000010', 'c4b00000-0000-4000-8000-000000000011',
                                       'desempate', 'texto ignorado', 'd4b10000-0000-4000-8000-000000000011', h, 'a4b00000-0000-4000-8000-000000000001');
  IF NOT EXISTS (SELECT 1 FROM public.tournament_bracket_matches WHERE id = 'f4b00000-0000-4000-8000-000000000010'
                  AND ganador_player_id = 'c4b00000-0000-4000-8000-000000000011' AND decision = 'desempate' AND resultado IS NULL
                  AND decidido_por = 'a4b00000-0000-4000-8000-000000000001')
     OR NOT EXISTS (SELECT 1 FROM public.tournament_bracket_matches WHERE id = 'f4b00000-0000-4000-8000-000000000019'
                     AND player_a_id = 'c4b00000-0000-4000-8000-000000000011' AND siembra_a = 1) THEN
    RAISE EXCEPTION 'FALLA: el desempate no fijó el ganador ni lo puso en la final (%)', v;
  END IF;
  RAISE NOTICE 'OK desempate con la tarjeta cerrada: ganador, decisión y final';
END $$;

-- Deshacer la decisión: el otro cruce avanza, la final se completa y recibe grupo y tarjeta (limpia).
DO $$
DECLARE v jsonb; g uuid;
BEGIN
  -- El comité confirma el ganador que da el motor en la tarjeta 12 cerrada ('jugado', con el texto).
  UPDATE public.rondas_libres SET estado = 'finalizada' WHERE id = 'd4b10000-0000-4000-8000-000000000012';
  v := public.adjudicar_con_la_tarjeta('f4b00000-0000-4000-8000-000000000011', 'c4b00000-0000-4000-8000-000000000012', 'jugado', '2&1',
                                       'd4b10000-0000-4000-8000-000000000012', public.huella_de_la_tarjeta('d4b10000-0000-4000-8000-000000000012'),
                                       'a4b00000-0000-4000-8000-000000000001');
  IF NOT EXISTS (SELECT 1 FROM public.tournament_bracket_matches WHERE id = 'f4b00000-0000-4000-8000-000000000011'
                  AND ganador_player_id = 'c4b00000-0000-4000-8000-000000000012' AND decision = 'jugado' AND resultado = '2&1'
                  AND decidido_por = 'a4b00000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'FALLA: confirmar no dejó jugado con el texto y quién decidió (%)', v;
  END IF;
  RAISE NOTICE 'OK confirmar: jugado con el texto del motor y decidido_por';
  -- La tarjeta 12 vuelve a en curso para las pruebas de soltar (más abajo).
  UPDATE public.rondas_libres SET estado = 'en_curso' WHERE id = 'd4b10000-0000-4000-8000-000000000012';
  v := public.crear_grupo_del_cruce('f4b00000-0000-4000-8000-000000000019', 'Final', 9);
  g := (v->>'group_id')::uuid;
  INSERT INTO public.rondas_libres (id, codigo, course_name, fecha, formato_juego, holes, estado)
  VALUES ('d4b10000-0000-4000-8000-000000000019', 'LD19', 'Cancha', current_date, 'match_play', 18, 'en_curso');
  INSERT INTO public.ronda_libre_jugadores (id, ronda_id, nombre, handicap, scores)
  VALUES ('f4b10000-0000-4000-8000-000000000191', 'd4b10000-0000-4000-8000-000000000019', 'J', 0, '{}');
  UPDATE public.tournament_groups SET ronda_libre_id = 'd4b10000-0000-4000-8000-000000000019' WHERE id = g;

  -- Con un golpe en la tarjeta de la final: P0003 y nada cambia.
  IF public.cruce_siguiente_en_juego('f4b00000-0000-4000-8000-000000000010') THEN
    RAISE EXCEPTION 'FALLA: cruce_siguiente_en_juego con la final sin juego';
  END IF;
  UPDATE public.ronda_libre_jugadores SET scores = '{"1":5}' WHERE id = 'f4b10000-0000-4000-8000-000000000191';
  IF NOT public.cruce_siguiente_en_juego('f4b00000-0000-4000-8000-000000000010')
     OR public.cruce_siguiente_en_juego('f4b00000-0000-4000-8000-000000000019') THEN
    RAISE EXCEPTION 'FALLA: cruce_siguiente_en_juego no ve la final jugada (o ve un siguiente de la final)';
  END IF;
  RAISE NOTICE 'OK cruce_siguiente_en_juego: sin juego no, jugada sí, la final no tiene siguiente';
  BEGIN
    PERFORM public.deshacer_decision_del_cruce('f4b00000-0000-4000-8000-000000000010');
    RAISE EXCEPTION 'FALLA: deshizo con la final ya jugada';
  EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK deshacer con la final jugada -> P0003';
  END;
  IF NOT EXISTS (SELECT 1 FROM public.tournament_bracket_matches WHERE id = 'f4b00000-0000-4000-8000-000000000019' AND group_id = g)
     OR NOT EXISTS (SELECT 1 FROM public.rondas_libres WHERE id = 'd4b10000-0000-4000-8000-000000000019') THEN
    RAISE EXCEPTION 'FALLA: un deshacer rechazado tocó la final';
  END IF;

  -- Sin juego: saca al ganador y descarta grupo y tarjeta de la final.
  UPDATE public.ronda_libre_jugadores SET scores = '{}' WHERE id = 'f4b10000-0000-4000-8000-000000000191';
  v := public.deshacer_decision_del_cruce('f4b00000-0000-4000-8000-000000000010');
  IF NOT (v->>'cambio')::boolean OR (v->>'grupo_descartado')::uuid IS DISTINCT FROM g THEN
    RAISE EXCEPTION 'FALLA: deshacer no informó el grupo descartado (%)', v;
  END IF;
  IF EXISTS (SELECT 1 FROM public.tournament_groups WHERE id = g)
     OR EXISTS (SELECT 1 FROM public.rondas_libres WHERE id = 'd4b10000-0000-4000-8000-000000000019')
     OR NOT EXISTS (SELECT 1 FROM public.tournament_bracket_matches WHERE id = 'f4b00000-0000-4000-8000-000000000019'
                     AND player_a_id IS NULL AND siembra_a IS NULL AND group_id IS NULL AND player_b_id = 'c4b00000-0000-4000-8000-000000000012')
     OR NOT EXISTS (SELECT 1 FROM public.tournament_bracket_matches WHERE id = 'f4b00000-0000-4000-8000-000000000010'
                     AND ganador_player_id IS NULL AND decision IS NULL) THEN
    RAISE EXCEPTION 'FALLA: deshacer no dejó la llave como antes de la decisión';
  END IF;
  RAISE NOTICE 'OK deshacer la decisión: descarta grupo y tarjeta de la final y vacía su lado';
  v := public.deshacer_decision_del_cruce('f4b00000-0000-4000-8000-000000000010');
  IF (v->>'cambio')::boolean THEN RAISE EXCEPTION 'FALLA: deshacer dos veces cambió algo'; END IF;
  RAISE NOTICE 'OK deshacer sin decisión -> sin cambio';
END $$;

-- Retiro (torneo 2): J1 v J4 (tarjeta 21 limpia), J2 v J3 (tarjeta 22 con un golpe).
DO $$
DECLARE v jsonb;
BEGIN
  v := public.adjudicar_por_retiro('f4b00000-0000-4000-8000-000000000020', 'c4b00000-0000-4000-8000-000000000024');
  IF (v->>'adjudicado')::boolean OR v->>'motivo' IS DISTINCT FROM 'compite' THEN
    RAISE EXCEPTION 'FALLA: adjudicó el cruce de alguien que compite (%)', v;
  END IF;
  RAISE NOTICE 'OK retiro de quien compite -> compite';

  UPDATE public.players SET status = 'withdrawn' WHERE id = 'c4b00000-0000-4000-8000-000000000024';
  v := public.adjudicar_por_retiro('f4b00000-0000-4000-8000-000000000020', 'c4b00000-0000-4000-8000-000000000024');
  IF NOT (v->>'adjudicado')::boolean OR v->>'decision' IS DISTINCT FROM 'walkover'
     OR NOT EXISTS (SELECT 1 FROM public.tournament_bracket_matches WHERE id = 'f4b00000-0000-4000-8000-000000000020'
                     AND ganador_player_id = 'c4b00000-0000-4000-8000-000000000021' AND decision = 'walkover')
     OR NOT EXISTS (SELECT 1 FROM public.tournament_bracket_matches WHERE id = 'f4b00000-0000-4000-8000-000000000029'
                     AND player_a_id = 'c4b00000-0000-4000-8000-000000000021') THEN
    RAISE EXCEPTION 'FALLA: WD sin juego no dio walkover al rival (%)', v;
  END IF;
  RAISE NOTICE 'OK WD sin juego -> walkover y el rival pasa';

  -- J1 se retira esperando rival en la final: no se adjudica.
  UPDATE public.players SET status = 'withdrawn' WHERE id = 'c4b00000-0000-4000-8000-000000000021';
  v := public.adjudicar_por_retiro('f4b00000-0000-4000-8000-000000000029', 'c4b00000-0000-4000-8000-000000000021');
  IF (v->>'adjudicado')::boolean OR v->>'motivo' IS DISTINCT FROM 'espera-rival'
     OR EXISTS (SELECT 1 FROM public.tournament_bracket_matches WHERE id = 'f4b00000-0000-4000-8000-000000000029' AND ganador_player_id IS NOT NULL) THEN
    RAISE EXCEPTION 'FALLA: adjudicó el WD de quien espera rival (%)', v;
  END IF;
  RAISE NOTICE 'OK WD esperando rival -> espera-rival';

  -- J3 se retira con un golpe ya anotado: retiro, J2 pasa a la final.
  UPDATE public.ronda_libre_jugadores SET scores = '{"1":4}' WHERE id = 'f4b10000-0000-4000-8000-000000000221';
  UPDATE public.players SET status = 'withdrawn' WHERE id = 'c4b00000-0000-4000-8000-000000000023';
  v := public.adjudicar_por_retiro('f4b00000-0000-4000-8000-000000000021', 'c4b00000-0000-4000-8000-000000000023');
  IF NOT (v->>'adjudicado')::boolean OR v->>'decision' IS DISTINCT FROM 'retiro'
     OR NOT EXISTS (SELECT 1 FROM public.tournament_bracket_matches WHERE id = 'f4b00000-0000-4000-8000-000000000029'
                     AND player_a_id = 'c4b00000-0000-4000-8000-000000000021' AND player_b_id = 'c4b00000-0000-4000-8000-000000000022') THEN
    RAISE EXCEPTION 'FALLA: retiro con juego no dio retiro al rival (%)', v;
  END IF;
  RAISE NOTICE 'OK retiro con juego -> retiro y el rival pasa';
  v := public.adjudicar_por_retiro('f4b00000-0000-4000-8000-000000000021', 'c4b00000-0000-4000-8000-000000000023');
  IF (v->>'adjudicado')::boolean OR v->>'motivo' IS DISTINCT FROM 'decidido' THEN
    RAISE EXCEPTION 'FALLA: el segundo retiro no fue no-op (%)', v;
  END IF;
  RAISE NOTICE 'OK retiro repetido -> decidido';

  -- Final: J1 retirado (esperaba) y ahora J2 descalificado (DQ cuenta igual que WD): los dos, lo decide el comité.
  UPDATE public.players SET status = 'disqualified' WHERE id = 'c4b00000-0000-4000-8000-000000000022';
  v := public.adjudicar_por_retiro('f4b00000-0000-4000-8000-000000000029', 'c4b00000-0000-4000-8000-000000000021');
  IF (v->>'adjudicado')::boolean OR v->>'motivo' IS DISTINCT FROM 'los-dos' THEN
    RAISE EXCEPTION 'FALLA: adjudicó un cruce con los dos retirados (%)', v;
  END IF;
  RAISE NOTICE 'OK cruce desierto -> los-dos (comité)';
END $$;

-- Deshacer «Se retiró» (torneo 2): J4 vuelve a competir; su walkover automático (cruce 20) se deshace.
DO $$
DECLARE v jsonb;
BEGIN
  BEGIN
    PERFORM public.deshacer_adjudicacion_por_retiro('f4b00000-0000-4000-8000-000000000020', 'c4b00000-0000-4000-8000-000000000022');
    RAISE EXCEPTION 'FALLA: deshizo con un jugador de otro cruce';
  EXCEPTION WHEN SQLSTATE '22023' THEN RAISE NOTICE 'OK deshacer retiro de un jugador ajeno -> 22023';
  END;
  v := public.deshacer_adjudicacion_por_retiro('f4b00000-0000-4000-8000-000000000020', 'c4b00000-0000-4000-8000-000000000024');
  IF (v->>'cambio')::boolean OR v->>'motivo' IS DISTINCT FROM 'retirado' THEN
    RAISE EXCEPTION 'FALLA: deshizo el walkover de quien sigue retirado (%)', v;
  END IF;
  RAISE NOTICE 'OK deshacer con el jugador todavía retirado -> retirado';
END $$;
-- Vuelven a competir J4 y J3 por el MISMO camino que la app (service_role → RPC `deshacer_retiro`, exenta del guarda
-- `aprobar_en_juego`); después, como en player-status-actions, se deshace la adjudicación automática.
DO $$
DECLARE n integer;
BEGIN
  -- En una variable: el orden de evaluación de un OR no está garantizado (el EXISTS podría mirar antes).
  n := public.deshacer_retiro('d4b00000-0000-4000-8000-000000000002',
         ARRAY['c4b00000-0000-4000-8000-000000000024', 'c4b00000-0000-4000-8000-000000000023']::uuid[], NULL);
  IF n <> 2
     OR EXISTS (SELECT 1 FROM public.players WHERE id IN ('c4b00000-0000-4000-8000-000000000024', 'c4b00000-0000-4000-8000-000000000023')
                AND status <> 'approved') THEN
    RAISE EXCEPTION 'FALLA: deshacer_retiro no devolvió a J4 y J3 a competir';
  END IF;
  RAISE NOTICE 'OK deshacer_retiro (service_role) con la llave en juego -> aprobados';
END $$;
DO $$
DECLARE v jsonb;
BEGIN
  v := public.deshacer_adjudicacion_por_retiro('f4b00000-0000-4000-8000-000000000020', 'c4b00000-0000-4000-8000-000000000024');
  IF NOT (v->>'cambio')::boolean
     OR NOT EXISTS (SELECT 1 FROM public.tournament_bracket_matches WHERE id = 'f4b00000-0000-4000-8000-000000000020'
                     AND ganador_player_id IS NULL AND decision IS NULL)
     OR NOT EXISTS (SELECT 1 FROM public.tournament_bracket_matches WHERE id = 'f4b00000-0000-4000-8000-000000000029' AND player_a_id IS NULL) THEN
    RAISE EXCEPTION 'FALLA: no deshizo el walkover automático de quien volvió (%)', v;
  END IF;
  RAISE NOTICE 'OK deshacer «Se retiró»: el walkover automático se deshace y la final queda sin ese lado';
  v := public.deshacer_adjudicacion_por_retiro('f4b00000-0000-4000-8000-000000000020', 'c4b00000-0000-4000-8000-000000000024');
  IF (v->>'cambio')::boolean OR v->>'motivo' IS DISTINCT FROM 'sin-adjudicacion' THEN
    RAISE EXCEPTION 'FALLA: deshacer dos veces cambió algo (%)', v;
  END IF;
  RAISE NOTICE 'OK deshacer sin adjudicación -> sin-adjudicacion';

  -- El comité adjudica el mismo walkover: deshacer el retiro no lo toca.
  PERFORM public.avanzar_llave('f4b00000-0000-4000-8000-000000000020', 'c4b00000-0000-4000-8000-000000000021', 'walkover', NULL,
                               'a4b00000-0000-4000-8000-000000000001');
  v := public.deshacer_adjudicacion_por_retiro('f4b00000-0000-4000-8000-000000000020', 'c4b00000-0000-4000-8000-000000000024');
  IF (v->>'cambio')::boolean OR v->>'motivo' IS DISTINCT FROM 'comite'
     OR NOT EXISTS (SELECT 1 FROM public.tournament_bracket_matches WHERE id = 'f4b00000-0000-4000-8000-000000000020'
                     AND ganador_player_id = 'c4b00000-0000-4000-8000-000000000021' AND decision = 'walkover') THEN
    RAISE EXCEPTION 'FALLA: deshacer el retiro tocó una adjudicación del comité (%)', v;
  END IF;
  RAISE NOTICE 'OK adjudicación del comité -> comite, sin cambio';

  -- El retiro automático de J3 (cruce 21) con la final ya decidida: P0003 y nada cambia.
  PERFORM public.avanzar_llave('f4b00000-0000-4000-8000-000000000029', 'c4b00000-0000-4000-8000-000000000021', 'walkover', NULL,
                               'a4b00000-0000-4000-8000-000000000001');
  BEGIN
    PERFORM public.deshacer_adjudicacion_por_retiro('f4b00000-0000-4000-8000-000000000021', 'c4b00000-0000-4000-8000-000000000023');
    RAISE EXCEPTION 'FALLA: deshizo un retiro con la final decidida';
  EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK deshacer retiro con el siguiente decidido -> P0003';
  END;
  IF NOT EXISTS (SELECT 1 FROM public.tournament_bracket_matches WHERE id = 'f4b00000-0000-4000-8000-000000000021'
                  AND ganador_player_id = 'c4b00000-0000-4000-8000-000000000022' AND decision = 'retiro') THEN
    RAISE EXCEPTION 'FALLA: un deshacer rechazado tocó el cruce';
  END IF;
END $$;

-- Soltar una tarjeta completa (la tabla de SI falló tras armarla).
DO $$
DECLARE v jsonb;
BEGIN
  v := public.deshacer_tarjeta_del_cruce('e4b00000-0000-4000-8000-000000000012', 'd4b10000-0000-4000-8000-000000000012');
  IF (v->>'deshecho')::boolean OR v->>'motivo' IS DISTINCT FROM 'resuelto' THEN
    RAISE EXCEPTION 'FALLA: el envoltorio soltó una tarjeta completa (%)', v;
  END IF;
  RAISE NOTICE 'OK deshacer_tarjeta_del_cruce sobre una completa -> resuelto';
  -- El cruce 11 ya tiene ganador: se suelta la del grupo 2 del torneo 1 reabriendo su cruce primero no hace falta, la
  -- función mira la tarjeta y el grupo, no el cruce.
  UPDATE public.ronda_libre_jugadores SET scores = '{"1":4}' WHERE id = 'f4b10000-0000-4000-8000-000000000121';
  v := public.soltar_tarjeta_del_cruce('e4b00000-0000-4000-8000-000000000012', 'd4b10000-0000-4000-8000-000000000012', false);
  IF (v->>'deshecho')::boolean OR v->>'motivo' IS DISTINCT FROM 'con-golpes' THEN
    RAISE EXCEPTION 'FALLA: soltó una tarjeta completa con golpes (%)', v;
  END IF;
  RAISE NOTICE 'OK soltar completa con golpes -> con-golpes';
  UPDATE public.ronda_libre_jugadores SET scores = '{}' WHERE id = 'f4b10000-0000-4000-8000-000000000121';
  v := public.soltar_tarjeta_del_cruce('e4b00000-0000-4000-8000-000000000012', 'd4b10000-0000-4000-8000-000000000012', false);
  IF NOT (v->>'deshecho')::boolean
     OR EXISTS (SELECT 1 FROM public.rondas_libres WHERE id = 'd4b10000-0000-4000-8000-000000000012')
     OR EXISTS (SELECT 1 FROM public.tournament_group_players WHERE group_id = 'e4b00000-0000-4000-8000-000000000012' AND jugador_ronda_id IS NOT NULL)
     OR EXISTS (SELECT 1 FROM public.tournament_groups WHERE id = 'e4b00000-0000-4000-8000-000000000012' AND ronda_libre_id IS NOT NULL) THEN
    RAISE EXCEPTION 'FALLA: no soltó la tarjeta completa y limpia (%)', v;
  END IF;
  RAISE NOTICE 'OK soltar completa y limpia -> deshecho, grupo sin enlaces';
END $$;

-- ── Completar el enlace de una tarjeta cerrada a medio enlazar (torneo 3, como postgres para armar los casos) ──
-- G31: J31 enlazado a su fila, J34 sin enlace y su fila (con su usuario) suelta. G32: J32 y J33 sin enlace.
RESET ROLE;
INSERT INTO auth.users (id, email, raw_user_meta_data)
SELECT ('a4b00000-0000-4000-8000-00000000013' || n)::uuid, 'j3' || n || '-llave-decidir@prueba.test', jsonb_build_object('name', 'Jugador 3' || n)
FROM generate_series(1, 4) n;
INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status, bracket_mode) VALUES
  ('d4b00000-0000-4000-8000-000000000003', 'Llave enlace', 'llave-decidir-3', 'a4b00000-0000-4000-8000-000000000001', current_date, 'in_progress', 'single_elimination');
INSERT INTO public.players (id, tournament_id, player_name, handicap_at_registration, status, user_id)
SELECT ('c4b00000-0000-4000-8000-00000000003' || n)::uuid, 'd4b00000-0000-4000-8000-000000000003', 'Jugador 3' || n, n, 'approved',
       ('a4b00000-0000-4000-8000-00000000013' || n)::uuid
FROM generate_series(1, 4) n;
INSERT INTO public.rondas_libres (id, codigo, course_name, fecha, formato_juego, holes, estado)
SELECT ('d4b10000-0000-4000-8000-00000000003' || n)::uuid, 'LD3' || n, 'Cancha', current_date, 'match_play', 18, 'finalizada'
FROM generate_series(1, 2) n;
-- Fila j de la tarjeta n: del jugador n (j = 1) o 5 - n (j = 2). En G31 con su usuario; en G32 sin usuario.
INSERT INTO public.ronda_libre_jugadores (id, ronda_id, nombre, handicap, scores, user_id)
SELECT ('f4b10000-0000-4000-8000-0000000003' || n || j)::uuid, ('d4b10000-0000-4000-8000-00000000003' || n)::uuid, 'J', 0, '{"1":4}',
       CASE WHEN n = 1 THEN ('a4b00000-0000-4000-8000-00000000013' || CASE j WHEN 1 THEN n ELSE 5 - n END)::uuid END
FROM generate_series(1, 2) n, generate_series(1, 2) j;
INSERT INTO public.tournament_groups (id, tournament_id, name, ronda_libre_id)
SELECT ('e4b00000-0000-4000-8000-00000000003' || n)::uuid, 'd4b00000-0000-4000-8000-000000000003', 'G' || n,
       ('d4b10000-0000-4000-8000-00000000003' || n)::uuid
FROM generate_series(1, 2) n;
INSERT INTO public.tournament_group_players (group_id, player_id, jugador_ronda_id)
SELECT ('e4b00000-0000-4000-8000-00000000003' || n)::uuid,
       ('c4b00000-0000-4000-8000-00000000003' || CASE j WHEN 1 THEN n ELSE 5 - n END)::uuid,
       CASE WHEN n = 1 AND j = 1 THEN 'f4b10000-0000-4000-8000-000000000311'::uuid END
FROM generate_series(1, 2) n, generate_series(1, 2) j;
INSERT INTO public.tournament_bracket_matches (id, tournament_id, ronda, posicion, player_a_id, siembra_a, player_b_id, siembra_b, group_id)
SELECT ('f4b00000-0000-4000-8000-00000000003' || p)::uuid, 'd4b00000-0000-4000-8000-000000000003', 1, p,
       ('c4b00000-0000-4000-8000-00000000003' || (p + 1))::uuid, p + 1,
       ('c4b00000-0000-4000-8000-00000000003' || (4 - p))::uuid, 4 - p,
       ('e4b00000-0000-4000-8000-00000000003' || (p + 1))::uuid
FROM generate_series(0, 1) p;

SET LOCAL ROLE service_role;
DO $$
DECLARE v jsonb;
  g31 constant uuid := 'e4b00000-0000-4000-8000-000000000031'; r31 constant uuid := 'd4b10000-0000-4000-8000-000000000031';
  g32 constant uuid := 'e4b00000-0000-4000-8000-000000000032'; r32 constant uuid := 'd4b10000-0000-4000-8000-000000000032';
BEGIN
  -- Otra tarjeta: «resuelto», sin tocar nada.
  v := public.completar_enlace_del_cruce(g31, r32);
  IF (v->>'completado')::boolean OR v->>'motivo' IS DISTINCT FROM 'resuelto' THEN RAISE EXCEPTION 'FALLA: completó con otra tarjeta (%)', v; END IF;
  -- Uno sin enlace, su fila con su usuario: se completa (y la cerrada no se borra).
  v := public.completar_enlace_del_cruce(g31, r31);
  IF NOT (v->>'completado')::boolean
     OR (SELECT jugador_ronda_id FROM public.tournament_group_players WHERE group_id = g31 AND player_id = 'c4b00000-0000-4000-8000-000000000034')
        IS DISTINCT FROM 'f4b10000-0000-4000-8000-000000000312'
     OR (SELECT jugador_ronda_id FROM public.tournament_group_players WHERE group_id = g31 AND player_id = 'c4b00000-0000-4000-8000-000000000031')
        IS DISTINCT FROM 'f4b10000-0000-4000-8000-000000000311'
     OR NOT EXISTS (SELECT 1 FROM public.rondas_libres WHERE id = r31 AND estado = 'finalizada') THEN
    RAISE EXCEPTION 'FALLA: no completó el enlace de la tarjeta cerrada (%)', v;
  END IF;
  v := public.completar_enlace_del_cruce(g31, r31);
  IF NOT (v->>'completado')::boolean THEN RAISE EXCEPTION 'FALLA: la ya completa no responde completado (%)', v; END IF;
  RAISE NOTICE 'OK completar: otra tarjeta -> resuelto; uno sin enlace -> su fila; ya completa -> completado';

  -- Dos sin enlace y filas sin usuario: ambiguo, y nada cambia (todo o nada).
  v := public.completar_enlace_del_cruce(g32, r32);
  IF (v->>'completado')::boolean OR v->>'motivo' IS DISTINCT FROM 'ambiguo'
     OR EXISTS (SELECT 1 FROM public.tournament_group_players WHERE group_id = g32 AND jugador_ronda_id IS NOT NULL) THEN
    RAISE EXCEPTION 'FALLA: enlazó a dos sin enlace sin usuarios que los distingan (%)', v;
  END IF;
  -- Dos sin enlace, una fila con el usuario de J33 y otra sin usuario: el descarte solo vale con UNO sin enlace (si no,
  -- dependería del orden en que se miran): ambiguo, sin tocar nada.
  UPDATE public.ronda_libre_jugadores SET user_id = 'a4b00000-0000-4000-8000-000000000133' WHERE id = 'f4b10000-0000-4000-8000-000000000321';
  v := public.completar_enlace_del_cruce(g32, r32);
  IF (v->>'completado')::boolean OR v->>'motivo' IS DISTINCT FROM 'ambiguo'
     OR EXISTS (SELECT 1 FROM public.tournament_group_players WHERE group_id = g32 AND jugador_ronda_id IS NOT NULL) THEN
    RAISE EXCEPTION 'FALLA: completó por descarte con dos sin enlace (%)', v;
  END IF;
  -- Con usuarios cruzados respecto del orden de las filas: cada uno va a la fila de SU usuario.
  UPDATE public.ronda_libre_jugadores SET user_id = 'a4b00000-0000-4000-8000-000000000133' WHERE id = 'f4b10000-0000-4000-8000-000000000321';
  UPDATE public.ronda_libre_jugadores SET user_id = 'a4b00000-0000-4000-8000-000000000132' WHERE id = 'f4b10000-0000-4000-8000-000000000322';
  v := public.completar_enlace_del_cruce(g32, r32);
  IF NOT (v->>'completado')::boolean
     OR (SELECT jugador_ronda_id FROM public.tournament_group_players WHERE group_id = g32 AND player_id = 'c4b00000-0000-4000-8000-000000000032')
        IS DISTINCT FROM 'f4b10000-0000-4000-8000-000000000322'
     OR (SELECT jugador_ronda_id FROM public.tournament_group_players WHERE group_id = g32 AND player_id = 'c4b00000-0000-4000-8000-000000000033')
        IS DISTINCT FROM 'f4b10000-0000-4000-8000-000000000321' THEN
    RAISE EXCEPTION 'FALLA: no enlazó a cada uno con la fila de su usuario (%)', v;
  END IF;
  RAISE NOTICE 'OK completar: dos sin usuarios -> ambiguo sin tocar nada; con usuarios -> cada uno a la suya';

  -- Uno sin enlace y la fila suelta es de OTRO usuario: ambiguo. Sin usuario (por descarte): se completa.
  UPDATE public.tournament_group_players SET jugador_ronda_id = NULL WHERE group_id = g32 AND player_id = 'c4b00000-0000-4000-8000-000000000033';
  UPDATE public.ronda_libre_jugadores SET user_id = 'a4b00000-0000-4000-8000-000000000131' WHERE id = 'f4b10000-0000-4000-8000-000000000321';
  v := public.completar_enlace_del_cruce(g32, r32);
  IF (v->>'completado')::boolean OR v->>'motivo' IS DISTINCT FROM 'ambiguo' THEN
    RAISE EXCEPTION 'FALLA: enlazó a un jugador con la fila de otro usuario (%)', v;
  END IF;
  UPDATE public.ronda_libre_jugadores SET user_id = NULL WHERE id = 'f4b10000-0000-4000-8000-000000000321';
  -- Una tercera fila en la tarjeta: no-calza.
  INSERT INTO public.ronda_libre_jugadores (id, ronda_id, nombre, handicap, scores) VALUES ('f4b10000-0000-4000-8000-000000000329', r32, 'X', 0, '{}');
  v := public.completar_enlace_del_cruce(g32, r32);
  IF (v->>'completado')::boolean OR v->>'motivo' IS DISTINCT FROM 'no-calza' THEN
    RAISE EXCEPTION 'FALLA: completó una tarjeta con tres filas (%)', v;
  END IF;
  DELETE FROM public.ronda_libre_jugadores WHERE id = 'f4b10000-0000-4000-8000-000000000329';
  v := public.completar_enlace_del_cruce(g32, r32);
  IF NOT (v->>'completado')::boolean
     OR (SELECT jugador_ronda_id FROM public.tournament_group_players WHERE group_id = g32 AND player_id = 'c4b00000-0000-4000-8000-000000000033')
        IS DISTINCT FROM 'f4b10000-0000-4000-8000-000000000321' THEN
    RAISE EXCEPTION 'FALLA: no completó por descarte con la única fila suelta sin usuario (%)', v;
  END IF;
  RAISE NOTICE 'OK completar: fila de otro usuario -> ambiguo; tres filas -> no-calza; única suelta sin usuario -> completa';
END $$;

-- ── Deshacer «Se retiró» de quien no tiene grupo por la llave (torneo 4, como postgres para armar los casos) ───
-- R1 pos 0 = J41 con bye (espera rival en la R2 pos 0, sin grupo); R1 pos 1 = J42 v J43 (grupo con tarjeta: el torneo
-- se anota por grupos); R1 pos 2 = J44 v J45 sin grupo, ganado por J45 por walkover; J46 inscrito fuera de la llave.
RESET ROLE;
INSERT INTO auth.users (id, email, raw_user_meta_data)
SELECT ('a4b00000-0000-4000-8000-00000000014' || n)::uuid, 'j4' || n || '-llave-decidir@prueba.test', jsonb_build_object('name', 'Jugador 4' || n)
FROM generate_series(1, 6) n;
INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status, bracket_mode) VALUES
  ('d4b00000-0000-4000-8000-000000000004', 'Llave bye', 'llave-decidir-4', 'a4b00000-0000-4000-8000-000000000001', current_date, 'in_progress', 'single_elimination');
INSERT INTO public.players (id, tournament_id, player_name, handicap_at_registration, status, user_id)
SELECT ('c4b00000-0000-4000-8000-00000000004' || n)::uuid, 'd4b00000-0000-4000-8000-000000000004', 'Jugador 4' || n, n, 'approved',
       ('a4b00000-0000-4000-8000-00000000014' || n)::uuid
FROM generate_series(1, 6) n;
INSERT INTO public.rondas_libres (id, codigo, course_name, fecha, formato_juego, holes, estado) VALUES
  ('d4b10000-0000-4000-8000-000000000042', 'LD42', 'Cancha', current_date, 'match_play', 18, 'en_curso');
INSERT INTO public.ronda_libre_jugadores (id, ronda_id, nombre, handicap, scores) VALUES
  ('f4b10000-0000-4000-8000-000000000421', 'd4b10000-0000-4000-8000-000000000042', 'J', 0, '{}'),
  ('f4b10000-0000-4000-8000-000000000422', 'd4b10000-0000-4000-8000-000000000042', 'J', 0, '{}');
INSERT INTO public.tournament_groups (id, tournament_id, name, ronda_libre_id) VALUES
  ('e4b00000-0000-4000-8000-000000000042', 'd4b00000-0000-4000-8000-000000000004', 'G2', 'd4b10000-0000-4000-8000-000000000042');
INSERT INTO public.tournament_group_players (group_id, player_id, jugador_ronda_id) VALUES
  ('e4b00000-0000-4000-8000-000000000042', 'c4b00000-0000-4000-8000-000000000042', 'f4b10000-0000-4000-8000-000000000421'),
  ('e4b00000-0000-4000-8000-000000000042', 'c4b00000-0000-4000-8000-000000000043', 'f4b10000-0000-4000-8000-000000000422');
INSERT INTO public.tournament_bracket_matches (id, tournament_id, ronda, posicion, player_a_id, siembra_a, player_b_id, siembra_b,
                                               group_id, ganador_player_id, decision, decidido_por) VALUES
  ('f4b00000-0000-4000-8000-000000000040', 'd4b00000-0000-4000-8000-000000000004', 1, 0,
   'c4b00000-0000-4000-8000-000000000041', 1, NULL, NULL, NULL, 'c4b00000-0000-4000-8000-000000000041', 'bye', NULL),
  ('f4b00000-0000-4000-8000-000000000041', 'd4b00000-0000-4000-8000-000000000004', 1, 1,
   'c4b00000-0000-4000-8000-000000000042', 4, 'c4b00000-0000-4000-8000-000000000043', 5, 'e4b00000-0000-4000-8000-000000000042', NULL, NULL, NULL),
  ('f4b00000-0000-4000-8000-000000000042', 'd4b00000-0000-4000-8000-000000000004', 1, 2,
   'c4b00000-0000-4000-8000-000000000044', 2, 'c4b00000-0000-4000-8000-000000000045', 3, NULL,
   'c4b00000-0000-4000-8000-000000000045', 'walkover', 'a4b00000-0000-4000-8000-000000000001'),
  ('f4b00000-0000-4000-8000-000000000049', 'd4b00000-0000-4000-8000-000000000004', 2, 0,
   'c4b00000-0000-4000-8000-000000000041', 1, NULL, NULL, NULL, NULL, NULL, NULL);
UPDATE public.players SET status = 'withdrawn'
 WHERE id IN ('c4b00000-0000-4000-8000-000000000041', 'c4b00000-0000-4000-8000-000000000044', 'c4b00000-0000-4000-8000-000000000046');

SET LOCAL ROLE service_role;
DO $$
DECLARE v jsonb; n integer;
  t4  constant uuid := 'd4b00000-0000-4000-8000-000000000004';
  j41 constant uuid := 'c4b00000-0000-4000-8000-000000000041';
  j44 constant uuid := 'c4b00000-0000-4000-8000-000000000044';
  j46 constant uuid := 'c4b00000-0000-4000-8000-000000000046';
BEGIN
  -- El WD de quien espera rival no se adjudica (D4): sigue en la R2 sin ganador.
  v := public.adjudicar_por_retiro('f4b00000-0000-4000-8000-000000000049', j41);
  IF (v->>'adjudicado')::boolean OR v->>'motivo' IS DISTINCT FROM 'espera-rival' THEN
    RAISE EXCEPTION 'FALLA: adjudicó el cruce de quien espera rival (%)', v;
  END IF;
  -- Vuelve a competir aunque nunca tuvo grupo: su cruce de la llave sigue sin ganador.
  n := public.deshacer_retiro(t4, ARRAY[j41]::uuid[], NULL);
  IF n <> 1 OR (SELECT status FROM public.players WHERE id = j41) IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'FALLA: no devolvió a competir al del bye que espera rival';
  END IF;
  RAISE NOTICE 'OK deshacer_retiro del bye que espera rival (sin grupo) -> aprobado';

  -- Inscrito fuera de la llave y sin grupo: sigue sin tarjeta.
  BEGIN
    PERFORM public.deshacer_retiro(t4, ARRAY[j46]::uuid[], NULL);
    RAISE EXCEPTION 'FALLA: devolvió a competir a quien no tiene grupo ni cruce';
  EXCEPTION WHEN SQLSTATE 'P0003' THEN
    IF SQLERRM NOT LIKE '%tarjeta de un grupo%' THEN RAISE; END IF;
    RAISE NOTICE 'OK deshacer_retiro sin grupo ni cruce -> sin_tarjeta';
  END;

  -- Perdió su cruce por un walkover del COMITÉ (decidido_por): no vuelve por la llave.
  BEGIN
    PERFORM public.deshacer_retiro(t4, ARRAY[j44]::uuid[], NULL);
    RAISE EXCEPTION 'FALLA: devolvió a competir a quien perdió por decisión del comité';
  EXCEPTION WHEN SQLSTATE 'P0003' THEN
    IF SQLERRM NOT LIKE '%tarjeta de un grupo%' THEN RAISE; END IF;
    RAISE NOTICE 'OK deshacer_retiro de quien perdió por el comité -> sin_tarjeta';
  END;
END $$;
-- El mismo walkover, pero AUTOMÁTICO (sin decidido_por): vuelve (después la ruta deshace la adjudicación).
RESET ROLE;
UPDATE public.tournament_bracket_matches SET decidido_por = NULL WHERE id = 'f4b00000-0000-4000-8000-000000000042';
SET LOCAL ROLE service_role;
DO $$
DECLARE n integer;
BEGIN
  n := public.deshacer_retiro('d4b00000-0000-4000-8000-000000000004', ARRAY['c4b00000-0000-4000-8000-000000000044']::uuid[], NULL);
  IF n <> 1 OR (SELECT status FROM public.players WHERE id = 'c4b00000-0000-4000-8000-000000000044') IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'FALLA: no devolvió a competir a quien perdió por un walkover automático';
  END IF;
  RAISE NOTICE 'OK deshacer_retiro de quien perdió por walkover automático (sin grupo) -> aprobado';
END $$;
-- El GANADOR del walkover automático (J45: sin otro cruce ni grupo), retirado después, no vuelve por la llave: la
-- adjudicación no fue en su contra.
RESET ROLE;
UPDATE public.players SET status = 'withdrawn' WHERE id = 'c4b00000-0000-4000-8000-000000000045';
SET LOCAL ROLE service_role;
DO $$ BEGIN
  PERFORM public.deshacer_retiro('d4b00000-0000-4000-8000-000000000004', ARRAY['c4b00000-0000-4000-8000-000000000045']::uuid[], NULL);
  RAISE EXCEPTION 'FALLA: devolvió a competir al ganador del walkover automático sin grupo ni otro cruce';
EXCEPTION WHEN SQLSTATE 'P0003' THEN
  IF SQLERRM NOT LIKE '%tarjeta de un grupo%' THEN RAISE; END IF;
  RAISE NOTICE 'OK deshacer_retiro del ganador del walkover automático (sin grupo ni otro cruce) -> sin_tarjeta';
END $$;
-- Lo mismo que J44 con un retiro AUTOMÁTICO (decision 'retiro': se jugó con la tarjeta): vuelve.
RESET ROLE;
UPDATE public.tournament_bracket_matches SET decision = 'retiro' WHERE id = 'f4b00000-0000-4000-8000-000000000042';
UPDATE public.players SET status = 'withdrawn' WHERE id = 'c4b00000-0000-4000-8000-000000000044';
SET LOCAL ROLE service_role;
DO $$
DECLARE n integer;
BEGIN
  n := public.deshacer_retiro('d4b00000-0000-4000-8000-000000000004', ARRAY['c4b00000-0000-4000-8000-000000000044']::uuid[], NULL);
  IF n <> 1 OR (SELECT status FROM public.players WHERE id = 'c4b00000-0000-4000-8000-000000000044') IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'FALLA: no devolvió a competir a quien perdió por un retiro automático';
  END IF;
  RAISE NOTICE 'OK deshacer_retiro de quien perdió por retiro automático (sin grupo) -> aprobado';
END $$;

-- Ningún grupo con tarjeta (transitorio: la reconciliación soltó la última tarjeta sin juego antes de volver a
-- armarla; al iniciar no pasa: el inicio no arranca con un grupo sin tarjeta). Sin grupos que anotar, la vigente es
-- `rounds`: el bye que el inicio dejó con su tarjeta individual de la ronda 1 vuelve igual (no queda en 409).
RESET ROLE;
UPDATE public.tournament_groups SET ronda_libre_id = NULL WHERE tournament_id = 'd4b00000-0000-4000-8000-000000000004';
UPDATE public.players SET status = 'withdrawn' WHERE id = 'c4b00000-0000-4000-8000-000000000041';
INSERT INTO public.rounds (tournament_id, player_id, round_number, status) VALUES
  ('d4b00000-0000-4000-8000-000000000004', 'c4b00000-0000-4000-8000-000000000041', 1, 'in_progress');
SET LOCAL ROLE service_role;
DO $$
DECLARE n integer;
BEGIN
  n := public.deshacer_retiro('d4b00000-0000-4000-8000-000000000004', ARRAY['c4b00000-0000-4000-8000-000000000041']::uuid[], NULL);
  IF n <> 1 OR (SELECT status FROM public.players WHERE id = 'c4b00000-0000-4000-8000-000000000041') IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'FALLA: sin grupos con tarjeta, el bye con su tarjeta de rounds no volvió';
  END IF;
  RAISE NOTICE 'OK sin grupos con tarjeta: el bye vuelve por su tarjeta de rounds';
END $$;

RESET ROLE;
ROLLBACK;
