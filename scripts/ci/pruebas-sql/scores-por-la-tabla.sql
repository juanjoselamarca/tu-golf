-- Pruebas SQL de 20261220200000_ronda_libre_jugadores_scores_por_la_tabla con ROLES REALES (authenticated + su JWT),
-- contra el Postgres desechable del check `esquema` (scripts/ci/esquema.mjs), con todas las migraciones aplicadas.
--
-- Qué exige: el creador de una ronda (quien pasa «gestionar_jugadores») que escribe `scores` POR LA TABLA cumple lo
-- mismo que la RPC upsert_ronda_libre_scores:
--   · golpes inválidos (fuera de 1..20, clave no canónica, no entero, no número) → P0004;
--   · ronda finalizada → P0002 RONDA_FINALIZED;
--   · un INSERT con golpes inválidos → P0004; un INSERT con golpes en ronda finalizada → P0002;
--   · mover una tarjeta de ronda (UPDATE de ronda_id) → P0003;
--   · el diff de UPDATE es por igualdad del valor; la ronda se lee FOR SHARE.
-- Controles positivos: golpes válidos, CONCEDE (-1) y borrar un hoyo siguen pasando por la tabla; un INSERT con `{}`
-- (crear un jugador) pasa; service_role escribe la ronda finalizada (endpoints del servidor, E2E).
-- Sin la migración, los casos negativos escribían la fila sin error.
--
-- Cada caso es un DO que lanza una excepción si el resultado no es el esperado. Todo termina en ROLLBACK.

BEGIN;

-- ── Datos (como postgres) ────────────────────────────────────────────────────────────────────────────────────
INSERT INTO auth.users (id, email) VALUES
  ('a2140000-0000-4000-8000-000000000001', 'creador-scores-tabla@prueba.test');

INSERT INTO public.rondas_libres (id, codigo, course_name, fecha, creador_id, formato_juego, holes, estado) VALUES
  ('d2140000-0000-4000-8000-000000000001', 'TABLA1', 'Cancha', current_date,
   'a2140000-0000-4000-8000-000000000001', 'stroke_play', 18, 'en_curso'),
  ('d2140000-0000-4000-8000-000000000002', 'TABLA2', 'Cancha', current_date,
   'a2140000-0000-4000-8000-000000000001', 'stroke_play', 18, 'finalizada'),
  ('d2140000-0000-4000-8000-000000000003', 'TABLA3', 'Cancha', current_date,
   'a2140000-0000-4000-8000-000000000001', 'stroke_play', 18, 'en_curso'),
  ('d2140000-0000-4000-8000-000000000004', 'TABLA4', 'Cancha', current_date,
   'a2140000-0000-4000-8000-000000000001', 'stroke_play', 18, 'en_curso');

INSERT INTO public.ronda_libre_jugadores (id, ronda_id, nombre, scores) VALUES
  ('e2140000-0000-4000-8000-000000000001', 'd2140000-0000-4000-8000-000000000001', 'En curso', '{"1": 5}'::jsonb),
  ('e2140000-0000-4000-8000-000000000002', 'd2140000-0000-4000-8000-000000000002', 'Cerrada', '{"1": 5}'::jsonb),
  -- Dato viejo inválido (solo postgres lo deja): un arreglo en el hoyo 2, para el diff por igualdad (P2-3).
  ('e2140000-0000-4000-8000-000000000003', 'd2140000-0000-4000-8000-000000000001', 'Viejo', '{"1": 5, "2": [4, 5]}'::jsonb);

-- Tarjetas para el bloqueo FOR SHARE (P2-2), insertadas en una SUBTRANSACCIÓN: el chequeo de la FK deja la ronda con
-- FOR KEY SHARE a nombre del subxid. Así un FOR SHARE posterior del xid de la transacción principal cambia xmax
-- (otro xid: multixact), y si nadie bloquea, xmax no cambia. Insertadas en la transacción principal, el FOR SHARE solo
-- subiría el modo del mismo xid sin cambiar xmax y la prueba no distinguiría. TABLA3 = guardia real, TABLA4 = control
-- negativo con la guardia sin FOR SHARE (al final).
SAVEPOINT tarjetas_bloqueo;
INSERT INTO public.ronda_libre_jugadores (id, ronda_id, nombre, scores) VALUES
  ('e2140000-0000-4000-8000-000000000004', 'd2140000-0000-4000-8000-000000000003', 'Bloqueo', '{}'::jsonb),
  ('e2140000-0000-4000-8000-000000000005', 'd2140000-0000-4000-8000-000000000004', 'Control', '{}'::jsonb);
