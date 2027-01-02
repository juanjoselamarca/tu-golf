-- Interruptores de runtime (1-ene-2027): prender o apagar algo de la app sin promover a producción ni correr SQL.
--
-- El primero es `pantalla_nueva_ronda`, qué pantalla abre /ronda-libre/nueva:
--   · apagado  = la de siempre, para todos;
--   · a_pedido = la de dos pasos solo con ?pantalla=dos-pasos (vista previa y pruebas);
--   · todos    = la de dos pasos.
-- Las claves y sus valores viven en src/lib/interruptores.ts; el CHECK es su espejo. Lo cambia un admin desde el panel
-- (POST /api/admin/interruptores). Un interruptor nuevo = una migración con su fila y su CHECK.
--
-- Permisos: privada. RLS activa y SIN políticas, sin grants a anon ni authenticated: la lee y la escribe solo el
-- servidor (service role). Las personas ven el resultado por GET /api/ronda-libre/pantalla.
--
-- Aditiva e idempotente: correrla de nuevo no pisa el valor que esté puesto. El código tolera la tabla ausente
-- (responde `apagado`), así que puede promoverse antes de aprobar esta migración.
-- Rollback: supabase/migrations/rollback/20270101_interruptores_rollback.sql

CREATE TABLE IF NOT EXISTS public.interruptores (
  clave text NOT NULL,
  valor text NOT NULL,
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT interruptores_pkey PRIMARY KEY (clave),
  CONSTRAINT interruptores_pantalla_nueva_ronda_check
    CHECK (clave <> 'pantalla_nueva_ronda' OR valor IN ('apagado', 'a_pedido', 'todos'))
);

ALTER TABLE public.interruptores ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.interruptores FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.interruptores TO service_role;

COMMENT ON TABLE public.interruptores IS
  'Interruptores de runtime de la app. Privada: solo el servidor (service role). Claves y valores: src/lib/interruptores.ts.';

INSERT INTO public.interruptores (clave, valor) VALUES ('pantalla_nueva_ronda', 'apagado')
ON CONFLICT (clave) DO NOTHING;

NOTIFY pgrst, 'reload schema';
