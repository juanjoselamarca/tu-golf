-- Rollback de 20261207130000_borrar_torneo_prueba_lb_ryder_2026.sql: es un borrado de datos, no tiene inversa en SQL.
-- Si hiciera falta recuperar el torneo de prueba, sus filas están en el respaldo diario completo del 7-dic-2026
-- (%USERPROFILE%\OneDrive\GolfersPlus-Respaldos\2026-12-07\, `completo: true`), tomado a las 06:30, antes del
-- borrado. Restaurar, en este orden y filtrando por los ids de la migración: tournaments, tournament_drafts,
-- categories, players, rounds, rondas_libres, ronda_libre_jugadores (y demás tablas ronda_libre_* de esas 3 tarjetas),
-- tournament_groups, tournament_group_players. Procedimiento: docs/claude/respaldos.md.
SELECT 1;
