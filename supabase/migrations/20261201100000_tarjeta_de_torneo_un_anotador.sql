-- Un solo anotador por tarjeta de torneo (LB Open, jue 10-dic-2026). Plan: anotador-unico (Fable 30-nov), PR1.
--
-- Problema: en una tarjeta de torneo con anotador (tournament_groups.anotador_user_id → rondas_libres.admin_mode +
-- admin_user_id) hoy escriben también el creador (organizador), cualquier jugador ligado a su fila y, en las filas de
-- invitado, cualquiera con el código (incluso anon). Dos teléfonos sobre la misma tarjeta se pisan hoyo a hoyo.
--
-- Qué agrega (compatible hacia atrás: el cliente actual sigue funcionando sin cambios):
--   · rondas_libres.anotador_turno integer NOT NULL DEFAULT 0: sube en cada cambio de anotador. El teléfono manda el
--     turno con cada golpe (p_turno); sin turno falla A→B→A (A vuelve y su cola vieja pisaría a B).
--   · rondas_libres.anotadores_previos uuid[] NOT NULL DEFAULT '{}': los anotadores desactivados de esa tarjeta.
--     Sin FK (array): una cuenta borrada deja su uuid, inocuo (ya no puede iniciar sesión).
--     anon lee rondas_libres por columnas: estas dos NO se le agregan. authenticated las lee (grant de tabla).
--     Las escribe solo cambiar_anotador_de_grupo: el trigger rondas_libres_anotador_solo_por_rpc corta a
--     anon/authenticated (también admin_mode y admin_user_id; ningún cliente los actualiza, solo los inserta).
--   · ronda_libre_golpes_tardios: lo que un anotador desactivado anotó después del cambio (sin señal), solo los hoyos
--     que difieren de la tarjeta. Sin columna de estado: resolverlo (PR4) es borrar la fila. Una fila por
--     (tarjeta, hoyo, quién): el reemplazo es DELETE + INSERT bajo el lock de la fila de la tarjeta (UNIQUE de
--     respaldo, sin índice parcial ni ON CONFLICT). Privada: RLS sin policies y REVOKE ALL a anon/authenticated,
--     como ronda_libre_scores_orden. de_user_id → profiles ON DELETE CASCADE (eliminar_cuenta se lleva lo suyo).
--   · escritura_de_tarjeta_de_torneo(p_ronda_id, p_turno) → 'libre' | 'anotador' | 'tarde' | 'ajeno'. Compuerta
--     interna (sin EXECUTE para nadie salvo el dueño):
--       'libre'    la ronda no es tarjeta de un grupo de torneo, o no tiene admin_mode → todo como hoy.
--       'anotador' auth.uid() es admin_user_id y p_turno es NULL (app sin turno) o el vigente.
--       'tarde'    es el anotador con un turno que no es el vigente, o está en anotadores_previos.
--       'ajeno'    el resto: organizador que no tomó la tarjeta, jugadores, anon, admin_user_id NULL.
--   · upsert_ronda_libre_scores, upsert_ronda_equipos_scores y marcar_drive_equipo: nuevo p_turno integer DEFAULT
--     NULL. La compuerta va tras existencia/demo/estado y antes del permiso viejo (service_role la salta):
--       'ajeno' → P0003 DETAIL 'tarjeta_de_otro_anotador'.
--       'tarde' → (golpes) guarda en ronda_libre_golpes_tardios los hoyos que difieren y RETORNA
--                 {"anotador_desactivado": true} sin tocar scores ni *_scores_orden (sin RAISE: el teléfono viejo no
--                 entra en bucle de reintentos y nada se pierde). (drives) P0003 'tarjeta_de_otro_anotador'.
--       'anotador' → salta el bloque de permisos viejo. 'libre' → el bloque viejo, idéntico.
--     Con esto se cierra también la rama "fila de invitado la anota cualquiera con el código" (incluso anon) en las
--     tarjetas de torneo con anotador.
--     upsert_ronda_equipos_scores y marcar_drive_equipo toman ahora la ronda FOR SHARE y después el equipo
--     FOR UPDATE (antes solo el equipo), el mismo orden que upsert_ronda_libre_scores, el cierre y
--     colocar_inscrito_en_grupo: así un cambio de anotador (ronda FOR NO KEY UPDATE) espera a los golpes en vuelo
--     y los que llegan después ven el anotador nuevo.
--     Se hace DROP de las firmas viejas (si no, PostgREST ve dos sobrecargas y el cliente actual falla con PGRST203)
--     y se repiten los GRANT: anon conserva EXECUTE en la de jugadores (el cliente distingue sesión perdida por
--     P0003 vs 42501).
--   · finalizar_ronda_libre: misma compuerta sin turno (el cliente no lo manda al cerrar). 'ajeno' o 'tarde' →
--     P0003 DETAIL 'tarjeta_de_otro_anotador' sin cambiar el estado; 'anotador' cierra; 'libre' → reglas de
--     siempre. Sin sesión → DETAIL 'sin sesión'. service_role salta la compuerta, no la regla de ronda completa (cierre del torneo en lifecycle.ts y cierre admin escriben directo con service).
--   · cambiar_anotador_de_grupo(p_group_id, p_anotador, p_esperado) → jsonb {estado:'ok'|'cambio', anotador, turno}.
--     Solo el organizador (tournaments.organizer_id), p_anotador con perfil. Control optimista con p_esperado (el
--     anotador que el panel vio). Espejo SQL de `anotacionDeLaTarjeta` (src/golf/torneo/tarjeta-del-grupo.ts).
--
-- Prueba con roles reales: scripts/ci/pruebas-sql/tarjeta-torneo-un-anotador.sql.
-- Idempotente. Rollback: supabase/migrations/rollback/20261201_tarjeta_de_torneo_un_anotador_rollback.sql

