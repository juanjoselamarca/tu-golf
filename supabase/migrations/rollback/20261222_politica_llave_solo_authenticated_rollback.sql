-- Rollback de 20261222120000_politica_llave_solo_authenticated: vuelve a la policy TO public de 20261220120000.
DROP POLICY IF EXISTS "Authenticated read tournament_bracket_matches" ON public.tournament_bracket_matches;
DROP POLICY IF EXISTS "Public read tournament_bracket_matches" ON public.tournament_bracket_matches;
CREATE POLICY "Public read tournament_bracket_matches" ON public.tournament_bracket_matches
  AS PERMISSIVE FOR SELECT TO public USING (true);
