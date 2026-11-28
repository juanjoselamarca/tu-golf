-- Pruebas SQL de 20261129100000_handicap_de_equipo_de_club (hándicap del equipo de club escrito después de crear) con
-- ROLES REALES (anon / authenticated + su JWT), contra el Postgres desechable del check `esquema`
-- (scripts/ci/esquema.mjs), con todas las migraciones aplicadas.
--
-- Qué exige:
--   · el predicado: neto ∧ club ∧ handicap_equipo NULL (gross, calculado o con número no faltan);
--   · anon no ejecuta la RPC; permisos: el anotador escribe SU equipo; el creador no el que anota otro celular y sí
--     uno sin anotador; un extraño nada; con admin_mode el creador o el marcador (admin_user_id);
--   · rango 0..2*holes (36 en 18, 18 en 9) y NULL → 22023; ronda gross → 22023; escribe el MISMO número en ambas
--     columnas; repetir el número es ok;
--   · demo, ronda de torneo, equipo que no es de club → P0003; ronda cerrada → P0002; ronda inexistente → P0001;
--   · por la tabla el creador no cambia el hándicap de un equipo de club ni el handicap_origen (42501); el de un
--     equipo calculado sí, como siempre;
--   · terminar sin hándicap → {estado:'falta_handicap'} sin marcar; con él termina y cierra al último;
--   · equipo terminado: otro número → P0003 equipo_terminado; reabrir + escribir pasa;
--   · finalizar_ronda_libre rechaza una ronda neto con un equipo de club sin hándicap (DETAIL falta_handicap_equipo)
--     y cierra con él; una ronda gross con equipos de club sin número cierra como siempre;
--   · la ronda de torneo queda intacta.
--
-- Cada caso es un DO que lanza una excepción si el resultado no es el esperado. Todo termina en ROLLBACK.

BEGIN;

-- ── Datos (como postgres) ────────────────────────────────────────────────────────────────────────────────────
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a9d00000-0000-4000-8000-000000000001', 'creador-hcpclub@prueba.test', '{"name":"Creador"}'),
  ('a9d00000-0000-4000-8000-000000000002', 'pedro-hcpclub@prueba.test', '{"name":"Pedro"}'),
  ('a9d00000-0000-4000-8000-000000000004', 'extrano-hcpclub@prueba.test', '{"name":"Extraño"}');

INSERT INTO public.rondas_libres (id, codigo, course_name, fecha, creador_id, formato_juego, modo_juego, holes, estado, admin_mode, es_demo) VALUES
  -- Un celular por equipo, neto, 18 hoyos, sin hándicap al crear: el caso del sábado.
  ('b9d00000-0000-4000-8000-000000000001', 'HCC001', 'Cancha', current_date,
   'a9d00000-0000-4000-8000-000000000001', 'scramble', 'neto', 18, 'en_curso', false, false),
  -- Un celular para todos (admin_mode), neto, 9 hoyos.
  ('b9d00000-0000-4000-8000-000000000002', 'HCC002', 'Cancha', current_date,
   'a9d00000-0000-4000-8000-000000000001', 'scramble', 'neto', 9, 'en_curso', true, false),
  -- Gross: el equipo de club va sin número.
  ('b9d00000-0000-4000-8000-000000000003', 'HCC003', 'Cancha', current_date,
   'a9d00000-0000-4000-8000-000000000001', 'scramble', 'gross', 18, 'en_curso', true, false),
  -- Ronda de torneo.
  ('b9d00000-0000-4000-8000-000000000004', 'HCC004', 'Cancha', current_date,
   'a9d00000-0000-4000-8000-000000000001', 'scramble', 'neto', 18, 'en_curso', false, false),
  -- Neto con un equipo calculado (no de club).
  ('b9d00000-0000-4000-8000-000000000005', 'HCC005', 'Cancha', current_date,
   'a9d00000-0000-4000-8000-000000000001', 'scramble', 'neto', 18, 'en_curso', false, false),
  -- Demo.
  ('b9d00000-0000-4000-8000-000000000006', 'HCC006', 'Cancha', current_date,
   'a9d00000-0000-4000-8000-000000000001', 'scramble', 'neto', 18, 'en_curso', false, true);