-- ── Columnas ─────────────────────────────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.rondas_libres
  ADD COLUMN IF NOT EXISTS anotador_turno integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS anotadores_previos uuid[] NOT NULL DEFAULT '{}'::uuid[];

-- ── Solo la RPC cambia el anotador de una ronda ya creada ────────────────────────────────────────────────────────
-- Corre como el rol de la sesión (no SECURITY DEFINER): las RPC SECURITY DEFINER (dueño postgres) pasan.
CREATE OR REPLACE FUNCTION public.rondas_libres_anotador_solo_por_rpc()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  IF current_user IN ('anon', 'authenticated')
     AND (NEW.anotador_turno IS DISTINCT FROM OLD.anotador_turno
          OR NEW.anotadores_previos IS DISTINCT FROM OLD.anotadores_previos
          OR NEW.admin_mode IS DISTINCT FROM OLD.admin_mode
          OR NEW.admin_user_id IS DISTINCT FROM OLD.admin_user_id) THEN
    RAISE EXCEPTION 'El anotador de la ronda se cambia con cambiar_anotador_de_grupo'
      USING ERRCODE = '42501', DETAIL = 'anotador_solo_por_rpc';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.rondas_libres_anotador_solo_por_rpc() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS rondas_libres_anotador_solo_por_rpc ON public.rondas_libres;
CREATE TRIGGER rondas_libres_anotador_solo_por_rpc
  BEFORE UPDATE OF admin_mode, admin_user_id, anotador_turno, anotadores_previos ON public.rondas_libres
  FOR EACH ROW EXECUTE FUNCTION public.rondas_libres_anotador_solo_por_rpc();

-- ── Golpes tardíos ───────────────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.ronda_libre_golpes_tardios (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  ronda_id uuid NOT NULL,
  jugador_id uuid,
  equipo_id uuid,
  hoyo smallint NOT NULL,
  golpes smallint NOT NULL,
  de_user_id uuid NOT NULL,
  turno integer,
  llego_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT ronda_libre_golpes_tardios_pkey PRIMARY KEY (id),
  CONSTRAINT ronda_libre_golpes_tardios_ronda_id_fkey FOREIGN KEY (ronda_id)
    REFERENCES public.rondas_libres(id) ON DELETE CASCADE,
  CONSTRAINT ronda_libre_golpes_tardios_jugador_id_fkey FOREIGN KEY (jugador_id)
    REFERENCES public.ronda_libre_jugadores(id) ON DELETE CASCADE,
  CONSTRAINT ronda_libre_golpes_tardios_equipo_id_fkey FOREIGN KEY (equipo_id)
    REFERENCES public.ronda_equipos(id) ON DELETE CASCADE,
  CONSTRAINT ronda_libre_golpes_tardios_de_user_id_fkey FOREIGN KEY (de_user_id)
    REFERENCES public.profiles(id) ON DELETE CASCADE,
  -- Exactamente una tarjeta: la fila de un jugador o la de un equipo.
  CONSTRAINT ronda_libre_golpes_tardios_una_tarjeta_check CHECK (num_nonnulls(jugador_id, equipo_id) = 1),
  -- Los mismos rangos que validate_score_delta (1..27; -1 = conceder, 1..20).
  CONSTRAINT ronda_libre_golpes_tardios_hoyo_check CHECK (hoyo >= 1 AND hoyo <= 27),
  CONSTRAINT ronda_libre_golpes_tardios_golpes_check CHECK (golpes = -1 OR (golpes >= 1 AND golpes <= 20)),
  -- Respaldo del reemplazo DELETE + INSERT (NULL no choca: cada UNIQUE vale para su tipo de tarjeta).
  CONSTRAINT ronda_libre_golpes_tardios_jugador_hoyo_key UNIQUE (jugador_id, hoyo, de_user_id),
  CONSTRAINT ronda_libre_golpes_tardios_equipo_hoyo_key UNIQUE (equipo_id, hoyo, de_user_id)
);

CREATE INDEX IF NOT EXISTS idx_ronda_libre_golpes_tardios_ronda ON public.ronda_libre_golpes_tardios (ronda_id);

