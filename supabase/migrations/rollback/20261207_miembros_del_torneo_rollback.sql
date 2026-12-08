-- Rollback de 20261207210000_miembros_del_torneo.sql. Va DESPUÉS de los rollbacks de 20261207230000 y 20261207220000
-- (las policies y funciones de M2 y M3 usan has_tournament_permission). Borra los miembros: quien era admin de un
-- torneo deja de verlo; el dueño (organizer_id) no cambia.

DROP TRIGGER IF EXISTS torneos_dos_formatos_unir_miembros ON public.torneos_dos_formatos;
DROP FUNCTION IF EXISTS public.torneos_dos_formatos_unir_miembros();
DROP TRIGGER IF EXISTS tournaments_organizer_id_solo_privilegiado ON public.tournaments;
DROP FUNCTION IF EXISTS public.tournaments_organizer_id_solo_privilegiado();
DROP FUNCTION IF EXISTS public.remove_tournament_member(uuid, uuid);
DROP FUNCTION IF EXISTS public.add_tournament_member(uuid, uuid, text);
DROP FUNCTION IF EXISTS public.tournament_member_scope(uuid);
DROP FUNCTION IF EXISTS public.tournament_member_cap();
DROP TABLE IF EXISTS public.tournament_members;
DROP FUNCTION IF EXISTS public.has_tournament_permission(uuid, public.tournament_permission);
DROP FUNCTION IF EXISTS public.tournament_access_of(uuid, uuid);
DROP TABLE IF EXISTS public.tournament_roles;
DROP TYPE IF EXISTS public.tournament_permission;
