-- Los Leones: stroke index de VARONES y yardas según la TARJETA FÍSICA del club (foto de Juanjo, inbox 10-dic-2026,
-- reporte bbed6ff1). Decisión de Juanjo para el LB Open (12-dic): «la tarjeta del club manda». Es la excepción
-- explícita a la regla «FedeGolf manda» (1-dic) para esta cancha.
--
-- Qué había (FedeGolf, sync 2026-04-10):
--   · VARONES: otro orden de SI en 9 de 18 hoyos (2, 4, 5, 7, 8, 9, 10, 15, 18) (hoyo 4 = SI 1 y hoyo 5 = SI 11; en la tarjeta, hoyo 5 = SI 1 y
--     hoyo 4 = SI 3). En la ida era casi el orden de damas: un error de carga en FedeGolf.
--   · DAMAS: el SI ya coincide hoyo a hoyo con la tarjeta (columna HDCP de los rojos): no se toca.
--   · Yardas antiguas en 6 hoyos (4, 6, 7, 9, 12, 15) y sin yardas de rojo.
-- Qué NO cambia: par (igual en la tarjeta) ni course rating/slope (la tarjeta no los trae; siguen los de FedeGolf).
-- El sync de FedeGolf (scripts/fedegolf-sync.ts) no escribe course_holes: no pisa esta corrección.
-- Torneos y rondas leen el SI en vivo de course_holes (rondas_libres.si_course_id guarda el id de la carta, no los
-- valores). Lo único que queda firmado con el SI viejo es el neto/puntos de un score de torneo ya anotado
-- (src/app/api/game/actions.ts): aplicar esta migración ANTES de anotar scores del LB Open, pruebas incluidas.
--
-- Totales de la tarjeta (verificados): negras 3634 + 3524 = 7158 · azul 3451 + 3376 = 6827 ·
-- blanco 3233 + 3184 = 6417 · rojo 2913 + 2871 = 5784.

DO $$
DECLARE
  v_varones CONSTANT uuid := 'b1b6ba60-18f0-48a8-97c2-ef10e25fbe26';
  v_damas   CONSTANT uuid := '348ce623-f548-4605-b050-5f8d1e02981b';
  n int;
