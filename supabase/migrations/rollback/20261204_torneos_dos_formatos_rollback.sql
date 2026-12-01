-- Rollback de 20261204100000_torneos_dos_formatos.sql: quita la tabla del vínculo y su trigger.
-- Borra los vínculos (no toca los torneos): las portadas /evento/[slug] pasan a 404 y cada ficha sigue igual.

DROP TABLE IF EXISTS public.torneos_dos_formatos;
DROP FUNCTION IF EXISTS public.torneos_dos_formatos_coherencia();
