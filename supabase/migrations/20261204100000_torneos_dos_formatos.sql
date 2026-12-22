-- Torneo dos formatos (LB Open, jue 10-dic-2026): dos torneos normales del mismo organizador que se juegan juntos y
-- comparten una PORTADA (/evento/[slug]) con un botón por torneo. Lo único nuevo es el vínculo; cada torneo sigue con
-- su inscripción, leaderboard y tarjetas.
--
-- Modelo: una fila por evento, con su propio slug (estable aunque cambie el orden: es el link que va por WhatsApp),
-- su nombre y el ORDEN EXPLÍCITO (torneo_primero arriba, torneo_segundo abajo). Se eligió tabla y no una columna
-- «hermano» en tournaments porque esa columna obliga a mantener dos filas simétricas y deja el orden implícito.
--   · FKs ON DELETE CASCADE: si se borra uno de los dos torneos, el evento deja de existir (sin el otro no hay portada).
--   · Un torneo está en a lo más UN evento: UNIQUE por columna + trigger para el cruce (primero en uno, segundo en otro).
--   · El trigger exige además que los dos torneos sean de organizer_id (también para service_role).
--
-- RLS:
--   · SELECT: la fila se ve si quien consulta puede LEER los dos torneos. El EXISTS sobre
--     tournaments corre con la RLS de tournaments («Torneos publicos» = open/in_progress/closed/published, la misma
--     lista que TORNEO_VISIBLE_PUBLICO_STATUSES en src/golf/tournament-status.ts; «Organizador ve sus torneos»).
--     Así el anónimo ve la portada solo con los dos torneos públicos y el organizador la ve siempre. Sin duplicar
--     la lista de status acá.
--   · INSERT/UPDATE/DELETE: solo filas propias (organizer_id = auth.uid()); anon no tiene GRANT de escritura.
--
-- Aditiva. El código tolera la tabla ausente (sin vínculo) mientras la migración espera aprobación.
-- Idempotente. Rollback: supabase/migrations/rollback/20261204_torneos_dos_formatos_rollback.sql