-- Un celular para todos con Pedro de marcador (admin_user_id distinto del creador).
INSERT INTO public.rondas_libres (id, codigo, course_name, fecha, creador_id, formato_juego, modo_juego, holes, estado, admin_mode, admin_user_id, es_demo) VALUES
  ('b9d00000-0000-4000-8000-000000000007', 'HCC007', 'Cancha', current_date,
   'a9d00000-0000-4000-8000-000000000001', 'scramble', 'neto', 18, 'en_curso', true,
   'a9d00000-0000-4000-8000-000000000002', false);

INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status) VALUES
  ('d9d00000-0000-4000-8000-000000000004', 'Torneo hcp club', 'hcp-club-torneo', 'a9d00000-0000-4000-8000-000000000001', current_date, 'in_progress');
INSERT INTO public.tournament_groups (id, tournament_id, name, ronda_libre_id) VALUES
  ('e9d00000-0000-4000-8000-000000000004', 'd9d00000-0000-4000-8000-000000000004', 'G1', 'b9d00000-0000-4000-8000-000000000004');

CREATE TEMP TABLE t_tarjetas ON COMMIT DROP AS
SELECT (SELECT jsonb_object_agg(h::text, 4) FROM generate_series(1, 18) h) AS completa;
GRANT SELECT ON t_tarjetas TO authenticated, anon;

INSERT INTO public.ronda_equipos (id, ronda_id, nombre, handicap_equipo, handicap_equipo_juego, handicap_origen, anotador_user_id, scores) VALUES
  -- El de Pedro (otro celular), sin hándicap.
  ('f9d00000-0000-4000-8000-000000000011', 'b9d00000-0000-4000-8000-000000000001', 'Pedro', NULL, NULL, 'club',
   'a9d00000-0000-4000-8000-000000000002', (SELECT completa FROM t_tarjetas)),
  -- Uno sin anotador: lo escribe el creador.
  ('f9d00000-0000-4000-8000-000000000012', 'b9d00000-0000-4000-8000-000000000001', 'Libre', NULL, NULL, 'club',
   NULL, (SELECT completa FROM t_tarjetas)),
  -- Admin mode, 9 hoyos.
  ('f9d00000-0000-4000-8000-000000000021', 'b9d00000-0000-4000-8000-000000000002', 'Admin', NULL, NULL, 'club',
   NULL, (SELECT completa FROM t_tarjetas)),
  -- Gross.
  ('f9d00000-0000-4000-8000-000000000031', 'b9d00000-0000-4000-8000-000000000003', 'Gross', NULL, NULL, 'club',
   NULL, (SELECT completa FROM t_tarjetas)),
  -- Torneo.
  ('f9d00000-0000-4000-8000-000000000041', 'b9d00000-0000-4000-8000-000000000004', 'Torneo', 8, 8, 'club',
   NULL, (SELECT completa FROM t_tarjetas)),
  -- Calculado.
  ('f9d00000-0000-4000-8000-000000000051', 'b9d00000-0000-4000-8000-000000000005', 'Calculado', 8, 8, 'calculado',
   NULL, (SELECT completa FROM t_tarjetas)),
  -- Demo.
  ('f9d00000-0000-4000-8000-000000000061', 'b9d00000-0000-4000-8000-000000000006', 'Demo', NULL, NULL, 'club',
   NULL, (SELECT completa FROM t_tarjetas)),
  -- Marcador de un celular para todos.
  ('f9d00000-0000-4000-8000-000000000071', 'b9d00000-0000-4000-8000-000000000007', 'Marcador', NULL, NULL, 'club',
   NULL, (SELECT completa FROM t_tarjetas));

