-- Torneo armado por el comité: hoyo de salida, hándicap de grupo escrito por el comité y anotador del grupo.
-- Evento: LB Open (jue 10-dic-2026, Los Leones). Ryder Junior vs Senior juega 1–9; el Padre-Hijo (scramble de parejas
-- neto) sale por el 10 y juega 10–18 (LB-20). Plan: organizar torneo por etapas, PR1 (Fable 30-nov).
--
-- Qué agrega (solo columnas; ningún camino las lee todavía, las usa el PR2 en startTournament):
--   · tournaments.hoyo_inicio: hoyo por el que sale el torneo, 1 o 10. Se copia a rondas_libres.hoyo_inicio al
--     iniciar (esa columna ya existe, 1..18). Default 1: todos los torneos existentes salen por el 1, como hoy.
--   · tournament_groups.handicap_comite: el hándicap de la pareja/equipo que escribe SOLO el comité (sin sugerencia).
--     Entero 0..36, el máximo de 18 hoyos de `handicapDeClubMaximo` (src/golf/ronda-libre/equipos-de-club.ts);
--     el tope por hoyos del torneo (0..2*holes) lo valida la app con `esHandicapDeClubValido`. NULL = sin escribir.
--   · tournament_groups.anotador_user_id: quién anota la tarjeta del grupo. Al iniciar pasa a
--     rondas_libres.admin_user_id (admin_mode), que es lo que mira `puede_anotar_ronda` / anotaLaRonda.
--     FK a profiles(id) ON DELETE SET NULL, igual que ronda_equipos.anotador_user_id (20261123100000): una cuenta
--     borrada deja el grupo sin anotador y el validador de inicio lo pide de nuevo.
--
-- Permisos: authenticated ya tiene SELECT/INSERT/UPDATE de tabla en ambas (la policy "Organizer manage
-- tournament_groups" limita la escritura al organizador). anon lee tournaments entera (grant de tabla) y
-- tournament_groups por columnas: no se le agregan anotador_user_id ni handicap_comite. Esto NO es privacidad:
-- authenticated las lee de cualquier torneo (policy "Public read" + grant de tabla) y, al iniciar, el hándicap
-- se copia a ronda_equipos.handicap_equipo, que anon sí lee. Una vista sin sesión previa al inicio no puede
-- mostrarlas (42501).
-- El trigger grupos_fijos_grupo solo congela ronda_libre_id/tournament_id: estas columnas siguen editables con el
-- torneo en curso, pero la tarjeta ya copió el hándicap al iniciar. El panel NUNCA debe escribir solo
-- handicap_comite tras el inicio: o propaga por la RPC del hándicap de club o bloquea la edición.
--
-- Aditiva e inocua sola. Idempotente.
-- Rollback: supabase/migrations/rollback/20261130_torneo_hoyo_inicio_hcp_comite_anotador_rollback.sql

-- ── tournaments.hoyo_inicio ──────────────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS hoyo_inicio smallint NOT NULL DEFAULT 1;

ALTER TABLE public.tournaments DROP CONSTRAINT IF EXISTS tournaments_hoyo_inicio_check;
ALTER TABLE public.tournaments
  ADD CONSTRAINT tournaments_hoyo_inicio_check CHECK (hoyo_inicio IN (1, 10));

-- ── tournament_groups.handicap_comite / anotador_user_id ─────────────────────────────────────────────────────────
ALTER TABLE public.tournament_groups
  ADD COLUMN IF NOT EXISTS handicap_comite smallint NULL,
  ADD COLUMN IF NOT EXISTS anotador_user_id uuid NULL;

ALTER TABLE public.tournament_groups DROP CONSTRAINT IF EXISTS tournament_groups_handicap_comite_check;
ALTER TABLE public.tournament_groups
  ADD CONSTRAINT tournament_groups_handicap_comite_check
  CHECK (handicap_comite IS NULL OR (handicap_comite >= 0 AND handicap_comite <= 36));

ALTER TABLE public.tournament_groups DROP CONSTRAINT IF EXISTS tournament_groups_anotador_user_id_fkey;
ALTER TABLE public.tournament_groups
  ADD CONSTRAINT tournament_groups_anotador_user_id_fkey
  FOREIGN KEY (anotador_user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_tournament_groups_anotador
  ON public.tournament_groups (anotador_user_id) WHERE anotador_user_id IS NOT NULL;