RELEASE SAVEPOINT tarjetas_bloqueo;

-- ── El creador de las dos rondas ─────────────────────────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a2140000-0000-4000-8000-000000000001","role":"authenticated"}';

DO $$
DECLARE
  malo jsonb;
BEGIN
  FOREACH malo IN ARRAY ARRAY['{"2": 99}', '{"2": 0}', '{"2": -2}', '{"01": 4}', '{"hoyo": 4}', '{"28": 4}',
                              '{"2": 4.5}', '{"2": "4"}', '{"2": null}']::jsonb[] LOOP
    BEGIN
      UPDATE public.ronda_libre_jugadores SET scores = scores || malo WHERE id = 'e2140000-0000-4000-8000-000000000001';
      RAISE EXCEPTION 'FALLA: el creador escribió por la tabla el golpe inválido %', malo;
    EXCEPTION WHEN SQLSTATE 'P0004' THEN
      NULL;
    END;
  END LOOP;
  RAISE NOTICE 'OK golpes inválidos por la tabla -> P0004 (rango, clave, entero, tipo)';
END $$;

DO $$ BEGIN
  UPDATE public.ronda_libre_jugadores SET scores = '[4, 5]'::jsonb WHERE id = 'e2140000-0000-4000-8000-000000000001';
  RAISE EXCEPTION 'FALLA: el creador dejó scores como arreglo';
EXCEPTION WHEN SQLSTATE 'P0004' THEN RAISE NOTICE 'OK scores que no es objeto -> P0004';
END $$;

DO $$
DECLARE n integer; s jsonb;
BEGIN
  UPDATE public.ronda_libre_jugadores SET scores = scores || '{"2": 4, "3": -1}'::jsonb
   WHERE id = 'e2140000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'FALLA: el creador no escribió golpes válidos por la tabla (% filas)', n; END IF;
  UPDATE public.ronda_libre_jugadores SET scores = scores - '3' WHERE id = 'e2140000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'FALLA: el creador no borró un hoyo por la tabla (% filas)', n; END IF;
  SELECT scores INTO s FROM public.ronda_libre_jugadores WHERE id = 'e2140000-0000-4000-8000-000000000001';
  IF s IS DISTINCT FROM '{"1": 5, "2": 4}'::jsonb THEN RAISE EXCEPTION 'FALLA: tarjeta inesperada %', s; END IF;
  -- Una fila con golpes que no cambian no se revalida (cambiar otra columna junto con scores).
  UPDATE public.ronda_libre_jugadores SET scores = scores, nombre = 'En curso bis' WHERE id = 'e2140000-0000-4000-8000-000000000001';
  RAISE NOTICE 'OK por la tabla el creador sigue anotando, concediendo (-1) y borrando hoyos';
END $$;

DO $$ BEGIN
  UPDATE public.ronda_libre_jugadores SET scores = scores || '{"2": 4}'::jsonb WHERE id = 'e2140000-0000-4000-8000-000000000002';
  RAISE EXCEPTION 'FALLA: el creador cambió por la tabla una tarjeta de una ronda finalizada';
EXCEPTION WHEN SQLSTATE 'P0002' THEN
  IF SQLERRM <> 'RONDA_FINALIZED' THEN RAISE; END IF;
  RAISE NOTICE 'OK ronda finalizada por la tabla -> P0002 RONDA_FINALIZED';
END $$;

DO $$ BEGIN
  INSERT INTO public.ronda_libre_jugadores (ronda_id, nombre, scores)
  VALUES ('d2140000-0000-4000-8000-000000000001', 'Tramposo', '{"1": 1, "2": 50}'::jsonb);
  RAISE EXCEPTION 'FALLA: el creador insertó un jugador con golpes inválidos';
EXCEPTION WHEN SQLSTATE 'P0004' THEN RAISE NOTICE 'OK INSERT con golpes inválidos -> P0004';
END $$;

DO $$
DECLARE n integer;
BEGIN
  INSERT INTO public.ronda_libre_jugadores (ronda_id, nombre, scores)
  VALUES ('d2140000-0000-4000-8000-000000000001', 'Nuevo', '{}'::jsonb);
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'FALLA: el creador no agregó un jugador'; END IF;
  RAISE NOTICE 'OK el creador agrega un jugador sin golpes';
