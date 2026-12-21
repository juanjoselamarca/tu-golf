-- Deshacer «Se retiró» (WD → approved) por una RPC, también con el torneo en juego.
--
-- Bug en prod: el trigger aprobar_en_juego (20261122110000) corta a service_role cuando un inscrito pasa a 'approved'
-- en un torneo en juego (`torneo_con_grupos_fijos`). La ruta /api/game `reinstate_player` hacía ese UPDATE con
-- service_role, así que en un torneo ya iniciado respondía 500 y el anotador reintentaba sin fin: un toque errado en
-- «Se retiró» dejaba al jugador fuera del ranking sin vuelta atrás. No se relaja el trigger (authenticated podría
-- reaprobar a un retirado saltándose el permiso de la ruta): deshacer pasa por esta RPC, que corre como su dueño
-- (postgres) y queda exenta, igual que colocar_inscrito_en_grupo.
--
-- Qué hace: solo devuelve a 'approved' a quien está en 'withdrawn', limpia status_reason y marca status_changed_at.
-- Todo o nada (la pareja de bola compartida se deshace junta): si algo no se cumple para TODOS los ids, no escribe y
-- lanza P0003 con un hint que la ruta traduce a 409:
--   · torneo_cerrado: torneo finalizado (= FINALIZADO_STATUSES de src/golf/tournament-live-status.ts; canario).
--   · estado_cambio:  alguno no está en WD dentro de este torneo (un DQ, un pendiente o uno ya aprobado no cambian).
-- Con el torneo en juego (`torneo_con_grupos_fijos`, el predicado del trigger), deshacer NO es un atajo para aprobar
-- saltándose colocar_inscrito_en_grupo (D12: grupo, hándicap de equipo). Solo vuelve quien tiene su tarjeta VIGENTE:
--   · Tarjeta vigente. Ronda vigente = la mayor con tarjetas en `rounds` (startNextRound, asegurar_tarjeta_vigente;
--     round_number null = 1, como `tarjetaDeLaRonda`). En un torneo que se anota por grupos, en la ronda 1 es su fila
--     de la tarjeta del grupo: el inicio arma las tarjetas de grupo SOLO para la ronda 1 y start_next_round crea solo
--     `rounds`, así que `tournament_groups.ronda_libre_id` sigue apuntando a la de la ronda 1 durante la 2
--     (REORDENAMIENTO_TRACKING, «equipos multi-ronda»). Desde la ronda 2, y en un torneo que NO se anota por grupos
--     (legado: `rechazoSiJuegaPorGrupos` lo deja anotar en hole_scores), es su fila de `rounds` de la ronda vigente.
--   · sin_tarjeta: no tiene esa tarjeta. Por grupos: sin fila en tournament_group_players con jugador_ronda_id en un
--     grupo de este torneo, o esa fila (de cualquier tarjeta) no está en la tarjeta de SU grupo. Cubre al pendiente o
--     rechazado que el organizador marcó WD, al WD de antes del inicio (el inicio no le materializa fila), al WD que
--     D13 soltó del grupo en foursome y al retirado antes de abrir la ronda 2 (start_next_round no le dio tarjeta).
--   · tarjeta_cerrada: la tarjeta ya se cerró (rondas_libres no 'en_curso'; rounds 'closed'/'official' =
--     CLOSED_ROUND_STATUSES de src/golf/tournament-rounds.ts) Y su tarjeta está incompleta: se retiró de verdad a
--     mitad de ronda y ya no hay dónde anotarle los hoyos que faltan. Con la tarjeta cerrada y completa se deshace
--     (retirarse entre rondas es legítimo y un toque errado tiene que poder volver atrás). «Completa» = la regla del
--     cierre, `ronda_libre_tarjeta_completa` (20261127150000), sin reescribirla: por grupos sobre su fila (golpes en
--     `scores` y la X de `fuera_del_hoyo`) o, en bola compartida (= SHARED_BALL_FORMAT_KEYS de src/golf/formats;
--     canario), sobre `ronda_equipos.scores` de su equipo, con los hoyos de la tarjeta; en `rounds`, sobre sus
--     hole_scores con golpes, con los hoyos de la ronda (`tournament_rounds.hole_count` desde la 2, si no
--     `tournaments.hole_count` o 18; = `resolveRoundPlayConfig` de src/golf/tournament-rounds.ts).
--   · equipo_lleno: mientras estaba retirado, colocar pudo ocupar su lugar en el equipo (D12 cuenta solo aprobados).
--     Al volver se exige el mismo predicado que colocar, extraído aquí para que haya una sola regla:
--     `equipo_excede_su_tope` (el tope lo calcula la ruta igual que colocar, `politicaDeColocar` + trío; null = sin
--     tope de equipo). El cupo del TORNEO (max_players, `cupo_del_torneo_excedido`) NO se mira: el jugador ya ocupaba
--     su lugar, y si hoy hay más aprobados que max_players es por decisión del organizador (aprobó por encima).
-- Antes del inicio no cambia nada respecto de la ruta vieja: solo estado y torneo cerrado (el organizador gestiona
-- los grupos libremente y la aprobación no pasa por colocar).
--
-- Qué NO revierte, y por qué no hace falta: el WD (`withdraw_player`) solo escribe players.status / status_reason /
-- status_changed_at; no borra la fila de la tarjeta ni sus golpes ni recalcula ronda_equipos. Lo que sí pudo cambiar
-- mientras estaba retirado (D13 lo soltó del grupo, se cerró su tarjeta a medias, colocar ocupó su lugar) lo frenan los hints
-- de arriba con 409 en vez de devolverlo a medias.
--
-- Locks, en el orden de colocar_inscrito_en_grupo: advisory 'grupos:'||torneo → tournaments FOR UPDATE →
-- rondas_libres (sus tarjetas) FOR NO KEY UPDATE → players ORDER BY id FOR NO KEY UPDATE → rounds FOR UPDATE.
--
-- También en esta migración: colocar_inscrito_en_grupo se redefine IDÉNTICA salvo dos líneas, que ahora llaman a
-- los predicados extraídos (D12 cupo-lleno y equipo-lleno). El cuerpo es el de 20261202120100 tal cual está en la
-- base (pg_get_functiondef), así que no cambia nada más.
--
-- Solo la ejecuta service_role (la ruta). Prueba: scripts/ci/pruebas-sql/deshacer-retiro.sql.
-- Idempotente. Rollback: supabase/migrations/rollback/20261221_deshacer_retiro_rollback.sql

-- ── Predicados de cupo de colocar (equipo_excede_su_tope también lo usa deshacer) ────────────────────────────
-- ¿Entrar p_entran aprobados más deja al torneo sobre max_players? Sin tope (null o 0) nunca.
CREATE OR REPLACE FUNCTION public.cupo_del_torneo_excedido(p_tournament_id uuid, p_entran integer)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT COALESCE((
    SELECT t.max_players IS NOT NULL AND t.max_players > 0
           AND (SELECT count(*) FROM public.players p WHERE p.tournament_id = t.id AND p.status = 'approved')
               + p_entran > t.max_players
      FROM public.tournaments t WHERE t.id = p_tournament_id), false);
$$;

-- ¿Con p_entran aprobados más, el equipo del grupo pasa su tope? Miembros = aprobados del grupo (`GrupoEnJuego`).
CREATE OR REPLACE FUNCTION public.equipo_excede_su_tope(p_group_id uuid, p_entran integer, p_max integer)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT (SELECT count(*) FROM public.tournament_group_players gp JOIN public.players p ON p.id = gp.player_id
           WHERE gp.group_id = p_group_id AND p.status = 'approved') + p_entran > p_max;
$$;

