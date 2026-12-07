-- Borra el torneo de prueba «LB RYDER CUP 2026» (LB-37, docs/BUGS_LB_OPEN.md). Lo pidió Juanjo, su organizador, el 7-dic-2026.
-- Mismo patrón que 20261117200000_borrar_torneos_de_prueba_y_crear_demo.sql.
--
-- Por qué: es de prueba (creado el 30-nov) y sigue `in_progress` con fecha 12-dic sobre la carta vieja de Los Leones
-- (8f64cd3a, desactivada el 1-dic: otro SI), en gross y sin hándicap. No es el Ryder del 10-dic, que se crea desde cero
-- sobre la carta VARONES (b1b6ba60). Dejarlo confunde: aparece «en juego» a sus 5 inscritos.
--
-- Qué borra (medido en prod el 7-dic, solo lectura):
--   · tournaments 2fae58f3 y en cascada: 5 players, 5 rounds (0 hole_scores), 3 tournament_groups con sus
--     tournament_group_players, categories, flights, prizes, tournament_rounds.
--   · Sus 3 tarjetas del scorer de grupo (rondas_libres TY8N8HJ, TO5EPEY, T911FC7, `en_curso`), que el borrado del
--     torneo no alcanza (tournament_groups.ronda_libre_id apunta HACIA ellas): sin esto quedarían «en curso» en el
--     teléfono de los inscritos. Cascada: ronda_libre_jugadores y demás ronda_libre_*. T911FC7 tiene golpes de prueba
--     del 5-dic (Juanjo 6 hoyos, Chadwick 2); las otras dos, ninguno.
--   · Los borradores que lo publicaron (tournament_id o pending_tournament_id, este último sin FK).
--   · round_watchers de esos 3 códigos (sin FK; 0 el 7-dic).
--   · taiger_sessions: se desvinculan, nunca se borran (FK NO ACTION; 0 el 7-dic).
--   No toca torneos_dos_formatos (CASCADE): 0 filas con este torneo el 7-dic, y una guarda lo exige. Tampoco hay
--   ronda_equipos ni golpes tardíos en las tarjetas.
--   Ninguna otra columna sin FK cita el torneo o las tarjetas (information_schema, 7-dic): solo los slug/codigo propios.
--
-- Triggers: grupos_fijos_* solo frenan a anon/authenticated (la migración corre como postgres); las tarjetas no son
-- Skins, así que skins_congelado_jugador no actúa. Sin triggers de DELETE en rondas_libres ni hole_scores.
--
-- Si algo cambió desde la medición (alguien jugó, guardó la ronda en su historial, se sumó gente), NO borra nada y deja
-- un NOTICE: un RAISE EXCEPTION trabaría el workflow migraciones-prod y las migraciones siguientes antes del 10-dic.
-- Tras promover se confirma con un SELECT de solo lectura que el torneo y las 3 tarjetas ya no existen (no basta el
-- log): si una guarda la saltó, queda registrada como aplicada y hace falta una migración nueva. Idempotente: sin el torneo (base de pruebas, 2ª corrida),
-- no hace nada. Vuelta atrás: respaldo completo del 7-dic (rollback/20261207_borrar_torneo_prueba_lb_ryder_2026_rollback.sql).

