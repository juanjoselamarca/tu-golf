-- Hándicap de un equipo de club escrito DESPUÉS de crear la ronda. Bug de usuario real (scramble del 28-nov): el socio
-- eligió Neto + «Solo equipos» y no pudo crear la ronda porque el hándicap del club no se sabe al salir (llega en
-- papel). Decisión de Juanjo: se parte sin hándicap y se pone después; finalizar y «Terminar mi equipo» lo exigen.
-- Plan: docs/plans/2026-11-28-hcp-equipo-de-club-despues.md (PR-A; Fable 28-nov).
--
-- Qué agrega:
--   · ronda_libre_equipo_falta_handicap(modo, origen, handicap) y ronda_libre_falta_handicap_de_club(ronda_id): el
--     predicado ÚNICO en SQL («ronda neto ∧ equipo de club ∧ handicap_equipo NULL»). Espejo de `faltaHandicapDeClub`
--     (src/golf/ronda-libre/equipos-de-club.ts, PR-B): si cambia uno, cambia el otro.
--   · escribir_handicap_de_equipo_de_club(p_codigo, p_equipo_id, p_handicap): la única puerta para escribir ese número
--     con la ronda en curso. Escribe el MISMO entero en handicap_equipo y handicap_equipo_juego
--     (`handicapsDeEquipoDeClub`): en 9 hoyos no se parte; rango 0..2*holes (`handicapDeClubMaximo`).
--   · Trigger ronda_equipos_handicap_de_club_solo_por_rpc: la policy manage_ronda_equipos deja al creador escribir la
--     fila entera; desde el cliente (anon/authenticated) el hándicap de un equipo de club no se cambia por la tabla, ni
--     el handicap_origen de ningún equipo (sin esto, pasar el equipo a 'calculado' y después tocar el número
--     saltaba la guarda). El INSERT no se toca: la creación graba el número (o NULL) como siempre.
--
-- Cambia:
--   · terminar_equipo_de_ronda: con la tarjeta completa, en neto y sin hándicap devuelve {estado:'falta_handicap'} y no
--     marca el equipo. Lo demás, igual que 20261127150000.
--   · finalizar_ronda_libre: antes de cerrar, si a algún equipo de club de una ronda neto le falta el hándicap →
--     P0003 / DETAIL 'falta_handicap_equipo'. De paso la completitud usa ronda_libre_tarjeta_completa (P2 de la
--     revisión del 27-nov; misma regla, ahora en un solo lugar).
--
-- Inocua sola: hoy ningún camino crea un equipo de club neto sin hándicap (el validador lo exige) y en prod no hay
-- ninguno (SELECT de lectura del 28-nov: 0 filas). Un equipo de club gross (hándicap NULL) no se ve afectado.
-- Un equipo terminado no cambia su hándicap: se reabre (reabrir_equipo_de_ronda) y se escribe. terminado_guard no cambia.
--
-- Prueba con roles reales: scripts/ci/pruebas-sql/handicap-equipo-club.sql.
-- Idempotente. Rollback: supabase/migrations/rollback/20261129_handicap_de_equipo_de_club_rollback.sql

-- ── Predicado único ──────────────────────────────────────────────────────────────────────────────────────────────
-- Un equipo: le falta el hándicap del club si la ronda es neto, el equipo es de club y no tiene número.
CREATE OR REPLACE FUNCTION public.ronda_libre_equipo_falta_handicap(p_modo text, p_origen text, p_handicap numeric)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT p_modo IS NOT DISTINCT FROM 'neto' AND p_origen IS NOT DISTINCT FROM 'club' AND p_handicap IS NULL;
$$;

REVOKE ALL ON FUNCTION public.ronda_libre_equipo_falta_handicap(text, text, numeric) FROM PUBLIC, anon, authenticated;

-- La ronda: a alguno de sus equipos le falta.
CREATE OR REPLACE FUNCTION public.ronda_libre_falta_handicap_de_club(p_ronda_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.rondas_libres rl
    JOIN public.ronda_equipos re ON re.ronda_id = rl.id
    WHERE rl.id = p_ronda_id
      AND public.ronda_libre_equipo_falta_handicap(rl.modo_juego, re.handicap_origen, re.handicap_equipo)
  );
$$;

REVOKE ALL ON FUNCTION public.ronda_libre_falta_handicap_de_club(uuid) FROM PUBLIC, anon, authenticated;