END $$;

-- Choques (rescate 20-dic): la guardia no toca los caminos legítimos del usuario con sesión.
-- 1) La RPC canónica, llamada con el JWT del usuario: corre como su dueño (SECURITY DEFINER) y la guardia la deja pasar.
DO $$
DECLARE s jsonb;
BEGIN
  s := public.upsert_ronda_libre_scores('e2140000-0000-4000-8000-000000000001', 'TABLA1', '{"3": 4}'::jsonb);
  IF NOT (s @> '{"3": 4}'::jsonb) THEN RAISE EXCEPTION 'FALLA: la RPC no anotó el hoyo 3 (%)', s; END IF;
  RAISE NOTICE 'OK la RPC upsert_ronda_libre_scores con sesión de usuario pasa la guardia';
END $$;

-- 2) Editar otra columna (nombre) de una tarjeta de ronda finalizada: el trigger es UPDATE OF scores y no se dispara.
-- 3) Reescribir los mismos golpes (un UPDATE que lista scores sin cambiarlo) en ronda finalizada: no es un cambio.
DO $$
DECLARE n integer;
BEGIN
  UPDATE public.ronda_libre_jugadores SET nombre = 'Cerrada 2' WHERE id = 'e2140000-0000-4000-8000-000000000002';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'FALLA: el creador no editó el nombre en ronda finalizada (% filas)', n; END IF;
  UPDATE public.ronda_libre_jugadores SET nombre = 'Cerrada 3', scores = scores WHERE id = 'e2140000-0000-4000-8000-000000000002';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'FALLA: el UPDATE con los mismos golpes se rechazó (% filas)', n; END IF;
  RAISE NOTICE 'OK en ronda finalizada se editan otras columnas y los mismos golpes no cuentan como cambio';
END $$;

-- ── 2ª vuelta (revisión Fable 21-dic) ───────────────────────────────────────────────────────────────────────────
-- P1-a: mover una tarjeta de ronda por la tabla (a una cerrada o a una en curso) -> P0003, aunque gestione ambas.
DO $$
BEGIN
  UPDATE public.ronda_libre_jugadores SET ronda_id = 'd2140000-0000-4000-8000-000000000002'
   WHERE id = 'e2140000-0000-4000-8000-000000000001';
  RAISE EXCEPTION 'FALLA: el creador movió por la tabla una tarjeta a una ronda finalizada';
EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK mover tarjeta a ronda cerrada por la tabla -> P0003';
END $$;

DO $$
BEGIN
  UPDATE public.ronda_libre_jugadores SET ronda_id = 'd2140000-0000-4000-8000-000000000003', scores = scores
   WHERE id = 'e2140000-0000-4000-8000-000000000001';
  RAISE EXCEPTION 'FALLA: el creador movió por la tabla una tarjeta entre rondas en curso';
EXCEPTION WHEN SQLSTATE 'P0003' THEN RAISE NOTICE 'OK mover tarjeta entre rondas en curso por la tabla -> P0003';
END $$;

DO $$
DECLARE n integer;
BEGIN
  UPDATE public.ronda_libre_jugadores SET ronda_id = ronda_id, nombre = 'Mismo ronda_id'
   WHERE id = 'e2140000-0000-4000-8000-000000000002';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'FALLA: reescribir el mismo ronda_id se rechazó (% filas)', n; END IF;
  RAISE NOTICE 'OK reescribir el mismo ronda_id no es moverla';
END $$;

-- P2-1: INSERT con golpes en una ronda finalizada -> P0002; sin golpes ({} o NULL) pasa.
DO $$
BEGIN
  INSERT INTO public.ronda_libre_jugadores (ronda_id, nombre, scores)
  VALUES ('d2140000-0000-4000-8000-000000000002', 'Tarde', '{"1": 4}'::jsonb);
  RAISE EXCEPTION 'FALLA: el creador insertó golpes en una ronda finalizada';
EXCEPTION WHEN SQLSTATE 'P0002' THEN RAISE NOTICE 'OK INSERT con golpes en ronda finalizada -> P0002 RONDA_FINALIZED';
END $$;

DO $$
DECLARE n integer;
BEGIN
  INSERT INTO public.ronda_libre_jugadores (ronda_id, nombre, scores)
  VALUES ('d2140000-0000-4000-8000-000000000002', 'Sin golpes', '{}'::jsonb);
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'FALLA: el creador no agregó un jugador sin golpes a la ronda cerrada'; END IF;
  RAISE NOTICE 'OK INSERT sin golpes en ronda finalizada pasa (no mira el estado)';
