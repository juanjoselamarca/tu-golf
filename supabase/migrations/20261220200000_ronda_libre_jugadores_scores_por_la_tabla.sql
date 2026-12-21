-- Golpes de una tarjeta de ronda libre escritos POR LA TABLA (14-dic-2026, auditoría nocturna de validación de input;
-- 2ª vuelta 21-dic tras la revisión de Fable).
--
-- El camino canónico es la RPC `upsert_ronda_libre_scores` (SECURITY DEFINER): valida cada golpe con
-- `validate_score_delta` (clave de hoyo canónica 1..27, entero 1..20 o -1 = CONCEDE) y rechaza escribir una ronda
-- que ya no está `en_curso` (RONDA_FINALIZED). Pero authenticated conserva `UPDATE (scores, ronda_id)` e
-- `INSERT (scores)` en ronda_libre_jugadores, y la policy «gestionar_jugadores» (is_ronda_manager) deja pasar al
-- creador de la ronda y, en un torneo, a quien tiene `play.run`. Ese usuario, con su JWT y un PATCH a mano a
-- PostgREST, podía:
--   · escribir golpes que la RPC rechaza ({"1": 99}, {"01": 4}, {"hoyo": 4}, {"1": 4.5}, {"1": "x"}), que después
--     leen el leaderboard del torneo y el de la ronda libre;
--   · escribir golpes en la tarjeta de una ronda que la RPC ya da por cerrada (estado distinto de `en_curso`);
--   · mover una tarjeta con golpes a otra ronda que gestiona (UPDATE de ronda_id), también a una cerrada.
-- ronda_equipos ya tiene sus guardias del camino por la tabla (ronda_equipos_scores_de_su_anotador,
-- ronda_equipos_terminado_guard); ronda_libre_jugadores no tenía ninguna sobre `scores`.
--
-- LO QUE ESTA GUARDIA NO CIERRA (preexistente, seguimiento aparte): `rondas_libres.estado` también se escribe por la
-- tabla (authenticated tiene UPDATE y la policy «actualizar_ronda» usa is_ronda_manager). Quien gestiona la ronda
-- puede volver una ronda finalizada a `en_curso` con un PATCH, escribir golpes y volver a cerrarla. La guardia exige
-- `en_curso` al momento de escribir, no impide reabrir por la tabla. Falta una guardia de transición de estado en
-- rondas_libres (quién la cierra hoy por UPDATE directo: endpoints admin con service_role —force-close,
-- health-check/fix, admin/rondas-libres— y finalizar_ronda_libre; ver el comentario del FOR SHARE en
-- upsert_ronda_libre_scores).
--
-- Esta guardia no le quita al creador el camino por la tabla (no hay REVOKE): solo le exige lo mismo que la RPC.
--   · Solo mira anon/authenticated: las RPC SECURITY DEFINER corren como su dueño y service_role (endpoints del
--     servidor, E2E, scripts) no se toca.
--   · ronda_id no cambia por la tabla: el único escritor legítimo es colocar_inscrito_en_grupo (SECURITY DEFINER).
--   · UPDATE: valida con validate_score_delta solo las claves que cambian (por igualdad del valor, como la rama de
--     golpes tardíos de la RPC; las que se borran no se validan: quitar un golpe sigue permitido), y exige la ronda
--     `en_curso`.
--   · INSERT: valida el objeto entero; con golpes (no NULL ni `{}`) exige además la ronda `en_curso`. Crear un
--     jugador nace con `{}` y no mira el estado.
--   · La ronda se lee FOR SHARE, como la RPC: un cierre concurrente (finalizar_ronda_libre, FOR UPDATE) espera a que
--     esta escritura confirme, y una escritura que llega después ve el estado ya cerrado. Para quien pasa
--     «gestionar_jugadores» la fila es bloqueable: «actualizar_ronda» usa el mismo is_ronda_manager. Una ronda demo
--     no es bloqueable (policy restrictiva) y queda como no `en_curso`: igual que la RPC, que rechaza demo.
--     Orden de bloqueo: por la tabla se toma primero la fila del jugador (el UPDATE) y después la ronda, al revés que
--     las RPC que bloquean ronda → jugador: colocar_inscrito_en_grupo, deshacer_tarjeta_del_cruce,
--     resolver_golpes_tardios, editar_jugadores_skins, eliminar_cuenta y el borrado de la ronda con CASCADE. Un PATCH
--     directo concurrente con una de ellas puede cerrar un ciclo y Postgres aborta uno (deadlock 40P01; un reintento lo
--     resuelve). finalizar_ronda_libre no forma ciclo: bloquea solo la ronda. Solo lo dispara un PATCH manual de quien
--     gestiona la ronda; los caminos de la app (todos por RPC o service_role) no se cruzan así entre sí.
--
-- Datos en prod al 20-dic: 386 filas con scores, 0 no-objeto, 0 claves no canónicas, 0 valores fuera de 1..20/-1.
-- El código de la app no escribe `scores` ni `ronda_id` por la tabla con la sesión del usuario (solo service_role y
-- las RPC); crear ronda inserta con `{}`.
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

  -- Mover una tarjeta de ronda solo lo hace colocar_inscrito_en_grupo (SECURITY DEFINER), nunca la tabla.
  IF TG_OP = 'UPDATE' AND NEW.ronda_id IS DISTINCT FROM OLD.ronda_id THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda_id no cambia por la tabla';
  END IF;

  IF NEW.scores IS NOT NULL AND jsonb_typeof(NEW.scores) <> 'object' THEN
    RAISE EXCEPTION 'INVALID_DELTA' USING ERRCODE = 'P0004';
  END IF;

  IF TG_OP = 'INSERT' THEN
    PERFORM public.validate_score_delta(NEW.scores);
    IF COALESCE(NEW.scores, '{}'::jsonb) = '{}'::jsonb THEN
      RETURN NEW;
    END IF;
  ELSIF NEW.scores IS NOT DISTINCT FROM OLD.scores THEN
    RETURN NEW;
  END IF;

  -- Mismo predicado y mismo bloqueo que upsert_ronda_libre_scores: con estado NULL tampoco se escribe.
  SELECT rl.estado INTO v_estado FROM public.rondas_libres rl WHERE rl.id = NEW.ronda_id FOR SHARE;
  IF v_estado IS DISTINCT FROM 'en_curso' THEN
    RAISE EXCEPTION 'RONDA_FINALIZED' USING ERRCODE = 'P0002';
  END IF;

  IF TG_OP = 'INSERT' THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(jsonb_object_agg(n.key, n.value), '{}'::jsonb)
    INTO v_cambios
    FROM jsonb_each(COALESCE(NEW.scores, '{}'::jsonb)) n
   WHERE (COALESCE(OLD.scores, '{}'::jsonb) -> n.key) IS DISTINCT FROM n.value;
  PERFORM public.validate_score_delta(v_cambios);

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.ronda_libre_jugadores_scores_por_la_tabla() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS ronda_libre_jugadores_scores_por_la_tabla ON public.ronda_libre_jugadores;
CREATE TRIGGER ronda_libre_jugadores_scores_por_la_tabla
  BEFORE INSERT OR UPDATE OF scores, ronda_id ON public.ronda_libre_jugadores
  FOR EACH ROW EXECUTE FUNCTION public.ronda_libre_jugadores_scores_por_la_tabla();
