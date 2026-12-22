-- «FedeGolf manda» (regla de Juanjo, 1-dic-2026: «la de la fedegolf manda. esto es regla para todas las canchas que
-- estén con información en fedegolf»). LB Open 10-dic (LB-21), plan Fable en .claude/planes/lb21-fedegolf-canonica.md.
--
-- El dedup de jun-2026 (spec 2026-06-10 §3) dejó como canónica la ficha MANUAL mixta en 3 clubes y redirigió y desactivó
-- sus fichas FedeGolf VARONES/DAMAS. A la manual le corrigió los ratings, pero NO el SI ni el par por hoyo:
--   · Los Leones: SI distinto en 14 de 18 hoyos (hoyo 1 = 17 manual / 13 V / 11 D).
--   · La Dehesa: el par por hoyo de la manual repite la ida en la vuelta (435443454 ×2); FedeGolf: 543444435 444354435.
--   · Lomas de La Dehesa: SI distinto.
-- Además, el selector (CourseSelector, `.eq('activa', true)`) no deja crear un torneo sobre la carta FedeGolf.
--
-- Qué cambia (solo `courses`; no toca course_holes, course_tees, rondas ni historical_rounds):
--   · Las 6 fichas FedeGolf quedan activas y sin canónica.
--   · Las 3 manuales quedan inactivas y redirigidas a la VARONES de su club (ficha de archivo). Sus rondas históricas
--     siguen apuntándolas, con el SI y los ratings con que se jugaron.
--   · CHECK courses_fedegolf_no_se_redirige: una ficha FedeGolf nunca se redirige (blinda contra un dedup que la
--     vuelva a invertir).
--   · CHECK courses_redirigida_inactiva: una ficha redirigida no se ofrece en el selector.
--
-- En una base vacía (CI esquema), las 9 filas no existen: solo se crean los CHECK.
-- Idempotente. Rollback: supabase/migrations/rollback/20261202_fedegolf_manda_canonicidad_rollback.sql

DO $$
DECLARE
  -- manual → (varones, damas)
  v_clubes CONSTANT uuid[][] := ARRAY[
    ARRAY['8f64cd3a-daed-4d97-98e9-7f8ef9552f2d', 'b1b6ba60-18f0-48a8-97c2-ef10e25fbe26', '348ce623-f548-4605-b050-5f8d1e02981b']::uuid[],
    ARRAY['8fb8c2ce-a8ec-4938-bc05-e77e2dcb2281', '01a0ec3f-5ce9-4eb8-8c40-f4e481ec871a', '785378dc-ec4f-4252-8e99-3b6a70e7a001']::uuid[],
    ARRAY['dff847e1-34d9-4805-85a7-01ec3e554f65', 'b4bca060-49db-4a2a-924c-862754854a20', 'f076395b-0e08-453b-843e-ac1dbfa12af6']::uuid[]
  ];
  v_todas uuid[];
  v_existen integer;
  v_id uuid;
  i integer;
BEGIN
  SELECT array_agg(x) INTO v_todas FROM unnest(v_clubes) AS x;
  SELECT count(*) INTO v_existen FROM public.courses WHERE id = ANY (v_todas);

  IF v_existen = 0 THEN
    RAISE NOTICE 'fedegolf_manda_canonicidad: base sin estas canchas, solo se crean los CHECK';
    RETURN;
  END IF;
  IF v_existen <> 9 THEN
    RAISE EXCEPTION 'fedegolf_manda_canonicidad: se esperaban 9 fichas y hay %', v_existen;
  END IF;

  -- Precondiciones de las 6 FedeGolf: fuente, 18 hoyos y SI que es permutación de 1..18.
  FOR i IN 1..3 LOOP
    FOREACH v_id IN ARRAY ARRAY[v_clubes[i][2], v_clubes[i][3]] LOOP
      IF NOT EXISTS (SELECT 1 FROM public.courses WHERE id = v_id AND fuente = 'fedegolf') THEN
        RAISE EXCEPTION 'fedegolf_manda_canonicidad: % no es una ficha fedegolf', v_id;
      END IF;
      IF (SELECT count(*) FROM public.course_holes WHERE course_id = v_id) <> 18
         OR (SELECT count(DISTINCT stroke_index) FROM public.course_holes
              WHERE course_id = v_id AND stroke_index BETWEEN 1 AND 18) <> 18 THEN
        RAISE EXCEPTION 'fedegolf_manda_canonicidad: % no tiene 18 hoyos con SI 1..18', v_id;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.course_tees WHERE course_id = v_id) THEN
        RAISE EXCEPTION 'fedegolf_manda_canonicidad: % no tiene tees', v_id;
      END IF;
    END LOOP;
  END LOOP;

  -- Los CHECK de abajo tienen que poder crearse: ninguna OTRA ficha puede violarlos. Se comprueba antes de tocar datos.
  IF EXISTS (SELECT 1 FROM public.courses
              WHERE canonical_course_id IS NOT NULL AND id <> ALL (v_todas)
                AND (fuente = 'fedegolf' OR activa IS DISTINCT FROM false)) THEN
    RAISE EXCEPTION 'fedegolf_manda_canonicidad: hay otra ficha redirigida que viola los CHECK (fedegolf o activa)';
  END IF;

  -- Primero se liberan las FedeGolf y después se redirigen las manuales: nunca queda una cadena entremedio.
  UPDATE public.courses SET canonical_course_id = NULL, activa = true, updated_at = now()
   WHERE id = ANY (SELECT unnest(ARRAY[v_clubes[1][2], v_clubes[1][3], v_clubes[2][2], v_clubes[2][3], v_clubes[3][2], v_clubes[3][3]]))
     AND (canonical_course_id IS NOT NULL OR activa IS DISTINCT FROM true);
  FOR i IN 1..3 LOOP
    UPDATE public.courses SET canonical_course_id = v_clubes[i][2], activa = false, updated_at = now()
     WHERE id = v_clubes[i][1]
       AND (canonical_course_id IS DISTINCT FROM v_clubes[i][2] OR activa IS DISTINCT FROM false);
  END LOOP;

  -- Postcondición: ninguna ficha redirigida apunta a otra redirigida.
  IF EXISTS (SELECT 1 FROM public.courses a JOIN public.courses b ON b.id = a.canonical_course_id
              WHERE b.canonical_course_id IS NOT NULL) THEN
    RAISE EXCEPTION 'fedegolf_manda_canonicidad: quedó una cadena de canónicas';
  END IF;
END $$;

ALTER TABLE public.courses DROP CONSTRAINT IF EXISTS courses_fedegolf_no_se_redirige;
ALTER TABLE public.courses
  ADD CONSTRAINT courses_fedegolf_no_se_redirige CHECK (fuente IS DISTINCT FROM 'fedegolf' OR canonical_course_id IS NULL);
ALTER TABLE public.courses DROP CONSTRAINT IF EXISTS courses_redirigida_inactiva;
ALTER TABLE public.courses
  ADD CONSTRAINT courses_redirigida_inactiva CHECK (canonical_course_id IS NULL OR activa = false);
