-- El tee «rojo» de una ficha DAMAS etiquetado con genero 'M' pasa a genero 'F'.
--
-- Decisión de producto (Juanjo, 18-dic-2026): «No existe rojo de varones». El código ignora toda fila rojo con género
-- masculino (src/golf/courses/tee-solo-damas.ts, `sinRojoDeVarones`). Medido en prod el 18-dic (solo lectura): en dos
-- fichas DAMAS el rojo de damas quedó etiquetado 'M' (Nueva Frontera y Patagonia Virgin Frutillar; es su único tee).
-- Sin esta corrección esas dos canchas quedan sin tee para sus jugadoras, y la ficha VARONES hermana no encuentra el
-- «Rojo · Damas» que ofrece la ronda libre. Su rating y slope ya son los de damas: solo se corrige la etiqueta.
-- El próximo fedegolf-sync hace lo mismo (borra y reinserta los tees de cada ficha con el género de la ficha).
--
-- Va antes de 20261218130100_borrar_tees_rojo_de_varones (PR aparte), que borra los rojo/M que queden: sin esta
-- corrección, ese borrado se llevaría también el rojo de estas dos fichas DAMAS.
--
-- Ficha DAMAS = la palabra «damas» en el nombre, el mismo marcador que `courseGenderMarker` (course-name.ts).
-- No choca con la unicidad de course_tees (course_id, nombre) ni (course_id, lower(nombre), genero): medido el 18-dic,
-- las dos fichas tienen un solo tee.
--
-- Idempotente: una segunda corrida (o una base sin esas filas) no cambia nada.
--
-- Verificación tras aplicar (solo lectura; esperado 0). Sin anclas, para cazar también «damas rojo» o «roja - damas»:
--   SELECT count(*) FROM public.course_tees t JOIN public.courses c ON c.id = t.course_id
--   WHERE c.nombre ~* '\mdamas\M'
--     AND upper(trim(coalesce(t.genero, ''))) IN ('M','MASCULINO','MALE','HOMBRE','HOMBRES','VARON','VARONES','CABALLEROS')
--     AND t.nombre ~* 'roj|red';

DO $$
DECLARE
  v_corr int;
BEGIN
  UPDATE public.course_tees t
     SET genero = 'F'
    FROM public.courses c
   WHERE c.id = t.course_id
     AND c.nombre ~* '\mdamas\M'
     AND upper(trim(coalesce(t.genero, ''))) IN ('M','MASCULINO','MALE','HOMBRE','HOMBRES','VARON','VARONES','CABALLEROS')
     AND lower(trim(t.nombre)) ~ '^(roj[oa]s?|red)([^a-z]|$)';
  GET DIAGNOSTICS v_corr = ROW_COUNT;
  RAISE NOTICE 'rojo_de_fichas_damas_a_f: % filas corregidas a F', v_corr;
END $$;
