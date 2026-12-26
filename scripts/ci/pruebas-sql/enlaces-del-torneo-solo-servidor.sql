-- Pruebas SQL de 20261226030000_enlaces_del_torneo_solo_servidor con ROLES REALES (authenticated + su JWT), contra el
-- Postgres desechable del check `esquema` (scripts/ci/esquema.mjs), con todas las migraciones aplicadas.
--
-- Qué exige:
--   · con sesión no se escribe jugador_ronda_id (INSERT ni UPDATE), y armar, mover e intercambiar inscritos sigue igual;
--   · con sesión no se escribe la publicación del borrador (INSERT ni UPDATE), y crearlo, editarlo, transferirlo y
--     archivarlo sigue igual;
--   · service_role (inicio y publicación) sigue pudiendo todo.
-- Cada caso es un DO que lanza una excepción si el resultado no es el esperado. Todo termina en ROLLBACK.

BEGIN;

INSERT INTO auth.users (id, email) VALUES
  ('a2612000-0000-4000-8000-000000000001', 'organizador-2612@prueba.test'),
  ('a2612000-0000-4000-8000-000000000002', 'otro-2612@prueba.test');

INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status) VALUES
  ('b2612000-0000-4000-8000-000000000001', 'Propio', 'es-propio', 'a2612000-0000-4000-8000-000000000001', current_date, 'open'),
  ('b2612000-0000-4000-8000-000000000002', 'Ajeno', 'es-ajeno', 'a2612000-0000-4000-8000-000000000002', current_date, 'open'),
  ('b2612000-0000-4000-8000-000000000003', 'Publicado', 'es-publicado', 'a2612000-0000-4000-8000-000000000001', current_date, 'draft');

INSERT INTO public.players (id, tournament_id, player_name, handicap_at_registration, status, pending_user_id) VALUES
  ('c2612000-0000-4000-8000-000000000001', 'b2612000-0000-4000-8000-000000000001', 'P1', 10, 'approved', gen_random_uuid()),
  ('c2612000-0000-4000-8000-000000000002', 'b2612000-0000-4000-8000-000000000001', 'P2', 12, 'approved', gen_random_uuid());

INSERT INTO public.rondas_libres (id, codigo, course_name, fecha, creador_id, formato_juego, holes, estado) VALUES
  ('d2612000-0000-4000-8000-000000000001', 'ES2612', 'Cancha', current_date,
   'a2612000-0000-4000-8000-000000000002', 'stroke_play', 18, 'en_curso');
INSERT INTO public.ronda_libre_jugadores (id, ronda_id, nombre, handicap) VALUES
  ('f2612000-0000-4000-8000-000000000001', 'd2612000-0000-4000-8000-000000000001', 'De otra ronda', 20);

INSERT INTO public.tournament_groups (id, tournament_id, name) VALUES
  ('e2612000-0000-4000-8000-000000000001', 'b2612000-0000-4000-8000-000000000001', 'G1'),
  ('e2612000-0000-4000-8000-000000000002', 'b2612000-0000-4000-8000-000000000001', 'G2');

INSERT INTO public.tournament_drafts (id, owner_id, status, tournament_id) VALUES
  ('12612000-0000-4000-8000-000000000003', 'a2612000-0000-4000-8000-000000000001', 'created', 'b2612000-0000-4000-8000-000000000003');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a2612000-0000-4000-8000-000000000001","role":"authenticated"}';

