-- LB-21 («FedeGolf manda»), revisión Fable de #948 (P1-1): ninguna ronda ni torneo nace sobre una ficha redirigida.
--
-- Tras 20261202100000 la ficha manual de Los Leones, La Dehesa y Lomas queda archivada y redirigida a la VARONES
-- (`canonical_course_id`). Pero un teléfono puede seguir mandando su id: un favorito o reciente de localStorage que
-- todavía no se revalidó (red lenta en cancha, o la consulta falló), «repetir ronda» sin red, o un bundle viejo que
-- no tiene la revalidación. La guarda va en la base, que es el único punto por donde pasan todos los caminos: al
-- crear una ronda libre, un torneo o una ronda de torneo (o al cambiarle la cancha), una ficha redirigida se reemplaza
-- por su canónica. Es lo que `canonical_course_id` significa.
--
-- Solo en INSERT o cuando el UPDATE cambia `course_id`: una fila que ya existe sobre la manual (rondas viejas, el
-- historial) no se mueve sola aunque se actualicen otras columnas; corregir una ronda en juego es decisión del comité.
-- El género no se decide aquí: la ronda apunta al recorrido (la VARONES) y el tee de cada jugador resuelve su carta
-- de damas (getTeesWithGenderVariants). `historical_rounds` no lleva la guarda: su cancha la elige el matcher con el
-- género del jugador (resolve_and_link_course).
--
-- SECURITY DEFINER para leer `courses` con cualquier rol que inserte (anon crea rondas de invitado). Sin EXECUTE para
-- nadie: un trigger no lo necesita.

CREATE OR REPLACE FUNCTION public.cancha_vigente_al_guardar()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_destino uuid;
BEGIN
  IF NEW.course_id IS NULL OR (TG_OP = 'UPDATE' AND NEW.course_id IS NOT DISTINCT FROM OLD.course_id) THEN
    RETURN NEW;
  END IF;
  -- Hasta 3 saltos: 20261202100000 deja el catálogo sin cadenas, pero una cadena futura no debe dejar la fila a medias.
  FOR i IN 1..3 LOOP
    SELECT c.canonical_course_id INTO v_destino FROM public.courses c WHERE c.id = NEW.course_id;
    EXIT WHEN v_destino IS NULL;
    NEW.course_id := v_destino;
  END LOOP;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.cancha_vigente_al_guardar() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS cancha_vigente_al_guardar ON public.rondas_libres;
CREATE TRIGGER cancha_vigente_al_guardar
  BEFORE INSERT OR UPDATE OF course_id ON public.rondas_libres
  FOR EACH ROW EXECUTE FUNCTION public.cancha_vigente_al_guardar();

DROP TRIGGER IF EXISTS cancha_vigente_al_guardar ON public.tournaments;
CREATE TRIGGER cancha_vigente_al_guardar
  BEFORE INSERT OR UPDATE OF course_id ON public.tournaments
  FOR EACH ROW EXECUTE FUNCTION public.cancha_vigente_al_guardar();

DROP TRIGGER IF EXISTS cancha_vigente_al_guardar ON public.tournament_rounds;
CREATE TRIGGER cancha_vigente_al_guardar
  BEFORE INSERT OR UPDATE OF course_id ON public.tournament_rounds
  FOR EACH ROW EXECUTE FUNCTION public.cancha_vigente_al_guardar();
