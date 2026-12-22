-- Borra del historial de Juanjo las 2 tarjetas que dejaron sus torneos de PRUEBA del LB Open (07-dic-2026):
--   · 6de3e1f4-668b-4286-a98b-b97860fdc5a7: match play 9h (Ryder de prueba), gross 44, CONTABA para su índice.
--   · 4e71b296-c981-4608-832c-a0ddcc77d818: scramble 9h (Padre-Hijo de prueba), gross 38.
-- Decisión de Juanjo (07-dic, «Borrarlas»). Las dos tienen fecha 2026-12-10 (futura) y vienen de sus tarjetas de ronda
-- libre (metadata.ronda_libre_jugador_id). Filas dependientes medidas el 07-dic: round_metrics, pattern_observations y
-- plan_outcomes = 0 (las dos primeras son CASCADE: si aparecieran, son derivados de tarjetas de prueba y caen con ellas).
--
-- Además apaga afecta_estadisticas en esos 2 torneos de prueba (4abca2d7…, «prueba-ryder-…»; 02b4932e…,
-- «prueba-padre-hijo-…»). OJO: eso solo cubre el camino `rounds` del torneo (escribirEnElHistorial); el de ronda libre
-- (guardarTarjetaEnHistorial, «Finalizar» de nuevo en esas tarjetas) todavía NO lee el campo: se arregla en un PR
-- aparte. Si un torneo ya no está, se salta.
--
-- Idempotente: en una base sin esas filas (esquema de CI, base reconstruida, segunda corrida) no hace nada. Si las filas
-- existen pero no calzan con lo medido (dueño por md5 —el repo es público, nunca el uuid—, fecha, hoyos, gross), NO
-- borra nada y lo avisa con NOTICE (un RAISE EXCEPTION trabaría migraciones-prod y las siguientes antes del 10-dic);
-- tras aplicar se confirma con un SELECT de solo lectura.
-- Después recalcula el índice Golfers del dueño (calcular_indice_golfers). profiles.nivel (rondas de 90 días) se
-- corrige solo en su próxima ronda finalizada.

DO $$
DECLARE
  v_ids    uuid[] := ARRAY['6de3e1f4-668b-4286-a98b-b97860fdc5a7', '4e71b296-c981-4608-832c-a0ddcc77d818']::uuid[];
  v_torneos uuid[] := ARRAY['4abca2d7-ca7b-4271-a725-35a90a142580', '02b4932e-ea9e-4fa6-b38c-b4ab8a31e363']::uuid[];
  v_user   uuid;
  v_n      int;
  v_borr   int;
BEGIN
  UPDATE public.tournaments SET afecta_estadisticas = false
  WHERE id = ANY (v_torneos) AND (slug LIKE 'prueba-ryder-%' OR slug LIKE 'prueba-padre-hijo-%');

  IF NOT EXISTS (SELECT 1 FROM public.historical_rounds WHERE id = ANY (v_ids)) THEN
    RAISE NOTICE 'borrar_tarjetas_de_prueba_lb: nada que borrar';
    RETURN;
  END IF;

  SELECT count(*) INTO v_n
  FROM public.historical_rounds
  WHERE id = ANY (v_ids)
    AND md5(user_id::text) = '111f47be04a473451a2a6ef2d5f3e369'
    AND played_at = DATE '2026-12-10'
    AND holes_played = 9
    AND ((id = v_ids[1] AND total_gross = 44) OR (id = v_ids[2] AND total_gross = 38));
  IF v_n <> 2 OR EXISTS (SELECT 1 FROM public.plan_outcomes WHERE historical_round_id = ANY (v_ids)) THEN
    RAISE NOTICE 'borrar_tarjetas_de_prueba_lb: NO se borró nada (filas que calzan: %, o hay plan_outcomes)', v_n;
    RETURN;
  END IF;

  SELECT user_id INTO v_user FROM public.historical_rounds WHERE id = v_ids[1];

  DELETE FROM public.historical_rounds WHERE id = ANY (v_ids);
  GET DIAGNOSTICS v_borr = ROW_COUNT;
  IF v_borr <> 2 THEN
    RAISE EXCEPTION 'borrar_tarjetas_de_prueba_lb: se borraron % filas, se esperaban 2', v_borr;
  END IF;

  PERFORM public.calcular_indice_golfers(v_user);
END
$$;
