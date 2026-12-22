-- Capitán de cada equipo de la copa (inbox de Juanjo, 10-dic-2026: «la C de capitán sale repetida; solo es capitán
-- Cristián Ross en Junior y Cristián Ross Sr. en Senior»). En golf el capitán es UNA persona por equipo, no un match:
-- la marca por match (`tournament_groups.es_capitanes`, 20261205100000) pintaba la C junto a los dos jugadores de cada
-- match marcado (con 2 matches marcados salían 4 C).
--
--   · categories.capitan_player_id: el inscrito (players.id) que capitanea ese equipo. En la copa cada categoría es un
--     equipo, así que «uno por equipo» lo da la forma del dato (una columna, no una marca por jugador que haya que
--     mantener única). NULL = el equipo no tiene capitán designado. ON DELETE SET NULL: borrar la inscripción quita la
--     designación.
--   · Guarda `capitan_de_equipo_guard`: el capitán es un inscrito de ESE equipo (misma categoría). Si después se le
--     cambia de equipo, la vista ya no lo marca (compara su categoría actual) y el organizador designa otro.
--
-- Sin bloqueo al empezar la copa: el capitán es una etiqueta, no cambia el puntaje (el valor del match sigue en
-- `tournament_groups.valor_en_copa`, independiente).
--
-- Datos existentes: `es_capitanes` solo decía «este match es el de capitanes». Si un torneo tiene EXACTAMENTE un match
-- marcado, sus dos jugadores son los capitanes (uno por equipo): se designan. Con dos o más marcados no se sabe quién
-- es el capitán y no se inventa: el equipo queda sin capitán y el organizador lo elige en el panel. `es_capitanes` queda
-- sin uso por el código nuevo; NO se borra acá porque el código en prod (antes de promover) todavía lo lee, y una
-- columna ausente le haría caer el valor de todos los matches a 1. Se borra en una migración posterior a la promoción.
--
-- Permisos: categories ya es legible por anon y authenticated a nivel de tabla (SELECT) y el organizador la escribe con
-- la policy «Organizador gestiona categorias» (tournament.edit): no hacen falta GRANT nuevos.
--
-- Aditiva e idempotente. Rollback: supabase/migrations/rollback/20261210_capitan_de_equipo_en_copa_rollback.sql

ALTER TABLE public.categories ADD COLUMN IF NOT EXISTS capitan_player_id uuid;

ALTER TABLE public.categories DROP CONSTRAINT IF EXISTS categories_capitan_player_id_fkey;
ALTER TABLE public.categories ADD CONSTRAINT categories_capitan_player_id_fkey
  FOREIGN KEY (capitan_player_id) REFERENCES public.players(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS categories_capitan_player_id_idx ON public.categories (capitan_player_id)
  WHERE capitan_player_id IS NOT NULL;

-- El capitán es un inscrito del mismo equipo (categoría) y del mismo torneo. SECURITY INVOKER: lee players, que es
-- legible para todos los roles que escriben categories.
CREATE OR REPLACE FUNCTION public.capitan_de_equipo_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF NEW.capitan_player_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (
    SELECT 1
      FROM public.players p
     WHERE p.id = NEW.capitan_player_id
       AND p.tournament_id = NEW.tournament_id
       AND p.category_id = NEW.id
  ) THEN
    RAISE EXCEPTION 'El capitán tiene que ser un jugador de ese equipo'
      USING ERRCODE = 'P0001', HINT = 'capitan_fuera_del_equipo';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.capitan_de_equipo_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS capitan_de_equipo_guard ON public.categories;
CREATE TRIGGER capitan_de_equipo_guard BEFORE INSERT OR UPDATE OF capitan_player_id, tournament_id ON public.categories
  FOR EACH ROW EXECUTE FUNCTION public.capitan_de_equipo_guard();

-- Datos: el único match marcado «Capitanes» de un torneo da el capitán de cada equipo. Solo equipos sin capitán.
WITH unico AS (
  SELECT g.tournament_id, (array_agg(g.id))[1] AS group_id
    FROM public.tournament_groups g
   WHERE g.es_capitanes
   GROUP BY g.tournament_id
  HAVING count(*) = 1
), candidato AS (
  SELECT p.category_id, u.tournament_id, (array_agg(p.id))[1] AS player_id
    FROM unico u
    JOIN public.tournament_group_players gp ON gp.group_id = u.group_id
    JOIN public.players p ON p.id = gp.player_id AND p.tournament_id = u.tournament_id
   WHERE p.category_id IS NOT NULL
   GROUP BY p.category_id, u.tournament_id
  HAVING count(*) = 1
)
UPDATE public.categories c
   SET capitan_player_id = k.player_id
  FROM candidato k
 WHERE c.id = k.category_id
   AND c.tournament_id = k.tournament_id  -- la guarda exige mismo torneo: una categoría ajena se salta, no aborta
   AND c.capitan_player_id IS NULL;

NOTIFY pgrst, 'reload schema';