-- ── Grupos ───────────────────────────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE n integer; v_detail text;
BEGIN
  INSERT INTO public.tournament_group_players (id, group_id, player_id) VALUES
    ('92612000-0000-4000-8000-000000000001', 'e2612000-0000-4000-8000-000000000001', 'c2612000-0000-4000-8000-000000000001'),
    ('92612000-0000-4000-8000-000000000002', 'e2612000-0000-4000-8000-000000000002', 'c2612000-0000-4000-8000-000000000002');
  -- Intercambio (reemplazarJugadoresEnGrupos: upsert por id).
  INSERT INTO public.tournament_group_players (id, group_id, player_id) VALUES
    ('92612000-0000-4000-8000-000000000001', 'e2612000-0000-4000-8000-000000000001', 'c2612000-0000-4000-8000-000000000002'),
    ('92612000-0000-4000-8000-000000000002', 'e2612000-0000-4000-8000-000000000002', 'c2612000-0000-4000-8000-000000000001')
  ON CONFLICT (id) DO UPDATE SET group_id = EXCLUDED.group_id, player_id = EXCLUDED.player_id;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 2 THEN RAISE EXCEPTION 'FALLA: el organizador no pudo intercambiar inscritos (% filas)', n; END IF;
  -- Mover (assignPlayerToGroup: DELETE + INSERT).
  DELETE FROM public.tournament_group_players WHERE player_id = 'c2612000-0000-4000-8000-000000000001';
  INSERT INTO public.tournament_group_players (id, group_id, player_id) VALUES
    ('92612000-0000-4000-8000-000000000002', 'e2612000-0000-4000-8000-000000000001', 'c2612000-0000-4000-8000-000000000001');
  RAISE NOTICE 'OK el organizador arma, intercambia y mueve inscritos';

  BEGIN
    UPDATE public.tournament_group_players SET jugador_ronda_id = 'f2612000-0000-4000-8000-000000000001'
     WHERE id = '92612000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'FALLA: una sesión enlazó una tarjeta (UPDATE)';
  EXCEPTION WHEN insufficient_privilege THEN
    GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
    IF v_detail IS DISTINCT FROM 'tarjeta_solo_servidor' THEN RAISE EXCEPTION 'FALLA: lo frenó otra cosa: %', v_detail; END IF;
  END;

  DELETE FROM public.tournament_group_players WHERE id = '92612000-0000-4000-8000-000000000001';
  BEGIN
    INSERT INTO public.tournament_group_players (group_id, player_id, jugador_ronda_id) VALUES
      ('e2612000-0000-4000-8000-000000000001', 'c2612000-0000-4000-8000-000000000002', 'f2612000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'FALLA: una sesión enlazó una tarjeta (INSERT)';
  EXCEPTION WHEN insufficient_privilege THEN
    GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
    IF v_detail IS DISTINCT FROM 'tarjeta_solo_servidor' THEN RAISE EXCEPTION 'FALLA: lo frenó otra cosa: %', v_detail; END IF;
  END;
  RAISE NOTICE 'OK una sesión no enlaza tarjetas (INSERT y UPDATE) -> 42501';
END $$;

-- ── Borradores ───────────────────────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE n integer; v_detail text; v_sql text;
BEGIN
  INSERT INTO public.tournament_drafts (id, owner_id, config, status, version) VALUES
    ('12612000-0000-4000-8000-000000000001', 'a2612000-0000-4000-8000-000000000001', '{}', 'draft', 1);
  UPDATE public.tournament_drafts SET config = '{"name":"X"}', version = 2
   WHERE id = '12612000-0000-4000-8000-000000000001' AND version = 1 AND status = 'draft';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'FALLA: el dueño no pudo editar su borrador (% filas)', n; END IF;

  FOREACH v_sql IN ARRAY ARRAY[
    $q$UPDATE public.tournament_drafts SET pending_tournament_id = 'b2612000-0000-4000-8000-000000000002' WHERE id = '12612000-0000-4000-8000-000000000001'$q$,
    $q$UPDATE public.tournament_drafts SET tournament_id = 'b2612000-0000-4000-8000-000000000002' WHERE id = '12612000-0000-4000-8000-000000000001'$q$,
    $q$UPDATE public.tournament_drafts SET status = 'creating' WHERE id = '12612000-0000-4000-8000-000000000001'$q$,
    $q$UPDATE public.tournament_drafts SET status = 'created' WHERE id = '12612000-0000-4000-8000-000000000001'$q$,
    $q$UPDATE public.tournament_drafts SET status = 'draft' WHERE id = '12612000-0000-4000-8000-000000000003'$q$,
    $q$INSERT INTO public.tournament_drafts (owner_id, status) VALUES ('a2612000-0000-4000-8000-000000000001', 'creating')$q$,
    $q$INSERT INTO public.tournament_drafts (owner_id, pending_tournament_id) VALUES ('a2612000-0000-4000-8000-000000000001', 'b2612000-0000-4000-8000-000000000002')$q$,
    $q$INSERT INTO public.tournament_drafts (owner_id, tournament_id) VALUES ('a2612000-0000-4000-8000-000000000001', 'b2612000-0000-4000-8000-000000000002')$q$
  ] LOOP
    BEGIN
      EXECUTE v_sql;
      RAISE EXCEPTION 'FALLA: una sesión escribió la publicación: %', v_sql;
    EXCEPTION WHEN insufficient_privilege THEN
      GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
      IF v_detail IS DISTINCT FROM 'publicacion_solo_servidor' THEN RAISE EXCEPTION 'FALLA: lo frenó otra cosa: % (%)', v_detail, v_sql; END IF;
    END;
  END LOOP;
  RAISE NOTICE 'OK una sesión no escribe la publicación del borrador (8 formas) -> 42501';

  UPDATE public.tournament_drafts SET status = 'archived' WHERE id = '12612000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'FALLA: el dueño no pudo archivar su borrador (% filas)', n; END IF;
  -- Transferir a un colaborador (la ruta transfer-ownership).
  INSERT INTO public.tournament_drafts (id, owner_id) VALUES
    ('12612000-0000-4000-8000-000000000004', 'a2612000-0000-4000-8000-000000000001');
  INSERT INTO public.tournament_draft_collaborators (draft_id, user_id, role, added_by) VALUES
    ('12612000-0000-4000-8000-000000000004', 'a2612000-0000-4000-8000-000000000002', 'collaborator', 'a2612000-0000-4000-8000-000000000001');
  UPDATE public.tournament_drafts SET owner_id = 'a2612000-0000-4000-8000-000000000002'
   WHERE id = '12612000-0000-4000-8000-000000000004';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'FALLA: el dueño no pudo transferir su borrador (% filas)', n; END IF;
  RAISE NOTICE 'OK el dueño crea, edita, archiva y transfiere su borrador';
END $$;

-- ── El servidor ──────────────────────────────────────────────────────────────────────────────────────────────
RESET ROLE;
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';
DO $$
DECLARE n integer;
BEGIN
  UPDATE public.tournament_group_players SET jugador_ronda_id = 'f2612000-0000-4000-8000-000000000001'
   WHERE id = '92612000-0000-4000-8000-000000000002';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'FALLA: service_role no pudo enlazar la tarjeta (% filas)', n; END IF;

  INSERT INTO public.tournament_drafts (id, owner_id) VALUES
    ('12612000-0000-4000-8000-000000000002', 'a2612000-0000-4000-8000-000000000001');
  UPDATE public.tournament_drafts SET status = 'creating', pending_tournament_id = 'b2612000-0000-4000-8000-000000000001'
   WHERE id = '12612000-0000-4000-8000-000000000002';
  UPDATE public.tournament_drafts SET status = 'created', tournament_id = 'b2612000-0000-4000-8000-000000000001', pending_tournament_id = NULL
   WHERE id = '12612000-0000-4000-8000-000000000002';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'FALLA: service_role no pudo publicar el borrador (% filas)', n; END IF;
  RAISE NOTICE 'OK service_role enlaza tarjetas y publica borradores';
END $$;

RESET ROLE;
ROLLBACK;
