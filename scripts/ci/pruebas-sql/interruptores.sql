-- Pruebas SQL de los interruptores (migración 20270101120000) con roles reales. Ver timba-probadores.sql.
BEGIN;

INSERT INTO auth.users (id, email) VALUES ('f0000000-0000-4000-8000-000000000011', 'interruptores@prueba.test');

DO $$ BEGIN
  IF (SELECT valor FROM public.interruptores WHERE clave = 'pantalla_nueva_ronda') IS DISTINCT FROM 'apagado' THEN
    RAISE EXCEPTION 'FALLA: la pantalla nueva no nace apagada';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.interruptores'::regclass) THEN
    RAISE EXCEPTION 'FALLA: interruptores sin RLS';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'interruptores') THEN
    RAISE EXCEPTION 'FALLA: interruptores tiene políticas';
  END IF;
  RAISE NOTICE 'OK interruptores: nace apagado, con RLS y sin políticas';
END $$;

-- ── anon y una cuenta con sesión: ni leen ni escriben (un admin tampoco: su cambio pasa por la API) ──────────
SET LOCAL ROLE anon;
DO $$ BEGIN
  PERFORM 1 FROM public.interruptores;
  RAISE EXCEPTION 'FALLA: anon lee interruptores';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK anon: no lee';
END $$;
DO $$ BEGIN
  UPDATE public.interruptores SET valor = 'todos';
  RAISE EXCEPTION 'FALLA: anon escribe interruptores';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK anon: no escribe';
END $$;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"f0000000-0000-4000-8000-000000000011","role":"authenticated"}';
DO $$ BEGIN
  PERFORM 1 FROM public.interruptores;
  RAISE EXCEPTION 'FALLA: authenticated lee interruptores';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK authenticated: no lee';
END $$;
DO $$ BEGIN
  INSERT INTO public.interruptores (clave, valor) VALUES ('otra', 'si');
  RAISE EXCEPTION 'FALLA: authenticated inserta en interruptores';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK authenticated: no inserta';
END $$;
DO $$ BEGIN
  UPDATE public.interruptores SET valor = 'todos';
  RAISE EXCEPTION 'FALLA: authenticated escribe interruptores';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK authenticated: no escribe';
END $$;

-- ── El servidor sí, y solo con un valor que existe ───────────────────────────────────────────────────────────
SET LOCAL ROLE service_role;
DO $$ BEGIN
  INSERT INTO public.interruptores (clave, valor) VALUES ('pantalla_nueva_ronda', 'a_pedido')
  ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor;
  IF (SELECT valor FROM public.interruptores WHERE clave = 'pantalla_nueva_ronda') <> 'a_pedido' THEN
    RAISE EXCEPTION 'FALLA: el servidor no pudo cambiar el interruptor';
  END IF;
  RAISE NOTICE 'OK servidor: cambia el interruptor';
END $$;
DO $$ BEGIN
  UPDATE public.interruptores SET valor = 'encendido' WHERE clave = 'pantalla_nueva_ronda';
  RAISE EXCEPTION 'FALLA: acepta un valor desconocido';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK valor desconocido: rechazado';
END $$;
DO $$ BEGIN
  DELETE FROM public.interruptores WHERE clave = 'pantalla_nueva_ronda';
  IF EXISTS (SELECT 1 FROM public.interruptores WHERE clave = 'pantalla_nueva_ronda') THEN
    RAISE EXCEPTION 'FALLA: el servidor no pudo borrar el interruptor';
  END IF;
  RAISE NOTICE 'OK servidor: borra el interruptor';
END $$;

ROLLBACK;
