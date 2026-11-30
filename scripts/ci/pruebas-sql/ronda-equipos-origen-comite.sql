-- Pruebas SQL de 20261130130000_ronda_equipos_handicap_origen_comite con ROLES REALES, contra el Postgres desechable
-- del check `esquema` (scripts/ci/esquema.mjs), con todas las migraciones aplicadas.
--
-- Qué exige (revisión Fable de #933, P0-1):
--   · el CHECK acepta 'comite' y sigue rechazando un origen desconocido;
--   · la pareja del comité de una ronda de torneo SIN anotador (admin_mode false, como la deja el inicio) la anota
--     cualquiera de sus jugadores con cuenta por upsert_ronda_equipos_scores (puede_anotar_ronda), y un extraño no;
--   · el cliente no cambia el hándicap del comité por la tabla (HANDICAP_DEL_COMITE_FIJO) ni su origen;
--   · escribir_handicap_de_equipo_de_club no lo toca (no es un equipo de club).
-- Cada caso es un DO que lanza una excepción si el resultado no es el esperado. Todo termina en ROLLBACK.

BEGIN;

-- ── Datos (como postgres) ────────────────────────────────────────────────────────────────────────────────────
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a9310000-0000-4000-8000-000000000000', 'org-comite@prueba.test', '{"name":"Organizador"}'),
  ('a9310000-0000-4000-8000-000000000001', 'padre-comite@prueba.test', '{"name":"Padre"}'),
  ('a9310000-0000-4000-8000-000000000002', 'hijo-comite@prueba.test', '{"name":"Hijo"}'),
  ('a9310000-0000-4000-8000-000000000003', 'extrano-comite@prueba.test', '{"name":"Extraño"}');

-- La tarjeta del grupo tal como la arma startTournament sin anotador: admin_mode false, creador el organizador.
INSERT INTO public.rondas_libres (id, codigo, course_name, fecha, creador_id, formato_juego, modo_juego, holes, estado, admin_mode) VALUES
  ('b9310000-0000-4000-8000-000000000001', 'COMI01', 'Los Leones', current_date,
   'a9310000-0000-4000-8000-000000000000', 'scramble', 'neto', 9, 'en_curso', false);

INSERT INTO public.ronda_libre_jugadores (id, ronda_id, nombre, user_id) VALUES
  ('c9310000-0000-4000-8000-000000000001', 'b9310000-0000-4000-8000-000000000001', 'Padre', 'a9310000-0000-4000-8000-000000000001'),
  ('c9310000-0000-4000-8000-000000000002', 'b9310000-0000-4000-8000-000000000001', 'Hijo', 'a9310000-0000-4000-8000-000000000002');

INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status) VALUES
  ('d9310000-0000-4000-8000-000000000001', 'Padre-Hijo', 'comite-padre-hijo', 'a9310000-0000-4000-8000-000000000000',
   current_date, 'in_progress');
INSERT INTO public.tournament_groups (id, tournament_id, name, ronda_libre_id, handicap_comite) VALUES
  ('e9310000-0000-4000-8000-000000000001', 'd9310000-0000-4000-8000-000000000001', 'Pareja 1',
   'b9310000-0000-4000-8000-000000000001', 7);

INSERT INTO public.ronda_equipos (id, ronda_id, nombre, handicap_equipo, handicap_equipo_juego, handicap_origen) VALUES
  ('f9310000-0000-4000-8000-000000000001', 'b9310000-0000-4000-8000-000000000001', 'Pareja 1', 7, 7, 'comite');
INSERT INTO public.ronda_equipo_jugadores (equipo_id, jugador_id, orden) VALUES
  ('f9310000-0000-4000-8000-000000000001', 'c9310000-0000-4000-8000-000000000001', 0),
  ('f9310000-0000-4000-8000-000000000001', 'c9310000-0000-4000-8000-000000000002', 1);

