-- ronda_equipos.handicap_origen = 'comite': la pareja de torneo cuyo hándicap escribió el comité (LB Open, Padre-Hijo).
-- Revisión Fable de #933 (P0-1/P1-1): grabarla como 'club' la convertía en "equipo SIN jugadores" para todo el código
-- que lee ese origen (un celular por equipo, nombres ocultos, sin historial, privacidad, hoja del hándicap de club) y,
-- en scramble sin anotador, nadie podía anotar. 'comite' es una pareja real: sus jugadores se ven, anotan por
-- puede_anotar_ronda como cualquier equipo de torneo y guardan historial. Lo único que comparte con 'club' es que el
-- hándicap está FIJADO (predicado TS `handicapDeEquipoFijado`, src/golf/ronda-libre/equipos-de-club.ts).
--
-- Qué cambia:
--   · CHECK ronda_equipos_handicap_origen_check: suma 'comite' (aditivo: toda fila existente sigue valiendo).
--   · Trigger ronda_equipos_handicap_de_club_solo_por_rpc: el cliente (anon/authenticated) tampoco cambia el hándicap
--     de un equipo 'comite' por la tabla. Solo lo escriben el inicio del torneo y las RPC de servidor (service_role).
-- Qué NO cambia: upsert_ronda_equipos_scores, marcar_drive_equipo, reclamar/liberar/terminar/reabrir y
-- escribir_handicap_de_equipo_de_club comparan contra 'club' exacto: un equipo 'comite' sigue el camino de un equipo
-- 'calculado' (anotan creador, admin_user_id y jugadores de la ronda; no se reclama ni se termina; su hándicap no se
-- escribe con la RPC del club). ronda_libre_equipo_falta_handicap tampoco: el inicio nunca crea un 'comite' sin número.
-- Nota a 20261127150000 (inmutable): donde dice «un equipo de torneo nace 'calculado'», hoy nace 'calculado' o
-- 'comite'. Lo que ese comentario sostiene sigue valiendo: terminar/reabrir rechazan todo lo que no es 'club'.
--
-- Prueba: scripts/ci/pruebas-sql/ronda-equipos-origen-comite.sql.
-- Aditiva e idempotente. Rollback: supabase/migrations/rollback/20261130_ronda_equipos_handicap_origen_comite_rollback.sql

ALTER TABLE public.ronda_equipos DROP CONSTRAINT IF EXISTS ronda_equipos_handicap_origen_check;
ALTER TABLE public.ronda_equipos
  ADD CONSTRAINT ronda_equipos_handicap_origen_check CHECK (handicap_origen IN ('calculado', 'club', 'comite'));

CREATE OR REPLACE FUNCTION public.ronda_equipos_handicap_de_club_solo_por_rpc()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF current_user IN ('anon', 'authenticated') AND (
    NEW.handicap_origen IS DISTINCT FROM OLD.handicap_origen
    OR (OLD.handicap_origen = 'club' AND (
      NEW.handicap_equipo IS DISTINCT FROM OLD.handicap_equipo
      OR NEW.handicap_equipo_juego IS DISTINCT FROM OLD.handicap_equipo_juego
    ))
  ) THEN
    RAISE EXCEPTION 'HANDICAP_DE_CLUB_SOLO_POR_RPC' USING ERRCODE = '42501',
      DETAIL = 'el hándicap de un equipo de club se escribe con escribir_handicap_de_equipo_de_club';
  END IF;
  IF current_user IN ('anon', 'authenticated') AND OLD.handicap_origen = 'comite' AND (
    NEW.handicap_equipo IS DISTINCT FROM OLD.handicap_equipo
    OR NEW.handicap_equipo_juego IS DISTINCT FROM OLD.handicap_equipo_juego
  ) THEN
    RAISE EXCEPTION 'HANDICAP_DEL_COMITE_FIJO' USING ERRCODE = '42501',
      DETAIL = 'el hándicap que escribió el comité no se cambia desde la ronda';
  END IF;
  RETURN NEW;
END;
$function$;

-- CREATE OR REPLACE conserva los permisos; se repiten los de 20261129100000 (función de trigger: nadie la llama directo).
REVOKE ALL ON FUNCTION public.ronda_equipos_handicap_de_club_solo_por_rpc() FROM PUBLIC, anon, authenticated, service_role;
