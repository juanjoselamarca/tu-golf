-- Borra los tees «rojo» de VARONES de `course_tees`.
--
-- Decisión de producto (Juanjo, 18-dic-2026): «No existe rojo de varones». El tee Rojo es solo de damas en toda la app
-- (fuente en el código: src/golf/courses/tee-solo-damas.ts).
--
-- Medido en prod el 18-dic (solo lectura): 74 filas con genero 'M' y nombre «rojo» / «rojo - caballeros», una por
-- cancha (fuentes fedegolf, manual, dedup-oficial, barcelo). En las fichas VARONES de FedeGolf traen el rating y el
-- slope de DAMAS copiados (Las Brisas 72,3/124; Los Leones 74,8). La única FK a course_tees es players.tee_id
-- (ON DELETE SET NULL) y ninguna de las 74 está referenciada; igual se protege con NOT EXISTS, así que una fila que un
-- organizador haya elegido entre la medición y la aplicación NO se borra (se resuelve a mano).
-- Las referencias por TEXTO («rojo» en tournaments.tees, categories.default_tee_color, players.tees, ronda libre,
-- historial) no se tocan: el resolver ya trata «rojo» de un varón como sin tee (resolvePlayerTee / resolveRatings).
--
-- El predicado es el de `esRojoDeVarones`: género masculino en cualquiera de sus formas (normalizeGender) y primera
-- palabra del nombre «rojo/roja/rojos/rojas/red» («rojo», «rojo - caballeros», «rojo_norte_sur»).
-- Los importadores ya no las recrean (fedegolf-sync vía teesDeLaFichaFedegolf, update-courses-from-api, seed-courses,
-- applyTeeCorrections).
--
-- Va después de 20261218130050_rojo_de_fichas_damas_a_f: el rojo etiquetado 'M' de las fichas DAMAS (Nueva Frontera,
-- Patagonia Virgin Frutillar, 2 filas) ya quedó en 'F' y no se borra; quedan 72.
-- Fichas sin género con un rojo/M y sin rojo de damas (The Lakes Barceló, Sport Francés, Nordelta; La Dehesa,
-- archivada): su rating es el de VARONES desde el tee rojo (más bajo que el blanco/azul de la misma cancha), así que
-- no se convierte a damas: se borra y la cancha queda sin rojo hasta cargar la tarjeta de damas del club.
-- Requiere el código de fix/rojo-solo-damas-claude (ronda libre ofrece «Rojo · Damas» de la carta hermana): sin él,
-- en una ficha VARONES el rojo de una jugadora caería al rating de la cancha.
--
-- Si se aplicara antes que la 20261218130050 (quedan rojos 'M' en fichas DAMAS —marcador `\mdamas\M`, el mismo de
-- courseGenderMarker en src/golf/courses/course-name.ts—), aborta con RAISE sin borrar nada: esos rojos son de damas
-- mal etiquetados y se corrigen, no se borran. Además el DELETE excluye las fichas DAMAS, por si acaso.
-- El bloqueo usa el MISMO predicado anclado que la 130050 (que corrige) y que el DELETE: uno más laxo podría abortar
-- por una fila que la 130050 no toca y trabar todas las migraciones siguientes.
-- Medido el 18-dic: también Hurlingham Club queda sin rojo (sin género); 0 rondas libres, 0 tarjetas y 0 torneos con
-- rojo en esas 5 canchas, y ninguna ficha queda sin tees.
--
-- Idempotente: una segunda corrida (o una base sin esas filas) no borra nada.
--
-- Verificación tras aplicar (solo lectura; esperado 0):
--   SELECT count(*) FROM public.course_tees t
--   WHERE upper(trim(coalesce(t.genero, ''))) IN ('M','MASCULINO','MALE','HOMBRE','HOMBRES','VARON','VARONES','CABALLEROS')
--     AND lower(trim(t.nombre)) ~ '^(roj[oa]s?|red)([^a-z]|$)';

DO $$
DECLARE
  v_borr int;
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.course_tees t JOIN public.courses c ON c.id = t.course_id
    WHERE c.nombre ~* '\mdamas\M'
      AND upper(trim(coalesce(t.genero, ''))) IN ('M','MASCULINO','MALE','HOMBRE','HOMBRES','VARON','VARONES','CABALLEROS')
      AND lower(trim(t.nombre)) ~ '^(roj[oa]s?|red)([^a-z]|$)'
  ) THEN
    RAISE EXCEPTION 'borrar_tees_rojo_de_varones: hay rojos ''M'' en fichas DAMAS; aplicar antes 20261218130050_rojo_de_fichas_damas_a_f';
  END IF;

  DELETE FROM public.course_tees t
  WHERE upper(trim(coalesce(t.genero, ''))) IN ('M','MASCULINO','MALE','HOMBRE','HOMBRES','VARON','VARONES','CABALLEROS')
    AND lower(trim(t.nombre)) ~ '^(roj[oa]s?|red)([^a-z]|$)'
    AND NOT EXISTS (SELECT 1 FROM public.courses c WHERE c.id = t.course_id AND c.nombre ~* '\mdamas\M')
    AND NOT EXISTS (SELECT 1 FROM public.players p WHERE p.tee_id = t.id);
  GET DIAGNOSTICS v_borr = ROW_COUNT;
  RAISE NOTICE 'borrar_tees_rojo_de_varones: % filas borradas', v_borr;
END
$$;
