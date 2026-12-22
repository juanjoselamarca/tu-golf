-- Grupo nuevo (o vacío) con el torneo EN JUEGO, y borrar un grupo vacío (#814 · PR4, decisiones D5, D7 y D14).
-- Plan: docs/superpowers/plans/2026-11-18-gestion-en-juego-814.md.
--
-- Por qué RPC: crear un grupo en juego escribe dos tablas (rondas_libres + tournament_groups) y borrarlo otras dos.
-- Regla del plan: ninguna ruta hace escrituras multi-tabla fuera de una RPC. La app arma la tarjeta con la misma
-- función pura del inicio (`tarjetaDeGrupoDeTorneo`, src/lib/data/tournaments/startTournament.ts) y estas RPC
-- solo escriben, bajo lock.
--
-- La tarjeta de un grupo nuevo nace VACÍA, igual que la deja `colocar_inscrito_en_grupo` (20261122100000) cuando
-- sale el último: sin filas (`ronda_libre_jugadores`) y sin equipo (`ronda_equipos`). El equipo lo crea
-- `colocar_inscrito_en_grupo` cuando llega el primero (con el nombre del grupo y el hándicap de `p_equipos`), y en
-- match play esa misma RPC fija el formato con el conteo final. En bola compartida el grupo queda incompleto hasta
-- tener el mínimo (D5/D7); en mejor bola, un jugador ya anota (D14).
--
-- Locks, en el orden de `armar_llave` y `colocar_inscrito_en_grupo` (llave → advisory → tournaments → rondas_libres →
-- rlj → re):
--   0. bloquear_llave(torneo) (20261220120000): la llave no se arma mientras se decide que el torneo no tiene;
--   1. pg_advisory_xact_lock('grupos:'||torneo): una gestión de grupos del torneo a la vez;
--   2. tournaments FOR UPDATE, exigiendo status = 'in_progress' y una sola ronda (falla cerrada, como el PR2);
--   3. (borrar) la tarjeta del grupo FOR UPDATE, y sus filas y equipos FOR UPDATE: un golpe del scorer espera o
--      queda visto.
--
-- Los triggers grupos_fijos_* (20261117120000) quedan intactos: cortan solo a anon/authenticated, y estas funciones
-- son SECURITY DEFINER (corren como postgres), igual que `colocar_inscrito_en_grupo`. Por eso validan adentro lo
-- que la guarda no ve: torneo in_progress y sin llave, grupo del torneo, grupo sin jugadores ni golpes. Solo las ejecuta
-- service_role (la ruta valida sesión y el permiso `groups.manage`).
--
-- Prueba: scripts/ci/pruebas-sql/grupo-en-juego.sql.
-- Rollback: supabase/migrations/rollback/20261222190000_grupo_en_juego_rollback.sql

-- ── 1. Crear ─────────────────────────────────────────────────────────────────────────────────────────────────
-- p_group_id null    → grupo nuevo llamado p_nombre (al final del orden de salida);
-- p_group_id no null → un grupo del torneo SIN tarjeta y SIN inscritos (uno vacío que el inicio no armó) recibe su
--                      tarjeta; p_nombre tiene que ser null (conserva el suyo). Si el grupo ya tiene anotador, la
--                      tarjeta nace con él (`anotacionDeLaTarjeta`, src/golf/torneo/tarjeta-del-grupo.ts), como en el inicio.
-- p_tarjeta (formato EXACTO; mal formado → RAISE), `tarjetaDeGrupoDeTorneo` más el código (el creador es el
-- organizador del torneo, leído bajo lock: no viaja):
--   {"codigo": <text>, "course_id": <uuid|null>, "course_name": <text>, "tees": <text>,
--    "holes": <int>, "hoyo_inicio": <int>, "fecha": <date>, "formato_juego": <text>, "modo_juego": <text>,
--    "hcp_pct": <int>, "stableford_points": <tabla propia | null>}   -- los puntos propios son opcionales (null = oficial)
--   La nueva tiene que calzar con alguna de las tarjetas de grupo del torneo en cancha, hoyos, hoyo de salida,
--   tees, fecha, modo, % de hándicap y puntos propios, y en formato (el mismo, o stroke play si esa es de match play): si no → `tarjeta-distinta`.
--
-- Devuelve {"ok": true, "group_id", "ronda_libre_id", "nombre"} o {"ok": false, "motivo"} sin escribir nada.
-- Motivos: torneo-no-en-juego, torneo-varias-rondas, grupos-de-la-llave, torneo-sin-tarjetas (ningún grupo tiene
-- tarjeta: se anota por jugador en `hole_scores` y una tarjeta de grupo lo cambiaría de camino), grupo-no-existe, grupo-con-tarjeta, grupo-con-jugadores,
-- nombre-repetido, tarjeta-distinta, codigo-repetido (la app reintenta con otro código).
CREATE OR REPLACE FUNCTION public.crear_grupo_en_juego(
  p_tournament_id uuid,
  p_group_id uuid,
  p_nombre text,
  p_tarjeta jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tstatus  text;
  v_rondas   integer;
  v_creador  uuid;
  v_anotador uuid;   -- el del grupo que ya existe; un grupo nuevo nace sin anotador
  v_card     uuid;
  v_grupo    uuid;
  v_nombre   text;
  v_previa   uuid;
  v_n        integer;
  -- Puntos propios: null de SQL = la tabla oficial (la columna no guarda un null de JSON).
  v_puntos   jsonb := NULLIF(p_tarjeta->'stableford_points', 'null'::jsonb);
BEGIN
  -- ── Forma de los parámetros ───────────────────────────────────────────────────────────────────────────────
  IF p_tournament_id IS NULL THEN
    RAISE EXCEPTION 'crear_grupo_en_juego: p_tournament_id es obligatorio';
  END IF;
  IF (p_group_id IS NULL) = (p_nombre IS NULL) THEN
    RAISE EXCEPTION 'crear_grupo_en_juego: grupo nuevo lleva nombre; un grupo existente, no';
  END IF;
  IF p_nombre IS NOT NULL AND (btrim(p_nombre) = '' OR char_length(btrim(p_nombre)) > 60) THEN
    RAISE EXCEPTION 'crear_grupo_en_juego: nombre vacío o de más de 60 caracteres';
  END IF;
  IF jsonb_typeof(p_tarjeta) IS DISTINCT FROM 'object'
     OR EXISTS (SELECT 1 FROM jsonb_object_keys(p_tarjeta) k
                 WHERE k NOT IN ('codigo', 'course_id', 'course_name', 'tees', 'holes', 'hoyo_inicio',
                                 'fecha', 'formato_juego', 'modo_juego', 'hcp_pct', 'stableford_points'))
     OR jsonb_typeof(p_tarjeta->'codigo') IS DISTINCT FROM 'string' OR btrim(p_tarjeta->>'codigo') = ''
     OR jsonb_typeof(p_tarjeta->'course_id') NOT IN ('string', 'null') OR NOT (p_tarjeta ? 'course_id')
     OR jsonb_typeof(p_tarjeta->'course_name') IS DISTINCT FROM 'string'
     OR jsonb_typeof(p_tarjeta->'tees') IS DISTINCT FROM 'string'
     OR jsonb_typeof(p_tarjeta->'holes') IS DISTINCT FROM 'number'
     OR jsonb_typeof(p_tarjeta->'hoyo_inicio') IS DISTINCT FROM 'number'
     OR jsonb_typeof(p_tarjeta->'fecha') IS DISTINCT FROM 'string'
     OR jsonb_typeof(p_tarjeta->'formato_juego') IS DISTINCT FROM 'string'
     OR jsonb_typeof(p_tarjeta->'modo_juego') IS DISTINCT FROM 'string'
     OR jsonb_typeof(p_tarjeta->'hcp_pct') IS DISTINCT FROM 'number'
     OR COALESCE(jsonb_typeof(p_tarjeta->'stableford_points'), 'null') NOT IN ('object', 'null') THEN
    RAISE EXCEPTION 'crear_grupo_en_juego: p_tarjeta mal formada';
  END IF;

  -- ── Locks 0-2: llave y torneo ─────────────────────────────────────────────────────────────────────────────
  PERFORM public.bloquear_llave(p_tournament_id);
  PERFORM pg_advisory_xact_lock(hashtextextended('grupos:' || p_tournament_id::text, 0));
  SELECT t.status, COALESCE(t.total_rounds, 1), t.organizer_id INTO v_tstatus, v_rondas, v_creador
    FROM public.tournaments t WHERE t.id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'crear_grupo_en_juego: el torneo % no existe', p_tournament_id;
  END IF;
  IF v_tstatus IS DISTINCT FROM 'in_progress' THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'torneo-no-en-juego');
  END IF;
  IF v_rondas > 1 THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'torneo-varias-rondas');
  END IF;
  -- Con llave armada, los grupos son sus cruces: los crea ella.
  IF EXISTS (SELECT 1 FROM public.tournament_bracket_matches m WHERE m.tournament_id = p_tournament_id) THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'grupos-de-la-llave');
  END IF;

  -- Sin ninguna tarjeta de grupo el torneo se anota por jugador en `hole_scores` (la misma regla que
  -- `juegaConTarjetasDeGrupo`, src/golf/torneo/tarjeta-del-grupo.ts). La primera lo pasaría al otro camino con gente
  -- anotando. No se mira si ya hay golpes: uno puede venir en vuelo, y este camino no toma locks de `rounds`.
  IF NOT EXISTS (SELECT 1 FROM public.tournament_groups g WHERE g.tournament_id = p_tournament_id AND g.ronda_libre_id IS NOT NULL) THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'torneo-sin-tarjetas');
  END IF;

  -- ── El grupo ──────────────────────────────────────────────────────────────────────────────────────────────
  IF p_group_id IS NOT NULL THEN
    SELECT g.name, g.ronda_libre_id, g.anotador_user_id INTO v_nombre, v_previa, v_anotador
      FROM public.tournament_groups g WHERE g.id = p_group_id AND g.tournament_id = p_tournament_id FOR UPDATE;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'grupo-no-existe');
    END IF;
    IF v_previa IS NOT NULL THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'grupo-con-tarjeta');
    END IF;
    -- Uno con inscritos (p. ej. solo pendientes, que el inicio no materializa) no se arma acá: sus inscritos
    -- tendrían que entrar por `colocar_inscrito_en_grupo`, con sus reglas. Falla cerrado.
    IF EXISTS (SELECT 1 FROM public.tournament_group_players gp WHERE gp.group_id = p_group_id) THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'grupo-con-jugadores');
    END IF;
  ELSE
    v_nombre := btrim(p_nombre);
    IF EXISTS (SELECT 1 FROM public.tournament_groups g
                WHERE g.tournament_id = p_tournament_id AND lower(btrim(g.name)) = lower(v_nombre)) THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'nombre-repetido');
    END IF;
  END IF;

  -- La tarjeta juega lo mismo que las del inicio (`tarjetaDeGrupoDeTorneo`): calza con alguna. Si no, algo
  -- cambió en el torneo desde el inicio y no se adivina cuál vale.
  IF NOT EXISTS (
       SELECT 1 FROM public.tournament_groups g JOIN public.rondas_libres rl ON rl.id = g.ronda_libre_id
        WHERE g.tournament_id = p_tournament_id
          AND rl.course_id IS NOT DISTINCT FROM (p_tarjeta->>'course_id')::uuid
          AND rl.holes IS NOT DISTINCT FROM (p_tarjeta->>'holes')::integer
          AND rl.hoyo_inicio IS NOT DISTINCT FROM (p_tarjeta->>'hoyo_inicio')::smallint
          AND rl.tees IS NOT DISTINCT FROM p_tarjeta->>'tees'
          AND rl.fecha IS NOT DISTINCT FROM (p_tarjeta->>'fecha')::date
          AND rl.modo_juego IS NOT DISTINCT FROM p_tarjeta->>'modo_juego'
          AND rl.hcp_pct IS NOT DISTINCT FROM (p_tarjeta->>'hcp_pct')::smallint
          AND rl.stableford_points IS NOT DISTINCT FROM v_puntos
          AND (rl.formato_juego = p_tarjeta->>'formato_juego'
               OR (rl.formato_juego = 'match_play' AND p_tarjeta->>'formato_juego' = 'stroke_play'))) THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'tarjeta-distinta');
  END IF;

  -- ── Escrituras ────────────────────────────────────────────────────────────────────────────────────────────
  BEGIN
    INSERT INTO public.rondas_libres (codigo, creador_id, course_id, course_name, tees, holes, hoyo_inicio,
                                      fecha, estado, formato_juego, modo_juego, hcp_pct, stableford_points,
                                      admin_mode, admin_user_id)
    VALUES (btrim(p_tarjeta->>'codigo'), v_creador, (p_tarjeta->>'course_id')::uuid,
            p_tarjeta->>'course_name', p_tarjeta->>'tees', (p_tarjeta->>'holes')::integer,
            (p_tarjeta->>'hoyo_inicio')::smallint, (p_tarjeta->>'fecha')::date, 'en_curso', p_tarjeta->>'formato_juego',
            p_tarjeta->>'modo_juego', (p_tarjeta->>'hcp_pct')::smallint, v_puntos,
            v_anotador IS NOT NULL, v_anotador)
    RETURNING id INTO v_card;
  EXCEPTION WHEN unique_violation THEN
    -- rondas_libres_codigo_key: el código aleatorio ya existe. Nada quedó escrito; la app pide otro.
    RETURN jsonb_build_object('ok', false, 'motivo', 'codigo-repetido');
  END;

  IF p_group_id IS NULL THEN
    INSERT INTO public.tournament_groups (tournament_id, name, sort_order, ronda_libre_id)
    SELECT p_tournament_id, v_nombre, COALESCE(max(g.sort_order) + 1, 0), v_card
      FROM public.tournament_groups g WHERE g.tournament_id = p_tournament_id
    RETURNING id INTO v_grupo;
  ELSE
    UPDATE public.tournament_groups g SET ronda_libre_id = v_card
     WHERE g.id = p_group_id AND g.tournament_id = p_tournament_id AND g.ronda_libre_id IS NULL;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 1 THEN
      RAISE EXCEPTION 'crear_grupo_en_juego: enlazar la tarjeta actualizó % grupos', v_n;
    END IF;
    v_grupo := p_group_id;
  END IF;

  -- ── Invariantes: un grupo sin inscritos, enlazado a una tarjeta en curso, vacía y sin equipo ───────────────
  IF (SELECT count(*) FROM public.tournament_groups g WHERE g.ronda_libre_id = v_card) <> 1
     OR NOT EXISTS (SELECT 1 FROM public.tournament_groups g WHERE g.id = v_grupo AND g.ronda_libre_id = v_card)
     OR EXISTS (SELECT 1 FROM public.tournament_group_players gp WHERE gp.group_id = v_grupo)
     OR EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = v_card)
     OR EXISTS (SELECT 1 FROM public.ronda_equipos re WHERE re.ronda_id = v_card) THEN
    RAISE EXCEPTION 'crear_grupo_en_juego: el grupo nuevo no quedó vacío y enlazado a su tarjeta';
  END IF;

  RETURN jsonb_build_object('ok', true, 'group_id', v_grupo, 'ronda_libre_id', v_card, 'nombre', v_nombre);
