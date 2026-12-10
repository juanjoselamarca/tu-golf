-- Borra los 9 torneos de prueba que Juanjo armó en prod para ensayar el LB Open (7 al 9-dic-2026), con sus 4 eventos de
-- dos formatos, tarjetas de grupo y rondas. Pedido de Juanjo (10-dic): «era yo probando el formato de campeonato para el
-- LB Open, borra todos los torneos que eran test»; confirmó que «LB OPEN 2026» (7-dic, el de la migración
-- 20261208000000_lb_open_2026_admin_max) también era prueba: el evento real del sábado se crea de cero.
--
-- Lista cerrada por id, medida en prod el 10-dic (solo lectura): son TODOS los torneos de Juanjo que no son demo; los
-- inscritos son nombres inventados («Lamarca Sr.», «Welch Jr.»…) sin cuenta, y ninguna tarjeta llegó al historial de
-- nadie (0 historical_rounds, 0 plan_outcomes, 0 sesiones del coach), así que no hay Índice Golfers+ que recalcular.
-- Al escribir esto quedan 2 (los cerrados «Ryder» y «PRUEBA Ryder»): los otros 7 Juanjo los borró desde la app.
--
-- Cada uno se borra con delete_tournament() (20261208120000), la función canónica del «Eliminar torneo» del organizador:
-- se lleva en una transacción el torneo, el vínculo de dos formatos, grupos, tarjetas (rondas_libres), seguidores y
-- borradores. Esa función solo borra draft/open/in_progress: un torneo en otro estado (los 2 cerrados que quedan) se
-- reabre a in_progress justo antes, dentro de la misma transacción.
--
-- Guardas: solo borra si el torneo sigue siendo de Juanjo y no es demo; un id que ya no existe (borrado a mano desde la
-- app antes de aplicar esto) se salta. Una base sin estos torneos (check de esquema, base de pruebas) no hace nada.
-- No lanza errores hacia afuera (trabarían migraciones-prod y las que vienen detrás, como advierten
-- 20261207130000 y 20261208000000): cada torneo va en su propio sub-bloque; si uno falla (historial nuevo de un
-- jugador, un plan_outcomes, la función ausente) ese torneo se revierte entero y queda en un NOTICE, y el resto sigue.
-- Lo único que escapa es una cancelación o un timeout esperando un candado: es transitorio, revierte todo y la
-- siguiente corrida reintenta.
-- Tras aplicarla se confirma con un SELECT de solo lectura que no quedan.
-- Rollback: supabase/migrations/rollback/20261210_borrar_torneos_de_prueba_lb_open_rollback.sql (respaldo del 10-dic).

DO $$
DECLARE
  v_owner CONSTANT uuid := '98c5cb7a-1c0b-4a64-a773-8bd013a92317';
  v_ids   CONSTANT uuid[] := ARRAY[
    'b5a030bb-9a6c-491c-962d-be381fedb685',  -- LB RYDER CUP 2026 (9-dic 23:12, in_progress, las 4 rondas en juego)
    '6450fac9-a32f-45af-9f38-f3a979b17063',  -- LB PADRE E HIJO 2026 (9-dic 23:13, in_progress)
    '14afe3ef-6600-4a3f-abe9-117238ac7872',  -- LB RYDER CUP 2026 (9-dic 23:02, draft)
    '34d0c2a8-e3b1-45b8-8bae-43b8d0e969ad',  -- LB OPEN PADRE E HIJO (9-dic 23:04, draft)
    '84541f7f-e6fc-441a-aa17-e3a11558cb4a',  -- Ryder (9-dic 17:25, closed)
    '51a6f4d6-30fc-4ae6-9ebd-66c27bf58940',  -- LB Ryder 2026 (7-dic, open)
    'bbeb2c9b-5e5d-4099-b574-61edefa72c01',  -- LB PADRE E HIJO 2026 (7-dic, draft)
    '02b4932e-ea9e-4fa6-b38c-b4ab8a31e363',  -- PRUEBA Padre-Hijo (7-dic, in_progress)
    '4abca2d7-ca7b-4271-a725-35a90a142580'   -- PRUEBA Ryder (7-dic, closed)
  ]::uuid[];
  v_id    uuid;
  v_users uuid[];
  n       int := 0;
BEGIN
  FOREACH v_id IN ARRAY v_ids LOOP
    IF NOT EXISTS (SELECT 1 FROM public.tournaments
                   WHERE id = v_id AND organizer_id = v_owner AND es_demo IS NOT TRUE) THEN
      RAISE NOTICE 'borrar_torneos_de_prueba: % no está (o no es de prueba de Juanjo): se salta', v_id;
      CONTINUE;
    END IF;

    BEGIN
      UPDATE public.tournaments SET status = 'in_progress'
      WHERE id = v_id AND status NOT IN ('draft', 'open', 'in_progress');
      v_users := public.delete_tournament(v_id);
      IF cardinality(v_users) > 0 THEN
        -- Medido: 0 historial. Si apareció, alguien jugó de verdad: ese torneo no se borra (el savepoint lo revierte).
        RAISE EXCEPTION 'tenía rondas en el historial de % jugador(es)', cardinality(v_users);
      END IF;
      n := n + 1;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'borrar_torneos_de_prueba: % se salta: %', v_id, SQLERRM;
    END;
  END LOOP;

  RAISE NOTICE 'borrar_torneos_de_prueba: % torneo(s) borrado(s)', n;
END
$$;
