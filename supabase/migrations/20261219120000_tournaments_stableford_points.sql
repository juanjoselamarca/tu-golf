-- Puntos Stableford propios del torneo (19-dic-2026). El editor ya dejaba armar una tabla propia
-- (`stableford_config.points_table` del borrador), pero publicar no la guardaba y el motor puntuaba siempre con la
-- oficial R&A. Esta columna la guarda; todo el puntaje del torneo sale de `tablaStablefordDelTorneo`
-- (src/golf/formats/tabla-stableford.ts).
--
-- Null (todos los torneos de antes, y los que juegan la oficial) = tabla oficial R&A 5/4/3/2/1/0.
-- Forma: {"albatross_or_better", "eagle", "birdie", "par", "bogey", "double_or_worse"}, enteros de −99 a 99 y
-- estrictamente crecientes de «doble o peor» a «albatros o mejor». La misma regla que `esTablaStablefordValida`
-- (src/golf/core/stableford-score.ts) y el validador del borrador. Admite negativos: Stableford modificado.
-- anon ya lee `tournaments` completo (grant de tabla): la tabla de puntos es pública como el formato.
--
-- Aditiva e idempotente. El código tolera la columna ausente: con la oficial publicar y editar no la nombran y las
-- lecturas que puntúan usan `*`; con una tabla propia, publicar y editar fallan a la vista (nunca se publica en
-- silencio con la oficial).
-- Rollback: supabase/migrations/rollback/20261219_tournaments_stableford_points_rollback.sql

CREATE OR REPLACE FUNCTION public.es_tabla_stableford_valida(t jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  claves text[] := ARRAY['double_or_worse', 'bogey', 'par', 'birdie', 'eagle', 'albatross_or_better'];
  k text;
  v numeric;
  anterior numeric := NULL;
BEGIN
  IF t IS NULL OR jsonb_typeof(t) <> 'object' THEN
    RETURN false;
  END IF;
  FOREACH k IN ARRAY claves LOOP
    IF jsonb_typeof(t -> k) IS DISTINCT FROM 'number' THEN
      RETURN false;
    END IF;
    v := (t ->> k)::numeric;
    IF v <> trunc(v) OR v < -99 OR v > 99 THEN
      RETURN false;
    END IF;
    IF anterior IS NOT NULL AND v <= anterior THEN
      RETURN false;
    END IF;
    anterior := v;
  END LOOP;
  RETURN true;
END;
$$;

-- La evalúan los CHECK de tournaments y rondas_libres en inserts de cualquier rol (una ronda libre la crea el
-- jugador con su sesión): es pura e inmutable, así que la ejecutan todos los roles de forma explícita.
REVOKE ALL ON FUNCTION public.es_tabla_stableford_valida(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.es_tabla_stableford_valida(jsonb) TO anon, authenticated, service_role;

COMMENT ON FUNCTION public.es_tabla_stableford_valida(jsonb) IS
  'CHECK de tournaments.stableford_points: 6 enteros −99..99, estrictamente crecientes. Espejo de esTablaStablefordValida.';

ALTER TABLE public.tournaments ADD COLUMN IF NOT EXISTS stableford_points jsonb;

COMMENT ON COLUMN public.tournaments.stableford_points IS
  'Puntos Stableford propios del torneo. Null = tabla oficial R&A. Ver tablaStablefordDelTorneo.';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tournaments_stableford_points_check' AND conrelid = 'public.tournaments'::regclass) THEN
    ALTER TABLE public.tournaments
      ADD CONSTRAINT tournaments_stableford_points_check
      CHECK (stableford_points IS NULL OR public.es_tabla_stableford_valida(stableford_points));
  END IF;
END $$;

-- Candado: la tabla es parte del formato y se fija con él (`ESTADOS_QUE_EDITAN_LA_ESTRUCTURA` = solo borrador, sin
-- golpes y sin tarjetas armadas: `estructuraDelTorneoBloqueada` en src/lib/data/tournaments/editar-torneo.ts). La
-- pantalla y /api/torneos/[slug]/edicion ya la respetan, pero la policy «Organizador edita torneos» deja al organizador
-- hacer UPDATE por PostgREST: sin esto podía cambiar los puntos de un torneo en juego (las tarjetas de grupo ya copiaron
-- la tabla vieja y el board puntuaría con dos tablas). Corre como el rol de la sesión (no SECURITY DEFINER), como
-- tournaments_organizer_id_solo_privilegiado: service_role y postgres pasan; hole_scores, rounds y tournament_groups
-- son de lectura pública, así que los EXISTS ven todo con la sesión del organizador.
CREATE OR REPLACE FUNCTION public.tournaments_stableford_fijo_en_juego()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  IF current_user IN ('anon', 'authenticated')
     AND NEW.stableford_points IS DISTINCT FROM OLD.stableford_points
     AND (OLD.status IS DISTINCT FROM 'draft'
          OR EXISTS (SELECT 1 FROM public.tournament_groups g WHERE g.tournament_id = OLD.id AND g.ronda_libre_id IS NOT NULL)
          OR EXISTS (SELECT 1 FROM public.hole_scores h JOIN public.rounds r ON r.id = h.round_id WHERE r.tournament_id = OLD.id)) THEN
    RAISE EXCEPTION 'Los puntos Stableford quedan fijos cuando el torneo deja de ser borrador'
      USING ERRCODE = '42501', DETAIL = 'stableford_fijo_en_juego';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.tournaments_stableford_fijo_en_juego() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS tournaments_stableford_fijo_en_juego ON public.tournaments;
CREATE TRIGGER tournaments_stableford_fijo_en_juego
  BEFORE UPDATE OF stableford_points ON public.tournaments
  FOR EACH ROW EXECUTE FUNCTION public.tournaments_stableford_fijo_en_juego();

NOTIFY pgrst, 'reload schema';