END;
$$;

-- ── 2. Borrar ────────────────────────────────────────────────────────────────────────────────────────────────
-- Borra un grupo del torneo en juego y su tarjeta, solo si está vacío: sin inscritos (de ningún estado, también
-- WD/DQ y sin aprobar), sin filas en su tarjeta y sin nada jugado en ella (`tarjeta_jugada`). Un grupo sin tarjeta se borra igual.
-- Con el grupo se van, por cascada, los avisos de quienes lo seguían (`tournament_watchers`): ya no hay qué seguir.
-- Devuelve {"ok": true, "ronda_libre_id": <uuid|null>} o {"ok": false, "motivo"} sin escribir nada.
-- Motivos: torneo-no-en-juego, torneo-varias-rondas, grupos-de-la-llave, grupo-no-existe, grupo-con-jugadores,
-- tarjeta-cerrada, tarjeta-con-timba, grupo-con-golpes, grupo-con-datos (otra tabla apunta a la tarjeta),
-- unica-tarjeta (sin ella el torneo pasaría a anotarse por jugador y ya no se podría crear otro grupo).
CREATE OR REPLACE FUNCTION public.borrar_grupo_en_juego(
  p_tournament_id uuid,
  p_group_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tstatus text;
  v_rondas  integer;
  v_card    uuid;
  v_estado  text;
  v_n       integer;
BEGIN
  IF p_tournament_id IS NULL OR p_group_id IS NULL THEN
    RAISE EXCEPTION 'borrar_grupo_en_juego: p_tournament_id y p_group_id son obligatorios';
  END IF;

  -- ── Locks 0-2: llave y torneo ─────────────────────────────────────────────────────────────────────────────
  PERFORM public.bloquear_llave(p_tournament_id);
  PERFORM pg_advisory_xact_lock(hashtextextended('grupos:' || p_tournament_id::text, 0));
  SELECT t.status, COALESCE(t.total_rounds, 1) INTO v_tstatus, v_rondas
    FROM public.tournaments t WHERE t.id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'borrar_grupo_en_juego: el torneo % no existe', p_tournament_id;
  END IF;
  IF v_tstatus IS DISTINCT FROM 'in_progress' THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'torneo-no-en-juego');
  END IF;
  IF v_rondas > 1 THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'torneo-varias-rondas');
  END IF;
  -- Con llave armada, los grupos son sus cruces: los crea ella.
  IF EXISTS (SELECT 1 FROM public.tournament_bracket_matches m WHERE m.tournament_id = p_tournament_id) THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'grupos-de-la-llave');
  END IF;

  SELECT g.ronda_libre_id INTO v_card
    FROM public.tournament_groups g WHERE g.id = p_group_id AND g.tournament_id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'grupo-no-existe');
  END IF;

  -- ── Lock 3: su tarjeta, sus filas y su equipo ─────────────────────────────────────────────────────────────
  IF v_card IS NOT NULL THEN
    SELECT rl.estado INTO v_estado FROM public.rondas_libres rl WHERE rl.id = v_card FOR UPDATE;
    PERFORM 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = v_card ORDER BY j.id FOR UPDATE;
    PERFORM 1 FROM public.ronda_equipos re WHERE re.ronda_id = v_card ORDER BY re.id FOR UPDATE;
  END IF;

  -- ── Vacío, bajo lock ──────────────────────────────────────────────────────────────────────────────────────
  IF EXISTS (SELECT 1 FROM public.tournament_group_players gp WHERE gp.group_id = p_group_id)
     OR (v_card IS NOT NULL AND EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = v_card)) THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'grupo-con-jugadores');
  END IF;
  IF v_card IS NOT NULL THEN
    IF v_estado IS DISTINCT FROM 'en_curso' THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'tarjeta-cerrada');
    END IF;
    IF EXISTS (SELECT 1 FROM public.rondas_libres rl WHERE rl.id = v_card AND rl.reglas_juego IS NOT NULL)
       OR EXISTS (SELECT 1 FROM public.ronda_libre_puntitos x WHERE x.ronda_id = v_card)
       OR EXISTS (SELECT 1 FROM public.ronda_libre_retiros x WHERE x.ronda_id = v_card)
       OR EXISTS (SELECT 1 FROM public.ronda_libre_juego_orden x WHERE x.ronda_id = v_card) THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'tarjeta-con-timba');
    END IF;
    -- Rastro de juego sin filas de jugador (golpes o drives de equipo, golpes tardíos): fuente única de main
    -- (20261209120000). No debería existir; si existe, no se borra.
    IF public.tarjeta_jugada(v_card) THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'grupo-con-golpes');
    END IF;
    -- `plan_outcomes` suelta la tarjeta con SET NULL, que choca con su CHECK (o borra el rastro): se niega antes.
    IF EXISTS (SELECT 1 FROM public.match_pairings x WHERE x.ronda_id = v_card)
       OR EXISTS (SELECT 1 FROM public.plan_outcomes x WHERE x.ronda_libre_id = v_card) THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'grupo-con-datos');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.tournament_groups g
                    WHERE g.tournament_id = p_tournament_id AND g.id <> p_group_id AND g.ronda_libre_id IS NOT NULL) THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'unica-tarjeta');
    END IF;
    -- Una tarjeta compartida por dos grupos sería una corrupción: borrarla dejaría al otro sin tarjeta.
    IF (SELECT count(*) FROM public.tournament_groups g WHERE g.ronda_libre_id = v_card) <> 1 THEN
      RAISE EXCEPTION 'borrar_grupo_en_juego: la tarjeta % es de más de un grupo', v_card;
    END IF;
  END IF;

  -- ── Escrituras: el grupo (suelta la FK sin cascada) y después su tarjeta (arrastra un equipo vacío) ─────────
  -- En un solo bloque: si una FK sin cascada apunta a la tarjeta, no se borra ninguno de los dos.
  BEGIN
    DELETE FROM public.tournament_groups g WHERE g.id = p_group_id AND g.tournament_id = p_tournament_id;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 1 THEN
      RAISE EXCEPTION 'borrar_grupo_en_juego: el grupo borró % filas', v_n;
    END IF;
    IF v_card IS NOT NULL THEN
      DELETE FROM public.rondas_libres rl WHERE rl.id = v_card;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      IF v_n <> 1 THEN
        RAISE EXCEPTION 'borrar_grupo_en_juego: la tarjeta borró % filas', v_n;
      END IF;
    END IF;
  EXCEPTION WHEN foreign_key_violation THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'grupo-con-datos');
  END;

  RETURN jsonb_build_object('ok', true, 'ronda_libre_id', v_card);
END;
$$;

-- Privadas para el cliente: solo la ruta del servidor (service role) las llama.
REVOKE ALL ON FUNCTION public.crear_grupo_en_juego(uuid, uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crear_grupo_en_juego(uuid, uuid, text, jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.borrar_grupo_en_juego(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.borrar_grupo_en_juego(uuid, uuid) TO service_role;

-- ── Verificación ─────────────────────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF has_function_privilege(r, 'public.crear_grupo_en_juego(uuid,uuid,text,jsonb)', 'EXECUTE')
       OR has_function_privilege(r, 'public.borrar_grupo_en_juego(uuid,uuid)', 'EXECUTE') THEN
      RAISE EXCEPTION '% puede ejecutar una RPC de grupo en juego', r;
    END IF;
  END LOOP;
  IF NOT has_function_privilege('service_role', 'public.crear_grupo_en_juego(uuid,uuid,text,jsonb)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.borrar_grupo_en_juego(uuid,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'service_role no puede ejecutar las RPC de grupo en juego';
  END IF;
END $$;
