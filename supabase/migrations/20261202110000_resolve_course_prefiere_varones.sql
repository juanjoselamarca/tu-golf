-- «FedeGolf manda» (LB-21, M2). Plan: .claude/planes/lb21-fedegolf-canonica.md.
--
-- Tras 20261202100000_fedegolf_manda_canonicidad, en Los Leones, La Dehesa y Lomas las fichas FedeGolf VARONES y DAMAS
-- quedan activas y sin canónica, con el mismo nombre salvo el marcador de género. Cuando `resolve_and_link_course`
-- recibe un nombre sin género y el jugador no tiene género conocido, las dos empatan en todos los criterios del
-- ORDER BY y gana la de menor `id` (un uuid): azar estable, no una regla de golf.
--
-- Qué cambia: el género es el del jugador o, si no hay, el marcador del nombre externo («… (DAMAS)»), igual que
-- findBestCourseMatch. En los tres ORDER BY (A0, A1, B):
--   · Con género: sigue ganando la ficha de su género (primer criterio, sin cambio).
--   · Sin género: la DAMAS va detrás justo después (una DAMAS verificada no le gana a una VARONES sin verificar), y
--     `(genero_norm = 'V') DESC` antes de `id` desempata el resto. Gana VARONES, la ficha a la que M1 redirige la
--     manual (misma elección en ambos caminos).
--   · Canchas sin variantes de género (genero_norm = 'X'): sin cambio.
-- Y tras redirigir a la canónica (la manual archivada apunta a la VARONES): si el jugador es de damas y esa VARONES
-- tiene su DAMAS (mismo nombre_canonico y club FedeGolf, sin redirigir), se devuelve la DAMAS. Misma regla que el
-- matcher TS (findBestCourseMatch con género).
-- Solo redefine la función, con los mismos privilegios (se declaran al final). No toca datos.
-- Rollback: supabase/migrations/rollback/20261202_resolve_course_prefiere_varones_rollback.sql

