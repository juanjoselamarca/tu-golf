-- Rollback de 20261220200000_ronda_libre_jugadores_scores_por_la_tabla.sql: saca la guardia de golpes escritos por la
-- tabla en ronda_libre_jugadores. La RPC upsert_ronda_libre_scores sigue validando su camino; el de la tabla vuelve a
-- quedar sin validar (como antes del 14-dic-2026).

DROP TRIGGER IF EXISTS ronda_libre_jugadores_scores_por_la_tabla ON public.ronda_libre_jugadores;
DROP FUNCTION IF EXISTS public.ronda_libre_jugadores_scores_por_la_tabla();
