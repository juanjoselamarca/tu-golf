-- Rollback de 20261130130000_ronda_equipos_handicap_origen_comite. Solo si la migración rompe algo.
-- ANTES: el código que graba handicap_origen = 'comite' (startTournament) tiene que estar fuera de prod.
-- Si ya hay equipos 'comite' el rollback FALLA a propósito (no se reescriben a otro origen a ciegas: 'club' los
-- volvería equipos sin jugadores y 'calculado' dejaría que se recalcule el número del comité). Decidir a mano.
-- Todo o nada.

BEGIN;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.ronda_equipos WHERE handicap_origen = 'comite') THEN
    RAISE EXCEPTION 'hay equipos con handicap_origen = comite: decidir su origen antes del rollback';
  END IF;
END $$;

ALTER TABLE public.ronda_equipos DROP CONSTRAINT IF EXISTS ronda_equipos_handicap_origen_check;
ALTER TABLE public.ronda_equipos
  ADD CONSTRAINT ronda_equipos_handicap_origen_check CHECK (handicap_origen IN ('calculado', 'club'));

-- ── Trigger tal como lo dejó la migración anterior ───────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.ronda_equipos_handicap_de_club_solo_por_rpc()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
$function$;

REVOKE ALL ON FUNCTION public.ronda_equipos_handicap_de_club_solo_por_rpc() FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