REVOKE ALL ON FUNCTION public.cupo_del_torneo_excedido(uuid, integer) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.equipo_excede_su_tope(uuid, integer, integer) FROM PUBLIC, anon, authenticated, service_role;

-- ── deshacer_retiro ─────────────────────────────────────────────────────────────────────────────────────────
-- La firma de dos parámetros solo existió en la base de pruebas (esta migración no llegó a prod con ella).
DROP FUNCTION IF EXISTS public.deshacer_retiro(uuid, uuid[]);

CREATE OR REPLACE FUNCTION public.deshacer_retiro(p_tournament_id uuid, p_player_ids uuid[], p_tope_equipo integer DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_n          integer := cardinality(p_player_ids);
  v_tstatus    text;
  v_hoyos_t    integer;
  v_en_juego   boolean;
  v_por_grupos boolean := false;
  v_en_grupo   boolean := false;   -- la tarjeta vigente es la del grupo (ronda 1 de un torneo por grupos)
  v_cards      uuid[] := '{}';
  v_vigente    integer;
  v_hoyos      integer;
  v_grupo      record;
BEGIN
  IF p_tournament_id IS NULL OR p_player_ids IS NULL OR cardinality(p_player_ids) = 0
     OR array_position(p_player_ids, NULL) IS NOT NULL OR (p_tope_equipo IS NOT NULL AND p_tope_equipo < 1) THEN
    RAISE EXCEPTION 'deshacer_retiro: p_tournament_id y p_player_ids son obligatorios' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(DISTINCT x) FROM unnest(p_player_ids) AS x) <> v_n THEN
    RAISE EXCEPTION 'deshacer_retiro: p_player_ids repetidos' USING ERRCODE = '22023';
  END IF;

  -- ── Locks 1-2: torneo ─────────────────────────────────────────────────────────────────────────────────────
  PERFORM pg_advisory_xact_lock(hashtextextended('grupos:' || p_tournament_id::text, 0));
  SELECT t.status, t.hole_count INTO v_tstatus, v_hoyos_t FROM public.tournaments t WHERE t.id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'deshacer_retiro: el torneo no existe' USING ERRCODE = 'P0002';
  END IF;
  IF v_tstatus IN ('closed', 'published', 'finished') THEN
    RAISE EXCEPTION 'deshacer_retiro: el torneo está cerrado' USING ERRCODE = 'P0003', HINT = 'torneo_cerrado';
  END IF;
  v_en_juego := COALESCE(public.torneo_con_grupos_fijos(p_tournament_id), false);

  -- ── Lock 3: las tarjetas de grupo de los ids (en juego, ronda 1 de un torneo que se anota por grupos) ─────
  -- tournament_group_players no cambia en juego fuera de colocar (triggers grupos_fijos_*), que espera el advisory.
  IF v_en_juego THEN
    v_por_grupos := EXISTS (SELECT 1 FROM public.tournament_groups g
                             WHERE g.tournament_id = p_tournament_id AND g.ronda_libre_id IS NOT NULL);
    -- Ronda vigente = la mayor con tarjetas (startNextRound); sin tarjetas, la 1. round_number null = 1.
    SELECT COALESCE(max(COALESCE(r.round_number, 1)), 1) INTO v_vigente
      FROM public.rounds r WHERE r.tournament_id = p_tournament_id;
    -- Las tarjetas de grupo son de la ronda 1: desde la 2 la vigente es su fila de `rounds`.
    v_en_grupo := v_por_grupos AND v_vigente = 1;
    IF v_en_grupo THEN
      v_cards := ARRAY(SELECT DISTINCT g.ronda_libre_id
                         FROM public.tournament_group_players gp
                         JOIN public.tournament_groups g ON g.id = gp.group_id AND g.tournament_id = p_tournament_id
                        WHERE gp.player_id = ANY (p_player_ids) AND g.ronda_libre_id IS NOT NULL);
      PERFORM 1 FROM public.rondas_libres rl WHERE rl.id = ANY (v_cards) ORDER BY rl.id FOR NO KEY UPDATE;
    END IF;
  END IF;

  -- ── Lock 4: players ───────────────────────────────────────────────────────────────────────────────────────
  PERFORM 1 FROM public.players p
   WHERE p.tournament_id = p_tournament_id AND p.id = ANY (p_player_ids)
   ORDER BY p.id FOR NO KEY UPDATE;
  IF (SELECT count(*) FROM public.players p
       WHERE p.tournament_id = p_tournament_id AND p.id = ANY (p_player_ids) AND p.status = 'withdrawn') <> v_n THEN
    RAISE EXCEPTION 'deshacer_retiro: no todos están retirados' USING ERRCODE = 'P0003', HINT = 'estado_cambio';
  END IF;

  IF v_en_juego THEN
    -- ── Su tarjeta vigente ──────────────────────────────────────────────────────────────────────────────────
    IF v_en_grupo THEN
      IF (SELECT count(*)
            FROM public.tournament_group_players gp
            JOIN public.tournament_groups g ON g.id = gp.group_id AND g.tournament_id = p_tournament_id
            JOIN public.ronda_libre_jugadores j ON j.id = gp.jugador_ronda_id AND j.ronda_id = g.ronda_libre_id
           WHERE gp.player_id = ANY (p_player_ids)) <> v_n THEN
        RAISE EXCEPTION 'deshacer_retiro: alguno no tiene su fila en la tarjeta de un grupo'
          USING ERRCODE = 'P0003', HINT = 'sin_tarjeta';
      END IF;
      -- Cerrada e incompleta (completa = ronda_libre_tarjeta_completa, la regla del cierre).
      IF EXISTS (
        SELECT 1
          FROM public.tournament_group_players gp
          JOIN public.tournament_groups g ON g.id = gp.group_id AND g.tournament_id = p_tournament_id
          JOIN public.ronda_libre_jugadores j ON j.id = gp.jugador_ronda_id AND j.ronda_id = g.ronda_libre_id
          JOIN public.rondas_libres rl ON rl.id = g.ronda_libre_id
         WHERE gp.player_id = ANY (p_player_ids)
           AND rl.estado IS DISTINCT FROM 'en_curso'
           AND NOT COALESCE(public.ronda_libre_tarjeta_completa(
                 CASE WHEN rl.formato_juego IN ('scramble', 'foursome')
                      THEN (SELECT re.scores FROM public.ronda_equipo_jugadores rej
                              JOIN public.ronda_equipos re ON re.id = rej.equipo_id AND re.ronda_id = rl.id
                             WHERE rej.jugador_id = j.id ORDER BY re.id LIMIT 1)
                      ELSE COALESCE(j.scores, '{}'::jsonb) || COALESCE(j.fuera_del_hoyo, '{}'::jsonb)
                 END, rl.holes), false)) THEN
        RAISE EXCEPTION 'deshacer_retiro: su tarjeta se cerró sin terminar' USING ERRCODE = 'P0003', HINT = 'tarjeta_cerrada';
      END IF;
    ELSE
      PERFORM 1 FROM public.rounds r
       WHERE r.tournament_id = p_tournament_id AND r.player_id = ANY (p_player_ids)
         AND COALESCE(r.round_number, 1) = v_vigente
       ORDER BY r.id FOR UPDATE;
      IF (SELECT count(*) FROM public.rounds r
           WHERE r.tournament_id = p_tournament_id AND r.player_id = ANY (p_player_ids)
             AND COALESCE(r.round_number, 1) = v_vigente) <> v_n THEN
        RAISE EXCEPTION 'deshacer_retiro: alguno no tiene tarjeta de la ronda vigente'
          USING ERRCODE = 'P0003', HINT = 'sin_tarjeta';
      END IF;
      -- Hoyos de la ronda vigente (resolveRoundPlayConfig): la 1 es el torneo; desde la 2, su fila de tournament_rounds.
      v_hoyos := COALESCE(
        CASE WHEN v_vigente > 1 THEN (SELECT tr.hole_count FROM public.tournament_rounds tr
                                       WHERE tr.tournament_id = p_tournament_id AND tr.round_number = v_vigente) END,
        v_hoyos_t, 18);
      IF EXISTS (SELECT 1 FROM public.rounds r
                  WHERE r.tournament_id = p_tournament_id AND r.player_id = ANY (p_player_ids)
                    AND COALESCE(r.round_number, 1) = v_vigente
                    AND r.status IN ('closed', 'official')
                    AND NOT public.ronda_libre_tarjeta_completa(
                          (SELECT COALESCE(jsonb_object_agg(hs.hole_number::text, hs.gross_score), '{}'::jsonb)
                             FROM public.hole_scores hs WHERE hs.round_id = r.id AND hs.gross_score IS NOT NULL),
                          v_hoyos)) THEN
        RAISE EXCEPTION 'deshacer_retiro: su tarjeta se cerró sin terminar' USING ERRCODE = 'P0003', HINT = 'tarjeta_cerrada';
      END IF;
    END IF;

    -- ── Tope del equipo: el mismo predicado que colocar (el cupo del torneo no se mira; ver arriba) ─────────
    IF v_por_grupos AND p_tope_equipo IS NOT NULL THEN
      FOR v_grupo IN
        SELECT gp.group_id, count(*)::integer AS entran
          FROM public.tournament_group_players gp
          JOIN public.tournament_groups g ON g.id = gp.group_id AND g.tournament_id = p_tournament_id
         WHERE gp.player_id = ANY (p_player_ids) GROUP BY gp.group_id
      LOOP
        IF public.equipo_excede_su_tope(v_grupo.group_id, v_grupo.entran, p_tope_equipo) THEN
          RAISE EXCEPTION 'deshacer_retiro: el equipo ya está completo' USING ERRCODE = 'P0003', HINT = 'equipo_lleno';
        END IF;
      END LOOP;
    END IF;
  END IF;

  UPDATE public.players
     SET status = 'approved', status_reason = NULL, status_changed_at = now()
   WHERE tournament_id = p_tournament_id AND id = ANY (p_player_ids) AND status = 'withdrawn';
  RETURN v_n;