ALTER TABLE public.ronda_libre_golpes_tardios ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ronda_libre_golpes_tardios FROM PUBLIC, anon, authenticated;

-- ── Compuerta ────────────────────────────────────────────────────────────────────────────────────────────────────
-- La llaman las RPC de escritura con la ronda ya tomada (FOR SHARE): lee el anotador vigente bajo ese lock.
CREATE OR REPLACE FUNCTION public.escritura_de_tarjeta_de_torneo(p_ronda_id uuid, p_turno integer)
RETURNS text
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_admin_mode boolean;
  v_admin uuid;
  v_turno integer;
  v_previos uuid[];
BEGIN
  SELECT rl.admin_mode, rl.admin_user_id, rl.anotador_turno, rl.anotadores_previos
    INTO v_admin_mode, v_admin, v_turno, v_previos
  FROM public.rondas_libres rl
  WHERE rl.id = p_ronda_id;

  IF NOT FOUND THEN
    RETURN 'ajeno';  -- falla cerrado (las RPC ya verificaron que existe)
  END IF;
  IF v_admin_mode IS NOT TRUE
     OR NOT EXISTS (SELECT 1 FROM public.tournament_groups tg WHERE tg.ronda_libre_id = p_ronda_id) THEN
    RETURN 'libre';
  END IF;
  IF v_uid IS NULL THEN
    RETURN 'ajeno';
  END IF;
  -- IS NOT DISTINCT FROM y no `=`: con admin_user_id NULL, `=` daría NULL.
  IF v_admin IS NOT DISTINCT FROM v_uid THEN
    IF p_turno IS NULL OR p_turno IS NOT DISTINCT FROM v_turno THEN
      RETURN 'anotador';
    END IF;
    RETURN 'tarde';
  END IF;
  IF v_uid = ANY (v_previos) THEN
    RETURN 'tarde';
  END IF;
  RETURN 'ajeno';
END;
$function$;

REVOKE ALL ON FUNCTION public.escritura_de_tarjeta_de_torneo(uuid, integer) FROM PUBLIC, anon, authenticated, service_role;

-- ── upsert_ronda_libre_scores ────────────────────────────────────────────────────────────────────────────────────
DROP FUNCTION IF EXISTS public.upsert_ronda_libre_scores(uuid, text, jsonb, bigint, uuid);

