-- Puntos Stableford propios en la tarjeta del grupo (19-dic-2026). Parte B de «Stableford con puntos propios».
-- Al iniciar un torneo con grupos, `startTournament` crea una `rondas_libres` por grupo y desde ahí se anota y se mira
-- con el código de la ronda libre, que no conoce al torneo. Esta columna lleva a la tarjeta la tabla del torneo
-- (`tournaments.stableford_points`, 20261219120000), copiada al iniciar (`rondaDeLaTarjetaDelGrupo`); todas las vistas
-- de ronda libre la leen con `tablaStablefordDeLaRonda` (src/golf/formats/tabla-stableford.ts).
--
-- Null (toda ronda libre suelta, y toda tarjeta de un torneo que juega la oficial) = tabla oficial R&A.
-- Misma forma y mismo CHECK que `tournaments.stableford_points` (`es_tabla_stableford_valida`, creada en 20261219120000:
-- esta migración va DESPUÉS de esa).
--   · anon la lee (vista en vivo pública y tarjeta compartida: puntúan con la misma tabla que el scorer).
--   · Trigger rondas_libres_stableford_solo_servidor: anon/authenticated no pueden escribirla (INSERT con valor o
--     UPDATE). La fija solo el servidor (service_role) al iniciar el torneo. Mismo patrón que rondas_libres_si_solo_servidor.
--
-- Aditiva e idempotente. El código tolera la columna ausente: las lecturas la piden y, si la base no la tiene, releen
-- sin ella (la oficial); el inicio solo la nombra si el torneo juega con tabla propia.
-- Rollback: supabase/migrations/rollback/20261219_rondas_libres_stableford_points_rollback.sql (correrlo ANTES del
-- rollback de 20261219120000: el CHECK de esta columna usa la función que aquel borra).

ALTER TABLE public.rondas_libres ADD COLUMN IF NOT EXISTS stableford_points jsonb;

COMMENT ON COLUMN public.rondas_libres.stableford_points IS
  'Puntos Stableford propios de la tarjeta, copiados del torneo al iniciar. Null = tabla oficial R&A. Ver tablaStablefordDeLaRonda.';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'rondas_libres_stableford_points_check' AND conrelid = 'public.rondas_libres'::regclass) THEN
    ALTER TABLE public.rondas_libres
      ADD CONSTRAINT rondas_libres_stableford_points_check
      CHECK (stableford_points IS NULL OR public.es_tabla_stableford_valida(stableford_points));
  END IF;
END $$;

GRANT SELECT (stableford_points) ON public.rondas_libres TO anon;

-- Corre como el rol de la sesión (no SECURITY DEFINER): service_role y las RPC SECURITY DEFINER pasan.
CREATE OR REPLACE FUNCTION public.rondas_libres_stableford_solo_servidor()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  IF current_user IN ('anon', 'authenticated')
     AND ((TG_OP = 'INSERT' AND NEW.stableford_points IS NOT NULL)
          OR (TG_OP = 'UPDATE' AND NEW.stableford_points IS DISTINCT FROM OLD.stableford_points)) THEN
    RAISE EXCEPTION 'Los puntos Stableford de la tarjeta los fija el servidor'
      USING ERRCODE = '42501', DETAIL = 'stableford_solo_servidor';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.rondas_libres_stableford_solo_servidor() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS rondas_libres_stableford_solo_servidor ON public.rondas_libres;
CREATE TRIGGER rondas_libres_stableford_solo_servidor
  BEFORE INSERT OR UPDATE OF stableford_points ON public.rondas_libres
  FOR EACH ROW EXECUTE FUNCTION public.rondas_libres_stableford_solo_servidor();

NOTIFY pgrst, 'reload schema';