END;
$$;

REVOKE ALL ON FUNCTION public.deshacer_retiro(uuid, uuid[], integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deshacer_retiro(uuid, uuid[], integer) TO service_role;

-- ── colocar_inscrito_en_grupo: idéntica, con los dos predicados extraídos ──────────────────────────────────
CREATE OR REPLACE FUNCTION public.colocar_inscrito_en_grupo(p_tournament_id uuid, p_player_id uuid, p_grupo_destino uuid, p_esperado jsonb, p_fila jsonb, p_equipos jsonb, p_politica jsonb, p_borrar_inscrito boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  -- Política del formato.
  v_equipo      boolean;
  v_compartida  boolean;
  v_match       boolean;
  v_pie_ret     boolean;
  v_min         integer;
  v_max         integer;
  v_jpm         integer;
  v_formato     text;
  v_equipos     jsonb := COALESCE(p_equipos, '[]'::jsonb);
  v_card        uuid;
  v_fmt         text;
  v_total_rondas integer;
  -- Estado bajo lock.
  v_tstatus     text;
  v_max_players integer;
  v_status      text;
  v_user_id     uuid;
  v_estado      text;   -- compite | retirado | sin-aprobar
  v_op          text;
  v_origen      uuid;
  v_o_card      uuid;
  v_d_card      uuid;
  v_cards       uuid[];
  v_grupos      uuid[];
  v_jrid        uuid;
  v_ins_golpes  boolean := false;
  v_o_miembros  integer := 0;
  v_o_filas     integer := 0;
  v_o_golpes    boolean := false;
  v_d_miembros  integer := 0;
  v_d_filas     integer := 0;
  v_d_golpes    boolean := false;
  v_quedan      integer;
  v_filas_q     integer;
  v_sale_m      integer;
  v_sale_f      integer;
  v_aprobado    boolean := false;
  v_retirados   integer := 0;
  v_ret_gp      uuid[];
  v_ret_jr      uuid[];
  v_eq_creado   boolean := false;
  v_eq_borrado  boolean := false;
  v_equipo_id   uuid;
  v_n           integer;
  v_e           jsonb;
  v_k           text;
  v_r           jsonb;
  c_fuera       CONSTANT text[] := ARRAY['withdrawn', 'disqualified'];  -- = JUGADOR_FUERA_STATUSES (tournament-status.ts)
BEGIN
  -- ── Forma de los parámetros ───────────────────────────────────────────────────────────────────────────────
  IF p_tournament_id IS NULL OR p_player_id IS NULL OR p_borrar_inscrito IS NULL THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: p_tournament_id, p_player_id y p_borrar_inscrito son obligatorios';
  END IF;
  IF (p_grupo_destino IS NULL) <> p_borrar_inscrito THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: sin grupo destino solo se borra (y borrar no lleva destino)';
  END IF;
  IF jsonb_typeof(p_politica) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_politica->'formato') IS DISTINCT FROM 'string'
     OR jsonb_typeof(p_politica->'equipo') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(p_politica->'bola_compartida') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(p_politica->'match_play') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(p_politica->'al_pie_con_retirado') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(p_politica->'jugadores_por_match') IS DISTINCT FROM 'number'
     OR jsonb_typeof(p_politica->'jugadores_por_equipo') NOT IN ('object', 'null') THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: p_politica mal formada';
  END IF;
  v_formato    := p_politica->>'formato';
  v_equipo     := (p_politica->>'equipo')::boolean;
  v_compartida := (p_politica->>'bola_compartida')::boolean;
  v_match      := (p_politica->>'match_play')::boolean;
  v_pie_ret    := (p_politica->>'al_pie_con_retirado')::boolean;
  v_jpm        := (p_politica->>'jugadores_por_match')::integer;
  IF v_equipo THEN
    IF jsonb_typeof(p_politica->'jugadores_por_equipo'->'min') IS DISTINCT FROM 'number'
       OR jsonb_typeof(p_politica->'jugadores_por_equipo'->'max') IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'colocar_inscrito_en_grupo: p_politica de equipo sin jugadores_por_equipo';
    END IF;
    v_min := (p_politica->'jugadores_por_equipo'->>'min')::integer;
    v_max := (p_politica->'jugadores_por_equipo'->>'max')::integer;
  ELSIF jsonb_typeof(p_politica->'jugadores_por_equipo') <> 'null' THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: jugadores_por_equipo fuera de un formato por equipos';
  END IF;
  IF COALESCE(v_formato, '') = '' OR v_jpm IS NULL OR v_jpm < 1 OR (v_equipo AND (v_min < 1 OR v_max < v_min))
     OR (v_compartida AND NOT v_equipo) OR (v_match AND v_equipo) OR (v_pie_ret AND NOT v_compartida) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: p_politica incoherente';
  END IF;
  IF jsonb_typeof(v_equipos) <> 'array' THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: p_equipos debe ser array';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_equipos) e
              WHERE jsonb_typeof(e) <> 'object' OR NOT (e ? 'group_id') OR NOT (e ? 'handicap_equipo')
                 OR NOT (e ? 'handicap_equipo_juego')
                 OR jsonb_typeof(e->'group_id') <> 'string'
                 OR jsonb_typeof(e->'handicap_equipo') NOT IN ('number', 'null')
                 OR jsonb_typeof(e->'handicap_equipo_juego') NOT IN ('number', 'null'))
     OR (SELECT count(*) FROM jsonb_array_elements(v_equipos))
        <> (SELECT count(DISTINCT e->>'group_id') FROM jsonb_array_elements(v_equipos) e) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: p_equipos mal formado o con grupos repetidos';
  END IF;
  IF p_fila IS NOT NULL AND (
       jsonb_typeof(p_fila) <> 'object'
       OR jsonb_typeof(p_fila->'nombre') IS DISTINCT FROM 'string' OR btrim(p_fila->>'nombre') = ''
       OR (p_fila ? 'handicap' AND jsonb_typeof(p_fila->'handicap') NOT IN ('number', 'null'))
       OR (p_fila ? 'handicap_de_inscripcion' AND jsonb_typeof(p_fila->'handicap_de_inscripcion') <> 'boolean')
       OR (p_fila ? 'tees' AND jsonb_typeof(p_fila->'tees') NOT IN ('string', 'null'))
       OR EXISTS (SELECT 1 FROM jsonb_object_keys(p_fila) k WHERE k NOT IN ('nombre', 'handicap', 'handicap_de_inscripcion', 'tees'))) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: p_fila mal formada';
  END IF;
  IF jsonb_typeof(p_esperado) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_esperado->'inscrito') IS DISTINCT FROM 'object'
     OR NOT (p_esperado->'inscrito' ? 'status') OR NOT (p_esperado->'inscrito' ? 'handicap')
     OR NOT (p_esperado->'inscrito' ? 'grupo') OR NOT (p_esperado->'inscrito' ? 'tee_id')
     OR NOT (p_esperado->'inscrito' ? 'genero') OR NOT (p_esperado->'inscrito' ? 'category_id')
     OR jsonb_typeof(p_esperado->'grupos') IS DISTINCT FROM 'array'
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_esperado->'grupos') g
                 WHERE jsonb_typeof(g) <> 'object' OR jsonb_typeof(g->'group_id') IS DISTINCT FROM 'string'
                    OR jsonb_typeof(g->'ronda_libre_id') NOT IN ('string', 'null')
                    OR jsonb_typeof(g->'jugadores') IS DISTINCT FROM 'array'
                    OR EXISTS (SELECT 1 FROM jsonb_array_elements(g->'jugadores') j
                                WHERE jsonb_typeof(j) <> 'object' OR NOT (j ? 'player_id') OR NOT (j ? 'status')
                                   OR NOT (j ? 'handicap') OR NOT (j ? 'tee_id') OR NOT (j ? 'genero')
                                   OR NOT (j ? 'category_id'))) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: p_esperado mal formado';
  END IF;

  -- ── Locks 1-2: torneo ─────────────────────────────────────────────────────────────────────────────────────
  PERFORM pg_advisory_xact_lock(hashtextextended('grupos:' || p_tournament_id::text, 0));
  SELECT t.status, t.max_players, COALESCE(t.total_rounds, 1) INTO v_tstatus, v_max_players, v_total_rondas
    FROM public.tournaments t WHERE t.id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: el torneo % no existe', p_tournament_id;
  END IF;
  IF v_tstatus IS DISTINCT FROM 'in_progress' THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'torneo-no-en-juego', 'ofrece_retirar', false);
  END IF;
  -- Varias rondas: cada ronda tiene sus tarjetas y el plan (#814) cubre solo torneos de una ronda.
  IF v_total_rondas > 1 THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'torneo-varias-rondas', 'ofrece_retirar', false);
  END IF;

  -- Grupo de origen y tarjetas. Otros escritores de tournament_group_players: el inicio (startTournament enlaza
  -- con el torneo todavía open y lo pone in_progress al final, con un UPDATE que espera este lock), cancelar (solo
  -- draft/open, lo valida la ruta; no cambia el estado antes de borrar, pero nunca corre con el torneo in_progress)
  -- y la gestión de grupos del cliente (authenticated: los triggers grupos_fijos_* la cortan en juego). Ninguno
  -- escribe con el torneo in_progress, que esta RPC exige bajo FOR UPDATE.
  IF (SELECT count(*) FROM public.tournament_group_players gp WHERE gp.player_id = p_player_id) > 1 THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: el inscrito está en más de un grupo';
  END IF;
  SELECT gp.group_id INTO v_origen FROM public.tournament_group_players gp WHERE gp.player_id = p_player_id;
  IF v_origen IS NOT NULL AND v_origen IS NOT DISTINCT FROM p_grupo_destino THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'mismo-grupo', 'ofrece_retirar', false);
  END IF;
  v_op := CASE WHEN p_borrar_inscrito THEN 'borrar' WHEN v_origen IS NULL THEN 'agregar' ELSE 'mover' END;
  v_grupos := ARRAY(SELECT x FROM unnest(ARRAY[v_origen, p_grupo_destino]) x WHERE x IS NOT NULL);
  IF (SELECT count(*) FROM public.tournament_groups g WHERE g.id = ANY (v_grupos) AND g.tournament_id = p_tournament_id)
     <> cardinality(v_grupos) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: algún grupo no es del torneo';
  END IF;
  SELECT g.ronda_libre_id INTO v_o_card FROM public.tournament_groups g WHERE g.id = v_origen;
  SELECT g.ronda_libre_id INTO v_d_card FROM public.tournament_groups g WHERE g.id = p_grupo_destino;
  IF (v_origen IS NOT NULL AND v_o_card IS NULL) OR (p_grupo_destino IS NOT NULL AND v_d_card IS NULL) THEN
    -- Un grupo creado tras el inicio sin tarjeta (lo resuelve el PR4): no se toca hasta que la tenga.
    RETURN jsonb_build_object('ok', false, 'motivo', 'grupo-sin-tarjeta', 'ofrece_retirar', false);
  END IF;
  v_cards := ARRAY(SELECT x FROM unnest(ARRAY[v_o_card, v_d_card]) x WHERE x IS NOT NULL);

  -- ── Lock 3: tarjetas en curso ─────────────────────────────────────────────────────────────────────────────
  PERFORM 1 FROM public.rondas_libres rl WHERE rl.id = ANY (v_cards) ORDER BY rl.id FOR NO KEY UPDATE;
  IF EXISTS (SELECT 1 FROM public.rondas_libres rl WHERE rl.id = ANY (v_cards) AND rl.estado IS DISTINCT FROM 'en_curso') THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'tarjeta-cerrada', 'ofrece_retirar', false);
  END IF;
  -- La política tiene que ser la del torneo que armó estas tarjetas (`formatoDeLaTarjetaDelGrupo`).
  IF EXISTS (SELECT 1 FROM public.rondas_libres rl WHERE rl.id = ANY (v_cards)
              AND rl.formato_juego IS DISTINCT FROM v_formato AND NOT (v_match AND rl.formato_juego = 'stroke_play')) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: p_politica no es la del formato de las tarjetas';
  END IF;
  -- Timba y match_pairings: sus filas guardan la ronda; mover o borrar las dejaría apuntando mal. Falla cerrado.
  -- Timba: motivo (el organizador ve por qué). match_pairings: los torneos no los crean, así que es una corrupción.
  IF EXISTS (SELECT 1 FROM public.rondas_libres rl WHERE rl.id = ANY (v_cards) AND rl.reglas_juego IS NOT NULL)
     OR EXISTS (SELECT 1 FROM public.ronda_libre_puntitos x WHERE x.ronda_id = ANY (v_cards))
     OR EXISTS (SELECT 1 FROM public.ronda_libre_retiros x WHERE x.ronda_id = ANY (v_cards))
     OR EXISTS (SELECT 1 FROM public.ronda_libre_juego_orden x WHERE x.ronda_id = ANY (v_cards)) THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'tarjeta-con-timba', 'ofrece_retirar', false);
  END IF;
  IF EXISTS (SELECT 1 FROM public.match_pairings x WHERE x.ronda_id = ANY (v_cards)) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: la tarjeta tiene match_pairings';
  END IF;

  -- ── Lock 4: players ───────────────────────────────────────────────────────────────────────────────────────
  PERFORM 1 FROM public.players p
   WHERE p.id = p_player_id
      OR p.id IN (SELECT gp.player_id FROM public.tournament_group_players gp WHERE gp.group_id = ANY (v_grupos))
   ORDER BY p.id FOR NO KEY UPDATE;
  SELECT p.status, p.user_id INTO v_status, v_user_id
    FROM public.players p WHERE p.id = p_player_id AND p.tournament_id = p_tournament_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'conflicto', 'ofrece_retirar', false);
  END IF;

  -- Su tarjeta individual (`rounds`) FOR UPDATE: un golpe que /api/game guarda en hole_scores toma FOR KEY SHARE
  -- de esa fila (FK), así que espera a esta transacción o esta espera a él y después lo ve (#828).
  PERFORM 1 FROM public.rounds r WHERE r.tournament_id = p_tournament_id AND r.player_id = p_player_id
   ORDER BY r.id FOR UPDATE;

  -- ── Locks 5-6: filas de tarjeta y equipos ─────────────────────────────────────────────────────────────────
  PERFORM 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = ANY (v_cards) ORDER BY j.id FOR UPDATE;
  PERFORM 1 FROM public.ronda_equipos re WHERE re.ronda_id = ANY (v_cards) ORDER BY re.id FOR UPDATE;

  -- ── Control optimista ─────────────────────────────────────────────────────────────────────────────────────
  IF (p_esperado->'inscrito'->>'status') IS DISTINCT FROM v_status
     OR (p_esperado->'inscrito'->>'grupo')::uuid IS DISTINCT FROM v_origen
     OR jsonb_build_object('handicap', p_esperado->'inscrito'->'handicap', 'tee_id', p_esperado->'inscrito'->'tee_id',
                           'genero', p_esperado->'inscrito'->'genero', 'category_id', p_esperado->'inscrito'->'category_id')
        IS DISTINCT FROM
        (SELECT jsonb_build_object('handicap', COALESCE(to_jsonb(p.handicap_at_registration), 'null'::jsonb),
                                   'tee_id', COALESCE(to_jsonb(p.tee_id), 'null'::jsonb),
                                   'genero', COALESCE(to_jsonb(p.genero), 'null'::jsonb),
                                   'category_id', COALESCE(to_jsonb(p.category_id), 'null'::jsonb))
           FROM public.players p WHERE p.id = p_player_id)
     OR jsonb_array_length(p_esperado->'grupos') <> cardinality(v_grupos)
     OR EXISTS (
          SELECT 1 FROM unnest(v_grupos) gid
           WHERE NOT EXISTS (
             SELECT 1 FROM jsonb_array_elements(p_esperado->'grupos') eg
              WHERE (eg->>'group_id')::uuid = gid
                AND (eg->>'ronda_libre_id')::uuid IS NOT DISTINCT FROM (SELECT g.ronda_libre_id FROM public.tournament_groups g WHERE g.id = gid)
                AND COALESCE((SELECT jsonb_agg(jsonb_build_object('player_id', (j->>'player_id')::uuid, 'status', j->'status', 'handicap', j->'handicap',
                                                                  'tee_id', j->'tee_id', 'genero', j->'genero', 'category_id', j->'category_id')
                                               ORDER BY (j->>'player_id')::uuid)
                                FROM jsonb_array_elements(eg->'jugadores') j), '[]'::jsonb)
                    = COALESCE((SELECT jsonb_agg(jsonb_build_object('player_id', p.id, 'status', to_jsonb(p.status),
                                                                    'handicap', COALESCE(to_jsonb(p.handicap_at_registration), 'null'::jsonb),
                                                                    'tee_id', COALESCE(to_jsonb(p.tee_id), 'null'::jsonb),
                                                                    'genero', COALESCE(to_jsonb(p.genero), 'null'::jsonb),
                                                                    'category_id', COALESCE(to_jsonb(p.category_id), 'null'::jsonb))
                                                 ORDER BY p.id)
                                  FROM public.tournament_group_players gp JOIN public.players p ON p.id = gp.player_id
                                 WHERE gp.group_id = gid), '[]'::jsonb))) THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'conflicto', 'ofrece_retirar', false);
  END IF;

  -- Cada fila de las tarjetas tocadas es de exactamente un inscrito de su grupo (si no, los conteos mienten).
  IF EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j
              JOIN public.tournament_groups g ON g.ronda_libre_id = j.ronda_id
             WHERE j.ronda_id = ANY (v_cards)
               AND (SELECT count(*) FROM public.tournament_group_players gp
                     WHERE gp.jugador_ronda_id = j.id AND gp.group_id = g.id) <> 1) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: una tarjeta tocada tiene filas sin inscrito de su grupo';
  END IF;
  IF v_compartida AND EXISTS (SELECT 1 FROM public.ronda_equipos re WHERE re.ronda_id = ANY (v_cards)
                               GROUP BY re.ronda_id HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: una tarjeta tiene más de un equipo';
  END IF;

  -- ── Estado, bajo lock ─────────────────────────────────────────────────────────────────────────────────────
  -- `estadoDelInscrito`.
  v_estado := CASE WHEN v_status = ANY (c_fuera) THEN 'retirado'
                   WHEN v_status = 'approved' THEN 'compite' ELSE 'sin-aprobar' END;
  SELECT gp.jugador_ronda_id INTO v_jrid FROM public.tournament_group_players gp WHERE gp.player_id = p_player_id;
  IF v_jrid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j WHERE j.id = v_jrid AND j.ronda_id = v_o_card) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: la fila del inscrito no es de la tarjeta de su grupo';
  END IF;
  IF v_estado = 'sin-aprobar' AND v_jrid IS NOT NULL THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: un inscrito sin aprobar tiene fila de tarjeta';
  END IF;
  -- Un WD/DQ puede no tener fila (se retiró antes del inicio y no se materializó); uno que compite, no.
  IF v_estado = 'compite' AND v_origen IS NOT NULL AND v_jrid IS NULL THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: inscrito que compite en un grupo con tarjeta sin fila enlazada';
  END IF;

  -- InscritoAColocar.tieneGolpes: su fila del grupo y, sin grupo, su tarjeta individual del torneo (#828). Al
  -- borrar se mira la individual SIEMPRE (falla cerrado: borrar `players` arrastra sus rounds y hole_scores).
  -- Cualquier fila de hole_scores cuenta como anotación.
  v_ins_golpes := COALESCE((SELECT public.tarjeta_tiene_anotaciones(j.scores) FROM public.ronda_libre_jugadores j WHERE j.id = v_jrid), false)
    OR ((v_origen IS NULL OR v_op = 'borrar') AND EXISTS (
          SELECT 1 FROM public.hole_scores hs JOIN public.rounds r ON r.id = hs.round_id
           WHERE r.tournament_id = p_tournament_id AND r.player_id = p_player_id));

  -- GrupoEnJuego de origen y destino: miembros = aprobados del grupo; filas = de su tarjeta; golpes = los del
  -- equipo en bola compartida, los de cualquier fila (también WD/DQ) en el resto.
  IF v_origen IS NOT NULL THEN
    SELECT count(*) INTO v_o_miembros FROM public.tournament_group_players gp JOIN public.players p ON p.id = gp.player_id
     WHERE gp.group_id = v_origen AND p.status = 'approved';
    SELECT count(*) INTO v_o_filas FROM public.ronda_libre_jugadores j WHERE j.ronda_id = v_o_card;
    v_o_golpes := CASE WHEN v_compartida
      THEN EXISTS (SELECT 1 FROM public.ronda_equipos re WHERE re.ronda_id = v_o_card AND public.tarjeta_tiene_anotaciones(re.scores))
      ELSE EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = v_o_card AND public.tarjeta_tiene_anotaciones(j.scores)) END;
  END IF;
  IF p_grupo_destino IS NOT NULL THEN
    SELECT count(*) INTO v_d_miembros FROM public.tournament_group_players gp JOIN public.players p ON p.id = gp.player_id
     WHERE gp.group_id = p_grupo_destino AND p.status = 'approved';
    SELECT count(*) INTO v_d_filas FROM public.ronda_libre_jugadores j WHERE j.ronda_id = v_d_card;
    v_d_golpes := CASE WHEN v_compartida
      THEN EXISTS (SELECT 1 FROM public.ronda_equipos re WHERE re.ronda_id = v_d_card AND public.tarjeta_tiene_anotaciones(re.scores))
      ELSE EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = v_d_card AND public.tarjeta_tiene_anotaciones(j.scores)) END;
  END IF;

  -- ── Motivos: espejo de `motivoParaNoColocar`, en el mismo orden ───────────────────────────────────────────
  -- D11.
  IF v_op <> 'borrar' AND v_estado = 'retirado' THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'retirado-no-se-mueve', 'ofrece_retirar', false);
  END IF;
  -- #828: sus golpes viven en su tarjeta individual.
  IF v_op = 'agregar' AND v_ins_golpes THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'agregar-con-tarjeta-individual', 'ofrece_retirar', false);
  END IF;
  IF v_op = 'borrar' AND v_estado = 'sin-aprobar' THEN
    IF v_ins_golpes THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'borrar-con-golpes', 'ofrece_retirar', false);
    END IF;
  ELSIF v_op = 'borrar' THEN
    -- D1 (en bola compartida los golpes son del equipo) y D8.
    IF v_ins_golpes OR (v_compartida AND v_o_golpes) THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'borrar-con-golpes', 'ofrece_retirar', v_estado = 'compite');
    END IF;
    IF v_match AND v_o_golpes THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'borrar-match-en-juego', 'ofrece_retirar', v_estado = 'compite');
    END IF;
  END IF;

  IF NOT (v_op = 'borrar' AND v_estado = 'sin-aprobar') THEN
    IF v_match AND p_grupo_destino IS NOT NULL THEN
      IF v_d_filas + 1 > v_jpm THEN  -- D10
        RETURN jsonb_build_object('ok', false, 'motivo', 'match-play-grupo-lleno', 'ofrece_retirar', false);
      END IF;
      IF v_o_golpes OR v_d_golpes THEN  -- D6
        RETURN jsonb_build_object('ok', false, 'motivo', 'match-play-con-golpes', 'ofrece_retirar', false);
      END IF;
    END IF;
    -- D2.
    IF v_equipo AND NOT v_compartida AND v_op = 'mover' AND (v_o_golpes OR v_d_golpes) THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'mejor-bola-con-golpes', 'ofrece_retirar', false);
    END IF;

    IF v_equipo THEN
      v_sale_m := CASE WHEN v_estado = 'compite' THEN 1 ELSE 0 END;
      v_sale_f := CASE WHEN v_jrid IS NULL THEN 0 ELSE 1 END;  -- sin aprobar, o WD/DQ sin fila
      IF p_grupo_destino IS NOT NULL THEN
        v_quedan := v_d_miembros + 1;
        IF public.equipo_excede_su_tope(p_grupo_destino, 1, v_max) THEN
          RETURN jsonb_build_object('ok', false, 'motivo', 'equipo-lleno', 'ofrece_retirar', false);
        END IF;
        -- `equipoAlPie` por conteos y, en mejor bola, `estadoDelEquipoMejorBola` sobre la tarjeta real: un hoyo con
        -- golpes (> 0, `hoyoConGolpes`) de un DQ que ningún compañero no-DQ cubre deja al bando DQ.
        IF v_d_golpes AND (
             (v_pie_ret AND v_d_filas > v_d_miembros)
             OR (NOT v_compartida AND v_d_miembros = 0 AND v_d_filas > 0)
             OR (NOT v_compartida AND EXISTS (
                   SELECT 1
                     FROM public.ronda_libre_jugadores dq
                     JOIN public.tournament_group_players gq ON gq.jugador_ronda_id = dq.id
                     JOIN public.players pq ON pq.id = gq.player_id AND pq.status = 'disqualified'
                     CROSS JOIN LATERAL jsonb_each(CASE WHEN jsonb_typeof(dq.scores) = 'object' THEN dq.scores ELSE '{}'::jsonb END) h
                    WHERE dq.ronda_id = v_d_card
                      AND jsonb_typeof(h.value) = 'number' AND (h.value)::numeric > 0
                      AND NOT EXISTS (
                        SELECT 1 FROM public.ronda_libre_jugadores ok
                          JOIN public.tournament_group_players gk ON gk.jugador_ronda_id = ok.id
                          JOIN public.players pk ON pk.id = gk.player_id AND pk.status IS DISTINCT FROM 'disqualified'
                         WHERE ok.ronda_id = v_d_card AND jsonb_typeof(ok.scores) = 'object'
                           AND jsonb_typeof(ok.scores->h.key) = 'number' AND (ok.scores->>h.key)::numeric > 0)))) THEN
          RETURN jsonb_build_object('ok', false, 'motivo', 'equipo-al-pie', 'ofrece_retirar', false);
        END IF;
        IF v_compartida AND v_d_golpes AND v_quedan < v_min THEN
          RETURN jsonb_build_object('ok', false, 'motivo', 'equipo-con-golpes-incompleto', 'ofrece_retirar', false);
        END IF;
      END IF;
      IF v_origen IS NOT NULL THEN
        v_quedan := v_o_miembros - v_sale_m;
        v_filas_q := v_o_filas - v_sale_f;
        IF v_o_golpes AND v_sale_f > 0 AND v_filas_q <= 0 THEN
          RETURN jsonb_build_object('ok', false, 'motivo', 'equipo-con-golpes-sin-miembros', 'ofrece_retirar', false);
        END IF;
        IF v_o_golpes AND v_sale_m > 0 AND v_quedan < (CASE WHEN v_compartida THEN v_min ELSE 1 END) THEN
          RETURN jsonb_build_object('ok', false, 'motivo', 'equipo-con-golpes-incompleto', 'ofrece_retirar', false);
        END IF;
      END IF;
    END IF;
  END IF;

  -- D12: colocar a un sin aprobar lo aprueba. Ocupa cupo como un alta (`enroll_player`, "bloquear + ampliar"):
  -- sobre el cupo no entra; el organizador amplía max_players. Falla cerrado.
  IF v_op <> 'borrar' AND v_estado = 'sin-aprobar' THEN
    IF public.cupo_del_torneo_excedido(p_tournament_id, 1) THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'cupo-lleno', 'ofrece_retirar', false);
    END IF;
  END IF;

  -- ── Escrituras ────────────────────────────────────────────────────────────────────────────────────────────
  IF v_op = 'borrar' THEN
    IF p_fila IS NOT NULL THEN
      RAISE EXCEPTION 'colocar_inscrito_en_grupo: borrar no lleva p_fila';
    END IF;
    DELETE FROM public.tournament_group_players gp WHERE gp.player_id = p_player_id;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> (CASE WHEN v_origen IS NULL THEN 0 ELSE 1 END) THEN
      RAISE EXCEPTION 'colocar_inscrito_en_grupo: tournament_group_players borró % filas', v_n;
    END IF;
    IF v_jrid IS NOT NULL THEN
      DELETE FROM public.ronda_libre_jugadores j WHERE j.id = v_jrid AND j.ronda_id = v_o_card;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      IF v_n <> 1 THEN
        RAISE EXCEPTION 'colocar_inscrito_en_grupo: la fila de tarjeta borró % filas', v_n;
      END IF;
    END IF;
    DELETE FROM public.players p WHERE p.id = p_player_id AND p.tournament_id = p_tournament_id;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 1 THEN
      RAISE EXCEPTION 'colocar_inscrito_en_grupo: players borró % filas', v_n;
    END IF;
  ELSE
    -- D12.
    IF v_estado = 'sin-aprobar' THEN
      UPDATE public.players p SET status = 'approved', status_changed_at = now()
       WHERE p.id = p_player_id AND p.status = v_status;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      IF v_n <> 1 THEN
        RAISE EXCEPTION 'colocar_inscrito_en_grupo: la aprobación actualizó % filas', v_n;
      END IF;
      v_aprobado := true;
    END IF;

    -- D13 (solo foursome, `al_pie_con_retirado`, como dice el plan): una pareja SIN golpes que se completa suelta
    -- TODAS sus filas WD/DQ (salen del grupo y de la tarjeta; la inscripción queda, retirada y sin grupo). Si
    -- quedara alguna, `estadoDelEquipoFoursome` mandaría la pareja al pie. En scramble y mejor bola el WD/DQ
    -- conserva su fila (comportamiento de hoy; cambiarlo es decisión de producto).
    IF v_pie_ret AND NOT v_d_golpes AND v_d_miembros + 1 >= v_min THEN
      SELECT COALESCE(array_agg(gp.id), '{}'), COALESCE(array_agg(gp.jugador_ronda_id) FILTER (WHERE gp.jugador_ronda_id IS NOT NULL), '{}')
        INTO v_ret_gp, v_ret_jr
        FROM public.tournament_group_players gp JOIN public.players p ON p.id = gp.player_id
       WHERE gp.group_id = p_grupo_destino AND p.status = ANY (c_fuera);
      v_retirados := cardinality(v_ret_gp);
      -- Sin golpes en el equipo, ninguna fila WD/DQ puede tener anotaciones; si las tiene, algo no calza: aborta.
      IF EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j
                  WHERE j.id = ANY (v_ret_jr) AND public.tarjeta_tiene_anotaciones(j.scores)) THEN
        RAISE EXCEPTION 'colocar_inscrito_en_grupo: D13 iba a borrar una fila WD/DQ con anotaciones';
      END IF;
      IF v_retirados > 0 THEN
        DELETE FROM public.tournament_group_players gp WHERE gp.id = ANY (v_ret_gp);
        GET DIAGNOSTICS v_n = ROW_COUNT;
        IF v_n <> v_retirados THEN
          RAISE EXCEPTION 'colocar_inscrito_en_grupo: D13 sacó % de % retirados del grupo', v_n, v_retirados;
        END IF;
        DELETE FROM public.ronda_libre_jugadores j WHERE j.ronda_id = v_d_card AND j.id = ANY (v_ret_jr);
        GET DIAGNOSTICS v_n = ROW_COUNT;
        IF v_n <> cardinality(v_ret_jr) THEN
          RAISE EXCEPTION 'colocar_inscrito_en_grupo: D13 borró % de % filas de retirados', v_n, cardinality(v_ret_jr);
        END IF;
      END IF;
    END IF;

    -- La fila del inscrito: la suya viaja (mover); si no tiene, se crea (agregar, o D12).
    IF v_jrid IS NOT NULL THEN
      IF p_fila IS NOT NULL THEN
        RAISE EXCEPTION 'colocar_inscrito_en_grupo: p_fila para un inscrito que ya tiene fila';
      END IF;
      UPDATE public.ronda_libre_jugadores j SET ronda_id = v_d_card WHERE j.id = v_jrid AND j.ronda_id = v_o_card;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      IF v_n <> 1 THEN
        RAISE EXCEPTION 'colocar_inscrito_en_grupo: mover la fila actualizó % filas', v_n;
      END IF;
    ELSE
      IF p_fila IS NULL THEN
        RAISE EXCEPTION 'colocar_inscrito_en_grupo: falta p_fila para crear la fila del inscrito';
      END IF;
      -- LB-24: la fila nace con el tee resuelto del inscrito (p_fila.tees; null = hereda el de la ronda, como antes).
      INSERT INTO public.ronda_libre_jugadores (ronda_id, nombre, user_id, handicap, handicap_de_inscripcion, scores, tees)
      VALUES (v_d_card, btrim(p_fila->>'nombre'), v_user_id, (p_fila->>'handicap')::numeric,
              COALESCE((p_fila->>'handicap_de_inscripcion')::boolean, false), '{}'::jsonb, NULLIF(btrim(p_fila->>'tees'), ''))
      RETURNING id INTO v_jrid;
    END IF;

    IF v_origen IS NOT NULL THEN
      UPDATE public.tournament_group_players gp SET group_id = p_grupo_destino, jugador_ronda_id = v_jrid
       WHERE gp.player_id = p_player_id AND gp.group_id = v_origen;
    ELSE
      INSERT INTO public.tournament_group_players (group_id, player_id, jugador_ronda_id)
      VALUES (p_grupo_destino, p_player_id, v_jrid);
    END IF;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 1 THEN
      RAISE EXCEPTION 'colocar_inscrito_en_grupo: tournament_group_players escribió % filas', v_n;
    END IF;

    -- Equipo destino: el grupo es el equipo (`materializeGroupScorecard`); si la tarjeta no lo tenía, se crea.
    IF v_equipo THEN
      SELECT re.id INTO v_equipo_id FROM public.ronda_equipos re WHERE re.ronda_id = v_d_card;
      IF v_equipo_id IS NULL THEN
        INSERT INTO public.ronda_equipos (ronda_id, nombre, scores)
        SELECT v_d_card, g.name, '{}'::jsonb FROM public.tournament_groups g WHERE g.id = p_grupo_destino
        RETURNING id INTO v_equipo_id;
        v_eq_creado := true;
      END IF;
      DELETE FROM public.ronda_equipo_jugadores rej WHERE rej.jugador_id = v_jrid;
      INSERT INTO public.ronda_equipo_jugadores (equipo_id, jugador_id, orden)
      SELECT v_equipo_id, v_jrid, COALESCE(max(rej.orden) + 1, 0)
        FROM public.ronda_equipo_jugadores rej WHERE rej.equipo_id = v_equipo_id;
    END IF;

    -- D12: su tarjeta individual (`rounds`), como cualquier aprobado (`ensureRound1Cards`).
    IF v_aprobado THEN
      v_r := public.asegurar_tarjeta_vigente(p_tournament_id, p_player_id);
      IF (v_r->>'ok')::boolean IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'colocar_inscrito_en_grupo: asegurar_tarjeta_vigente: %', v_r;
      END IF;
    END IF;
  END IF;

  -- Equipo de origen sin filas: si no tiene golpes se borra; con golpes no puede pasar (motivo de arriba).
  IF v_equipo AND v_o_card IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = v_o_card) THEN
    IF v_o_golpes THEN
      RAISE EXCEPTION 'colocar_inscrito_en_grupo: un equipo con golpes quedaría sin miembros';
    END IF;
    DELETE FROM public.ronda_equipos re WHERE re.ronda_id = v_o_card;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_eq_borrado := v_n > 0;
  END IF;

  -- Hándicap de los equipos que quedan con filas: exactamente los grupos tocados con filas.
  IF v_equipo THEN
    IF (SELECT count(*) FROM jsonb_array_elements(v_equipos)) <>
       (SELECT count(*) FROM unnest(v_grupos) gid
         WHERE EXISTS (SELECT 1 FROM public.tournament_groups g JOIN public.ronda_libre_jugadores j ON j.ronda_id = g.ronda_libre_id
                        WHERE g.id = gid))
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_equipos) e
                   WHERE NOT ((e->>'group_id')::uuid = ANY (v_grupos))) THEN
      RAISE EXCEPTION 'colocar_inscrito_en_grupo: p_equipos no trae exactamente los equipos tocados con filas';
    END IF;
    FOR v_e IN SELECT e FROM jsonb_array_elements(v_equipos) e LOOP
      -- Bola compartida: con >= min que compiten el hándicap es obligatorio. Mejor bola: siempre null.
      SELECT count(*) INTO v_n FROM public.tournament_group_players gp JOIN public.players p ON p.id = gp.player_id
       WHERE gp.group_id = (v_e->>'group_id')::uuid AND p.status = 'approved';
      IF (v_compartida AND v_n >= v_min AND (jsonb_typeof(v_e->'handicap_equipo') = 'null' OR jsonb_typeof(v_e->'handicap_equipo_juego') = 'null'))
         OR (NOT v_compartida AND (jsonb_typeof(v_e->'handicap_equipo') <> 'null' OR jsonb_typeof(v_e->'handicap_equipo_juego') <> 'null')) THEN
        RAISE EXCEPTION 'colocar_inscrito_en_grupo: hándicap de equipo inválido para el grupo %', v_e->>'group_id';
      END IF;
      UPDATE public.ronda_equipos re
         SET handicap_equipo = (v_e->>'handicap_equipo')::numeric,
             handicap_equipo_juego = (v_e->>'handicap_equipo_juego')::smallint
       WHERE re.ronda_id = (SELECT g.ronda_libre_id FROM public.tournament_groups g WHERE g.id = (v_e->>'group_id')::uuid);
      GET DIAGNOSTICS v_n = ROW_COUNT;
      IF v_n <> 1 THEN
        RAISE EXCEPTION 'colocar_inscrito_en_grupo: el equipo del grupo % actualizó % filas', v_e->>'group_id', v_n;
      END IF;
    END LOOP;
  ELSIF jsonb_array_length(v_equipos) > 0 THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: p_equipos fuera de un formato por equipos';
  END IF;

  -- Formato de las tarjetas (match play: un par anota match, otro tamaño stroke play; espejo de
  -- `formatoDeLaTarjetaDelGrupo`). Lo decide la RPC con el conteo final de filas. Una tarjeta sin filas queda como
  -- está (nadie anota; al llegar alguien se recalcula). Una con anotaciones nunca cambia (D6/D8 lo impiden antes).
  IF v_match THEN
    FOREACH v_card IN ARRAY v_cards LOOP
      SELECT count(*) INTO v_n FROM public.ronda_libre_jugadores j WHERE j.ronda_id = v_card;
      CONTINUE WHEN v_n = 0;
      v_fmt := CASE WHEN v_n = v_jpm THEN v_formato ELSE 'stroke_play' END;
      IF (SELECT rl.formato_juego FROM public.rondas_libres rl WHERE rl.id = v_card) IS DISTINCT FROM v_fmt THEN
        IF EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = v_card AND public.tarjeta_tiene_anotaciones(j.scores)) THEN
          RAISE EXCEPTION 'colocar_inscrito_en_grupo: no se cambia el formato de una tarjeta con anotaciones';
        END IF;
        UPDATE public.rondas_libres rl SET formato_juego = v_fmt WHERE rl.id = v_card;
        GET DIAGNOSTICS v_n = ROW_COUNT;
        IF v_n <> 1 THEN
          RAISE EXCEPTION 'colocar_inscrito_en_grupo: no se pudo fijar el formato de la tarjeta %', v_card;
        END IF;
      END IF;
    END LOOP;
  END IF;

  -- ── Invariantes de cada grupo tocado (aborta si alguna falla) ─────────────────────────────────────────────
  -- integrantes >= miembros; cada aprobado del grupo enlazado a una fila de SU tarjeta; ninguna fila suelta.
  IF EXISTS (SELECT 1 FROM public.tournament_group_players gp
               JOIN public.tournament_groups g ON g.id = gp.group_id
               JOIN public.players p ON p.id = gp.player_id
              WHERE gp.group_id = ANY (v_grupos)
                AND (p.status = 'approved' OR gp.jugador_ronda_id IS NOT NULL)
                AND NOT EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j
                                 WHERE j.id = gp.jugador_ronda_id AND j.ronda_id = g.ronda_libre_id))
     OR EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j
                 JOIN public.tournament_groups g ON g.ronda_libre_id = j.ronda_id
                WHERE j.ronda_id = ANY (v_cards)
                  AND (SELECT count(*) FROM public.tournament_group_players gp
                        WHERE gp.jugador_ronda_id = j.id AND gp.group_id = g.id) <> 1) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: quedó un inscrito o una fila sin enlazar';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(v_grupos) gid
              JOIN public.tournament_groups g ON g.id = gid
             WHERE (SELECT count(*) FROM public.ronda_libre_jugadores j WHERE j.ronda_id = g.ronda_libre_id)
                 < (SELECT count(*) FROM public.tournament_group_players gp JOIN public.players p ON p.id = gp.player_id
                     WHERE gp.group_id = gid AND p.status = 'approved')) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: un grupo quedó con menos filas que jugadores que compiten';
  END IF;
  IF v_equipo AND EXISTS (
       SELECT 1 FROM unnest(v_cards) c
        WHERE (SELECT count(*) FROM public.ronda_equipos re WHERE re.ronda_id = c)
              <> CASE WHEN EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = c) THEN 1 ELSE 0 END
           OR EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = c
                       AND (SELECT count(*) FROM public.ronda_equipo_jugadores rej
                              JOIN public.ronda_equipos re ON re.id = rej.equipo_id AND re.ronda_id = c
                             WHERE rej.jugador_id = j.id) <> 1)
           OR EXISTS (SELECT 1 FROM public.ronda_equipo_jugadores rej
                        JOIN public.ronda_equipos re ON re.id = rej.equipo_id AND re.ronda_id = c
                        JOIN public.ronda_libre_jugadores j ON j.id = rej.jugador_id
                       WHERE j.ronda_id IS DISTINCT FROM c)) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: un equipo quedó con miembros que no son las filas de su tarjeta';
  END IF;
  IF v_match AND v_d_card IS NOT NULL
     AND (SELECT count(*) FROM public.ronda_libre_jugadores j WHERE j.ronda_id = v_d_card) > v_jpm THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: un grupo de match play quedó con más de % jugadores', v_jpm;
  END IF;
  -- Cada tarjeta tocada con filas anota en el formato que le toca: el del torneo, o stroke play si es match play y
  -- no es un par.
  IF EXISTS (SELECT 1 FROM public.rondas_libres rl
              WHERE rl.id = ANY (v_cards)
                AND EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = rl.id)
                AND rl.formato_juego IS DISTINCT FROM
                    CASE WHEN v_match AND (SELECT count(*) FROM public.ronda_libre_jugadores j WHERE j.ronda_id = rl.id) <> v_jpm
                         THEN 'stroke_play' ELSE v_formato END) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: una tarjeta tocada quedó con un formato que no es el suyo';
  END IF;

  RETURN jsonb_build_object('ok', true, 'operacion', v_op, 'jugador_ronda_id', CASE WHEN v_op = 'borrar' THEN NULL ELSE v_jrid END,
                            'aprobado', v_aprobado, 'retirados_quitados', v_retirados,
                            'equipo_creado', v_eq_creado, 'equipo_borrado', v_eq_borrado);
END;
$function$;

NOTIFY pgrst, 'reload schema';