CREATE OR REPLACE FUNCTION public.upsert_ronda_libre_scores(p_jugador_id uuid, p_codigo text, p_delta jsonb, p_seq bigint DEFAULT NULL::bigint, p_dispositivo uuid DEFAULT NULL::uuid, p_turno integer DEFAULT NULL::integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_ronda_id uuid;
  v_estado text;
  v_es_demo boolean;
  v_formato text;
  v_user_id uuid;
  v_scores jsonb;
  v_uid uuid := auth.uid();
  v_is_service boolean := COALESCE(auth.role(), '') = 'service_role';
  v_new_scores jsonb;
  v_x text[] := ARRAY[]::text[];
  v_golpes jsonb := p_delta;
  v_escritura text;
BEGIN
  -- "X" (Fuera del hoyo, solo skins) se separa de los golpes. Las claves de la X pasan por el mismo validador que
  -- las de golpes (canónicas, 1..27). Un delta que no es objeto lo rechaza validate_score_delta como siempre.
  IF p_delta IS NOT NULL AND jsonb_typeof(p_delta) = 'object' THEN
    SELECT COALESCE(array_agg(e.key), ARRAY[]::text[]) INTO v_x
    FROM jsonb_each(p_delta) e
    WHERE e.value = '"X"'::jsonb;
    v_golpes := p_delta - v_x;
    PERFORM public.validate_score_delta((SELECT jsonb_object_agg(k, 1) FROM unnest(v_x) k));
  END IF;
  PERFORM public.validate_score_delta(v_golpes);

  -- Primero la ronda (FOR SHARE), después el jugador (FOR UPDATE), en dos sentencias: el mismo orden que el cierre
  -- y los borrados de ronda (descartar_ronda_libre, DELETE con CASCADE), para que no se crucen en un deadlock.
  -- El cierre (finalizar_ronda_libre, FOR UPDATE; o un UPDATE directo) espera a que esta escritura confirme, y una
  -- que llega después ve el estado ya cerrado. Varias escrituras a la vez no se bloquean (SHARE con SHARE).
  -- cambiar_anotador_de_grupo toma la ronda FOR NO KEY UPDATE: espera a esta escritura, y la siguiente ve el cambio.
  SELECT rl.id, rl.estado, rl.es_demo, rl.formato_juego
    INTO v_ronda_id, v_estado, v_es_demo, v_formato
  FROM public.rondas_libres rl
  WHERE rl.codigo = p_codigo
  FOR SHARE;

  IF v_ronda_id IS NOT NULL THEN
    SELECT rlj.user_id, rlj.scores
      INTO v_user_id, v_scores
    FROM public.ronda_libre_jugadores rlj
    WHERE rlj.id = p_jugador_id AND rlj.ronda_id = v_ronda_id
    FOR UPDATE;
    IF NOT FOUND THEN
      v_ronda_id := NULL;
    END IF;
  END IF;

  IF v_ronda_id IS NULL THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_es_demo THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
  END IF;
  IF v_estado IS DISTINCT FROM 'en_curso' THEN  -- con estado NULL, <> no cortaría
    RAISE EXCEPTION 'RONDA_FINALIZED' USING ERRCODE = 'P0002';
  END IF;

  -- La X existe solo en skins: en cualquier otro formato el delta se rechaza entero, como antes.
  -- (Un torneo no puede ser skins: la X nunca llega a una tarjeta de torneo.)
  IF cardinality(v_x) > 0 AND v_formato IS DISTINCT FROM 'skins' THEN
    RAISE EXCEPTION 'INVALID_DELTA: "X" solo vale en una ronda de skins' USING ERRCODE = 'P0004';
  END IF;

  -- Tarjeta de torneo con anotador: la escribe solo su anotador vigente (20261201100000).
  v_escritura := CASE WHEN v_is_service THEN 'libre'
                      ELSE public.escritura_de_tarjeta_de_torneo(v_ronda_id, p_turno) END;

  IF v_escritura = 'ajeno' THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'tarjeta_de_otro_anotador';
  END IF;

  IF v_escritura = 'tarde' THEN
    -- Un anotador desactivado (o el mismo con un turno viejo): no toca la tarjeta. Guarda solo los hoyos que
    -- difieren de lo anotado, reemplazando lo que él ya había dejado en esos hoyos (bajo el FOR UPDATE del jugador).
    DELETE FROM public.ronda_libre_golpes_tardios t
    WHERE t.jugador_id = p_jugador_id
      AND t.de_user_id = v_uid
      AND t.hoyo IN (SELECT k::smallint FROM jsonb_object_keys(COALESCE(v_golpes, '{}'::jsonb)) k);
    INSERT INTO public.ronda_libre_golpes_tardios (ronda_id, jugador_id, hoyo, golpes, de_user_id, turno)
    SELECT v_ronda_id, p_jugador_id, e.key::smallint, ((e.value #>> '{}')::numeric)::smallint, v_uid, p_turno
    FROM jsonb_each(COALESCE(v_golpes, '{}'::jsonb)) e
    WHERE (COALESCE(v_scores, '{}'::jsonb) -> e.key) IS DISTINCT FROM e.value;
    -- Sin RAISE: el teléfono viejo no reintenta. La clave no choca con las de hoyo ("1".."27").
    RETURN jsonb_build_object('anotador_desactivado', true);
  END IF;

  IF v_escritura = 'libre' AND NOT (
    v_is_service
    OR (v_uid IS NOT NULL AND (v_user_id IS NOT DISTINCT FROM v_uid OR public.puede_anotar_ronda(v_ronda_id)))
    -- Tarjeta de un invitado sin cuenta: cualquiera con el código la anota, salvo en la Timba y el Skins (hay plata
    -- en juego y los ids de los jugadores salen en /juego/publico): ahí solo quien anota la ronda (rama de arriba).
    -- Decisión de Juanjo 18-nov (Timba, 20261121120000); Skins desde 20261125100000.
    -- En una tarjeta de torneo con anotador no se llega acá: la compuerta ya decidió.
    OR (v_user_id IS NULL AND v_formato IS DISTINCT FROM 'personalizado' AND v_formato IS DISTINCT FROM 'skins')
  ) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003';
  END IF;

  IF p_seq IS NOT NULL AND p_dispositivo IS NOT NULL THEN
    INSERT INTO public.ronda_libre_scores_orden AS o (jugador_id, dispositivo, seq)
    VALUES (p_jugador_id, p_dispositivo, p_seq)
    ON CONFLICT (jugador_id, dispositivo) DO UPDATE SET seq = EXCLUDED.seq WHERE o.seq < EXCLUDED.seq;
    -- Ese dispositivo ya guardó una tarjeta más nueva: ésta no la pisa.
    IF NOT FOUND THEN
      RETURN COALESCE(v_scores, '{}'::jsonb);
    END IF;
  END IF;

  -- Golpes y X en la misma sentencia: la X borra los golpes de su hoyo y los golpes borran la X del suyo.
  UPDATE public.ronda_libre_jugadores
  SET scores = (COALESCE(scores, '{}'::jsonb) - v_x) || COALESCE(v_golpes, '{}'::jsonb),
      fuera_del_hoyo = (fuera_del_hoyo - ARRAY(SELECT jsonb_object_keys(COALESCE(v_golpes, '{}'::jsonb))))
        || COALESCE((SELECT jsonb_object_agg(k, true) FROM unnest(v_x) k), '{}'::jsonb)
  WHERE id = p_jugador_id
  RETURNING scores INTO v_new_scores;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003';
  END IF;

  RETURN v_new_scores;
END;
$function$;

REVOKE ALL ON FUNCTION public.upsert_ronda_libre_scores(uuid, text, jsonb, bigint, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_ronda_libre_scores(uuid, text, jsonb, bigint, uuid, integer)
  TO anon, authenticated, service_role;

-- ── upsert_ronda_equipos_scores ──────────────────────────────────────────────────────────────────────────────────
DROP FUNCTION IF EXISTS public.upsert_ronda_equipos_scores(uuid, text, jsonb, bigint, uuid);

CREATE OR REPLACE FUNCTION public.upsert_ronda_equipos_scores(p_equipo_id uuid, p_codigo text, p_delta jsonb, p_seq bigint DEFAULT NULL::bigint, p_dispositivo uuid DEFAULT NULL::uuid, p_turno integer DEFAULT NULL::integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_ronda_id uuid;
  v_estado text;
  v_es_demo boolean;
  v_equipo_id uuid;
  v_scores jsonb;
  v_anotador uuid;
  v_origen text;
  v_admin_mode boolean;
  v_uid uuid := auth.uid();
  v_is_service boolean := COALESCE(auth.role(), '') = 'service_role';
  v_new_scores jsonb;
  v_escritura text;
BEGIN
  PERFORM public.validate_score_delta(p_delta);

  IF p_delta IS NULL OR p_delta = '{}'::jsonb THEN
    RETURN NULL;
  END IF;

  -- Primero la ronda (FOR SHARE), después el equipo (FOR UPDATE), en dos sentencias: el orden de
  -- upsert_ronda_libre_scores, el cierre, terminar_equipo_de_ronda y colocar_inscrito_en_grupo. Antes solo se
  -- tomaba el equipo; la ronda hace falta para que un cambio de anotador espere a este golpe (20261201100000).
  SELECT rl.id, rl.estado, rl.es_demo, rl.admin_mode
    INTO v_ronda_id, v_estado, v_es_demo, v_admin_mode
  FROM public.rondas_libres rl
  WHERE rl.codigo = p_codigo
  FOR SHARE;

  IF v_ronda_id IS NOT NULL THEN
    SELECT re.id, re.scores, re.anotador_user_id, re.handicap_origen
      INTO v_equipo_id, v_scores, v_anotador, v_origen
    FROM public.ronda_equipos re
    WHERE re.id = p_equipo_id AND re.ronda_id = v_ronda_id
    FOR UPDATE;
  END IF;

  IF v_ronda_id IS NULL OR v_equipo_id IS NULL THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_es_demo THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
  END IF;
  IF v_estado IS DISTINCT FROM 'en_curso' THEN
    RAISE EXCEPTION 'RONDA_FINALIZED' USING ERRCODE = 'P0002';
  END IF;

  -- Tarjeta de torneo con anotador: la escribe solo su anotador vigente (20261201100000).
  v_escritura := CASE WHEN v_is_service THEN 'libre'
                      ELSE public.escritura_de_tarjeta_de_torneo(v_ronda_id, p_turno) END;

  IF v_escritura = 'ajeno' THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'tarjeta_de_otro_anotador';
  END IF;

  IF v_escritura = 'tarde' THEN
    -- Mismo trato que upsert_ronda_libre_scores: solo los hoyos que difieren, bajo el FOR UPDATE del equipo.
    DELETE FROM public.ronda_libre_golpes_tardios t
    WHERE t.equipo_id = p_equipo_id
      AND t.de_user_id = v_uid
      AND t.hoyo IN (SELECT k::smallint FROM jsonb_object_keys(p_delta) k);
    INSERT INTO public.ronda_libre_golpes_tardios (ronda_id, equipo_id, hoyo, golpes, de_user_id, turno)
    SELECT v_ronda_id, p_equipo_id, e.key::smallint, ((e.value #>> '{}')::numeric)::smallint, v_uid, p_turno
    FROM jsonb_each(p_delta) e
    WHERE (COALESCE(v_scores, '{}'::jsonb) -> e.key) IS DISTINCT FROM e.value;
    RETURN jsonb_build_object('anotador_desactivado', true);
  END IF;

  IF v_escritura = 'libre' THEN
    -- El anotador de un equipo (un celular por equipo) escribe SOLO ese equipo: v_anotador es el de esta fila, leído
    -- bajo su lock. puede_anotar_ronda (creador, marcador, jugadores) escribe los equipos SIN anotador (ver abajo).
    -- IS NOT DISTINCT FROM y no `=`: con el equipo sin anotador, `NULL = uid` es NULL y NOT (false OR NULL) también,
    -- y el IF no cortaría. La rama del anotador vale solo en un equipo de club de una ronda de un celular por equipo
    -- (admin_mode no TRUE). Rondas de torneo y demo no llegan acá con anotador: reclamar_equipo_de_ronda las rechaza
    -- y ronda_equipos_anotador_guard impide asignarlo desde el cliente (la demo, además, corta arriba).
    IF NOT (
      v_is_service
      OR (v_uid IS NOT NULL AND (
        public.puede_anotar_ronda(v_ronda_id)
        OR (v_origen = 'club' AND v_admin_mode IS NOT TRUE AND v_anotador IS NOT DISTINCT FROM v_uid)
      ))
    ) THEN
      RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003';
    END IF;

    -- Un equipo con anotador lo escribe SOLO su anotador: tampoco el creador ni los jugadores (puede_anotar_ronda).
    -- Sin esto, el celular del creador y el del equipo podían pisarse el mismo hoyo (gana el último en llegar).
    -- Para anotarlo él, el creador lo libera primero (liberar_equipo_de_ronda). v_anotador se leyó bajo el FOR UPDATE.
    -- Mismo predicado que la rama del anotador de arriba (equipo de club, ronda sin admin_mode): fuera de él un
    -- anotador no da derechos, así que tampoco los quita (el creador sigue anotando, como en toda ronda de un celular).
    IF NOT v_is_service AND v_origen = 'club' AND v_admin_mode IS NOT TRUE
       AND v_anotador IS NOT NULL AND v_anotador IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'equipo_de_otro_anotador';
    END IF;
  END IF;

  IF p_seq IS NOT NULL AND p_dispositivo IS NOT NULL THEN
    INSERT INTO public.ronda_equipos_scores_orden AS o (equipo_id, dispositivo, seq)
    VALUES (p_equipo_id, p_dispositivo, p_seq)
    ON CONFLICT (equipo_id, dispositivo) DO UPDATE SET seq = EXCLUDED.seq WHERE o.seq < EXCLUDED.seq;
    -- Ese dispositivo ya guardó una tarjeta más nueva: ésta no la pisa.
    IF NOT FOUND THEN
      RETURN COALESCE(v_scores, '{}'::jsonb);
    END IF;
  END IF;

  UPDATE public.ronda_equipos
  SET scores = COALESCE(scores, '{}'::jsonb) || p_delta
  WHERE id = p_equipo_id
  RETURNING scores INTO v_new_scores;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003';
  END IF;

  RETURN v_new_scores;
END;
$function$;

REVOKE ALL ON FUNCTION public.upsert_ronda_equipos_scores(uuid, text, jsonb, bigint, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_ronda_equipos_scores(uuid, text, jsonb, bigint, uuid, integer)
  TO authenticated, service_role;

-- ── marcar_drive_equipo ──────────────────────────────────────────────────────────────────────────────────────────
DROP FUNCTION IF EXISTS public.marcar_drive_equipo(uuid, text, integer, smallint);

CREATE OR REPLACE FUNCTION public.marcar_drive_equipo(p_equipo_id uuid, p_codigo text, p_hoyo integer, p_jugador smallint, p_turno integer DEFAULT NULL::integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_ronda_id uuid;
  v_estado text;
  v_es_demo boolean;
  v_holes integer;
  v_equipo_id uuid;
  v_drive_jugadores text[];
  v_anotador uuid;
  v_origen text;
  v_admin_mode boolean;
  v_is_service boolean := COALESCE(auth.role(), '') = 'service_role';
  v_new_drives jsonb;
  v_escritura text;
BEGIN
  -- Lock, existencia y estados: los de upsert_ronda_equipos_scores (ronda FOR SHARE, después el equipo FOR UPDATE).
  SELECT rl.id, rl.estado, rl.es_demo, rl.admin_mode, rl.holes
    INTO v_ronda_id, v_estado, v_es_demo, v_admin_mode, v_holes
  FROM public.rondas_libres rl
  WHERE rl.codigo = p_codigo
  FOR SHARE;

  IF v_ronda_id IS NOT NULL THEN
    SELECT re.id, re.drive_jugadores, re.anotador_user_id, re.handicap_origen
      INTO v_equipo_id, v_drive_jugadores, v_anotador, v_origen
    FROM public.ronda_equipos re
    WHERE re.id = p_equipo_id AND re.ronda_id = v_ronda_id
    FOR UPDATE;
  END IF;

  IF v_ronda_id IS NULL OR v_equipo_id IS NULL THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_es_demo THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
  END IF;
  IF v_estado IS DISTINCT FROM 'en_curso' THEN
    RAISE EXCEPTION 'RONDA_FINALIZED' USING ERRCODE = 'P0002';
  END IF;

  -- Tarjeta de torneo con anotador (20261201100000): un drive tardío no se captura, se rechaza.
  v_escritura := CASE WHEN v_is_service THEN 'libre'
                      ELSE public.escritura_de_tarjeta_de_torneo(v_ronda_id, p_turno) END;
  IF v_escritura IN ('ajeno', 'tarde') THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'tarjeta_de_otro_anotador';
  END IF;

  IF v_escritura = 'libre' THEN
    -- Autorización: el mismo predicado de upsert_ronda_equipos_scores (20261123200000), copiado tal cual.
    IF NOT (
      v_is_service
      OR (auth.uid() IS NOT NULL AND (
        public.puede_anotar_ronda(v_ronda_id)
        OR (v_origen = 'club' AND v_admin_mode IS NOT TRUE AND v_anotador IS NOT DISTINCT FROM auth.uid())
      ))
    ) THEN
      RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003';
    END IF;

    IF NOT v_is_service AND v_origen = 'club' AND v_admin_mode IS NOT TRUE
       AND v_anotador IS NOT NULL AND v_anotador IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'equipo_de_otro_anotador';
    END IF;
  END IF;

  -- El valor (después del permiso: a quien no puede escribir no se le cuenta cómo es el equipo).
  IF v_drive_jugadores IS NULL THEN
    RAISE EXCEPTION 'INVALID_DELTA: el equipo no anota drives' USING ERRCODE = 'P0004';
  END IF;
  IF p_hoyo IS NULL OR p_hoyo < 1 OR p_hoyo > GREATEST(v_holes, 18) THEN
    RAISE EXCEPTION 'INVALID_DELTA: hoyo % fuera de la ronda', p_hoyo USING ERRCODE = 'P0004';
  END IF;
  IF p_jugador IS NOT NULL AND (p_jugador < 0 OR p_jugador >= cardinality(v_drive_jugadores)) THEN
    RAISE EXCEPTION 'INVALID_DELTA: jugador % fuera del equipo', p_jugador USING ERRCODE = 'P0004';
  END IF;

  UPDATE public.ronda_equipos
  SET drives = CASE
    WHEN p_jugador IS NULL THEN drives - p_hoyo::text
    ELSE drives || jsonb_build_object(p_hoyo::text, p_jugador)
  END
  WHERE id = p_equipo_id
  RETURNING drives INTO v_new_drives;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003';
  END IF;

  RETURN v_new_drives;
END;
$function$;

REVOKE ALL ON FUNCTION public.marcar_drive_equipo(uuid, text, integer, smallint, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marcar_drive_equipo(uuid, text, integer, smallint, integer)
  TO authenticated, service_role;

-- ── finalizar_ronda_libre ───────────────────────────────────────────────────────────────────────────────────────
-- Misma compuerta: en una tarjeta de torneo con anotador, el cierre es solo del anotador vigente. Sin esto, un
-- anotador anterior que además juega en la tarjeta (puede_anotar_ronda: jugador) o el organizador (creador) la
-- cerraban desde su teléfono. Misma firma; los GRANT se repiten abajo, idénticos.
CREATE OR REPLACE FUNCTION public.finalizar_ronda_libre(p_codigo text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_id uuid;
  v_estado text;
  v_es_demo boolean;
  v_holes int;
  v_completa boolean;
  v_escritura text;
BEGIN
  SELECT id, estado, es_demo, COALESCE(holes, 18)
    INTO v_id, v_estado, v_es_demo, v_holes
  FROM public.rondas_libres
  WHERE codigo = p_codigo
  FOR UPDATE;

  IF v_id IS NULL THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_es_demo THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
  END IF;
  IF v_estado <> 'en_curso' THEN
    RETURN false;
  END IF;

  -- Tarjeta de torneo con anotador: la cierra solo su anotador vigente (20261201100000). Sin turno: el cliente no lo
  -- manda al cerrar, y un anotador desactivado ('tarde') tampoco cierra. service_role (cierre del torneo, admin) salta la compuerta,
  -- no la regla de ronda completa de más abajo.
  v_escritura := CASE WHEN COALESCE(auth.role(), '') = 'service_role' THEN 'libre'
                      ELSE public.escritura_de_tarjeta_de_torneo(v_id, NULL) END;
  -- Sin sesión no es «otro anotador»: el vigente que perdió la sesión debe ver «inicia sesión», no un rechazo firme.
  IF v_escritura = 'ajeno' AND auth.uid() IS NULL THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'sin sesión';
  END IF;
  IF v_escritura IN ('ajeno', 'tarde') THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'tarjeta_de_otro_anotador';
  END IF;

  IF v_escritura = 'libre' AND NOT public.puede_anotar_ronda(v_id) THEN
    -- Sin autoría sobre la ronda: solo se acepta cerrar una ronda completa (regla de ronda_libre_tarjeta_completa,
    -- espejo de `tarjetaCompleta` en src/lib/ronda/helpers.ts).
    SELECT bool_and(public.ronda_libre_tarjeta_completa(j.scores, v_holes)) INTO v_completa
    FROM public.ronda_libre_jugadores j
    WHERE j.ronda_id = v_id;

    IF NOT COALESCE(v_completa, false) THEN
      RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003';
    END IF;
  END IF;

  -- Un equipo de club de una ronda neto sin su hándicap: el resultado neto no existe todavía.
  IF public.ronda_libre_falta_handicap_de_club(v_id) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'falta_handicap_equipo';
  END IF;

  UPDATE public.rondas_libres
  SET estado = 'finalizada'
  WHERE id = v_id AND estado = 'en_curso';

  RETURN FOUND;
END;
$function$;

-- Los mismos que ya tenía (schema.sql): anon, authenticated y service_role.
REVOKE ALL ON FUNCTION public.finalizar_ronda_libre(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finalizar_ronda_libre(text) TO anon, authenticated, service_role;

-- ── cambiar_anotador_de_grupo ────────────────────────────────────────────────────────────────────────────────────
-- Espejo SQL de `anotacionDeLaTarjeta` (src/golf/torneo/tarjeta-del-grupo.ts): con anotador, la tarjeta queda
-- admin_mode = true y admin_user_id = el anotador. Si cambia una, cambia la otra.
-- Locks: el advisory 'grupos:<torneo>' de colocar_inscrito_en_grupo (se serializan entre sí), después el grupo y la
-- tarjeta FOR NO KEY UPDATE (no chocan con el FOR KEY SHARE de las FK de tournament_group_players /
-- ronda_libre_jugadores; sí con el FOR SHARE de los golpes, que así terminan antes o ven el cambio).
CREATE OR REPLACE FUNCTION public.cambiar_anotador_de_grupo(p_group_id uuid, p_anotador uuid, p_esperado uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_tid uuid;
  v_organizador uuid;
  v_grupo_anotador uuid;
  v_ronda_id uuid;
  v_estado text;
  v_es_demo boolean;
  v_admin_mode boolean;
  v_admin uuid;
  v_turno integer;
  v_actual uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'sin sesión';
  END IF;
  IF p_anotador IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_anotador) THEN
    RAISE EXCEPTION 'ANOTADOR_INVALIDO' USING ERRCODE = 'P0004';
  END IF;

  SELECT g.tournament_id, t.organizer_id INTO v_tid, v_organizador
  FROM public.tournament_groups g
  INNER JOIN public.tournaments t ON t.id = g.tournament_id
  WHERE g.id = p_group_id;
  IF v_tid IS NULL THEN
    RAISE EXCEPTION 'GRUPO_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_organizador IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'solo el organizador';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('grupos:' || v_tid::text, 0));
  SELECT g.anotador_user_id, g.ronda_libre_id INTO v_grupo_anotador, v_ronda_id
  FROM public.tournament_groups g
  WHERE g.id = p_group_id AND g.tournament_id = v_tid
  FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GRUPO_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_ronda_id IS NOT NULL THEN
    SELECT rl.estado, rl.es_demo, rl.admin_mode, rl.admin_user_id, rl.anotador_turno
      INTO v_estado, v_es_demo, v_admin_mode, v_admin, v_turno
    FROM public.rondas_libres rl
    WHERE rl.id = v_ronda_id
    FOR NO KEY UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
    END IF;
    IF v_es_demo THEN
      RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
    END IF;
    IF v_estado IS DISTINCT FROM 'en_curso' THEN
      RAISE EXCEPTION 'RONDA_FINALIZED' USING ERRCODE = 'P0002';
    END IF;
    -- Lo que de verdad decide quién escribe es la tarjeta (sin admin_mode, nadie anota por todos).
    v_actual := CASE WHEN v_admin_mode IS TRUE THEN v_admin END;
  ELSE
    v_actual := v_grupo_anotador;
  END IF;

  -- Control optimista: el panel vio otro anotador (alguien lo cambió entre medio).
  IF p_esperado IS DISTINCT FROM v_actual THEN
    RETURN jsonb_build_object('estado', 'cambio', 'anotador', v_actual, 'turno', v_turno);
  END IF;

  UPDATE public.tournament_groups SET anotador_user_id = p_anotador
  WHERE id = p_group_id AND anotador_user_id IS DISTINCT FROM p_anotador;

  -- Mismo anotador: nada que desactivar, el turno no sube (su cola sigue valiendo).
  IF p_anotador IS NOT DISTINCT FROM v_actual THEN
    RETURN jsonb_build_object('estado', 'ok', 'anotador', p_anotador, 'turno', v_turno);
  END IF;

  IF v_ronda_id IS NOT NULL THEN
    UPDATE public.rondas_libres
    SET admin_mode = true,
        admin_user_id = p_anotador,
        anotador_turno = anotador_turno + 1,
        -- El saliente pasa a desactivado; el entrante deja de estarlo (A→B→A).
        anotadores_previos = CASE
          WHEN v_actual IS NULL OR v_actual = ANY (array_remove(anotadores_previos, p_anotador))
            THEN array_remove(anotadores_previos, p_anotador)
          ELSE array_append(array_remove(anotadores_previos, p_anotador), v_actual)
        END
    WHERE id = v_ronda_id
    RETURNING anotador_turno INTO v_turno;
  END IF;

  RETURN jsonb_build_object('estado', 'ok', 'anotador', p_anotador, 'turno', v_turno);
END;
$function$;

REVOKE ALL ON FUNCTION public.cambiar_anotador_de_grupo(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cambiar_anotador_de_grupo(uuid, uuid, uuid) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
