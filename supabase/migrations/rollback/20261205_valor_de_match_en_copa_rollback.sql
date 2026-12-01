-- Rollback de 20261205100000_valor_de_match_en_copa.sql: saca el valor por match de la copa (todo vuelve a valer 1).
-- El código tolera las columnas ausentes (lee 1 y escribir responde 503).

DROP TRIGGER IF EXISTS copa_valores_guard ON public.tournament_groups;
DROP FUNCTION IF EXISTS public.copa_valores_guard();
DROP FUNCTION IF EXISTS public.copa_valores_bloqueados(uuid);

ALTER TABLE public.tournament_groups DROP CONSTRAINT IF EXISTS tournament_groups_valor_en_copa_check;
-- Al borrar las columnas se va también su GRANT SELECT por columna a anon.
ALTER TABLE public.tournament_groups DROP COLUMN IF EXISTS es_capitanes;
ALTER TABLE public.tournament_groups DROP COLUMN IF EXISTS valor_en_copa;

NOTIFY pgrst, 'reload schema';
