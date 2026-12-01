-- Rollback de 20261202100000_fedegolf_manda_canonicidad.sql: vuelve a la canonicidad del dedup de jun-2026
-- (la manual mixta canónica; las FedeGolf V/D redirigidas a ella e inactivas) y quita los dos CHECK.
-- Los torneos o rondas creados sobre una ficha FedeGolf mientras estuvo activa siguen funcionando: ningún lector de
-- torneo ni de ronda filtra `activa`.

ALTER TABLE public.courses DROP CONSTRAINT IF EXISTS courses_fedegolf_no_se_redirige;
ALTER TABLE public.courses DROP CONSTRAINT IF EXISTS courses_redirigida_inactiva;

UPDATE public.courses SET canonical_course_id = NULL, activa = true, updated_at = now()
 WHERE id IN ('8f64cd3a-daed-4d97-98e9-7f8ef9552f2d', '8fb8c2ce-a8ec-4938-bc05-e77e2dcb2281', 'dff847e1-34d9-4805-85a7-01ec3e554f65');

UPDATE public.courses SET canonical_course_id = '8f64cd3a-daed-4d97-98e9-7f8ef9552f2d', activa = false, updated_at = now()
 WHERE id IN ('b1b6ba60-18f0-48a8-97c2-ef10e25fbe26', '348ce623-f548-4605-b050-5f8d1e02981b');
UPDATE public.courses SET canonical_course_id = '8fb8c2ce-a8ec-4938-bc05-e77e2dcb2281', activa = false, updated_at = now()
 WHERE id IN ('01a0ec3f-5ce9-4eb8-8c40-f4e481ec871a', '785378dc-ec4f-4252-8e99-3b6a70e7a001');
UPDATE public.courses SET canonical_course_id = 'dff847e1-34d9-4805-85a7-01ec3e554f65', activa = false, updated_at = now()
 WHERE id IN ('b4bca060-49db-4a2a-924c-862754854a20', 'f076395b-0e08-453b-843e-ac1dbfa12af6');
