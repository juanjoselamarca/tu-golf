-- Dos fichas FedeGolf de DAMAS con hoyos de otro nueve (auditoría del 18-dic-2026, crear torneo v4 PR 6).
--
-- Un nueve físico es el mismo en todas las combinaciones que lo juegan y no cambia por género (su par hoyo a hoyo es
-- uno solo; el orden de su SI, uno por género). La auditoría (src/golf/courses/combinaciones-coherentes.ts, sobre las
-- 132 fichas FedeGolf activas de prod) encontró dos fichas de damas que no calzan:
--
-- 1. «C.G. Rocas De Santo Domingo - Blanca - Azul (DAMAS)» (9ef9df53): los 18 hoyos (par y SI) son los de Roja + Blanca,
--    copiados de «Roja - Blanca (DAMAS)». Debe ser Blanca de ida + Azul de vuelta, como su gemela de varones y como
--    Blanca y Azul aparecen en las otras 5 combinaciones de damas («Blanca - Roja», «Roja - Azul», …). En Rocas el SI de
--    damas es el mismo que el de varones en los 3 nueves, así que la ficha queda hoyo a hoyo igual a la de varones.
-- 2. «C.G. Las Brisas De Santo Domingo - Norte - Este (DAMAS)» (dce8a8e1): el par de los hoyos 10-18 es el de Este,
--    pero el SI es el del nueve Sur. Se deja el SI de Este, el mismo de «Sur - Este (DAMAS)» y de la gemela de varones.
--
-- Qué NO cambia: el par total (36 + 36 en ambas), el rating/slope del tee (course_tees: es de la combinación y no se
-- puede comprobar contra otra fuente) y las yardas por hoyo (en las fichas de combinaciones de Rocas y Brisas las
-- yardas de course_holes no siguen al nueve en ningún género: es otra deuda, no de esta corrección).
-- Brisas Norte y Sur tienen el mismo par (444354354) y otro orden de SI, coherente en sus 8 apariciones: son dos nueves
-- distintos, no un error. Marbella tiene diferencias de SI sin mayoría clara (2 apariciones por nueve): no se toca sin
-- la tarjeta del club; queda como deuda conocida en el canario.
--
-- Uso previo (lectura de prod, 18-dic-2026): ninguna de las dos fichas tiene torneos, rondas de torneo, rondas libres
-- (course_id ni si_course_id) ni rondas históricas. Ningún score quedó calculado con los datos malos.
-- Las gemelas de varones (Rocas f3a7b550, Brisas 5b287a76) no se miran: una ronda sobre ellas solo lee los hoyos de
-- la de damas por dos caminos, y los dos quedan escritos con el id de damas, que sí se mira: la tabla de SI del match
-- (`rondas_libres.si_course_id`) y la tarjeta de una dama que entra al historial con su ficha (`fichaDelJugador` →
-- `historical_rounds.course_id`). Al 18-dic, la gemela de Brisas tiene 2 rondas libres sin damas y la de Rocas, ninguna.
-- El freno de abajo mira esas mismas cuatro tablas: torneos, rondas de torneo, rondas libres e historial.
-- El sync de FedeGolf (scripts/fedegolf-sync.ts) no escribe course_holes: no pisa esta corrección.

DO $$
DECLARE
  v_rocas  CONSTANT uuid := '9ef9df53-b38d-4b8f-9dec-3dbe904b60c0';
  v_brisas CONSTANT uuid := 'dce8a8e1-f295-4d6f-b9ca-7fb6f9e01caa';
  n int;
