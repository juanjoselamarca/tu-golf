-- #777: el índice que se escribe al crear la cuenta se perdía. register/page.tsx lo manda en user_metadata.indice
-- (los plus en negativo: "+2" → -2), pero handle_new_user solo copiaba el nombre a profiles.
--
-- indice_de_metadata(meta) es la única lectura de ese metadato: la usan el trigger y la recuperación de abajo.
-- Devuelve el índice con un decimal si es un número dentro del rango WHS (−10..54, el mismo de
-- src/golf/handicap-index-range.ts) y NULL en cualquier otro caso. Nunca lanza error, aunque la API reciba
-- basura (el metadato lo escribe el cliente): un índice inválido no puede tumbar el alta de la cuenta. El CASE
-- anidado garantiza que el cast solo corre sobre texto que ya pasó la regex.
--
-- Seguridad: el usuario ya puede escribir su propio profiles.indice (GRANT UPDATE a authenticated), así que
-- tomarlo del alta no le da nada nuevo.
-- Rollback: supabase/migrations/rollback/20261222_indice_del_registro_rollback.sql

CREATE OR REPLACE FUNCTION public.indice_de_metadata(meta jsonb)
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  SELECT CASE
    WHEN (meta ->> 'indice') ~ '^-?[0-9]{1,3}(\.[0-9]+)?$' THEN
      CASE WHEN (meta ->> 'indice')::numeric BETWEEN -10 AND 54
           THEN pg_catalog.round((meta ->> 'indice')::numeric, 1) END
  END;
$function$;

REVOKE ALL ON FUNCTION public.indice_de_metadata(jsonb) FROM PUBLIC, anon, authenticated;
-- service_role: la usa el test de integración para saber si la base de pruebas ya tiene esta migración.
GRANT EXECUTE ON FUNCTION public.indice_de_metadata(jsonb) TO service_role;
-- postgres es el dueño de handle_new_user (SECURITY DEFINER) en prod; se explicita como en el baseline.
GRANT EXECUTE ON FUNCTION public.indice_de_metadata(jsonb) TO postgres;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.profiles (id, email, name, role, indice)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    'player',
    public.indice_de_metadata(NEW.raw_user_meta_data)
  );
  RETURN NEW;
END;
$function$;

-- Sin cambio de permisos: handle_new_user ya era privado (solo postgres y service_role); se reafirma.
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- Recupera el índice de quienes ya lo perdieron (en prod, 1 cuenta al 22-dic-2026). Solo donde el perfil sigue sin
-- índice: si después lo cargaron a mano o por FedeGolf, ese valor manda y no se toca. Idempotente.
UPDATE public.profiles p
   SET indice = public.indice_de_metadata(u.raw_user_meta_data)
  FROM auth.users u
 WHERE u.id = p.id
   AND p.indice IS NULL
   AND public.indice_de_metadata(u.raw_user_meta_data) IS NOT NULL;
