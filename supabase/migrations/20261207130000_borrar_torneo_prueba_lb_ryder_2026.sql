-- Borra el torneo de prueba «LB RYDER CUP 2026» (LB-37, docs/BUGS_LB_OPEN.md). Lo pidió Juanjo, su organizador, el 7-dic-2026.
--
-- Por qué: es de prueba (creado el 30-nov) y sigue `in_progress` con fecha 12-dic sobre la carta vieja de Los Leones
-- (8f64cd3a, desactivada el 1-dic: otro SI), en gross y sin hándicap. No es el Ryder del 10-dic, que se crea desde cero
-- sobre la carta VARONES (b1b6ba60). Dejarlo confunde: aparece «en juego» a sus 5 inscritos.
--
-- Qué borra (leído en prod el 7-dic, solo lectura):
--   · tournaments 2fae58f3 y en cascada: 5 players, 5 rounds (0 hole_scores), 3 tournament_groups con sus
--     tournament_group_players, categories, flights, prizes, tournament_rounds.
--   · Sus 3 tarjetas del scorer de grupo (rondas_libres TY8N8HJ, TO5EPEY, T911FC7, `en_curso`), que el borrado del
--     torneo no alcanza (tournament_groups.ronda_libre_id apunta HACIA ellas): sin esto quedarían «en curso» en el
--     teléfono de los inscritos. Cascada: ronda_libre_jugadores y demás. T911FC7 tiene golpes de prueba del 5-dic
--     (Juanjo 6 hoyos, Chadwick 2); las otras dos, ninguno. No hay taiger_sessions ni plan_outcomes que las apunten.
--   · El borrador que lo creó (tournament_drafts 1e208b98, status 'created'): su FK es SET NULL y quedaría huérfano
--     apuntando a la carta vieja.
--
-- Triggers: grupos_fijos_* solo frenan a anon/authenticated (la migración corre como postgres); las tarjetas no son
-- Skins, así que skins_congelado_jugador no actúa.
--
-- Idempotente: si el torneo ya no está, no hace nada. Si cambió desde la lectura (otro slug, otro organizador, golpes
-- en rounds o una tarjeta que ya no es de este torneo), aborta sin borrar nada.

DO $$
DECLARE
  v_torneo   constant uuid   := '2fae58f3-5cc4-4f99-9332-3971b4cd01f8';
  v_borrador constant uuid   := '1e208b98-3250-4511-9abb-95445ab42ef7';
  v_tarjetas constant uuid[] := ARRAY[
    '28347ef2-ab3e-4f1f-9274-a89a9f96ccdb',  -- Grupo 1 · TY8N8HJ
    '075f65ad-0d80-47a7-92f2-c3a3a0f702d9',  -- Grupo 2 · TO5EPEY
    '049e8885-6589-470c-9a35-9682be41fcc3'   -- Grupo 3 · T911FC7
  ]::uuid[];
  v_enlazadas int;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.tournaments WHERE id = v_torneo) THEN
    RAISE NOTICE 'LB RYDER CUP 2026 (prueba) ya no existe: nada que borrar';
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.tournaments
    WHERE id = v_torneo
      AND slug = 'lb-ryder-cup-2026-mx2mhurd'
      AND organizer_id = '98c5cb7a-1c0b-4a64-a773-8bd013a92317'
      AND course_id = '8f64cd3a-daed-4d97-98e9-7f8ef9552f2d'
  ) THEN
    RAISE EXCEPTION 'El torneo % no es el de prueba leído el 7-dic: no se borra', v_torneo;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.hole_scores h JOIN public.rounds r ON r.id = h.round_id WHERE r.tournament_id = v_torneo
  ) THEN
    RAISE EXCEPTION 'El torneo % tiene hole_scores (el 7-dic tenía 0): no se borra', v_torneo;
  END IF;

  SELECT count(*) INTO v_enlazadas
  FROM public.tournament_groups
  WHERE tournament_id = v_torneo AND ronda_libre_id = ANY (v_tarjetas);
  IF v_enlazadas <> 3
     OR EXISTS (SELECT 1 FROM public.tournament_groups
                WHERE tournament_id = v_torneo AND ronda_libre_id IS NOT NULL AND NOT (ronda_libre_id = ANY (v_tarjetas)))
     OR EXISTS (SELECT 1 FROM public.tournament_groups
                WHERE tournament_id <> v_torneo AND ronda_libre_id = ANY (v_tarjetas)) THEN
    RAISE EXCEPTION 'Las tarjetas del torneo % cambiaron desde el 7-dic: no se borra', v_torneo;
  END IF;

  DELETE FROM public.tournament_drafts WHERE id = v_borrador AND tournament_id = v_torneo;
  DELETE FROM public.tournaments WHERE id = v_torneo;          -- cascada: grupos, inscritos, rounds, categorías…
  DELETE FROM public.rondas_libres WHERE id = ANY (v_tarjetas); -- ya sin grupo que las apunte

  RAISE NOTICE 'LB RYDER CUP 2026 (prueba) borrado con sus 3 tarjetas y su borrador';
END $$;
