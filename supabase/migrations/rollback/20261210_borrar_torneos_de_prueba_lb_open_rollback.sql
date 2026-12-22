-- Rollback de 20261210040000_borrar_torneos_de_prueba_lb_open.sql: es un borrado de datos, no tiene inversa en SQL.
-- Si hiciera falta recuperar los 2 torneos de prueba que borra (84541f7f «Ryder» y 4abca2d7 «PRUEBA Ryder»), sus filas
-- están en el respaldo completo del 10-dic-2026 (%USERPROFILE%/OneDrive/GolfersPlus-Respaldos/2026-12-10/,
-- completo: true, tomado a la 01:36 hora de Chile, antes del borrado; verificado: trae ambos en tournaments y players).
-- Los otros 7 de la lista los borró Juanjo desde la app antes; los del 7-dic están también en el respaldo del 8-dic.
-- Restaurar con el procedimiento de docs/claude/respaldos.md (modo faltantes), filtrando por esos ids: tournaments,
-- tournament_drafts y sus hijos, categories, flights, tournament_rounds, tournament_prizes, players, rounds,
-- rondas_libres, ronda_libre_jugadores (y demás ronda_libre_*), tournament_groups, tournament_group_players,
-- torneos_dos_formatos, tournament_members.
SELECT 1;