END $$;

-- P2-3: el diff es por igualdad del valor. Con {"2": [4, 5]} viejo, escribir {"2": [4]} es un cambio (con @> se
-- colaba como "contenido") y se valida -> P0004.
DO $$
BEGIN
  UPDATE public.ronda_libre_jugadores SET scores = '{"1": 5, "2": [4]}'::jsonb
   WHERE id = 'e2140000-0000-4000-8000-000000000003';
  RAISE EXCEPTION 'FALLA: el diff por contención dejó pasar {"2": [4]}';
EXCEPTION WHEN SQLSTATE 'P0004' THEN RAISE NOTICE 'OK diff por igualdad: {"2": [4]} sobre [4, 5] se valida -> P0004';
END $$;

-- P2-2: la guardia lee la ronda FOR SHARE, como la RPC (un cierre concurrente espera a esta escritura). DO sin bloque
-- EXCEPTION: corre en la transacción principal. xmax de la ronda debe cambiar con el UPDATE. El control negativo del
-- final prueba que, sin el FOR SHARE, este mismo paso deja xmax igual (la prueba discrimina).
DO $$
DECLARE antes text; despues text;
BEGIN
  SELECT rl.xmax::text INTO antes FROM public.rondas_libres rl WHERE rl.id = 'd2140000-0000-4000-8000-000000000003';
  UPDATE public.ronda_libre_jugadores SET scores = '{"1": 4}'::jsonb WHERE id = 'e2140000-0000-4000-8000-000000000004';
  SELECT rl.xmax::text INTO despues FROM public.rondas_libres rl WHERE rl.id = 'd2140000-0000-4000-8000-000000000003';
  IF despues IS NOT DISTINCT FROM antes THEN
    RAISE EXCEPTION 'FALLA: la guardia no bloqueó la ronda (xmax % antes y después)', antes;
  END IF;
  RAISE NOTICE 'OK la guardia lee la ronda FOR SHARE (xmax % -> %)', antes, despues;
END $$;

-- ── service_role (endpoints del servidor, E2E) no pasa por la guardia ────────────────────────────────────────
RESET ROLE;
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';

DO $$
DECLARE n integer;
BEGIN
  UPDATE public.ronda_libre_jugadores SET scores = scores || '{"2": 4}'::jsonb WHERE id = 'e2140000-0000-4000-8000-000000000002';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'FALLA: service_role no escribió la ronda finalizada (% filas)', n; END IF;
  RAISE NOTICE 'OK service_role escribe por la tabla sin la guardia';
END $$;

-- Control negativo de P2-2: la misma guardia SIN el FOR SHARE (solo dentro de esta transacción, que hace ROLLBACK) no
-- cambia xmax en el mismo paso. Si esto fallara, la prueba de arriba no estaría midiendo el FOR SHARE.
RESET ROLE;
DO $$
DECLARE def text; sin text;
BEGIN
  def := pg_get_functiondef('public.ronda_libre_jugadores_scores_por_la_tabla()'::regprocedure);
  sin := replace(def, ' FOR SHARE;', ';');
  IF sin = def THEN RAISE EXCEPTION 'FALLA: la guardia ya no tiene FOR SHARE que quitar en el control negativo'; END IF;
  EXECUTE sin;
END $$;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a2140000-0000-4000-8000-000000000001","role":"authenticated"}';
DO $$
DECLARE antes text; despues text;
BEGIN
  SELECT rl.xmax::text INTO antes FROM public.rondas_libres rl WHERE rl.id = 'd2140000-0000-4000-8000-000000000004';
  UPDATE public.ronda_libre_jugadores SET scores = '{"1": 4}'::jsonb WHERE id = 'e2140000-0000-4000-8000-000000000005';
  SELECT rl.xmax::text INTO despues FROM public.rondas_libres rl WHERE rl.id = 'd2140000-0000-4000-8000-000000000004';
  IF despues IS DISTINCT FROM antes THEN
    RAISE EXCEPTION 'FALLA: sin FOR SHARE xmax igual cambió (% -> %): la prueba de bloqueo no discrimina', antes, despues;
  END IF;
  RAISE NOTICE 'OK control negativo: sin FOR SHARE xmax no cambia (%)', antes;
END $$;

ROLLBACK;