CREATE TABLE IF NOT EXISTS public.torneos_dos_formatos (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  slug text NOT NULL,
  nombre text NOT NULL,
  organizer_id uuid NOT NULL,
  torneo_primero uuid NOT NULL,
  torneo_segundo uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT torneos_dos_formatos_pkey PRIMARY KEY (id),
  CONSTRAINT torneos_dos_formatos_slug_key UNIQUE (slug),
  CONSTRAINT torneos_dos_formatos_primero_key UNIQUE (torneo_primero),
  CONSTRAINT torneos_dos_formatos_segundo_key UNIQUE (torneo_segundo),
  CONSTRAINT torneos_dos_formatos_distintos_check CHECK (torneo_primero <> torneo_segundo),
  CONSTRAINT torneos_dos_formatos_slug_check CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 90),
  CONSTRAINT torneos_dos_formatos_nombre_check CHECK (char_length(btrim(nombre)) BETWEEN 1 AND 80),
  CONSTRAINT torneos_dos_formatos_organizer_id_fkey FOREIGN KEY (organizer_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
  CONSTRAINT torneos_dos_formatos_torneo_primero_fkey FOREIGN KEY (torneo_primero) REFERENCES public.tournaments(id) ON DELETE CASCADE,
  CONSTRAINT torneos_dos_formatos_torneo_segundo_fkey FOREIGN KEY (torneo_segundo) REFERENCES public.tournaments(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS torneos_dos_formatos_organizer_idx ON public.torneos_dos_formatos (organizer_id);

-- ── Coherencia del vínculo (corre también para service_role) ────────────────────────────────────────────────────
-- SECURITY DEFINER: ve todas las filas aunque la RLS de SELECT le esconda al invocador un evento ajeno.
CREATE OR REPLACE FUNCTION public.torneos_dos_formatos_coherencia()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  -- Los BEFORE ROW corren antes del WITH CHECK de la RLS: sin esto, un organizer_id ajeno pasaría la propiedad
  -- y el error (23505 vs 42501) revelaría vínculos ajenos. service_role (auth.uid() NULL) sigue pasando.
  IF auth.uid() IS NOT NULL AND NEW.organizer_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Solo el organizador vincula sus torneos'
      USING ERRCODE = '42501', HINT = 'torneo_ajeno';
  END IF;
  -- Propiedad antes que «ya vinculado»: un torneo ajeno da 403 antes que 409.
  IF (SELECT count(*) FROM public.tournaments t
      WHERE t.id IN (NEW.torneo_primero, NEW.torneo_segundo) AND t.organizer_id = NEW.organizer_id) <> 2 THEN
    RAISE EXCEPTION 'Solo se vinculan dos torneos del mismo organizador'
      USING ERRCODE = '42501', HINT = 'torneo_ajeno';
  END IF;
  -- Serializa vínculos concurrentes que comparten un torneo: (A,B) y (B,C) desde dos pestañas no ven la fila
  -- de la otra transacción y los UNIQUE por columna no cubren el cruce. Orden fijo (menor, mayor) = sin deadlock.
  PERFORM pg_advisory_xact_lock(hashtextextended(LEAST(NEW.torneo_primero, NEW.torneo_segundo)::text, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended(GREATEST(NEW.torneo_primero, NEW.torneo_segundo)::text, 0));
  IF EXISTS (
    SELECT 1 FROM public.torneos_dos_formatos e
    WHERE e.id <> NEW.id
      AND (e.torneo_primero IN (NEW.torneo_primero, NEW.torneo_segundo)
           OR e.torneo_segundo IN (NEW.torneo_primero, NEW.torneo_segundo))
  ) THEN
    RAISE EXCEPTION 'Ese torneo ya se juega junto a otro'
      USING ERRCODE = '23505', HINT = 'torneo_ya_vinculado';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.torneos_dos_formatos_coherencia() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS torneos_dos_formatos_coherencia ON public.torneos_dos_formatos;
CREATE TRIGGER torneos_dos_formatos_coherencia
  BEFORE INSERT OR UPDATE ON public.torneos_dos_formatos
  FOR EACH ROW EXECUTE FUNCTION public.torneos_dos_formatos_coherencia();

-- ── RLS ─────────────────────────────────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.torneos_dos_formatos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Dos formatos visibles con sus dos torneos" ON public.torneos_dos_formatos;
CREATE POLICY "Dos formatos visibles con sus dos torneos" ON public.torneos_dos_formatos
  FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM public.tournaments t WHERE t.id = torneo_primero)
    AND EXISTS (SELECT 1 FROM public.tournaments t WHERE t.id = torneo_segundo)
  );

DROP POLICY IF EXISTS "Organizador crea sus dos formatos" ON public.torneos_dos_formatos;
CREATE POLICY "Organizador crea sus dos formatos" ON public.torneos_dos_formatos
  FOR INSERT
  WITH CHECK (organizer_id = auth.uid());

DROP POLICY IF EXISTS "Organizador edita sus dos formatos" ON public.torneos_dos_formatos;
CREATE POLICY "Organizador edita sus dos formatos" ON public.torneos_dos_formatos
  FOR UPDATE
  USING (organizer_id = auth.uid())
  WITH CHECK (organizer_id = auth.uid());

DROP POLICY IF EXISTS "Organizador borra sus dos formatos" ON public.torneos_dos_formatos;
CREATE POLICY "Organizador borra sus dos formatos" ON public.torneos_dos_formatos
  FOR DELETE
  USING (organizer_id = auth.uid());

-- ── Privilegios (privado por defecto: se otorga solo lo que la app usa) ─────────────────────────────────────────
REVOKE ALL ON TABLE public.torneos_dos_formatos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.torneos_dos_formatos TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.torneos_dos_formatos TO authenticated;
GRANT ALL ON TABLE public.torneos_dos_formatos TO service_role;