-- ── Predicado (como postgres) ────────────────────────────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT public.ronda_libre_equipo_falta_handicap('neto', 'club', NULL)
     OR public.ronda_libre_equipo_falta_handicap('gross', 'club', NULL)
     OR public.ronda_libre_equipo_falta_handicap('neto', 'calculado', NULL)
     OR public.ronda_libre_equipo_falta_handicap('neto', 'club', 0)
     OR public.ronda_libre_equipo_falta_handicap(NULL, 'club', NULL) THEN
    RAISE EXCEPTION 'FALLA: ronda_libre_equipo_falta_handicap no es neto ∧ club ∧ NULL';
  END IF;
  IF NOT public.ronda_libre_falta_handicap_de_club('b9d00000-0000-4000-8000-000000000001')
     OR public.ronda_libre_falta_handicap_de_club('b9d00000-0000-4000-8000-000000000003')
     OR public.ronda_libre_falta_handicap_de_club('b9d00000-0000-4000-8000-000000000004')
     OR public.ronda_libre_falta_handicap_de_club('b9d00000-0000-4000-8000-000000000005') THEN
    RAISE EXCEPTION 'FALLA: ronda_libre_falta_handicap_de_club no sigue al predicado del equipo';
  END IF;
  RAISE NOTICE 'OK predicado neto ∧ club ∧ sin hándicap';
END $$;

-- ── anon: no ejecuta la RPC ──────────────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE anon;
SET LOCAL request.jwt.claims = '{"role":"anon"}';

DO $$ BEGIN
  PERFORM public.escribir_handicap_de_equipo_de_club('HCC001', 'f9d00000-0000-4000-8000-000000000012', 10);
  RAISE EXCEPTION 'FALLA: anon ejecutó escribir_handicap_de_equipo_de_club';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK anon no escribe -> 42501';
END $$;

RESET ROLE;

-- ── Extraño: nada ────────────────────────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a9d00000-0000-4000-8000-000000000004","role":"authenticated"}';

DO $$
DECLARE v_detail text;
BEGIN
  PERFORM public.escribir_handicap_de_equipo_de_club('HCC001', 'f9d00000-0000-4000-8000-000000000012', 10);
  RAISE EXCEPTION 'FALLA: un extraño escribió el hándicap de un equipo sin anotador';
EXCEPTION WHEN SQLSTATE 'P0003' THEN
  GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
  IF v_detail IS DISTINCT FROM 'equipo_de_otro_anotador' THEN RAISE EXCEPTION 'FALLA: extraño: P0003 por otra razón: %', v_detail; END IF;
  RAISE NOTICE 'OK extraño no escribe -> P0003';
END $$;

DO $$
DECLARE v_detail text;
BEGIN
  PERFORM public.escribir_handicap_de_equipo_de_club('HCC002', 'f9d00000-0000-4000-8000-000000000021', 10);
  RAISE EXCEPTION 'FALLA: un extraño escribió en una ronda de un celular';
EXCEPTION WHEN SQLSTATE 'P0003' THEN
  GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
  IF v_detail IS DISTINCT FROM 'ronda de un celular' THEN RAISE EXCEPTION 'FALLA: admin_mode: P0003 por otra razón: %', v_detail; END IF;
  RAISE NOTICE 'OK admin_mode: el que no es creador no escribe -> P0003';
END $$;

-- ── Creador: finalizar sin hándicap; el equipo de otro celular no; el libre sí; la tabla no ─────────────────
SET LOCAL request.jwt.claims = '{"sub":"a9d00000-0000-4000-8000-000000000001","role":"authenticated"}';

DO $$
DECLARE v_detail text;
BEGIN
  PERFORM public.finalizar_ronda_libre('HCC001');
  RAISE EXCEPTION 'FALLA: se cerró una ronda neto con equipos de club sin hándicap';