BEGIN
  -- Una base sin el catálogo (el Postgres vacío del check de esquema, una base local) no tiene estas fichas.
  IF NOT EXISTS (SELECT 1 FROM courses WHERE id IN (v_rocas, v_brisas)) THEN
    RAISE NOTICE 'Rocas/Brisas damas no están en esta base: se omite';
    RETURN;
  END IF;

  -- numero, par y SI correctos de cada ficha
  CREATE TEMP TABLE nueves_damas (course_id uuid, numero int, par int, si int) ON COMMIT DROP;
  INSERT INTO nueves_damas
  SELECT v_rocas, t.hn, t.hp, t.hs FROM unnest(
    ARRAY[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18],
    ARRAY[4,4,3,5,4,4,4,3,5, 4,5,4,3,4,5,4,3,4],          -- Blanca 443544435 + Azul 454345434
    ARRAY[3,13,15,9,1,11,5,17,7, 4,8,18,14,12,6,2,16,10]
  ) AS t(hn, hp, hs)
  UNION ALL
  SELECT v_brisas, t.hn, t.hp, t.hs FROM unnest(
    ARRAY[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18],
    ARRAY[4,4,4,3,5,4,3,5,4, 5,3,4,4,5,4,3,4,4],          -- Norte 444354354 + Este 534454344 (el par no cambia)
    ARRAY[15,13,3,11,9,1,17,7,5, 16,10,14,2,4,8,18,12,6]
  ) AS t(hn, hp, hs);

  -- Lo que se va a escribir tiene que ser coherente: SI = permutación de 1..18, par 72.
  IF (SELECT count(DISTINCT si) FROM nueves_damas WHERE course_id = v_rocas AND si BETWEEN 1 AND 18) <> 18
     OR (SELECT count(DISTINCT si) FROM nueves_damas WHERE course_id = v_brisas AND si BETWEEN 1 AND 18) <> 18
     OR (SELECT sum(par) FROM nueves_damas WHERE course_id = v_rocas) <> 72
     OR (SELECT sum(par) FROM nueves_damas WHERE course_id = v_brisas) <> 72 THEN
    RAISE EXCEPTION 'nueves_damas incoherente: no se escribe nada';
  END IF;

  -- Cada ficha presente tiene que tener sus 18 hoyos (si no, no es la ficha que se auditó).
  SELECT count(*) INTO n FROM course_holes WHERE course_id = v_rocas;
  IF EXISTS (SELECT 1 FROM courses WHERE id = v_rocas) AND n <> 18 THEN
    RAISE EXCEPTION 'Rocas Blanca - Azul DAMAS: se esperaban 18 hoyos, hay %', n;
  END IF;
  SELECT count(*) INTO n FROM course_holes WHERE course_id = v_brisas;
  IF EXISTS (SELECT 1 FROM courses WHERE id = v_brisas) AND n <> 18 THEN
    RAISE EXCEPTION 'Brisas Norte - Este DAMAS: se esperaban 18 hoyos, hay %', n;
  END IF;

  -- Ya corregida (la migración corrió antes): nada que hacer, aunque desde entonces se haya jugado en ellas.
  IF NOT EXISTS (
    SELECT 1 FROM course_holes h JOIN nueves_damas d ON d.course_id = h.course_id AND d.numero = h.numero
     WHERE h.par IS DISTINCT FROM d.par OR h.stroke_index IS DISTINCT FROM d.si
  ) THEN
    RAISE NOTICE 'Rocas/Brisas damas ya están corregidas: se omite';
    RETURN;
  END IF;

  -- Si alguien ya jugó en estas fichas desde la auditoría, se frena: hay scores que revisar a mano antes de cambiar el SI.
  IF EXISTS (SELECT 1 FROM tournaments WHERE course_id IN (v_rocas, v_brisas))
     OR EXISTS (SELECT 1 FROM tournament_rounds WHERE course_id IN (v_rocas, v_brisas))
     OR EXISTS (SELECT 1 FROM rondas_libres WHERE course_id IN (v_rocas, v_brisas) OR si_course_id IN (v_rocas, v_brisas))
     OR EXISTS (SELECT 1 FROM historical_rounds WHERE course_id IN (v_rocas, v_brisas)) THEN
    RAISE EXCEPTION 'Una de las fichas ya tiene torneos o rondas: revisar sus scores antes de corregir los hoyos';
  END IF;

  UPDATE course_holes h
     SET par = d.par, stroke_index = d.si
    FROM nueves_damas d
   WHERE h.course_id = d.course_id AND h.numero = d.numero
     AND (h.par IS DISTINCT FROM d.par OR h.stroke_index IS DISTINCT FROM d.si);
  GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE 'hoyos corregidos: %', n;

  -- Verificación: ya no queda ningún hoyo distinto.
  IF EXISTS (
    SELECT 1 FROM course_holes h JOIN nueves_damas d ON d.course_id = h.course_id AND d.numero = h.numero
     WHERE h.par IS DISTINCT FROM d.par OR h.stroke_index IS DISTINCT FROM d.si
  ) THEN
    RAISE EXCEPTION 'quedaron hoyos sin corregir';
  END IF;
END $$;
