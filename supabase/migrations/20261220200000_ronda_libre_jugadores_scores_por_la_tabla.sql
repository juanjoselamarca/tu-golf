-- Golpes de una tarjeta de ronda libre escritos POR LA TABLA (14-dic-2026, auditoría nocturna de validación de input).
--
-- El camino canónico es la RPC `upsert_ronda_libre_scores` (SECURITY DEFINER): valida cada golpe con
-- `validate_score_delta` (clave de hoyo canónica 1..27, entero 1..20 o -1 = CONCEDE) y rechaza escribir una ronda
-- que ya no está `en_curso` (RONDA_FINALIZED). Pero authenticated conserva `UPDATE (scores)` e `INSERT (scores)` en
-- ronda_libre_jugadores, y la policy «gestionar_jugadores» (is_ronda_manager) deja pasar al creador de la ronda y,
-- en un torneo, a quien tiene `play.run`. Ese usuario, con su JWT y un PATCH a mano a PostgREST, podía:
--   · escribir golpes que la RPC rechaza ({"1": 99}, {"01": 4}, {"hoyo": 4}, {"1": 4.5}, {"1": "x"}), que después
--     leen el leaderboard del torneo y el de la ronda libre;
--   · cambiar los golpes de una tarjeta de una ronda ya finalizada, es decir de un torneo cerrado («los scores son
--     definitivos», /api/game), sin pasar por reabrir la tarjeta.
-- ronda_equipos ya tiene sus guardias del camino por la tabla (ronda_equipos_scores_de_su_anotador,
-- ronda_equipos_terminado_guard); ronda_libre_jugadores no tenía ninguna sobre `scores`.
--
-- Esta guardia no le quita al creador el camino por la tabla (no hay REVOKE): solo le exige lo mismo que la RPC.
--   · Solo mira anon/authenticated: las RPC SECURITY DEFINER corren como su dueño y service_role (endpoints del
--     servidor, E2E, scripts) no se toca.
--   · UPDATE: valida con validate_score_delta solo las claves que cambian (las que se borran no se validan: quitar
--     un golpe sigue permitido), y exige la ronda `en_curso`.
--   · INSERT: valida el objeto entero (crear un jugador nace con `{}`; nada legítimo inserta golpes inválidos).
--
-- Datos en prod al 14-dic: 0 claves no canónicas y 0 golpes fuera de 1..20 salvo 3 CONCEDE (-1) válidos, en TODAS
-- las filas de ronda_libre_jugadores: no hay filas que la guardia dejaría inválidas.
-- El código de la app no escribe `scores` por la tabla con la sesión del usuario (solo service_role y las RPC).
--
-- Aditiva e idempotente. Rollback: supabase/migrations/rollback/20261220_ronda_libre_jugadores_scores_por_la_tabla_rollback.sql
-- Pruebas con roles reales: scripts/ci/pruebas-sql/scores-por-la-tabla.sql

CREATE OR REPLACE FUNCTION public.ronda_libre_jugadores_scores_por_la_tabla()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_cambios jsonb;
  v_estado text;
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  IF NEW.scores IS NOT NULL AND jsonb_typeof(NEW.scores) <> 'object' THEN
    RAISE EXCEPTION 'INVALID_DELTA' USING ERRCODE = 'P0004';
  END IF;

  IF TG_OP = 'INSERT' THEN
    PERFORM public.validate_score_delta(NEW.scores);
    RETURN NEW;
  END IF;

  IF NEW.scores IS NOT DISTINCT FROM OLD.scores THEN
    RETURN NEW;
  END IF;

  -- Mismo predicado que upsert_ronda_libre_scores: con estado NULL tampoco se escribe.
  SELECT rl.estado INTO v_estado FROM public.rondas_libres rl WHERE rl.id = NEW.ronda_id;
  IF v_estado IS DISTINCT FROM 'en_curso' THEN
    RAISE EXCEPTION 'RONDA_FINALIZED' USING ERRCODE = 'P0002';
  END IF;

  SELECT COALESCE(jsonb_object_agg(n.key, n.value), '{}'::jsonb)
    INTO v_cambios
    FROM jsonb_each(COALESCE(NEW.scores, '{}'::jsonb)) n
   WHERE NOT (COALESCE(OLD.scores, '{}'::jsonb) @> jsonb_build_object(n.key, n.value));
  PERFORM public.validate_score_delta(v_cambios);

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.ronda_libre_jugadores_scores_por_la_tabla() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS ronda_libre_jugadores_scores_por_la_tabla ON public.ronda_libre_jugadores;
CREATE TRIGGER ronda_libre_jugadores_scores_por_la_tabla
  BEFORE INSERT OR UPDATE OF scores ON public.ronda_libre_jugadores
  FOR EACH ROW EXECUTE FUNCTION public.ronda_libre_jugadores_scores_por_la_tabla();