EXCEPTION WHEN SQLSTATE 'P0003' THEN
  GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
  IF v_detail IS DISTINCT FROM 'falta_handicap_equipo' THEN RAISE EXCEPTION 'FALLA: finalizar: P0003 por otra razón: %', v_detail; END IF;
  IF (SELECT estado FROM public.rondas_libres WHERE codigo = 'HCC001') IS DISTINCT FROM 'en_curso' THEN
    RAISE EXCEPTION 'FALLA: la ronda cambió de estado';
  END IF;
  RAISE NOTICE 'OK finalizar sin hándicap -> P0003 falta_handicap_equipo';
END $$;

DO $$
DECLARE v_detail text;
BEGIN
  PERFORM public.escribir_handicap_de_equipo_de_club('HCC001', 'f9d00000-0000-4000-8000-000000000011', 10);
  RAISE EXCEPTION 'FALLA: el creador escribió el equipo que anota otro celular';
EXCEPTION WHEN SQLSTATE 'P0003' THEN
  GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
  IF v_detail IS DISTINCT FROM 'equipo_de_otro_anotador' THEN RAISE EXCEPTION 'FALLA: creador: P0003 por otra razón: %', v_detail; END IF;
  RAISE NOTICE 'OK creador no escribe el equipo de otro celular -> P0003';
END $$;

DO $$
DECLARE r jsonb;
BEGIN
  r := public.escribir_handicap_de_equipo_de_club('HCC001', 'f9d00000-0000-4000-8000-000000000012', 10);
  IF r IS DISTINCT FROM '{"estado":"ok","handicap":10}'::jsonb THEN RAISE EXCEPTION 'FALLA: el creador no escribió el equipo libre: %', r; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.ronda_equipos WHERE id = 'f9d00000-0000-4000-8000-000000000012'
                 AND handicap_equipo = 10 AND handicap_equipo_juego = 10) THEN
    RAISE EXCEPTION 'FALLA: no quedó el mismo número en ambas columnas';
  END IF;
  r := public.escribir_handicap_de_equipo_de_club('HCC001', 'f9d00000-0000-4000-8000-000000000012', 10);
  IF r IS DISTINCT FROM '{"estado":"ok","handicap":10}'::jsonb THEN RAISE EXCEPTION 'FALLA: repetir el número no fue ok: %', r; END IF;
  RAISE NOTICE 'OK el creador escribe un equipo sin anotador (ambas columnas); repetir es ok';
END $$;

DO $$
DECLARE v_msg text;
BEGIN
  UPDATE public.ronda_equipos SET handicap_equipo = 30, handicap_equipo_juego = 30 WHERE id = 'f9d00000-0000-4000-8000-000000000011';
  RAISE EXCEPTION 'FALLA: el creador cambió por la tabla el hándicap de un equipo de club';
EXCEPTION WHEN insufficient_privilege THEN
  GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
  IF v_msg IS DISTINCT FROM 'HANDICAP_DE_CLUB_SOLO_POR_RPC' THEN RAISE EXCEPTION 'FALLA: 42501 por otra razón: %', v_msg; END IF;
  RAISE NOTICE 'OK por la tabla el hándicap de club no cambia -> 42501';
END $$;

DO $$
DECLARE v_msg text;
BEGIN
  UPDATE public.ronda_equipos SET handicap_equipo_juego = 3 WHERE id = 'f9d00000-0000-4000-8000-000000000012';
  RAISE EXCEPTION 'FALLA: el creador cambió por la tabla solo el hándicap de juego';
EXCEPTION WHEN insufficient_privilege THEN
  GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
  IF v_msg IS DISTINCT FROM 'HANDICAP_DE_CLUB_SOLO_POR_RPC' THEN RAISE EXCEPTION 'FALLA: 42501 por otra razón: %', v_msg; END IF;
  RAISE NOTICE 'OK por la tabla el hándicap de juego de club no cambia -> 42501';
END $$;

