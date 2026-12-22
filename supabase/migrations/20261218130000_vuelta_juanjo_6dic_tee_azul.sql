-- Vuelta de Juanjo del 06-dic-2026 en C.G. Las Brisas de Santo Domingo, Sur-Norte (89 golpes).
--
-- Decisión de Juanjo (18-dic): esa vuelta debe contar como la registró FedeGolf (tee Azul de VARONES, 71,9/132,
-- diferencial 14,6) y no como quedó en la app (tee «rojo» de la ficha DAMAS, 72,7/130, diferencial 14,17). El tee Rojo
-- es solo de damas: un varón no juega «rojo».
--
-- Por qué se corrige la fila de la app y no se «activa» la tarjeta FedeGolf (cc77fb85…, ticket 7111409):
--   · Las tarjetas FedeGolf son espejos del índice oficial y por diseño NUNCA alimentan el Índice Golfers+
--     (`excluded_from_handicap = TRUE`, spec D7, src/lib/fedegolf/capturar-tarjetas.ts). El sync las re-escribe con
--     upsert por (user_id, fedegolf_ticket) poniendo de nuevo `excluded_from_handicap = TRUE`: si se la marcara como
--     contable, el próximo sync la volvería a excluir y la vuelta desaparecería del índice. No existe una regla de
--     deduplicación app↔FedeGolf que elija entre las dos.
--   · Corregir la fila de la app a la ficha y el tee reales da el MISMO número que FedeGolf y es durable: el
--     «Finalizar» de la ronda libre no la re-escribe (devuelve «duplicada»), y los recálculos (recompute-tee-rounds)
--     resuelven «azul» en la ficha VARONES a 71,9/132.
--
-- Cambio (fila e40d0d45-d388-4c1f-a3e7-0948ae23f81c, import_source manual, de la ronda libre del 06-dic):
--   course_id 8ee4695b… (Sur-Norte DAMAS) → 29a6b0cb-cf89-4d72-8524-908b115cf49a (Sur-Norte VARONES)
--   tee_color 'rojo' → 'azul'; course_rating 72,7 → 71,9; slope_rating 130 → 132
--   diferencial 14,17 → round((89 − 71,9) × 113 / 132, 2) = 14,64 (FedeGolf publica 14,6: trunca)
--   metadata.ajuste_whs.tee 'rojo' → 'azul'.
-- El Adjusted Gross (89) no cambia: medido el 18-dic con los golpes y el SI de la ficha VARONES (idéntico al de DAMAS),
-- ningún hoyo pasa el doble bogey neto (el único +3 es el hoyo 2, SI 1, tope 7) y el Course Handicap del día sigue en 10
-- (8,5 × 132/113 + (71,9 − 72) = 9,8).
-- Después recalcula el índice Golfers del dueño (calcular_indice_golfers), como 20261207200000.
--
-- Idempotente y con guardas: si la fila no está (CI, base reconstruida) o ya no calza con lo medido (dueño por md5
-- —el repo es público, nunca el uuid—, fecha, gross, tee y ficha), no toca nada y avisa con NOTICE.
--
-- Verificación tras aplicar (solo lectura):
--   SELECT id, course_id, tee_color, course_rating, slope_rating, diferencial, adjusted_gross, excluded_from_handicap,
--          metadata->'ajuste_whs'->>'tee' AS tee_ajuste
--   FROM public.historical_rounds WHERE id = 'e40d0d45-d388-4c1f-a3e7-0948ae23f81c';
--   -- esperado: 29a6b0cb-…, azul, 71.9, 132, 14.64, 89, false, azul

DO $$
DECLARE
  v_id      uuid := 'e40d0d45-d388-4c1f-a3e7-0948ae23f81c';
  v_varones uuid := '29a6b0cb-cf89-4d72-8524-908b115cf49a';
  v_user    uuid;
  v_n       int;
BEGIN
  SELECT user_id INTO v_user
  FROM public.historical_rounds
  WHERE id = v_id
    AND md5(user_id::text) = '111f47be04a473451a2a6ef2d5f3e369'
    AND played_at = DATE '2026-12-06'
    AND holes_played = 18
    AND total_gross = 89
    AND adjusted_gross = 89
    AND lower(tee_color) = 'rojo'
    AND course_id = '8ee4695b-db0b-4c1c-bd84-7cb519081e17';

  IF v_user IS NULL THEN
    RAISE NOTICE 'vuelta_juanjo_6dic: nada que corregir (la fila no está o ya no calza con lo medido)';
    RETURN;
  END IF;

  -- El tee azul de la ficha VARONES tiene que seguir publicado con 71,9/132; si no, no se inventa.
  IF NOT EXISTS (
    SELECT 1 FROM public.course_tees
    WHERE course_id = v_varones AND lower(nombre) = 'azul' AND genero = 'M' AND rating = 71.9 AND slope = 132
  ) THEN
    RAISE NOTICE 'vuelta_juanjo_6dic: el azul de Sur-Norte VARONES ya no es 71,9/132; no se toca nada';
    RETURN;
  END IF;

  UPDATE public.historical_rounds
  SET course_id      = v_varones,
      tee_color      = 'azul',
      course_rating  = 71.9,
      slope_rating   = 132,
      diferencial    = round((89 - 71.9) * 113 / 132.0, 2),
      metadata       = CASE
                         WHEN metadata ? 'ajuste_whs'
                           THEN jsonb_set(metadata, '{ajuste_whs,tee}', '"azul"'::jsonb)
                         ELSE metadata
                       END
  WHERE id = v_id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'vuelta_juanjo_6dic: se actualizaron % filas, se esperaba 1', v_n;
  END IF;

  PERFORM public.calcular_indice_golfers(v_user);
END
$$;
