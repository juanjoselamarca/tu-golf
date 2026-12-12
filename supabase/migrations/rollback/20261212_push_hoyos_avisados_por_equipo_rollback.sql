-- Rollback de 20261212120000_push_hoyos_avisados_por_equipo.sql: saca el contador de avisos por equipo. El código tolera
-- la columna ausente: vuelve a avisar en cada pedido con un hoyo cerrado (sin candado) y lo reporta como warning.

ALTER TABLE public.ronda_equipos DROP COLUMN IF EXISTS push_hoyos_avisados;

NOTIFY pgrst, 'reload schema';
