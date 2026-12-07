-- Rollback de 20261207200000_borrar_tarjetas_de_prueba_lb_del_historial.sql.
--
-- Es un borrado de datos: no hay SQL que lo deshaga. Las 2 filas de historical_rounds se respaldaron completas antes
-- de aplicar, fuera del repo (que es público):
--   %USERPROFILE%\OneDrive\GolfersPlus-Respaldos-borrado-tarjetas-prueba\2026-12-07\historical_rounds.txt
-- El respaldo diario completo (%USERPROFILE%\OneDrive\GolfersPlus-Respaldos\) también las trae.
-- Para restaurar: scripts/respaldo/restaurar.mjs en modo faltantes (docs/claude/respaldos.md) y después
-- `select calcular_indice_golfers(<user_id>)` para que el índice vuelva a contarlas.
-- afecta_estadisticas de los 2 torneos de prueba vuelve a true:
UPDATE public.tournaments SET afecta_estadisticas = true
WHERE id IN ('4abca2d7-ca7b-4271-a725-35a90a142580', '02b4932e-ea9e-4fa6-b38c-b4ab8a31e363');