CREATE OR REPLACE FUNCTION public.resolve_and_link_course(p_course_name text, p_par_per_hole jsonb DEFAULT NULL::jsonb, p_similarity_threshold real DEFAULT 0.8, p_genero text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_canon text;          -- forma ordenada (primario)
  v_canon_sorted text;   -- forma alfabética (fallback)
  v_gender text;   -- 'V' | 'D' | NULL
  v_exact_order boolean := false;  -- true sólo si el match vino de A0 (orden exacto)
  v_match_id uuid;
  v_match_score real;
  v_holes_count int;
  v_par_total int;
  v_new_course_id uuid;
  v_created boolean := false;
  v_populated boolean := false;
  v_invalid_count int;
BEGIN
  IF p_course_name IS NULL
     OR trim(p_course_name) = ''
     OR lower(trim(p_course_name)) = 'cancha desconocida' THEN
    RETURN jsonb_build_object('course_id', null, 'course_created', false,
                              'holes_populated', false, 'match_score', null);
  END IF;

  -- Degradación OCR: pares no-enteros ("4.0", "null", "") → ignorar pares (match-only).
  IF p_par_per_hole IS NOT NULL THEN
    SELECT COUNT(*) INTO v_invalid_count
    FROM jsonb_each_text(p_par_per_hole) AS j(k, val)
    WHERE val IS NULL OR val !~ '^\d+$';
    IF v_invalid_count > 0 THEN
      p_par_per_hole := NULL;
    END IF;
  END IF;

  -- Género del jugador → norma del catálogo (V/D). Acepta M/F, masculino/femenino, V/D.
  v_gender := CASE upper(coalesce(p_genero, ''))
    WHEN 'M' THEN 'V' WHEN 'MASCULINO' THEN 'V' WHEN 'V' THEN 'V'
    WHEN 'F' THEN 'D' WHEN 'FEMENINO' THEN 'D' WHEN 'D' THEN 'D'
    ELSE NULL END;
  -- Sin género del jugador: el marcador del nombre externo, la misma palabra que reconoce courseGenderMarker
  -- (src/golf/courses/course-name.ts). Misma prioridad que findBestCourseMatch: jugador > marcador > VARONES.
  IF v_gender IS NULL THEN
    v_gender := CASE WHEN p_course_name ~* '\mdamas\M' THEN 'D'
                     WHEN p_course_name ~* '\m(varones|caballeros)\M' THEN 'V' END;
  END IF;

  v_canon := course_name_canonical_ordered(p_course_name);
  v_canon_sorted := course_name_canonical(p_course_name);
  IF v_canon = '' THEN
    RETURN jsonb_build_object('course_id', null, 'course_created', false,
                              'holes_populated', false, 'match_score', null);
  END IF;

  -- (A0) Match primario: igualdad canónica ORDENADA (respeta orden del loop),
  --      preferir género → oficial → verificada → estable.
  SELECT id, 1.0 INTO v_match_id, v_match_score
  FROM courses
  WHERE course_name_canonical_ordered(nombre) = v_canon
  ORDER BY
    (v_gender IS NOT NULL AND genero_norm = v_gender) DESC,
    (v_gender IS NULL AND genero_norm = 'D') ASC,  -- sin género: VARONES antes que DAMAS (LB-21)
    (fuente = 'fedegolf') DESC,
    (datos_verificados IS TRUE) DESC,
    (genero_norm = 'V') DESC,  -- sin género del jugador o empate V/D: VARONES (LB-21)
    id
  LIMIT 1;
  IF v_match_id IS NOT NULL THEN v_exact_order := true; END IF;

  -- (A1) Fallback insensible al orden: igualdad canónica ALFABÉTICA. Cubre
  --      convención de nombre distinta cuando el orden exacto no está en catálogo.
  IF v_match_id IS NULL THEN
    SELECT id, 0.95 INTO v_match_id, v_match_score
    FROM courses
    WHERE course_name_canonical(nombre) = v_canon_sorted
    ORDER BY
      (v_gender IS NOT NULL AND genero_norm = v_gender) DESC,
      (v_gender IS NULL AND genero_norm = 'D') ASC,  -- sin género: VARONES antes que DAMAS (LB-21)
      (fuente = 'fedegolf') DESC,
      (datos_verificados IS TRUE) DESC,
      (genero_norm = 'V') DESC,  -- sin género del jugador o empate V/D: VARONES (LB-21)
      id
    LIMIT 1;
  END IF;

  -- (B) Fallback typos: similitud trigram sobre la forma alfabética.
  IF v_match_id IS NULL THEN
    SELECT id, similarity(course_name_canonical(nombre), v_canon_sorted)
    INTO v_match_id, v_match_score
    FROM courses
    WHERE similarity(course_name_canonical(nombre), v_canon_sorted) >= p_similarity_threshold
    ORDER BY
      similarity(course_name_canonical(nombre), v_canon_sorted) DESC,
      (v_gender IS NOT NULL AND genero_norm = v_gender) DESC,
      (v_gender IS NULL AND genero_norm = 'D') ASC,  -- sin género: VARONES antes que DAMAS (LB-21)
      (fuente = 'fedegolf') DESC,
      (genero_norm = 'V') DESC,  -- sin género del jugador o empate V/D: VARONES (LB-21)
      id
    LIMIT 1;
  END IF;

  -- Hay match → poblar pares si la ficha estaba vacía, y devolver.
  IF v_match_id IS NOT NULL THEN
    -- Redirigir a la ficha canónica si existe (dedup).
    v_match_id := COALESCE((SELECT canonical_course_id FROM courses WHERE id = v_match_id), v_match_id);

    -- La redirección apunta a la VARONES (FedeGolf manda, LB-21). Jugadora con DAMAS del mismo recorrido → su DAMAS.
    IF v_gender = 'D' THEN
      v_match_id := COALESCE((
        SELECT d.id
        FROM courses v
        JOIN courses d ON d.nombre_canonico = v.nombre_canonico
                      AND d.fedegolf_club_id IS NOT DISTINCT FROM v.fedegolf_club_id
                      AND d.genero_norm = 'D'
                      AND d.canonical_course_id IS NULL
                      AND d.activa IS NOT FALSE
        WHERE v.id = v_match_id AND v.genero_norm = 'V'
        ORDER BY d.id
        LIMIT 1), v_match_id);
    END IF;

    -- Poblar pares SÓLO en match de orden exacto (A0): un match alfabético (A1,
    -- orden de loop distinto) o trigram (B) tiene pares hoyo-a-hoyo que NO alinean
    -- con la ficha destino → poblar metería el back-9 equivocado (bug I1).
    IF v_exact_order AND p_par_per_hole IS NOT NULL THEN
      SELECT COUNT(*) INTO v_holes_count FROM course_holes WHERE course_id = v_match_id;
      IF v_holes_count = 0 THEN
        INSERT INTO course_holes (course_id, numero, par)
        SELECT v_match_id, (k::int), (val::int)
        FROM jsonb_each_text(p_par_per_hole) AS j(k, val);
        v_populated := true;
        UPDATE courses
          SET par_total = (SELECT SUM(par) FROM course_holes WHERE course_id = v_match_id)
          WHERE id = v_match_id;
      END IF;
    END IF;

    RETURN jsonb_build_object('course_id', v_match_id, 'course_created', false,
                              'holes_populated', v_populated, 'match_score', v_match_score);
  END IF;

  -- Sin match y sin pares → no se crea; la ronda queda con course_name texto.
  IF p_par_per_hole IS NULL THEN
    RETURN jsonb_build_object('course_id', null, 'course_created', false,
                              'holes_populated', false, 'match_score', v_match_score);
  END IF;

  -- Sin match y CON pares → crear cancha user_added (auto-ingesta).
  SELECT SUM((val)::int) INTO v_par_total
  FROM jsonb_each_text(p_par_per_hole) AS j(k, val);

  BEGIN
    INSERT INTO courses (nombre, par_total, fuente, activa, pais)
    VALUES (p_course_name, v_par_total, 'user_added', true, 'CL')
    RETURNING id INTO v_new_course_id;
    v_created := true;
  EXCEPTION WHEN unique_violation THEN
    SELECT id INTO v_new_course_id FROM courses
    WHERE lower(nombre) = lower(p_course_name) AND fuente = 'user_added'
    LIMIT 1;
    IF v_new_course_id IS NULL THEN
      RAISE EXCEPTION 'resolve_and_link_course: race recovery failed for course %', p_course_name;
    END IF;
  END;

  IF v_created THEN
    INSERT INTO course_holes (course_id, numero, par)
    SELECT v_new_course_id, (k::int), (val::int)
    FROM jsonb_each_text(p_par_per_hole) AS j(k, val);
    v_populated := true;
  END IF;

  RETURN jsonb_build_object('course_id', v_new_course_id, 'course_created', v_created,
                            'holes_populated', v_populated, 'match_score', null);
END;
$function$;

-- Privilegios: los mismos de antes (CREATE OR REPLACE los conserva; se declaran para que se lean acá).
REVOKE ALL ON FUNCTION public.resolve_and_link_course(text, jsonb, real, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.resolve_and_link_course(text, jsonb, real, text) TO authenticated, service_role;
