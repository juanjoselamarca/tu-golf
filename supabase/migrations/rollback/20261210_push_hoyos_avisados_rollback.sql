-- Rollback de 20261210150000_push_hoyos_avisados.sql: saca el contador de resúmenes avisados. El código tolera la columna
-- ausente: vuelve a avisar en cada pedido con un hoyo cerrado (sin candado) y lo reporta como warning.

ALTER TABLE public.rondas_libres DROP COLUMN IF EXISTS push_hoyos_avisados;

NOTIFY pgrst, 'reload schema';
