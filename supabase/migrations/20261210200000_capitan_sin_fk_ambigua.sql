-- Saca la FK categories.capitan_player_id → players (20261210120000). Con ella hay DOS relaciones entre players y
-- categories (players.category_id y esta) y PostgREST rechaza todo embed entre ambas tablas: «Could not embed because
-- more than one relationship was found for 'players' and 'categories'». Ese embed lo usan el leaderboard, el scorer,
-- la inscripción, el inicio del torneo y la API del juego: aplicada la migración del capitán, esas lecturas fallaron en
-- prod y en la base de pruebas (lo vio la integración de main, 10-dic-2026).
--
-- Arreglo de raíz en la base, no en cada consulta: desambiguar cada embed (`categories!players_category_id_fkey`)
-- obligaría a acordarse en todo embed futuro, y el primero que se olvide vuelve a romper prod. La columna queda; lo que
-- daba la FK se cubre así:
--   · que el capitán exista y sea del equipo: ya lo exige `capitan_de_equipo_guard` (un id inexistente no pasa);
--   · ON DELETE SET NULL: el trigger nuevo `capitan_de_equipo_al_borrar` deja el equipo sin capitán cuando se borra
--     esa inscripción. SECURITY DEFINER porque quien borra (el jugador que se baja, el organizador) puede no tener
--     permiso de UPDATE sobre categories, y sin él la RLS dejaría el id colgando sin avisar.
--   · sin la FK no hay bloqueo de fila entre designar y borrar a la vez al mismo inscrito: en esa carrera el id puede
--     quedar colgando. No se ve: la vista busca al capitán entre los inscritos que existen y, si no está, no marca a nadie.
--
-- Prueba: scripts/ci/pruebas-sql/capitan-sin-fk-ambigua.sql (una sola relación players↔categories y el SET NULL).
-- Aditiva salvo la FK, idempotente. Rollback: supabase/migrations/rollback/20261210_capitan_sin_fk_ambigua_rollback.sql

ALTER TABLE public.categories DROP CONSTRAINT IF EXISTS categories_capitan_player_id_fkey;

CREATE OR REPLACE FUNCTION public.capitan_de_equipo_al_borrar()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  UPDATE public.categories SET capitan_player_id = NULL WHERE capitan_player_id = OLD.id;
  RETURN OLD;
END;
$function$;

REVOKE ALL ON FUNCTION public.capitan_de_equipo_al_borrar() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS capitan_de_equipo_al_borrar ON public.players;
CREATE TRIGGER capitan_de_equipo_al_borrar AFTER DELETE ON public.players
  FOR EACH ROW EXECUTE FUNCTION public.capitan_de_equipo_al_borrar();

NOTIFY pgrst, 'reload schema';
