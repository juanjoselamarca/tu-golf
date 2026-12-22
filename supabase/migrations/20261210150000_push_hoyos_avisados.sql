-- Un resumen por hoyo al espectador (LB Open, 10-dic-2026). Antes salía un push por cada guardado de cada jugador; ahora
-- sale uno cuando todo el grupo cerró un hoyo nuevo. `push_hoyos_avisados` guarda cuántos hoyos cerrados ya se avisaron:
-- `pushRoundUpdate` (src/lib/push/round-update.ts) lo reclama con un UPDATE condicional
-- (`... SET push_hoyos_avisados = n WHERE id = r AND push_hoyos_avisados < n`), así dos celulares que pasan de hoyo a la
-- vez dan un solo aviso, y corregir un hoyo ya cerrado no reenvía. El resultado final no pasa por acá: sale siempre.
--
-- Permisos: authenticated ya tiene UPDATE de tabla y la policy «actualizar_ronda» (is_ronda_manager) lo limita a quien
-- maneja la ronda; ese puede mover el contador de SU ronda y, a lo más, callar los resúmenes de su propio grupo (el límite
-- de 12 avisos por minuto por ronda ya rige). anon lee rondas_libres por columnas: esta NO se le agrega.
--
-- Aditiva e idempotente. El código tolera la columna ausente (avisa como antes del candado y lo reporta como warning).
-- Rollback: supabase/migrations/rollback/20261210_push_hoyos_avisados_rollback.sql

ALTER TABLE public.rondas_libres ADD COLUMN IF NOT EXISTS push_hoyos_avisados integer NOT NULL DEFAULT 0;

NOTIFY pgrst, 'reload schema';
