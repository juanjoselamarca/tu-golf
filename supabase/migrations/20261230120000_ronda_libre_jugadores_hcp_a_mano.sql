-- «HCP a mano» vale solo para esa ronda (decisión de Juanjo, 30-dic-2026).
--
-- Al crear una ronda libre, el creador puede escribir el HCP de un jugador. La ronda juega con el índice que, con su
-- tee, da exactamente ese HCP, y ese índice queda en `handicap`: lo leen el anotador, el match, Skins, la Timba y la
-- tabla, igual que antes. Lo nuevo es que el índice PROPIO del jugador ya no se pierde:
--
--   · hcp_a_mano   = el HCP que se escribió. NULL = la fila juega con su índice de siempre.
--   · indice_propio = el índice que el jugador tenía antes de escribirle el HCP (NULL = no tenía).
--
-- Con `hcp_a_mano` puesto, «repetir ronda», las sugerencias de jugador y el tope WHS del historial usan
-- `indice_propio` en vez de `handicap` (`indiceFueraDeLaRonda`, src/golf/ronda-libre/hcp-a-mano.ts).
--
-- Si después alguien cambia el `handicap` de la fila (editar el Skins, un torneo), ese índice nuevo es uno elegido y
-- ya no el del HCP escrito: el trigger borra la marca. Así ningún escritor viejo o nuevo deja la marca colgando.
-- La condición compara valores: un escritor que re-derive el índice del MISMO HCP (otro tee) tiene que volver a
-- escribir la marca con otro valor o borrarla y escribirla; hoy ninguno lo hace (solo la crea el INSERT de la ronda).
--
-- Aditiva e idempotente. El código tolera las columnas ausentes (crea la ronda sin la marca y lee como antes), así
-- que puede promoverse antes de aprobar esta migración.
-- Permisos: authenticated las escribe al crear la ronda y las lee al repetir. anon no las necesita.
-- Rollback: supabase/migrations/rollback/20261230_ronda_libre_jugadores_hcp_a_mano_rollback.sql

ALTER TABLE public.ronda_libre_jugadores ADD COLUMN IF NOT EXISTS hcp_a_mano numeric;
ALTER TABLE public.ronda_libre_jugadores ADD COLUMN IF NOT EXISTS indice_propio numeric;

COMMENT ON COLUMN public.ronda_libre_jugadores.hcp_a_mano IS
  'HCP escrito a mano al crear la ronda (solo esa ronda). NULL = juega con su índice. Ver indiceFueraDeLaRonda.';
COMMENT ON COLUMN public.ronda_libre_jugadores.indice_propio IS
  'Con hcp_a_mano: el índice propio del jugador (NULL = no tenía). Lo usan repetir, sugerencias y el tope WHS.';

GRANT INSERT (hcp_a_mano, indice_propio) ON public.ronda_libre_jugadores TO authenticated;
GRANT SELECT (hcp_a_mano, indice_propio) ON public.ronda_libre_jugadores TO authenticated;

CREATE OR REPLACE FUNCTION public.ronda_libre_jugadores_hcp_a_mano_vigente()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $$
BEGIN
  -- Un handicap nuevo sin una marca nueva: el índice lo eligió alguien, ya no sale del HCP escrito.
  IF NEW.handicap IS DISTINCT FROM OLD.handicap AND NEW.hcp_a_mano IS NOT DISTINCT FROM OLD.hcp_a_mano THEN
    NEW.hcp_a_mano := NULL;
    NEW.indice_propio := NULL;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.ronda_libre_jugadores_hcp_a_mano_vigente() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS ronda_libre_jugadores_hcp_a_mano_vigente ON public.ronda_libre_jugadores;
CREATE TRIGGER ronda_libre_jugadores_hcp_a_mano_vigente
  BEFORE UPDATE OF handicap ON public.ronda_libre_jugadores
  FOR EACH ROW EXECUTE FUNCTION public.ronda_libre_jugadores_hcp_a_mano_vigente();

NOTIFY pgrst, 'reload schema';
