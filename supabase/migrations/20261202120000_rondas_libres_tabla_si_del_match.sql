-- Tabla de stroke index del match (LB-22, LB Open jue 10-dic-2026). Plan: .claude/planes/lb-open-resto.md (A2).
--
-- En match play neto los golpes los recibe el jugador de MAYOR course handicap y caen en los hoyos más difíciles PARA
-- ÉL: los de SU carta. FedeGolf publica Los Leones en dos fichas (VARONES b1b6ba60 / DAMAS 348ce623) con SI distinto
-- (hoyos 1 y 5: 13/11 vs 11/13). La tarjeta del grupo apunta a la ficha del torneo (VARONES): una dama que recibe
-- golpes los recibía en los hoyos de la carta de varones.
--
-- Qué agrega (compatible hacia atrás: el código lee la columna aparte y, si no existe, 42703 → rige course_id):
--   · rondas_libres.si_course_id uuid NULL → courses(id). NULL = la tabla de SI es la de course_id. La escribe solo
--     el servidor (`fijarTablaDeSiDelMatch`, service_role) al iniciar el torneo y al corregir índice/tee/grupo; queda
--     CONGELADA en la fila (los lectores no la recalculan).
--   · anon la lee (vista en vivo pública, que reparte los mismos golpes que el scorer).
--   · Trigger rondas_libres_si_solo_servidor: anon/authenticated no pueden escribirla (INSERT con valor o UPDATE).
--     Mismo patrón que rondas_libres_anotador_solo_por_rpc.
--
-- Idempotente. Rollback: supabase/migrations/rollback/20261202_rondas_libres_tabla_si_del_match_rollback.sql

ALTER TABLE public.rondas_libres
  ADD COLUMN IF NOT EXISTS si_course_id uuid;

ALTER TABLE public.rondas_libres DROP CONSTRAINT IF EXISTS rondas_libres_si_course_id_fkey;
ALTER TABLE public.rondas_libres
  ADD CONSTRAINT rondas_libres_si_course_id_fkey FOREIGN KEY (si_course_id) REFERENCES public.courses(id);

GRANT SELECT (si_course_id) ON public.rondas_libres TO anon;

-- Corre como el rol de la sesión (no SECURITY DEFINER): service_role y las RPC SECURITY DEFINER pasan.
CREATE OR REPLACE FUNCTION public.rondas_libres_si_solo_servidor()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  IF current_user IN ('anon', 'authenticated')
     AND ((TG_OP = 'INSERT' AND NEW.si_course_id IS NOT NULL)
          OR (TG_OP = 'UPDATE' AND NEW.si_course_id IS DISTINCT FROM OLD.si_course_id)) THEN
    RAISE EXCEPTION 'La tabla de SI del match la fija el servidor'
      USING ERRCODE = '42501', DETAIL = 'si_solo_servidor';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.rondas_libres_si_solo_servidor() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS rondas_libres_si_solo_servidor ON public.rondas_libres;
CREATE TRIGGER rondas_libres_si_solo_servidor
  BEFORE INSERT OR UPDATE OF si_course_id ON public.rondas_libres
  FOR EACH ROW EXECUTE FUNCTION public.rondas_libres_si_solo_servidor();