DO $$
DECLARE v_msg text;
BEGIN
  -- Pasar el equipo a 'calculado' para después tocar el número tampoco.
  UPDATE public.ronda_equipos SET handicap_origen = 'calculado' WHERE id = 'f9d00000-0000-4000-8000-000000000012';
  RAISE EXCEPTION 'FALLA: el creador cambió el handicap_origen por la tabla';
EXCEPTION WHEN insufficient_privilege THEN
  GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
  IF v_msg IS DISTINCT FROM 'HANDICAP_DE_CLUB_SOLO_POR_RPC' THEN RAISE EXCEPTION 'FALLA: 42501 por otra razón: %', v_msg; END IF;
  RAISE NOTICE 'OK handicap_origen no cambia por la tabla -> 42501';
END $$;

DO $$
DECLARE n integer;
BEGIN
  -- Un UPDATE que nombra las columnas sin cambiarlas pasa (la guarda mira el valor, no la lista del SET).
  UPDATE public.ronda_equipos SET handicap_equipo = 10, handicap_equipo_juego = 10, handicap_origen = 'club'
  WHERE id = 'f9d00000-0000-4000-8000-000000000012';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'FALLA: el UPDATE al mismo valor no tocó la fila (% filas)', n; END IF;
  -- El equipo calculado se sigue cambiando como siempre (la guarda es solo de los equipos de club).
  UPDATE public.ronda_equipos SET handicap_equipo = 9, handicap_equipo_juego = 9 WHERE id = 'f9d00000-0000-4000-8000-000000000051';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'FALLA: el creador no cambió el equipo calculado (% filas)', n; END IF;
  RAISE NOTICE 'OK UPDATE al mismo valor pasa; equipo calculado sin cambios de regla';
END $$;

-- ── Modos que no aplican ─────────────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE v_detail text;
BEGIN
  PERFORM public.escribir_handicap_de_equipo_de_club('HCC003', 'f9d00000-0000-4000-8000-000000000031', 10);
  RAISE EXCEPTION 'FALLA: se escribió el hándicap en una ronda gross';
EXCEPTION WHEN SQLSTATE '22023' THEN
  GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
  IF v_detail IS DISTINCT FROM 'ronda_gross' THEN RAISE EXCEPTION 'FALLA: gross: 22023 por otra razón: %', v_detail; END IF;
  RAISE NOTICE 'OK gross -> 22023';
END $$;

DO $$
DECLARE v_detail text;
BEGIN
  PERFORM public.escribir_handicap_de_equipo_de_club('HCC004', 'f9d00000-0000-4000-8000-000000000041', 10);
  RAISE EXCEPTION 'FALLA: se escribió el hándicap de un equipo de torneo';
EXCEPTION WHEN SQLSTATE 'P0003' THEN
  GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
  IF v_detail IS DISTINCT FROM 'ronda de torneo' THEN RAISE EXCEPTION 'FALLA: torneo: P0003 por otra razón: %', v_detail; END IF;
  RAISE NOTICE 'OK ronda de torneo -> P0003';
END $$;

DO $$
DECLARE v_detail text;
BEGIN
  PERFORM public.escribir_handicap_de_equipo_de_club('HCC005', 'f9d00000-0000-4000-8000-000000000051', 10);
  RAISE EXCEPTION 'FALLA: se escribió el hándicap de un equipo calculado';
EXCEPTION WHEN SQLSTATE 'P0003' THEN
  GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
  IF v_detail IS DISTINCT FROM 'equipo no es de club' THEN RAISE EXCEPTION 'FALLA: calculado: P0003 por otra razón: %', v_detail; END IF;
  RAISE NOTICE 'OK equipo que no es de club -> P0003';
END $$;

DO $$
DECLARE v_detail text;
BEGIN
  PERFORM public.escribir_handicap_de_equipo_de_club('HCC006', 'f9d00000-0000-4000-8000-000000000061', 10);
  RAISE EXCEPTION 'FALLA: se escribió el hándicap en una ronda demo';
