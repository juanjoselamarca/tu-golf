-- Rollback de 20261222150000_indice_del_registro: handle_new_user vuelve a copiar solo el nombre y se borra
-- indice_de_metadata. Los índices ya recuperados quedan (son los que la persona escribió al registrarse).
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.profiles (id, email, name, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    'player'
  );
  RETURN NEW;
END;
$function$;

DROP FUNCTION IF EXISTS public.indice_de_metadata(jsonb);
