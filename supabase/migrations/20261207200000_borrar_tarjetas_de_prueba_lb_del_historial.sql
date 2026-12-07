-- Borra del historial de Juanjo las 2 tarjetas que dejaron sus torneos de PRUEBA del LB Open (07-dic-2026):
--   · 6de3e1f4-668b-4286-a98b-b97860fdc5a7: match play 9h (Ryder de prueba), gross 44, CONTABA para su índice.
--   · 4e71b296-c981-4608-832c-a0ddcc77d818: scramble 9h (Padre-Hijo de prueba), gross 38.
-- Decisión de Juanjo (07-dic, «Borrarlas»). Las dos tienen fecha 2026-12-10 (futura) y no tienen filas dependientes
-- (round_metrics, pattern_observations, plan_outcomes = 0 medido el 07-dic).
--
-- Un solo bloque DO = una transacción. Guardas antes del DELETE: deben existir exactamente esas 2 filas, del dueño
-- medido (md5 del user_id: el repo es público, nunca el uuid), con los datos medidos. Si algo cambió, aborta sin tocar.
-- Después recalcula el índice Golfers del dueño (calcular_indice_golfers), que lo guardaba con la de prueba incluida.

DO $$
DECLARE
  v_ids    uuid[] := ARRAY['6de3e1f4-668b-4286-a98b-b97860fdc5a7', '4e71b296-c981-4608-832c-a0ddcc77d818']::uuid[];
  v_user   uuid;
  v_n      int;
  v_borr   int;
BEGIN
  SELECT count(*) INTO v_n
  FROM historical_rounds
  WHERE id = ANY (v_ids)
    AND md5(user_id::text) = '111f47be04a473451a2a6ef2d5f3e369'
    AND played_at = DATE '2026-12-10'
    AND holes_played = 9
    AND ((id = v_ids[1] AND total_gross = 44) OR (id = v_ids[2] AND total_gross = 38));
  IF v_n <> 2 THEN
    RAISE EXCEPTION 'borrar_tarjetas_de_prueba_lb: se esperaban 2 filas medidas, hay %', v_n;
  END IF;

  IF EXISTS (SELECT 1 FROM plan_outcomes WHERE historical_round_id = ANY (v_ids)) THEN
    RAISE EXCEPTION 'borrar_tarjetas_de_prueba_lb: hay plan_outcomes que citan estas tarjetas (medido 0)';
  END IF;

  SELECT user_id INTO v_user FROM historical_rounds WHERE id = v_ids[1];

  DELETE FROM historical_rounds WHERE id = ANY (v_ids);
  GET DIAGNOSTICS v_borr = ROW_COUNT;
  IF v_borr <> 2 THEN
    RAISE EXCEPTION 'borrar_tarjetas_de_prueba_lb: se borraron % filas, se esperaban 2', v_borr;
  END IF;

  PERFORM calcular_indice_golfers(v_user);
END
$$;