EXCEPTION WHEN SQLSTATE 'P0003' THEN
  GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
  IF v_detail IS DISTINCT FROM 'ronda demo' THEN RAISE EXCEPTION 'FALLA: demo: P0003 por otra razón: %', v_detail; END IF;
  RAISE NOTICE 'OK demo -> P0003';
END $$;

DO $$ BEGIN
  -- El equipo existe pero en otra ronda.
  PERFORM public.escribir_handicap_de_equipo_de_club('HCC001', 'f9d00000-0000-4000-8000-000000000021', 10);
  RAISE EXCEPTION 'FALLA: se escribió un equipo de otra ronda' USING ERRCODE = 'P0009';
EXCEPTION WHEN SQLSTATE 'P0001' THEN RAISE NOTICE 'OK equipo de otra ronda -> P0001';
END $$;

-- ── Admin mode, 9 hoyos: rango 0..18 y el cierre lo exige ────────────────────────────────────────────────────
DO $$
DECLARE v_detail text;
BEGIN
  PERFORM public.finalizar_ronda_libre('HCC002');
  RAISE EXCEPTION 'FALLA: se cerró la ronda de un celular sin el hándicap del equipo';
EXCEPTION WHEN SQLSTATE 'P0003' THEN
  GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
  IF v_detail IS DISTINCT FROM 'falta_handicap_equipo' THEN RAISE EXCEPTION 'FALLA: finalizar 9h: P0003 por otra razón: %', v_detail; END IF;
  RAISE NOTICE 'OK finalizar admin_mode sin hándicap -> P0003 falta_handicap_equipo';
END $$;

DO $$
DECLARE v_detail text;
BEGIN
  PERFORM public.escribir_handicap_de_equipo_de_club('HCC002', 'f9d00000-0000-4000-8000-000000000021', 19);
  RAISE EXCEPTION 'FALLA: 19 en 9 hoyos fue aceptado';
EXCEPTION WHEN SQLSTATE '22023' THEN
  GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
  IF v_detail IS DISTINCT FROM 'handicap_fuera_de_rango' THEN RAISE EXCEPTION 'FALLA: 9h: 22023 por otra razón: %', v_detail; END IF;
  RAISE NOTICE 'OK 19 en 9 hoyos -> 22023';
END $$;

DO $$
DECLARE r jsonb; v_cerrada boolean;
BEGIN
  r := public.escribir_handicap_de_equipo_de_club('HCC002', 'f9d00000-0000-4000-8000-000000000021', 18);
  IF r IS DISTINCT FROM '{"estado":"ok","handicap":18}'::jsonb THEN RAISE EXCEPTION 'FALLA: 18 en 9 hoyos: %', r; END IF;
  -- En 9 hoyos el número no se parte: el mismo en ambas columnas.
  IF NOT EXISTS (SELECT 1 FROM public.ronda_equipos WHERE id = 'f9d00000-0000-4000-8000-000000000021'
                 AND handicap_equipo = 18 AND handicap_equipo_juego = 18) THEN
    RAISE EXCEPTION 'FALLA: 9 hoyos: el número se partió o quedó distinto entre columnas';
  END IF;
  v_cerrada := public.finalizar_ronda_libre('HCC002');
  IF v_cerrada IS NOT TRUE THEN RAISE EXCEPTION 'FALLA: con el hándicap la ronda no cerró'; END IF;
  RAISE NOTICE 'OK 18 en 9 hoyos (sin partir); con el hándicap la ronda cierra';
END $$;

DO $$ BEGIN
  PERFORM public.escribir_handicap_de_equipo_de_club('HCC002', 'f9d00000-0000-4000-8000-000000000021', 10);
  RAISE EXCEPTION 'FALLA: se escribió con la ronda cerrada';