-- ── escribir_handicap_de_equipo_de_club ──────────────────────────────────────────────────────────────────────────
-- Devuelve {estado:'ok', handicap}. Repetir el mismo número (reintento) es ok y no reescribe la fila.
-- Permiso (el de terminar_equipo_de_ronda): con un celular por equipo, el anotador del equipo, o el creador si el
-- equipo no tiene anotador; con un celular para todos (admin_mode TRUE), el creador o el marcador de la ronda
-- (admin_user_id), espejo de anotaSinSerJugador (src/golf/ronda-libre/anotador-de-equipo.ts).
CREATE OR REPLACE FUNCTION public.escribir_handicap_de_equipo_de_club(p_codigo text, p_equipo_id uuid, p_handicap integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_ronda_id uuid;
  v_estado text;
  v_es_demo boolean;
  v_admin_mode boolean;
  v_creador uuid;
  v_admin_user uuid;
  v_holes integer;
  v_modo text;
  v_equipo_id uuid;
  v_origen text;
  v_anotador uuid;
  v_terminado_at timestamptz;
  v_hcp numeric;
  v_hcp_juego smallint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'sin sesión';
  END IF;

  -- Mismo orden de locks que terminar/reabrir (ronda y después equipo): un «terminar» y esta escritura se ordenan.
  SELECT rl.id, rl.estado, rl.es_demo, rl.admin_mode, rl.creador_id, rl.admin_user_id, COALESCE(rl.holes, 18), rl.modo_juego
    INTO v_ronda_id, v_estado, v_es_demo, v_admin_mode, v_creador, v_admin_user, v_holes, v_modo
  FROM public.rondas_libres rl
  WHERE rl.codigo = p_codigo
  FOR UPDATE;

  IF v_ronda_id IS NOT NULL THEN
    SELECT re.id, re.handicap_origen, re.anotador_user_id, re.terminado_at, re.handicap_equipo, re.handicap_equipo_juego
      INTO v_equipo_id, v_origen, v_anotador, v_terminado_at, v_hcp, v_hcp_juego
    FROM public.ronda_equipos re
    WHERE re.id = p_equipo_id AND re.ronda_id = v_ronda_id
    FOR UPDATE;
  END IF;

  IF v_ronda_id IS NULL OR v_equipo_id IS NULL THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_es_demo THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
  END IF;
  IF EXISTS (SELECT 1 FROM public.tournament_groups tg WHERE tg.ronda_libre_id = v_ronda_id) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda de torneo';
  END IF;
  IF v_origen IS DISTINCT FROM 'club' THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'equipo no es de club';
  END IF;
  -- IS NOT DISTINCT FROM: con anotador o creador NULL, `=` daría NULL y el IF no cortaría.
  IF v_admin_mode IS TRUE THEN
    IF v_creador IS DISTINCT FROM v_uid AND v_admin_user IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda de un celular';
    END IF;
  ELSIF NOT (
    v_anotador IS NOT DISTINCT FROM v_uid
    OR (v_anotador IS NULL AND v_creador IS NOT DISTINCT FROM v_uid)
  ) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'equipo_de_otro_anotador';
  END IF;

  IF v_estado IS DISTINCT FROM 'en_curso' THEN
    RAISE EXCEPTION 'RONDA_FINALIZED' USING ERRCODE = 'P0002';
  END IF;
  -- En gross el equipo de club no lleva número (handicapsDeEquipoDeClub(null)).
  IF v_modo IS DISTINCT FROM 'neto' THEN
    RAISE EXCEPTION 'HANDICAP_INVALIDO' USING ERRCODE = '22023', DETAIL = 'ronda_gross';
  END IF;
  -- esHandicapDeClubValido: entero de 0 a 2 por hoyo (36 en 18, 18 en 9). El entero lo garantiza el tipo.
  IF p_handicap IS NULL OR p_handicap < 0 OR p_handicap > 2 * v_holes THEN
    RAISE EXCEPTION 'HANDICAP_INVALIDO' USING ERRCODE = '22023', DETAIL = 'handicap_fuera_de_rango';
  END IF;

  -- Ya tiene ese número: reintento de una escritura cuya respuesta se perdió. ok sin tocar la fila (aunque esté
  -- terminado: no cambia nada).
  IF v_hcp IS NOT DISTINCT FROM p_handicap::numeric AND v_hcp_juego IS NOT DISTINCT FROM p_handicap::smallint THEN
    RETURN jsonb_build_object('estado', 'ok', 'handicap', p_handicap);
  END IF;

  -- Terminado: su resultado ya se cerró. Se corrige reabriendo primero.
  IF v_terminado_at IS NOT NULL THEN
    RAISE EXCEPTION 'EQUIPO_TERMINADO' USING ERRCODE = 'P0003', DETAIL = 'equipo_terminado';
  END IF;

  UPDATE public.ronda_equipos
  SET handicap_equipo = p_handicap, handicap_equipo_juego = p_handicap::smallint
  WHERE id = v_equipo_id;

  RETURN jsonb_build_object('estado', 'ok', 'handicap', p_handicap);
END;
$function$;

REVOKE ALL ON FUNCTION public.escribir_handicap_de_equipo_de_club(text, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.escribir_handicap_de_equipo_de_club(text, uuid, integer) TO authenticated;

-- ── Trigger: el hándicap de un equipo de club solo por la RPC ────────────────────────────────────────────────────
-- SIN SECURITY DEFINER: current_user tiene que ser el de quien escribe (como ronda_equipos_drives_solo_por_rpc). Las
-- RPC corren como su dueño y pasan; service_role (el servidor, los torneos) también. Una asignación al mismo valor
-- (un UPDATE que nombra la columna sin cambiarla) pasa.
CREATE OR REPLACE FUNCTION public.ronda_equipos_handicap_de_club_solo_por_rpc()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') AND (
    NEW.handicap_origen IS DISTINCT FROM OLD.handicap_origen
    OR (OLD.handicap_origen = 'club' AND (
      NEW.handicap_equipo IS DISTINCT FROM OLD.handicap_equipo
      OR NEW.handicap_equipo_juego IS DISTINCT FROM OLD.handicap_equipo_juego
    ))
  ) THEN
    RAISE EXCEPTION 'HANDICAP_DE_CLUB_SOLO_POR_RPC' USING ERRCODE = '42501',
      DETAIL = 'el hándicap de un equipo de club se escribe con escribir_handicap_de_equipo_de_club';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.ronda_equipos_handicap_de_club_solo_por_rpc() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS ronda_equipos_handicap_de_club_solo_por_rpc ON public.ronda_equipos;
CREATE TRIGGER ronda_equipos_handicap_de_club_solo_por_rpc
  BEFORE UPDATE OF handicap_equipo, handicap_equipo_juego, handicap_origen ON public.ronda_equipos
  FOR EACH ROW EXECUTE FUNCTION public.ronda_equipos_handicap_de_club_solo_por_rpc();

-- ── terminar_equipo_de_ronda: no termina un equipo neto sin hándicap ─────────────────────────────────────────────
-- Igual que 20261127150000 salvo la lectura de modo_juego/handicap_equipo y el {estado:'falta_handicap'}.
CREATE OR REPLACE FUNCTION public.terminar_equipo_de_ronda(p_codigo text, p_equipo_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_ronda_id uuid;
  v_estado text;
  v_es_demo boolean;
  v_admin_mode boolean;
  v_creador uuid;
  v_holes integer;
  v_modo text;
  v_equipo_id uuid;
  v_origen text;
  v_anotador uuid;
  v_scores jsonb;
  v_hcp numeric;
  v_pendientes integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'sin sesión';
  END IF;

  -- La ronda FOR UPDATE (no FOR SHARE): dos «terminar» a la vez se ordenan aquí y el segundo ve la marca del primero.
  SELECT rl.id, rl.estado, rl.es_demo, rl.admin_mode, rl.creador_id, COALESCE(rl.holes, 18), rl.modo_juego
    INTO v_ronda_id, v_estado, v_es_demo, v_admin_mode, v_creador, v_holes, v_modo
  FROM public.rondas_libres rl
  WHERE rl.codigo = p_codigo
  FOR UPDATE;

  IF v_ronda_id IS NOT NULL THEN
    SELECT re.id, re.handicap_origen, re.anotador_user_id, re.scores, re.handicap_equipo
      INTO v_equipo_id, v_origen, v_anotador, v_scores, v_hcp
    FROM public.ronda_equipos re
    WHERE re.id = p_equipo_id AND re.ronda_id = v_ronda_id
    FOR UPDATE;
  END IF;

  IF v_ronda_id IS NULL OR v_equipo_id IS NULL THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_es_demo THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
  END IF;
  -- Mismos predicados de modo que reclamar_equipo_de_ronda: solo equipos de club de una ronda de un celular por equipo.
  IF v_admin_mode IS TRUE THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda de un celular';
  END IF;
  IF EXISTS (SELECT 1 FROM public.tournament_groups tg WHERE tg.ronda_libre_id = v_ronda_id) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda de torneo';
  END IF;
  IF v_origen IS DISTINCT FROM 'club' THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'equipo no es de club';
  END IF;
  -- IS NOT DISTINCT FROM: con anotador NULL, `=` daría NULL y el IF no cortaría.
  IF NOT (
    v_anotador IS NOT DISTINCT FROM v_uid
    OR (v_anotador IS NULL AND v_creador IS NOT DISTINCT FROM v_uid)
  ) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'equipo_de_otro_anotador';
  END IF;

  IF v_estado IS DISTINCT FROM 'en_curso' THEN
    RETURN jsonb_build_object('estado', 'ok', 'ronda_cerrada', true);
  END IF;

  IF NOT public.ronda_libre_tarjeta_completa(v_scores, v_holes) THEN
    RETURN jsonb_build_object('estado', 'incompleto');
  END IF;

  -- Neto sin el hándicap del club: el resultado no se puede cerrar todavía (se escribe y se vuelve a terminar).
  IF public.ronda_libre_equipo_falta_handicap(v_modo, v_origen, v_hcp) THEN
    RETURN jsonb_build_object('estado', 'falta_handicap');
  END IF;

  UPDATE public.ronda_equipos
  SET terminado_at = COALESCE(terminado_at, now())
  WHERE id = v_equipo_id;

  SELECT count(*) INTO v_pendientes
  FROM public.ronda_equipos re
  WHERE re.ronda_id = v_ronda_id AND re.terminado_at IS NULL;

  IF v_pendientes = 0 THEN
    UPDATE public.rondas_libres SET estado = 'finalizada' WHERE id = v_ronda_id AND estado = 'en_curso';
    RETURN jsonb_build_object('estado', 'ok', 'ronda_cerrada', true);
  END IF;

  RETURN jsonb_build_object('estado', 'ok', 'ronda_cerrada', false);
END;
$function$;

-- CREATE OR REPLACE conserva los grants; se repiten para dejar explícito quién la ejecuta.
REVOKE ALL ON FUNCTION public.terminar_equipo_de_ronda(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.terminar_equipo_de_ronda(text, uuid) TO authenticated;

-- ── finalizar_ronda_libre: no cierra una ronda neto con un equipo de club sin hándicap ───────────────────────────
-- Igual que el baseline salvo: completitud por ronda_libre_tarjeta_completa y el chequeo del hándicap antes de cerrar.
CREATE OR REPLACE FUNCTION public.finalizar_ronda_libre(p_codigo text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_id uuid;
  v_estado text;
  v_es_demo boolean;
  v_holes int;
  v_completa boolean;
BEGIN
  SELECT id, estado, es_demo, COALESCE(holes, 18)
    INTO v_id, v_estado, v_es_demo, v_holes
  FROM public.rondas_libres
  WHERE codigo = p_codigo
  FOR UPDATE;

  IF v_id IS NULL THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_es_demo THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
  END IF;
  IF v_estado <> 'en_curso' THEN
    RETURN false;
  END IF;

  IF NOT public.puede_anotar_ronda(v_id) THEN
    -- Sin autoría sobre la ronda: solo se acepta cerrar una ronda completa (regla de ronda_libre_tarjeta_completa,
    -- espejo de `tarjetaCompleta` en src/lib/ronda/helpers.ts).
    SELECT bool_and(public.ronda_libre_tarjeta_completa(j.scores, v_holes)) INTO v_completa
    FROM public.ronda_libre_jugadores j
    WHERE j.ronda_id = v_id;

    IF NOT COALESCE(v_completa, false) THEN
      RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003';
    END IF;
  END IF;

  -- Un equipo de club de una ronda neto sin su hándicap: el resultado neto no existe todavía.
  IF public.ronda_libre_falta_handicap_de_club(v_id) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'falta_handicap_equipo';
  END IF;

  UPDATE public.rondas_libres
  SET estado = 'finalizada'
  WHERE id = v_id AND estado = 'en_curso';

  RETURN FOUND;
END;
$function$;

-- Los mismos grants del baseline (CREATE OR REPLACE los conserva; se repiten para dejarlo explícito). anon la ejecuta
-- desde siempre: sin autoría solo cierra una ronda completa.
GRANT EXECUTE ON FUNCTION public.finalizar_ronda_libre(text) TO anon, authenticated;
