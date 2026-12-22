-- Rollback de 20261218183000_rocas_y_brisas_nueves_de_damas.sql: vuelve los hoyos a lo que había (lectura de prod del
-- 18-dic-2026). OJO: deja otra vez las dos fichas de damas con hoyos de otro nueve.
DO $$
BEGIN
  UPDATE course_holes h SET par = d.par, stroke_index = d.si
    FROM (
      SELECT '9ef9df53-b38d-4b8f-9dec-3dbe904b60c0'::uuid AS course_id, t.hn AS numero, t.hp AS par, t.hs AS si FROM unnest(
        ARRAY[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18],
        ARRAY[4,4,5,4,4,3,5,3,4, 4,4,3,5,4,4,4,3,5],
        ARRAY[13,9,5,11,1,17,7,15,3, 4,14,16,10,2,12,6,18,8]) AS t(hn, hp, hs)
      UNION ALL
      SELECT 'dce8a8e1-f295-4d6f-b9ca-7fb6f9e01caa'::uuid, t.hn, t.hp, t.hs FROM unnest(
        ARRAY[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18],
        ARRAY[4,4,4,3,5,4,3,5,4, 5,3,4,4,5,4,3,4,4],
        ARRAY[15,13,3,11,9,1,17,7,5, 16,2,6,12,10,14,18,4,8]) AS t(hn, hp, hs)
    ) d
   WHERE h.course_id = d.course_id AND h.numero = d.numero;
END $$;