EXCEPTION WHEN SQLSTATE 'P0002' THEN RAISE NOTICE 'OK ronda cerrada -> P0002';
END $$;

-- ── Gross: los equipos de club sin número cierran como siempre ───────────────────────────────────────────────
DO $$ BEGIN
  IF public.finalizar_ronda_libre('HCC003') IS NOT TRUE THEN RAISE EXCEPTION 'FALLA: la ronda gross no cerró'; END IF;
  RAISE NOTICE 'OK ronda gross sin hándicap cierra';
END $$;

-- ── Anotador (Pedro): rango 18h, terminar exige el número, terminado bloquea, reabrir deja ────────────────────
SET LOCAL request.jwt.claims = '{"sub":"a9d00000-0000-4000-8000-000000000002","role":"authenticated"}';

DO $$
DECLARE r jsonb;
BEGIN
  -- Pedro no creó HCC007 pero es su marcador (admin_user_id): escribe, como anota.
  r := public.escribir_handicap_de_equipo_de_club('HCC007', 'f9d00000-0000-4000-8000-000000000071', 12);
  IF r IS DISTINCT FROM '{"estado":"ok","handicap":12}'::jsonb THEN RAISE EXCEPTION 'FALLA: el marcador no escribió: %', r; END IF;
  RAISE NOTICE 'OK admin_mode: el marcador (admin_user_id) escribe';
END $$;

DO $$
DECLARE r jsonb;
BEGIN
  r := public.terminar_equipo_de_ronda('HCC001', 'f9d00000-0000-4000-8000-000000000011');
  IF r IS DISTINCT FROM '{"estado":"falta_handicap"}'::jsonb THEN RAISE EXCEPTION 'FALLA: terminar sin hándicap devolvió %', r; END IF;
  IF (SELECT terminado_at FROM public.ronda_equipos WHERE id = 'f9d00000-0000-4000-8000-000000000011') IS NOT NULL THEN
    RAISE EXCEPTION 'FALLA: un equipo sin hándicap quedó terminado';
  END IF;
  RAISE NOTICE 'OK terminar sin hándicap -> falta_handicap, sin marcar';
END $$;

DO $$
DECLARE v_detail text; v_valor integer;
BEGIN
  FOREACH v_valor IN ARRAY ARRAY[37, -1] LOOP
    BEGIN
      PERFORM public.escribir_handicap_de_equipo_de_club('HCC001', 'f9d00000-0000-4000-8000-000000000011', v_valor);
      RAISE EXCEPTION 'FALLA: % en 18 hoyos fue aceptado', v_valor;
    EXCEPTION WHEN SQLSTATE '22023' THEN
      GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
      IF v_detail IS DISTINCT FROM 'handicap_fuera_de_rango' THEN RAISE EXCEPTION 'FALLA: %: 22023 por otra razón: %', v_valor, v_detail; END IF;
    END;
  END LOOP;
  BEGIN
    PERFORM public.escribir_handicap_de_equipo_de_club('HCC001', 'f9d00000-0000-4000-8000-000000000011', NULL);
    RAISE EXCEPTION 'FALLA: NULL fue aceptado';
  EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
  END;
  RAISE NOTICE 'OK 37, -1 y NULL en 18 hoyos -> 22023';
END $$;

DO $$
DECLARE r jsonb;
BEGIN
  r := public.escribir_handicap_de_equipo_de_club('HCC001', 'f9d00000-0000-4000-8000-000000000011', 36);
  IF r IS DISTINCT FROM '{"estado":"ok","handicap":36}'::jsonb THEN RAISE EXCEPTION 'FALLA: el anotador no escribió su equipo: %', r; END IF;
  r := public.terminar_equipo_de_ronda('HCC001', 'f9d00000-0000-4000-8000-000000000011');
  IF r IS DISTINCT FROM '{"estado":"ok","ronda_cerrada":false}'::jsonb THEN RAISE EXCEPTION 'FALLA: con hándicap no terminó: %', r; END IF;
  RAISE NOTICE 'OK el anotador escribe 36 en 18 hoyos y termina';
