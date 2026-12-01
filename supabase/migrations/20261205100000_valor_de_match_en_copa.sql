-- Valor por match en la copa match play (decisión de producto 01-dic-2026, LB Open jue 10-dic: el match de
-- capitanes del Ryder vale 2). Cada grupo de un torneo que se juega como copa es UN match.
--
--   · tournament_groups.valor_en_copa: 1, 2 o 3 puntos (por defecto 1). El mismo rango que VALORES_DE_MATCH en
--     src/golf/formats/copa-match-play.ts (motor puro: puntos del match = valor × 1 / ½).
--   · tournament_groups.es_capitanes: marca «Capitanes» del match (solo una etiqueta; no cambia el puntaje).
--
-- Bloqueo: cuando algún match de la copa tiene un hoyo anotado (`ronda_libre_tiene_golpes` de su tarjeta), los valores
-- ya no cambian. Lo exige el trigger `copa_valores_guard` (la API lo revisa antes y responde con un mensaje claro; el
-- trigger cierra la carrera y el UPDATE/INSERT directo por PostgREST que la RLS del organizador permite).
-- `copa_valores_bloqueados(torneo)` es la fuente única del predicado: la usan el trigger y la API.
--
-- A quién bloquea el trigger: solo a los roles del cliente (`anon`, `authenticated`), igual que
-- `grupos_fijos_guard_grupo`. La exención de service_role y postgres es DELIBERADA: deja abierta la corrección del
-- valor de un match por migración o por /api/admin si el comité lo decide con la copa ya empezada. Por eso la guarda es
-- SECURITY INVOKER (mira current_user, el rol de quien escribe; una SECURITY DEFINER correría como postgres y quedaría
-- exenta siempre). ⚠️ Falla abierta igual que grupos_fijos: una RPC SECURITY DEFINER futura que escriba estas columnas
-- debe validar `copa_valores_bloqueados()` adentro.
--
-- Permisos: el organizador ya escribe tournament_groups (policy «Organizer manage tournament_groups» + GRANT UPDATE a
-- authenticated). El visor sin sesión lee la copa con el cliente anónimo, que tiene SELECT por columna: se le agregan
-- las dos columnas nuevas (y a ANON_COLUMN_SELECT del canario). La guarda corre como authenticated, así que el
-- predicado necesita EXECUTE para authenticated (solo responde sí/no; mismo criterio que torneo_con_grupos_fijos).
--
-- Aditiva. El código tolera las columnas ausentes (todo vale 1; escribir responde 503) mientras la migración espera
-- aprobación. Idempotente. Rollback: supabase/migrations/rollback/20261205_valor_de_match_en_copa_rollback.sql

ALTER TABLE public.tournament_groups ADD COLUMN IF NOT EXISTS valor_en_copa smallint DEFAULT 1 NOT NULL;
ALTER TABLE public.tournament_groups ADD COLUMN IF NOT EXISTS es_capitanes boolean DEFAULT false NOT NULL;

ALTER TABLE public.tournament_groups DROP CONSTRAINT IF EXISTS tournament_groups_valor_en_copa_check;
ALTER TABLE public.tournament_groups ADD CONSTRAINT tournament_groups_valor_en_copa_check
  CHECK (valor_en_copa >= 1 AND valor_en_copa <= 3);

-- ¿Algún match del torneo ya tiene un hoyo anotado? Entonces los valores de la copa quedan fijos.
CREATE OR REPLACE FUNCTION public.copa_valores_bloqueados(p_tournament_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
      FROM public.tournament_groups g
     WHERE g.tournament_id = p_tournament_id
       AND g.ronda_libre_id IS NOT NULL
       AND public.ronda_libre_tiene_golpes(g.ronda_libre_id)
  );
$function$;

REVOKE ALL ON FUNCTION public.copa_valores_bloqueados(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.copa_valores_bloqueados(uuid) TO authenticated, service_role;

-- Guarda (SECURITY INVOKER: mira current_user, el rol de quien escribe).
--   · INSERT con la copa bloqueada: un match nuevo solo entra con el valor de siempre (1, sin marca).
--   · UPDATE con la copa bloqueada: el valor y la marca no cambian.
--   · UPDATE que mueve el match a otro torneo (tournament_id): si la copa de destino está bloqueada, solo entra con
--     el valor de siempre (si no, mover el grupo saltaría el bloqueo).
CREATE OR REPLACE FUNCTION public.copa_valores_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  -- Exención deliberada de service_role y postgres (migración 20261205100000): corrección por migración o comité.
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF (NEW.valor_en_copa IS DISTINCT FROM 1 OR NEW.es_capitanes IS TRUE)
       AND COALESCE(public.copa_valores_bloqueados(NEW.tournament_id), false) THEN
      RAISE EXCEPTION 'La copa ya empezó: el valor de los matches queda fijo'
        USING ERRCODE = 'P0001', HINT = 'copa_valores_bloqueados';
    END IF;
  ELSE
    IF (NEW.valor_en_copa IS DISTINCT FROM OLD.valor_en_copa OR NEW.es_capitanes IS DISTINCT FROM OLD.es_capitanes)
       AND COALESCE(public.copa_valores_bloqueados(OLD.tournament_id), false) THEN
      RAISE EXCEPTION 'La copa ya empezó: el valor de los matches queda fijo'
        USING ERRCODE = 'P0001', HINT = 'copa_valores_bloqueados';
    END IF;
    -- Mover un match con valor o marca a una copa ya empezada equivale a insertarlo ahí: mismo rechazo que el INSERT.
    IF NEW.tournament_id IS DISTINCT FROM OLD.tournament_id
       AND (NEW.valor_en_copa IS DISTINCT FROM 1 OR NEW.es_capitanes IS TRUE)
       AND COALESCE(public.copa_valores_bloqueados(NEW.tournament_id), false) THEN
      RAISE EXCEPTION 'La copa ya empezó: el valor de los matches queda fijo'
        USING ERRCODE = 'P0001', HINT = 'copa_valores_bloqueados';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

-- Las funciones de trigger no se llaman directo: sin EXECUTE para nadie del cliente.
REVOKE ALL ON FUNCTION public.copa_valores_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS copa_valores_guard ON public.tournament_groups;
CREATE TRIGGER copa_valores_guard BEFORE INSERT OR UPDATE OF valor_en_copa, es_capitanes, tournament_id ON public.tournament_groups
  FOR EACH ROW EXECUTE FUNCTION public.copa_valores_guard();

-- El visor sin sesión lee el valor y la marca de cada match (copa en vivo y cerrada).
GRANT SELECT (valor_en_copa, es_capitanes) ON TABLE public.tournament_groups TO anon;

NOTIFY pgrst, 'reload schema';
