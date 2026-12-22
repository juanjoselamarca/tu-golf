-- La policy de lectura de tournament_bracket_matches (20261220120000) se creó TO public, pero anon no tiene GRANT en
-- la tabla: solo authenticated la lee. La policy abría a anon algo que el GRANT cerraba, y el canario de prod
-- rls-public-read lo marcó (anon alcanza una policy sin filtro en una tabla que no es catálogo ni vista pública).
-- Sin cambio de acceso real: la policy queda alineada con el GRANT, TO authenticated.
-- Rollback: supabase/migrations/rollback/20261222_politica_llave_solo_authenticated_rollback.sql

DROP POLICY IF EXISTS "Public read tournament_bracket_matches" ON public.tournament_bracket_matches;
DROP POLICY IF EXISTS "Authenticated read tournament_bracket_matches" ON public.tournament_bracket_matches;
CREATE POLICY "Authenticated read tournament_bracket_matches" ON public.tournament_bracket_matches
  AS PERMISSIVE FOR SELECT TO authenticated USING (true);
