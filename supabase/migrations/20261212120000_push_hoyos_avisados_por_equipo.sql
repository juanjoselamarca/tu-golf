-- Un aviso por equipo en scramble y foursome (12-dic-2026). El candado de un aviso por hoyo vivía en la ronda
-- (`rondas_libres.push_hoyos_avisados`, 20261210150000): el equipo adelantado esperaba al más atrasado.
-- `ronda_equipos.push_hoyos_avisados` guarda cuántos hoyos de ESE equipo ya se avisaron: `pushRoundUpdate`
-- (src/lib/push/round-update.ts) lo reclama con un UPDATE condicional por equipo, igual que el de la ronda.
--
-- Permisos: authenticated ya tiene UPDATE de tabla y la policy «manage_ronda_equipos» (is_ronda_manager) lo limita a
-- quien maneja la ronda; ese puede, a lo más, callar los avisos de sus propios equipos. anon lee ronda_equipos por
-- columnas: esta NO se le agrega.
--
-- Aditiva e idempotente. El código tolera la columna ausente (avisa sin candado y lo reporta como warning).
-- Rollback: supabase/migrations/rollback/20261212_push_hoyos_avisados_por_equipo_rollback.sql

ALTER TABLE public.ronda_equipos ADD COLUMN IF NOT EXISTS push_hoyos_avisados integer NOT NULL DEFAULT 0;

NOTIFY pgrst, 'reload schema';