DO $$ BEGIN
  UPDATE public.ronda_equipos SET handicap_origen = 'otro' WHERE id = 'f9310000-0000-4000-8000-000000000001';
  RAISE EXCEPTION 'FALLA: aceptó handicap_origen = otro';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK origen desconocido -> 23514 (comite sí entró)';
END $$;

-- ── Un jugador de la pareja anota sin anotador designado ───────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a9310000-0000-4000-8000-000000000002","role":"authenticated"}';

DO $$ DECLARE r jsonb; BEGIN
  r := public.upsert_ronda_equipos_scores('f9310000-0000-4000-8000-000000000001', 'COMI01', '{"1": 4}'::jsonb);
  IF (r ->> '1') IS DISTINCT FROM '4' THEN
    RAISE EXCEPTION 'FALLA: el hijo no pudo anotar su pareja del comité (%)', r;
  END IF;
  RAISE NOTICE 'OK jugador de la pareja del comité anota sin anotador';
END $$;

-- ── El organizador (creador de la tarjeta, la policy le deja UPDATE) no cambia el hándicap ni el origen ───────────
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a9310000-0000-4000-8000-000000000000","role":"authenticated"}';

DO $$ BEGIN
  UPDATE public.ronda_equipos SET handicap_equipo = 3, handicap_equipo_juego = 3
   WHERE id = 'f9310000-0000-4000-8000-000000000001';
  RAISE EXCEPTION 'FALLA: el cliente cambió el hándicap del comité';
EXCEPTION WHEN insufficient_privilege THEN
  IF SQLERRM <> 'HANDICAP_DEL_COMITE_FIJO' THEN RAISE EXCEPTION 'FALLA: 42501 por otra causa: %', SQLERRM; END IF;
  RAISE NOTICE 'OK hándicap del comité fijo para el cliente -> HANDICAP_DEL_COMITE_FIJO';
END $$;

DO $$ BEGIN
  UPDATE public.ronda_equipos SET handicap_origen = 'calculado' WHERE id = 'f9310000-0000-4000-8000-000000000001';
  RAISE EXCEPTION 'FALLA: el cliente cambió el origen del comité';
EXCEPTION WHEN insufficient_privilege THEN
  IF SQLERRM <> 'HANDICAP_DE_CLUB_SOLO_POR_RPC' THEN RAISE EXCEPTION 'FALLA: 42501 por otra causa: %', SQLERRM; END IF;
  RAISE NOTICE 'OK origen del comité fijo para el cliente -> HANDICAP_DE_CLUB_SOLO_POR_RPC';
END $$;

-- La RPC del hándicap de club no lo toca (responda error o lance, el número queda).
DO $$ BEGIN
  BEGIN
    PERFORM public.escribir_handicap_de_equipo_de_club('COMI01', 'f9310000-0000-4000-8000-000000000001', 3);
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
END $$;

RESET ROLE;
DO $$ BEGIN
  IF (SELECT handicap_equipo FROM public.ronda_equipos WHERE id = 'f9310000-0000-4000-8000-000000000001') IS DISTINCT FROM 7
     OR (SELECT handicap_origen FROM public.ronda_equipos WHERE id = 'f9310000-0000-4000-8000-000000000001') IS DISTINCT FROM 'comite' THEN
    RAISE EXCEPTION 'FALLA: el hándicap o el origen del comité cambiaron desde el cliente';
  END IF;
  RAISE NOTICE 'OK la pareja del comité sigue con 7 y origen comite';
END $$;

-- ── Un extraño no anota ───────────────────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a9310000-0000-4000-8000-000000000003","role":"authenticated"}';

DO $$ BEGIN
  PERFORM public.upsert_ronda_equipos_scores('f9310000-0000-4000-8000-000000000001', 'COMI01', '{"2": 4}'::jsonb);
  RAISE EXCEPTION 'FALLA: un extraño anotó la pareja del comité';
EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK extraño -> RONDA_FORBIDDEN';
END $$;

ROLLBACK;