BEGIN
  -- Una base sin el catálogo (el Postgres vacío del check de esquema, una base local) no tiene estas canchas: nada que hacer.
  IF NOT EXISTS (SELECT 1 FROM courses WHERE id = v_varones) AND NOT EXISTS (SELECT 1 FROM courses WHERE id = v_damas) THEN
    RAISE NOTICE 'Los Leones no está en esta base: se omite';
    RETURN;
  END IF;

  SELECT count(*) INTO n FROM course_holes WHERE course_id = v_varones;
  IF n <> 18 THEN RAISE EXCEPTION 'Los Leones VARONES: se esperaban 18 hoyos, hay %', n; END IF;
  SELECT count(*) INTO n FROM course_holes WHERE course_id = v_damas;
  IF n <> 18 THEN RAISE EXCEPTION 'Los Leones DAMAS: se esperaban 18 hoyos, hay %', n; END IF;

  -- numero, par, SI varones, SI damas, negras, azul, blanco, rojo (tarjeta del club)
  CREATE TEMP TABLE tarjeta_leones (numero int, par int, si_varones int, si_damas int, negras int, azul int, blanco int, rojo int) ON COMMIT DROP;
  INSERT INTO tarjeta_leones VALUES
    ( 1, 4, 13, 11, 369, 369, 349, 313),
    ( 2, 4,  5,  7, 447, 409, 365, 336),
    ( 3, 3, 15, 15, 189, 189, 178, 140),
    ( 4, 5,  3,  1, 575, 540, 514, 488),
    ( 5, 4,  1, 13, 465, 408, 364, 312),
    ( 6, 3, 17, 17, 181, 181, 165, 162),
    ( 7, 4,  7,  3, 436, 403, 382, 352),
    ( 8, 4, 11,  9, 407, 407, 392, 325),
    ( 9, 5,  9,  5, 565, 545, 524, 485),
    (10, 4, 14, 14, 363, 337, 325, 289),
    (11, 3, 16, 18, 190, 190, 178, 154),
    (12, 4,  6,  6, 393, 378, 350, 316),
    (13, 4,  2,  2, 470, 438, 393, 343),
    (14, 3, 18, 16, 165, 165, 151, 135),
    (15, 4, 12,  4, 415, 395, 380, 365),
    (16, 4,  4,  8, 445, 433, 411, 359),
    (17, 5,  8, 10, 541, 529, 509, 447),
    (18, 5, 10, 12, 542, 511, 487, 463);

  -- La tarjeta tiene que ser coherente consigo misma antes de escribir nada.
  IF (SELECT sum(negras) FROM tarjeta_leones) <> 7158 OR (SELECT sum(azul) FROM tarjeta_leones) <> 6827
     OR (SELECT sum(blanco) FROM tarjeta_leones) <> 6417 OR (SELECT sum(rojo) FROM tarjeta_leones) <> 5784 THEN
    RAISE EXCEPTION 'Los Leones: los totales de yardas no cuadran con la tarjeta';
  END IF;
  IF (SELECT count(DISTINCT si_varones) FROM tarjeta_leones WHERE si_varones BETWEEN 1 AND 18) <> 18
     OR (SELECT count(DISTINCT si_damas) FROM tarjeta_leones WHERE si_damas BETWEEN 1 AND 18) <> 18 THEN
    RAISE EXCEPTION 'Los Leones: el SI de la tarjeta no es una permutación de 1..18';
  END IF;
  -- El par de la base ya es el de la tarjeta, y el SI de damas también: si no, algo cambió y hay que mirarlo.
  IF EXISTS (SELECT 1 FROM course_holes h JOIN tarjeta_leones t USING (numero)
             WHERE h.course_id IN (v_varones, v_damas) AND h.par IS DISTINCT FROM t.par) THEN
    RAISE EXCEPTION 'Los Leones: el par de la base no coincide con la tarjeta';
  END IF;
  IF EXISTS (SELECT 1 FROM course_holes h JOIN tarjeta_leones t USING (numero)
             WHERE h.course_id = v_damas AND h.stroke_index IS DISTINCT FROM t.si_damas) THEN
    RAISE EXCEPTION 'Los Leones DAMAS: el SI de la base no coincide con la tarjeta';
  END IF;

  UPDATE course_holes h
     SET stroke_index = CASE WHEN h.course_id = v_varones THEN t.si_varones ELSE h.stroke_index END,
         yardaje_negras = t.negras,
         yardaje_azul = t.azul,
         yardaje_blanco = t.blanco,
         yardaje_rojo = t.rojo,
         fuente_yardaje = 'tarjeta del club (foto 10-dic-2026)',
         yardaje_verificado_at = now()
    FROM tarjeta_leones t
   WHERE h.course_id IN (v_varones, v_damas) AND h.numero = t.numero;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 36 THEN RAISE EXCEPTION 'Los Leones: se esperaban 36 hoyos actualizados, fueron %', n; END IF;

  UPDATE courses SET si_verificado = true, updated_at = now() WHERE id IN (v_varones, v_damas);

  -- Largo total de cada tee según la tarjeta (dorado no está en la tarjeta: no se toca).
  UPDATE course_tees SET yardaje_total = x.yardas, total_yards = x.yardas, total_meters = round(x.yardas * 0.9144)
    FROM (VALUES ('negras', 7158), ('azul', 6827), ('blanco', 6417), ('rojo', 5784)) AS x(nombre, yardas)
   WHERE course_tees.course_id IN (v_varones, v_damas) AND course_tees.nombre = x.nombre;
  GET DIAGNOSTICS n = ROW_COUNT;
  -- negras, azul, blanco y rojo de VARONES + rojo de DAMAS.
  IF n <> 5 THEN RAISE EXCEPTION 'Los Leones: se esperaban 5 tees actualizados, fueron %', n; END IF;

  -- Comprobación final: el SI de varones quedó como la tarjeta.
  IF EXISTS (SELECT 1 FROM course_holes h JOIN tarjeta_leones t USING (numero)
             WHERE h.course_id = v_varones AND h.stroke_index IS DISTINCT FROM t.si_varones) THEN
    RAISE EXCEPTION 'Los Leones VARONES: el SI no quedó como la tarjeta';
  END IF;
END $$;
