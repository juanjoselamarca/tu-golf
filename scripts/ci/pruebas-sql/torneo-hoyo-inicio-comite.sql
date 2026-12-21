-- Pruebas SQL de 20261130120000_torneo_hoyo_inicio_hcp_comite_anotador con ROLES REALES, contra el Postgres
-- desechable del check `esquema` (scripts/ci/esquema.mjs), con todas las migraciones aplicadas.
--
-- Qué exige:
--   · un torneo existente sale por el 1 (default) y solo acepta 1 o 10;
--   · el hándicap del comité es NULL o un entero 0..36;
--   · el anotador es una cuenta (profiles) y al borrarla el grupo queda sin anotador (no se borra el grupo);
--   · el organizador (authenticated) escribe hoyo, hándicap y anotador de su torneo, también con el torneo iniciado;
--   · anon no lee anotador_user_id ni handicap_comite.
-- Cada caso es un DO que lanza una excepción si el resultado no es el esperado. Todo termina en ROLLBACK.

BEGIN;

-- ── Datos (como postgres) ────────────────────────────────────────────────────────────────────────────────────
INSERT INTO auth.users (id, email) VALUES
  ('a9300000-0000-4000-8000-000000000000', 'organizador-lb@prueba.test'),
  ('a9300000-0000-4000-8000-000000000001', 'anotador-lb@prueba.test');

INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status) VALUES
  ('b9300000-0000-4000-8000-000000000001', 'Padre-Hijo', 'lb-padre-hijo', 'a9300000-0000-4000-8000-000000000000',
   current_date, 'in_progress');

INSERT INTO public.tournament_groups (id, tournament_id, name) VALUES
  ('e9300000-0000-4000-8000-000000000001', 'b9300000-0000-4000-8000-000000000001', 'Pareja 1');

DO $$ BEGIN
  IF (SELECT hoyo_inicio FROM public.tournaments WHERE id = 'b9300000-0000-4000-8000-000000000001') IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION 'FALLA: un torneo nuevo no sale por el 1';
  END IF;
  IF (SELECT handicap_comite IS NOT NULL OR anotador_user_id IS NOT NULL
        FROM public.tournament_groups WHERE id = 'e9300000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'FALLA: un grupo nuevo nace con hándicap o anotador';
  END IF;
  RAISE NOTICE 'OK default: sale por el 1, sin hándicap del comité ni anotador';
END $$;

DO $$ BEGIN
  UPDATE public.tournaments SET hoyo_inicio = 5 WHERE id = 'b9300000-0000-4000-8000-000000000001';
  RAISE EXCEPTION 'FALLA: aceptó hoyo_inicio = 5';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK hoyo_inicio fuera de {1,10} -> 23514';
END $$;

DO $$ BEGIN
  UPDATE public.tournament_groups SET handicap_comite = 37 WHERE id = 'e9300000-0000-4000-8000-000000000001';
  RAISE EXCEPTION 'FALLA: aceptó handicap_comite = 37';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK handicap_comite > 36 -> 23514';
END $$;

DO $$ BEGIN
  UPDATE public.tournament_groups SET handicap_comite = -1 WHERE id = 'e9300000-0000-4000-8000-000000000001';
  RAISE EXCEPTION 'FALLA: aceptó handicap_comite = -1';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK handicap_comite < 0 -> 23514';
END $$;

DO $$ BEGIN
  UPDATE public.tournament_groups SET anotador_user_id = gen_random_uuid() WHERE id = 'e9300000-0000-4000-8000-000000000001';
  RAISE EXCEPTION 'FALLA: aceptó un anotador que no es cuenta';
EXCEPTION WHEN foreign_key_violation THEN RAISE NOTICE 'OK anotador sin profile -> 23503';
END $$;

-- ── El organizador, con su JWT, escribe los tres campos con el torneo en curso ─────────────────────────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a9300000-0000-4000-8000-000000000000","role":"authenticated"}';

DO $$ BEGIN
  UPDATE public.tournaments SET hoyo_inicio = 10 WHERE id = 'b9300000-0000-4000-8000-000000000001';
  UPDATE public.tournament_groups
     SET handicap_comite = 7, anotador_user_id = 'a9300000-0000-4000-8000-000000000001'
   WHERE id = 'e9300000-0000-4000-8000-000000000001';
  IF NOT EXISTS (SELECT 1 FROM public.tournament_groups g JOIN public.tournaments t ON t.id = g.tournament_id
                  WHERE g.id = 'e9300000-0000-4000-8000-000000000001' AND t.hoyo_inicio = 10
                    AND g.handicap_comite = 7 AND g.anotador_user_id = 'a9300000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'FALLA: el organizador no pudo escribir hoyo, hándicap y anotador';
  END IF;
  RAISE NOTICE 'OK organizador: sale por el 10, hándicap 7 y anotador con el torneo en curso';
END $$;

-- ── anon no ve quién anota ni el hándicap del comité ───────────────────────────────────────────────────────────
RESET ROLE;
SET LOCAL ROLE anon;
SET LOCAL request.jwt.claims = '{"role":"anon"}';

DO $$ BEGIN
  PERFORM hoyo_inicio FROM public.tournaments LIMIT 1;
  RAISE NOTICE 'OK anon lee tournaments.hoyo_inicio';
END $$;

DO $$ BEGIN
  PERFORM anotador_user_id FROM public.tournament_groups LIMIT 1;
  RAISE EXCEPTION 'FALLA: anon leyó tournament_groups.anotador_user_id';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK anon: sin SELECT de anotador_user_id -> 42501';
END $$;

DO $$ BEGIN
  PERFORM handicap_comite FROM public.tournament_groups LIMIT 1;
  RAISE EXCEPTION 'FALLA: anon leyó tournament_groups.handicap_comite';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK anon: sin SELECT de handicap_comite -> 42501';
END $$;

-- ── Borrar la cuenta del anotador deja el grupo sin anotador ───────────────────────────────────────────────────
RESET ROLE;

DO $$ BEGIN
  DELETE FROM public.profiles WHERE id = 'a9300000-0000-4000-8000-000000000001';
  IF (SELECT anotador_user_id FROM public.tournament_groups WHERE id = 'e9300000-0000-4000-8000-000000000001') IS NOT NULL THEN
    RAISE EXCEPTION 'FALLA: borrar el profile no dejó el grupo sin anotador';
  END IF;
  RAISE NOTICE 'OK profile borrado -> anotador NULL, grupo intacto';
END $$;

ROLLBACK;