DO $$
DECLARE
  v_torneo   constant uuid   := '2fae58f3-5cc4-4f99-9332-3971b4cd01f8';
  v_tarjetas constant uuid[] := ARRAY[
    '28347ef2-ab3e-4f1f-9274-a89a9f96ccdb',  -- Grupo 1 · TY8N8HJ
    '075f65ad-0d80-47a7-92f2-c3a3a0f702d9',  -- Grupo 2 · TO5EPEY
    '049e8885-6589-470c-9a35-9682be41fcc3'   -- Grupo 3 · T911FC7
  ]::uuid[];
  v_codigos  constant text[] := ARRAY['TY8N8HJ', 'TO5EPEY', 'T911FC7'];
  -- md5 de los user_id (ordenados, separados por coma) de los 5 jugadores con cuenta de las tarjetas, medido el 7-dic.
  v_cuentas  constant text   := '5c9526f10ab9526f4e0ce2973a1d9ee5';
  v_corte    constant timestamptz := '2026-12-07 00:00:00+00';
  v_motivo   text;
  n          bigint;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.tournaments WHERE id = v_torneo) THEN
    RAISE NOTICE 'borrar_lb_ryder_prueba: el torneo ya no existe, nada que borrar';
    RETURN;
  END IF;

  -- ── Guardas: si algo no es lo medido el 7-dic, no se borra nada ──────────────────────────────────────────────
  IF NOT EXISTS (SELECT 1 FROM public.tournaments
                 WHERE id = v_torneo AND slug = 'lb-ryder-cup-2026-mx2mhurd'
                   AND organizer_id = '98c5cb7a-1c0b-4a64-a773-8bd013a92317'
                   AND course_id = '8f64cd3a-daed-4d97-98e9-7f8ef9552f2d') THEN
    v_motivo := 'el torneo no es el de prueba medido (slug, organizador o cancha)';
  ELSIF EXISTS (SELECT 1 FROM public.hole_scores h JOIN public.rounds r ON r.id = h.round_id
                WHERE r.tournament_id = v_torneo) THEN
    v_motivo := 'hay hole_scores en sus rounds (el 7-dic, 0)';
  ELSIF EXISTS (SELECT 1 FROM public.players WHERE tournament_id = v_torneo AND created_at >= v_corte) THEN
    v_motivo := 'hay inscritos nuevos desde el 7-dic';
  ELSIF (SELECT count(*) FROM public.rondas_libres
         WHERE id = ANY (v_tarjetas) AND codigo = ANY (v_codigos) AND estado = 'en_curso') <> 3 THEN
    v_motivo := 'las 3 tarjetas ya no están en curso con sus códigos medidos';
  ELSIF (SELECT count(*) FROM public.tournament_groups
         WHERE tournament_id = v_torneo AND ronda_libre_id = ANY (v_tarjetas)) <> 3
     OR EXISTS (SELECT 1 FROM public.tournament_groups
                WHERE tournament_id = v_torneo AND ronda_libre_id IS NOT NULL AND NOT (ronda_libre_id = ANY (v_tarjetas)))
     OR EXISTS (SELECT 1 FROM public.tournament_groups
                WHERE tournament_id <> v_torneo AND ronda_libre_id = ANY (v_tarjetas)) THEN
    v_motivo := 'los grupos ya no apuntan exactamente a las 3 tarjetas medidas';
  ELSIF (SELECT coalesce(md5(string_agg(user_id::text, ',' ORDER BY user_id)), '')
         FROM public.ronda_libre_jugadores WHERE ronda_id = ANY (v_tarjetas) AND user_id IS NOT NULL) <> v_cuentas THEN
    v_motivo := 'los jugadores con cuenta de las tarjetas no son los 5 medidos';
  ELSIF EXISTS (SELECT 1 FROM public.ronda_libre_jugadores
                WHERE ronda_id = ANY (v_tarjetas) AND (created_at >= v_corte OR updated_at >= v_corte))
     OR EXISTS (SELECT 1 FROM public.ronda_equipos
                WHERE ronda_id = ANY (v_tarjetas) AND (created_at >= v_corte OR updated_at >= v_corte))
     OR EXISTS (SELECT 1 FROM public.ronda_libre_golpes_tardios
                WHERE ronda_id = ANY (v_tarjetas) AND llego_at >= v_corte) THEN
    v_motivo := 'hay golpes o jugadores nuevos en las tarjetas desde el 7-dic';
  ELSIF EXISTS (SELECT 1 FROM public.historical_rounds hr
                WHERE hr.metadata->>'ronda_libre_jugador_id' IN
                        (SELECT id::text FROM public.ronda_libre_jugadores WHERE ronda_id = ANY (v_tarjetas))
                   OR hr.metadata->>'tournament_round_id' IN
                        (SELECT id::text FROM public.rounds WHERE tournament_id = v_torneo)) THEN
    v_motivo := 'una ronda del historial viene de este torneo o sus tarjetas';
  ELSIF EXISTS (SELECT 1 FROM public.plan_outcomes WHERE ronda_libre_id = ANY (v_tarjetas)) THEN
    v_motivo := 'plan_outcomes cita las tarjetas (su CHECK no admite dejarlo en NULL)';
  ELSIF EXISTS (SELECT 1 FROM public.torneos_dos_formatos
                WHERE torneo_primero = v_torneo OR torneo_segundo = v_torneo) THEN
    v_motivo := 'el torneo está vinculado a un evento de dos formatos (la cascada borraría la portada)';
  END IF;

  IF v_motivo IS NOT NULL THEN
    RAISE NOTICE 'borrar_lb_ryder_prueba: NO se borró nada: %', v_motivo;
    RETURN;
  END IF;

  -- ── Borrado ──────────────────────────────────────────────────────────────────────────────────────────────────
  UPDATE public.taiger_sessions SET tournament_id = NULL WHERE tournament_id = v_torneo;
  UPDATE public.taiger_sessions SET ronda_libre_id = NULL WHERE ronda_libre_id = ANY (v_tarjetas);

  DELETE FROM public.tournament_drafts WHERE tournament_id = v_torneo OR pending_tournament_id = v_torneo;
  GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE 'borrar_lb_ryder_prueba: % tournament_drafts', n;

  -- Cascada: categorías, flights, inscritos, rounds, grupos (y sus jugadores), premios, rondas del torneo.
  DELETE FROM public.tournaments WHERE id = v_torneo;
  RAISE NOTICE 'borrar_lb_ryder_prueba: torneo borrado';

  -- Ya sin grupo que las apunte. Cascada: jugadores, equipos y demás ronda_libre_*.
  DELETE FROM public.rondas_libres r
  WHERE r.id = ANY (v_tarjetas)
    AND NOT EXISTS (SELECT 1 FROM public.tournament_groups g WHERE g.ronda_libre_id = r.id);
  GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE 'borrar_lb_ryder_prueba: % rondas_libres', n;

  DELETE FROM public.round_watchers WHERE ronda_codigo = ANY (v_codigos);
  GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE 'borrar_lb_ryder_prueba: % round_watchers', n;

  -- Verificación: no queda nada. Si quedara, se revierte todo el bloque (estado parcial nunca).
  SELECT (SELECT count(*) FROM public.tournaments WHERE id = v_torneo)
       + (SELECT count(*) FROM public.players WHERE tournament_id = v_torneo)
       + (SELECT count(*) FROM public.rounds WHERE tournament_id = v_torneo)
       + (SELECT count(*) FROM public.tournament_groups WHERE tournament_id = v_torneo)
       + (SELECT count(*) FROM public.tournament_drafts WHERE tournament_id = v_torneo OR pending_tournament_id = v_torneo)
       + (SELECT count(*) FROM public.rondas_libres WHERE id = ANY (v_tarjetas))
       + (SELECT count(*) FROM public.ronda_libre_jugadores WHERE ronda_id = ANY (v_tarjetas))
       + (SELECT count(*) FROM public.round_watchers WHERE ronda_codigo = ANY (v_codigos))
    INTO n;
  IF n <> 0 THEN
    RAISE EXCEPTION 'borrar_lb_ryder_prueba: quedaron % filas tras borrar', n;
  END IF;
END $$;
