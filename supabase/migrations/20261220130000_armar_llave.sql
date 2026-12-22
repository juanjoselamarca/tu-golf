-- Llaves de match play, PR 3: armar (o re-armar) la llave antes de iniciar (plan
-- docs/superpowers/plans/2026-12-19-llaves-match-play.md §5 y notas para PR 3, 20-dic-2026).
--
-- `armar_llave(p_torneo, p_filas, p_grupos)` reemplaza, en UNA transacción, la llave de un torneo que no ha empezado:
--   1. toma el candado de la llave (`bloquear_llave`, PRIMERA sentencia: el orden «torneo, después filas» de la
--      migración 20261220120000) y el de los grupos del torneo (el mismo de `colocar_inscrito_en_grupo`);
--   2. bloquea las filas de los grupos del torneo (FOR UPDATE, antes del predicado: no se cruza con un inicio) y
--      exige el torneo sin empezar con el predicado que ya existe (`torneo_con_grupos_fijos`, 20261117120000: ni
--      draft/open ni con tarjetas = fijo) y `bracket_mode = 'single_elimination'`;
--   3. borra los cruces de la llave y los grupos que eran suyos (sus integrantes caen por el FK CASCADE): re-armar no
--      deja grupos huérfanos;
--   4. crea un grupo por match de ronda 1 (los dos lados puestos y sin decisión) con sus dos jugadores, e inserta los
--      cruces con el `group_id` de su grupo.
-- Quien llama (src/lib/data/tournaments/llave.ts) arma las filas con `armarLlave` y las valida con `llaveDesdeFilas`
-- antes: los CHECK y el guard de la tabla no ven el tamaño real del cuadro. Aquí se valida lo que solo se ve bajo el
-- candado: los jugadores son aprobados del torneo, nadie de la llave está en un grupo que no es de ella, y cada grupo
-- pedido corresponde a un match de ronda 1 (y cada match tiene el suyo).
--
-- SECURITY DEFINER (corre como su dueño: los guardas `grupos_fijos_*` no la frenan, por eso valida el predicado
-- adentro, como pide 20261117120000), search_path vacío, EXECUTE solo service_role.
-- Errores: 22023 = entrada inválida, P0002 = el torneo no existe, P0003 = el torneo ya empezó o no es de llave,
-- 23505 = un jugador de la llave ya está en otro grupo del torneo.
-- Devuelve {cruces, grupos}: cuántos insertó.
--
-- Aditiva e idempotente. El código de hoy no la llama (flag apagado hasta el PR 7).
-- Prueba: scripts/ci/pruebas-sql/armar-llave.sql. Rollback: supabase/migrations/rollback/20261220_armar_llave_rollback.sql