END $$;

DO $$
DECLARE v_detail text; r jsonb;
BEGIN
  BEGIN
    PERFORM public.escribir_handicap_de_equipo_de_club('HCC001', 'f9d00000-0000-4000-8000-000000000011', 20);
    RAISE EXCEPTION 'FALLA: se cambió el hándicap de un equipo terminado';
  EXCEPTION WHEN SQLSTATE 'P0003' THEN
    GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
    IF v_detail IS DISTINCT FROM 'equipo_terminado' THEN RAISE EXCEPTION 'FALLA: terminado: P0003 por otra razón: %', v_detail; END IF;
  END;
  -- El mismo número (reintento) no cambia nada: ok.
  r := public.escribir_handicap_de_equipo_de_club('HCC001', 'f9d00000-0000-4000-8000-000000000011', 36);
  IF r IS DISTINCT FROM '{"estado":"ok","handicap":36}'::jsonb THEN RAISE EXCEPTION 'FALLA: reintento con terminado: %', r; END IF;
  RAISE NOTICE 'OK terminado: otro número -> P0003 equipo_terminado; el mismo es ok';
END $$;

DO $$
DECLARE r jsonb;
BEGIN
  r := public.reabrir_equipo_de_ronda('HCC001', 'f9d00000-0000-4000-8000-000000000011');
  r := public.escribir_handicap_de_equipo_de_club('HCC001', 'f9d00000-0000-4000-8000-000000000011', 20);
  IF r IS DISTINCT FROM '{"estado":"ok","handicap":20}'::jsonb THEN RAISE EXCEPTION 'FALLA: reabrir + escribir: %', r; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.ronda_equipos WHERE id = 'f9d00000-0000-4000-8000-000000000011'
                 AND handicap_equipo = 20 AND handicap_equipo_juego = 20) THEN
    RAISE EXCEPTION 'FALLA: tras reabrir no quedó 20 en ambas columnas';
  END IF;
  r := public.terminar_equipo_de_ronda('HCC001', 'f9d00000-0000-4000-8000-000000000011');
  IF r IS DISTINCT FROM '{"estado":"ok","ronda_cerrada":false}'::jsonb THEN RAISE EXCEPTION 'FALLA: volver a terminar: %', r; END IF;
  RAISE NOTICE 'OK reabrir + escribir + terminar';
END $$;

-- ── Creador: termina el libre (ya tiene número) y la ronda se cierra ─────────────────────────────────────────
SET LOCAL request.jwt.claims = '{"sub":"a9d00000-0000-4000-8000-000000000001","role":"authenticated"}';

DO $$
DECLARE r jsonb;
BEGIN
  r := public.terminar_equipo_de_ronda('HCC001', 'f9d00000-0000-4000-8000-000000000012');
  IF r IS DISTINCT FROM '{"estado":"ok","ronda_cerrada":true}'::jsonb THEN RAISE EXCEPTION 'FALLA: el último no cerró: %', r; END IF;
  RAISE NOTICE 'OK el último en terminar (con hándicap) cierra la ronda';
END $$;

RESET ROLE;

-- ── Torneo intacto (como postgres) ───────────────────────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.ronda_equipos WHERE id = 'f9d00000-0000-4000-8000-000000000041'
                 AND handicap_equipo = 8 AND handicap_equipo_juego = 8 AND handicap_origen = 'club') THEN
    RAISE EXCEPTION 'FALLA: el equipo de torneo cambió';
  END IF;
  IF (SELECT estado FROM public.rondas_libres WHERE codigo = 'HCC004') IS DISTINCT FROM 'en_curso' THEN
    RAISE EXCEPTION 'FALLA: la ronda de torneo cambió de estado';
  END IF;
  RAISE NOTICE 'OK ronda de torneo intacta';
END $$;

ROLLBACK;
