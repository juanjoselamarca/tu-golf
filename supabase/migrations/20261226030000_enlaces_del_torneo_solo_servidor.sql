-- Dos enlaces que decide el servidor dejan de poder escribirse con una sesión de la app.
--
--   · tournament_group_players.jugador_ronda_id (la fila del inscrito en la tarjeta de su grupo): la enlazan el inicio
--     del torneo (startTournament.ts, service_role) y las RPC de gestión en juego. El panel arma grupos con
--     group_id + player_id y nunca la manda (src/lib/data/tournaments/groups.ts). Completa la guarda que ya tiene
--     tournament_groups.ronda_libre_id (20261207100000).
--   · tournament_drafts.tournament_id / pending_tournament_id y el paso a 'creating' / 'created': los escribe la
--     publicación (publishDraft.ts, service_role). Con sesión se sigue pudiendo crear el borrador (nace 'draft'),
--     editarlo, transferirlo y archivarlo.
--
-- SECURITY INVOKER: miran current_user (el rol de quien escribe), como grupos_fijos_guard_jugadores_de_grupo. Las RPC
-- SECURITY DEFINER y el ON DELETE SET NULL de la FK corren como el dueño de la tabla: no las frenan.
--
-- Prueba: scripts/ci/pruebas-sql/enlaces-del-torneo-solo-servidor.sql.
-- Rollback: supabase/migrations/rollback/20261226_enlaces_del_torneo_solo_servidor_rollback.sql

CREATE OR REPLACE FUNCTION public.tournament_group_players_tarjeta_solo_servidor()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  IF current_user IN ('anon', 'authenticated')
     AND NEW.jugador_ronda_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.jugador_ronda_id IS DISTINCT FROM OLD.jugador_ronda_id) THEN
    RAISE EXCEPTION 'La tarjeta de un inscrito la enlaza el inicio del torneo'
      USING ERRCODE = '42501', DETAIL = 'tarjeta_solo_servidor';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.tournament_group_players_tarjeta_solo_servidor() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS tournament_group_players_tarjeta_solo_servidor ON public.tournament_group_players;
CREATE TRIGGER tournament_group_players_tarjeta_solo_servidor
  BEFORE INSERT OR UPDATE OF jugador_ronda_id ON public.tournament_group_players
  FOR EACH ROW EXECUTE FUNCTION public.tournament_group_players_tarjeta_solo_servidor();

CREATE OR REPLACE FUNCTION public.tournament_drafts_publicacion_solo_servidor()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_permitido boolean;
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_permitido := NEW.status = 'draft' AND NEW.tournament_id IS NULL AND NEW.pending_tournament_id IS NULL;
  ELSE
    v_permitido := NEW.tournament_id IS NOT DISTINCT FROM OLD.tournament_id
      AND NEW.pending_tournament_id IS NOT DISTINCT FROM OLD.pending_tournament_id
      AND (NEW.status = OLD.status OR NEW.status = 'archived');
  END IF;

  IF v_permitido IS NOT TRUE THEN
    RAISE EXCEPTION 'La publicación de un borrador la registra el servidor'
      USING ERRCODE = '42501', DETAIL = 'publicacion_solo_servidor';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.tournament_drafts_publicacion_solo_servidor() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS tournament_drafts_publicacion_solo_servidor ON public.tournament_drafts;
CREATE TRIGGER tournament_drafts_publicacion_solo_servidor
  BEFORE INSERT OR UPDATE OF status, tournament_id, pending_tournament_id ON public.tournament_drafts
  FOR EACH ROW EXECUTE FUNCTION public.tournament_drafts_publicacion_solo_servidor();