CREATE OR REPLACE FUNCTION public.armar_llave(p_torneo uuid, p_filas jsonb, p_grupos jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_modo    text;
  v_viejos  uuid[];
  v_grupo   jsonb;
  v_fila    jsonb;
  v_id      uuid;
  v_mapa    jsonb := '{}'::jsonb;
  v_cruces  integer;
  v_grupos  integer := 0;
  v_ajeno   uuid;
BEGIN
  PERFORM public.bloquear_llave(p_torneo);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('grupos:' || p_torneo::text, 0));

  SELECT t.bracket_mode INTO v_modo FROM public.tournaments t WHERE t.id = p_torneo FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'armar_llave: el torneo no existe' USING ERRCODE = 'P0002';
  END IF;
  -- Las filas de los grupos del torneo, bajo candado ANTES del predicado: el inicio enlaza la tarjeta de cada grupo
  -- (UPDATE de ronda_libre_id) y con eso el torneo pasa a «grupos fijos»; sin este FOR UPDATE, un inicio en curso
  -- podría no verse todavía y la llave se re-armaría sobre grupos que ya tienen tarjeta. ORDER BY id: el mismo orden
  -- de bloqueo en cada llamada (dos armados a la vez no se cruzan en deadlock).
  PERFORM 1 FROM public.tournament_groups g WHERE g.tournament_id = p_torneo ORDER BY g.id FOR UPDATE;
  IF public.torneo_con_grupos_fijos(p_torneo) THEN
    RAISE EXCEPTION 'armar_llave: el torneo ya empezó' USING ERRCODE = 'P0003';
  END IF;
  IF v_modo IS DISTINCT FROM 'single_elimination' THEN
    RAISE EXCEPTION 'armar_llave: el torneo no se juega con llave' USING ERRCODE = 'P0003';
  END IF;

  -- ── Forma de la entrada ───────────────────────────────────────────────────────────────────────────────────
  IF jsonb_typeof(p_filas) IS DISTINCT FROM 'array' OR jsonb_array_length(p_filas) = 0
     OR jsonb_typeof(p_grupos) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'armar_llave: p_filas y p_grupos van como arreglos (p_filas con al menos un cruce)' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_filas) f
              WHERE jsonb_typeof(f) <> 'object'
                 OR jsonb_typeof(f->'ronda') IS DISTINCT FROM 'number'
                 OR jsonb_typeof(f->'posicion') IS DISTINCT FROM 'number'
                 OR jsonb_typeof(f->'player_a_id') NOT IN ('string', 'null')
                 OR jsonb_typeof(f->'player_b_id') NOT IN ('string', 'null')
                 OR jsonb_typeof(f->'siembra_a') NOT IN ('number', 'null')
                 OR jsonb_typeof(f->'siembra_b') NOT IN ('number', 'null')
                 OR jsonb_typeof(f->'ganador_player_id') NOT IN ('string', 'null')
                 OR jsonb_typeof(f->'decision') NOT IN ('string', 'null')
                 -- Antes de iniciar solo hay byes: ningún otro resultado se arma.
                 OR COALESCE(f->>'decision', 'bye') <> 'bye') THEN
    RAISE EXCEPTION 'armar_llave: p_filas mal formado' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_grupos) g
              WHERE jsonb_typeof(g) <> 'object'
                 OR jsonb_typeof(g->'posicion') IS DISTINCT FROM 'number'
                 OR jsonb_typeof(g->'nombre') IS DISTINCT FROM 'string' OR btrim(g->>'nombre') = ''
                 OR jsonb_typeof(g->'sort_order') IS DISTINCT FROM 'number')
     OR (SELECT count(*) FROM jsonb_array_elements(p_grupos))
        <> (SELECT count(DISTINCT g->>'posicion') FROM jsonb_array_elements(p_grupos) g) THEN
    RAISE EXCEPTION 'armar_llave: p_grupos mal formado o con posiciones repetidas' USING ERRCODE = '22023';
  END IF;
  -- Un grupo por cada match de ronda 1 (dos jugadores, sin decisión) y ninguno más.
  IF (SELECT count(*) FROM jsonb_array_elements(p_grupos)) <> (
       SELECT count(*) FROM jsonb_array_elements(p_filas) f
        WHERE (f->>'ronda')::int = 1 AND f->>'player_a_id' IS NOT NULL AND f->>'player_b_id' IS NOT NULL
          AND f->>'decision' IS NULL)
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_grupos) g
                 WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_filas) f
                                    WHERE (f->>'ronda')::int = 1 AND (f->>'posicion')::int = (g->>'posicion')::int
                                      AND f->>'player_a_id' IS NOT NULL AND f->>'player_b_id' IS NOT NULL
                                      AND f->>'decision' IS NULL)) THEN
    RAISE EXCEPTION 'armar_llave: cada match de ronda 1 lleva su grupo, y solo ellos' USING ERRCODE = '22023';
  END IF;
  -- Los jugadores de la llave son aprobados del torneo (el guard ya exige que sean del torneo).
  IF EXISTS (SELECT 1
               FROM jsonb_array_elements(p_filas) f
              CROSS JOIN LATERAL (VALUES (f->>'player_a_id'), (f->>'player_b_id')) AS l(id)
              WHERE l.id IS NOT NULL
                AND NOT EXISTS (SELECT 1 FROM public.players p
                                 WHERE p.id = l.id::uuid AND p.tournament_id = p_torneo AND p.status = 'approved')) THEN  -- = INSCRITO_APROBADO_STATUS (tournament-status.ts)
    RAISE EXCEPTION 'armar_llave: un jugador de la llave no es un aprobado del torneo' USING ERRCODE = '22023';
  END IF;

  -- ── Reemplazo ─────────────────────────────────────────────────────────────────────────────────────────────
  SELECT COALESCE(array_agg(m.group_id), '{}') INTO v_viejos
    FROM public.tournament_bracket_matches m WHERE m.tournament_id = p_torneo AND m.group_id IS NOT NULL;
  DELETE FROM public.tournament_bracket_matches WHERE tournament_id = p_torneo;
  DELETE FROM public.tournament_groups WHERE id = ANY (v_viejos) AND tournament_id = p_torneo;

  -- Un jugador de la llave no puede quedar además en otro grupo del torneo (un jugador = un grupo).
  SELECT gp.player_id INTO v_ajeno
    FROM public.tournament_group_players gp
    JOIN public.tournament_groups g ON g.id = gp.group_id AND g.tournament_id = p_torneo
   WHERE gp.player_id IN (SELECT (f->>'player_a_id')::uuid FROM jsonb_array_elements(p_filas) f
                           UNION SELECT (f->>'player_b_id')::uuid FROM jsonb_array_elements(p_filas) f)
   LIMIT 1;
  IF v_ajeno IS NOT NULL THEN
    RAISE EXCEPTION 'armar_llave: el jugador % ya está en otro grupo del torneo', v_ajeno USING ERRCODE = '23505';
  END IF;

  FOR v_grupo IN SELECT g FROM jsonb_array_elements(p_grupos) g LOOP
    SELECT f INTO v_fila FROM jsonb_array_elements(p_filas) f
     WHERE (f->>'ronda')::int = 1 AND (f->>'posicion')::int = (v_grupo->>'posicion')::int;
    INSERT INTO public.tournament_groups (tournament_id, name, sort_order)
    VALUES (p_torneo, btrim(v_grupo->>'nombre'), (v_grupo->>'sort_order')::int)
    RETURNING id INTO v_id;
    INSERT INTO public.tournament_group_players (group_id, player_id)
    VALUES (v_id, (v_fila->>'player_a_id')::uuid), (v_id, (v_fila->>'player_b_id')::uuid);
    v_mapa := v_mapa || jsonb_build_object(v_grupo->>'posicion', v_id);
    v_grupos := v_grupos + 1;
  END LOOP;

  INSERT INTO public.tournament_bracket_matches
    (tournament_id, ronda, posicion, player_a_id, player_b_id, siembra_a, siembra_b, ganador_player_id, decision,
     decidido_at, group_id)
  SELECT p_torneo, x.ronda, x.posicion, x.player_a_id, x.player_b_id, x.siembra_a, x.siembra_b, x.ganador_player_id,
         x.decision, CASE WHEN x.decision IS NOT NULL THEN now() END,
         CASE WHEN x.ronda = 1 THEN (v_mapa->>(x.posicion::text))::uuid END
    FROM jsonb_to_recordset(p_filas) AS x(ronda smallint, posicion smallint, player_a_id uuid, player_b_id uuid,
                                          siembra_a smallint, siembra_b smallint, ganador_player_id uuid, decision text);
  GET DIAGNOSTICS v_cruces = ROW_COUNT;

  RETURN jsonb_build_object('cruces', v_cruces, 'grupos', v_grupos);
END;
$$;
REVOKE ALL ON FUNCTION public.armar_llave(uuid, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.armar_llave(uuid, jsonb, jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';
