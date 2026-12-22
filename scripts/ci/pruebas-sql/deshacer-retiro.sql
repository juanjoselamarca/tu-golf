-- Pruebas SQL de 20261221130000_deshacer_retiro con ROLES REALES, contra el Postgres desechable del check `esquema`
-- (scripts/ci/esquema.mjs), con todas las migraciones aplicadas.
--
-- Qué exige:
--   · authenticated no ejecuta la RPC (ni el organizador desde el cliente) y el trigger aprobar_en_juego le sigue
--     cortando el UPDATE directo a 'approved' en juego;
--   · como service_role (la ruta /api/game): el UPDATE directo sigue bloqueado; la RPC deshace el WD de quien tiene
--     su fila en la tarjeta de su grupo y sigue en él; la pareja es todo o nada; quien no está en WD (DQ, aprobado,
--     pending, waitlist) no cambia; un torneo finalizado no se toca;
--   · en juego no es un atajo para aprobar: sin su tarjeta (pendiente marcado WD, WD de antes del inicio sin fila,
--     WD que D13 soltó del grupo, WD que nunca tuvo tarjeta en un torneo de varias rondas, jugador_ronda_id que apunta
--     a la fila de otra tarjeta) → sin_tarjeta; su lugar en el equipo ocupado mientras estaba retirado → equipo_lleno;
--   · la tarjeta cerrada NO frena, completa o no (decisión de CTO, 21-dic): por grupos, en rounds y en bola compartida;
--   · el jugador que está en dos grupos (llave: un cruce cerrado y otro abierto) vuelve;
--   · retirado entre rondas y ya abierta la siguiente: vuelve con su tarjeta de la ronda vigente creada en la misma
--     transacción (asegurar_tarjeta_vigente); con la vigente terminada y otra por abrir, vuelve sin crearle nada.
--     Varias rondas por grupos: en la 1 manda la tarjeta del grupo; desde la 2, su `rounds`;
--   · el cupo del torneo (max_players) NO frena: ya ocupaba su lugar;
--   · antes del inicio (torneo open) deshace como siempre;
--   · los predicados de cupo no son ejecutables por anon, authenticated ni service_role, y colocar los usa.
-- Cada caso es un DO que lanza una excepción si el resultado no es el esperado. Todo termina en ROLLBACK.
--
-- Torneos: a1 en juego por grupos (stroke play) · a2 cerrado · a3 tarjeta finalizada · a4 foursome (D13) ·
-- a5 scramble de parejas (tope de equipo) · a6 max_players · a7 open (antes del inicio) · a8 dos rondas sin tarjetas
-- de grupo (legado: se anota en rounds) · a9 foursome con la tarjeta finalizada · aa dos rondas por grupos, entre la 1
-- y la 2 · ab dos rondas por grupos, ronda 2 abierta · ac tres rondas
-- (legado), la 2 terminada y la 3 sin abrir · ad foursome de dos rondas, ronda 2 abierta (D13).

BEGIN;

-- ── Datos (como postgres) ────────────────────────────────────────────────────────────────────────────────────
INSERT INTO auth.users (id, email) VALUES
  ('a1221000-0000-4000-8000-0000000000a0', 'organizador-deshacer-retiro@prueba.test');

INSERT INTO public.tournaments (id, name, slug, organizer_id, date_start, status, max_players, total_rounds) VALUES
  ('b1221000-0000-4000-8000-0000000000a1', 'En juego', 'dr-en-juego', 'a1221000-0000-4000-8000-0000000000a0', current_date, 'in_progress', NULL, 1),
  ('b1221000-0000-4000-8000-0000000000a2', 'Cerrado', 'dr-cerrado', 'a1221000-0000-4000-8000-0000000000a0', current_date, 'closed', NULL, 1),
  ('b1221000-0000-4000-8000-0000000000a3', 'Tarjeta cerrada', 'dr-tarjeta-cerrada', 'a1221000-0000-4000-8000-0000000000a0', current_date, 'in_progress', NULL, 1),
  ('b1221000-0000-4000-8000-0000000000a4', 'Foursome', 'dr-foursome', 'a1221000-0000-4000-8000-0000000000a0', current_date, 'in_progress', NULL, 1),
  ('b1221000-0000-4000-8000-0000000000a5', 'Scramble parejas', 'dr-scramble', 'a1221000-0000-4000-8000-0000000000a0', current_date, 'in_progress', NULL, 1),
  ('b1221000-0000-4000-8000-0000000000a6', 'Cupo', 'dr-cupo', 'a1221000-0000-4000-8000-0000000000a0', current_date, 'in_progress', 2, 1),
  ('b1221000-0000-4000-8000-0000000000a7', 'Abierto', 'dr-abierto', 'a1221000-0000-4000-8000-0000000000a0', current_date, 'open', NULL, 1),
  ('b1221000-0000-4000-8000-0000000000a8', 'Dos rondas', 'dr-dos-rondas', 'a1221000-0000-4000-8000-0000000000a0', current_date, 'in_progress', NULL, 2),
  ('b1221000-0000-4000-8000-0000000000a9', 'Foursome cerrado', 'dr-foursome-cerrado', 'a1221000-0000-4000-8000-0000000000a0', current_date, 'in_progress', NULL, 1),
  ('b1221000-0000-4000-8000-0000000000aa', 'Grupos entre rondas', 'dr-grupos-entre', 'a1221000-0000-4000-8000-0000000000a0', current_date, 'in_progress', NULL, 2),
  ('b1221000-0000-4000-8000-0000000000ab', 'Grupos ronda 2', 'dr-grupos-r2', 'a1221000-0000-4000-8000-0000000000a0', current_date, 'in_progress', NULL, 2),
  ('b1221000-0000-4000-8000-0000000000ac', 'Tres rondas', 'dr-tres-rondas', 'a1221000-0000-4000-8000-0000000000a0', current_date, 'in_progress', NULL, 3),
  ('b1221000-0000-4000-8000-0000000000ad', 'Foursome dos rondas', 'dr-foursome-r2', 'a1221000-0000-4000-8000-0000000000a0', current_date, 'in_progress', NULL, 2);

-- Prefijo del id = torneo: c1 → a1, c2 → a2, … c8 → a8.
INSERT INTO public.players (id, tournament_id, player_name, handicap_at_registration, status, status_reason, pending_user_id) VALUES
  -- a1: b1 retirado; b2+b3 pareja retirada; b4+b5 pareja a medias; b6 DQ; b7 aprobado; b8 pendiente marcado WD (sin
  --     grupo); b9 WD de antes del inicio (en el grupo, sin fila); ba pending; bb waitlist.
  ('c1000000-0000-4000-8000-0000000000b1', 'b1221000-0000-4000-8000-0000000000a1', 'Retirado', 10, 'withdrawn', 'se fue', gen_random_uuid()),
  ('c1000000-0000-4000-8000-0000000000b2', 'b1221000-0000-4000-8000-0000000000a1', 'Pareja A', 11, 'withdrawn', NULL, gen_random_uuid()),
  ('c1000000-0000-4000-8000-0000000000b3', 'b1221000-0000-4000-8000-0000000000a1', 'Pareja B', 12, 'withdrawn', NULL, gen_random_uuid()),
  ('c1000000-0000-4000-8000-0000000000b4', 'b1221000-0000-4000-8000-0000000000a1', 'Medias A', 13, 'withdrawn', NULL, gen_random_uuid()),
  ('c1000000-0000-4000-8000-0000000000b5', 'b1221000-0000-4000-8000-0000000000a1', 'Medias B', 14, 'approved', NULL, gen_random_uuid()),
  ('c1000000-0000-4000-8000-0000000000b6', 'b1221000-0000-4000-8000-0000000000a1', 'Descalificado', 15, 'disqualified', 'firma', gen_random_uuid()),
  ('c1000000-0000-4000-8000-0000000000b7', 'b1221000-0000-4000-8000-0000000000a1', 'Aprobado', 16, 'approved', NULL, gen_random_uuid()),
  ('c1000000-0000-4000-8000-0000000000b8', 'b1221000-0000-4000-8000-0000000000a1', 'Pendiente WD', 17, 'withdrawn', NULL, gen_random_uuid()),
  ('c1000000-0000-4000-8000-0000000000b9', 'b1221000-0000-4000-8000-0000000000a1', 'WD previo', 18, 'withdrawn', NULL, gen_random_uuid()),
  ('c1000000-0000-4000-8000-0000000000ba', 'b1221000-0000-4000-8000-0000000000a1', 'Pendiente', 19, 'pending', NULL, gen_random_uuid()),
  ('c1000000-0000-4000-8000-0000000000bb', 'b1221000-0000-4000-8000-0000000000a1', 'En espera', 20, 'waitlist', NULL, gen_random_uuid()),
  -- bc: retirado en G1 cuyo jugador_ronda_id apunta a una fila de OTRA tarjeta (la de G6).
  ('c1000000-0000-4000-8000-0000000000bc', 'b1221000-0000-4000-8000-0000000000a1', 'Fila ajena', 21, 'withdrawn', NULL, gen_random_uuid()),
  -- bd: jugador de la llave en DOS grupos con su fila en cada tarjeta: G1 (abierta) y G1b (cruce cerrado).
  ('c1000000-0000-4000-8000-0000000000bd', 'b1221000-0000-4000-8000-0000000000a1', 'Dos grupos', 22, 'withdrawn', NULL, gen_random_uuid()),
  ('c2000000-0000-4000-8000-0000000000b1', 'b1221000-0000-4000-8000-0000000000a2', 'Retirado cerrado', 10, 'withdrawn', NULL, gen_random_uuid()),
  -- a3 tarjeta finalizada: b1 se retiró en el hoyo 5 (incompleta); b2 la terminó (17 golpes + una X) y se retiró
  --    después (entre rondas / un toque errado).
  ('c3000000-0000-4000-8000-0000000000b1', 'b1221000-0000-4000-8000-0000000000a3', 'Retirado tarjeta cerrada', 10, 'withdrawn', NULL, gen_random_uuid()),
  ('c3000000-0000-4000-8000-0000000000b2', 'b1221000-0000-4000-8000-0000000000a3', 'Terminó y se retiró', 11, 'withdrawn', NULL, gen_random_uuid()),
  -- a4 foursome: b1 aprobado, b2 colocado (D13 soltó a b3, retirado: sin grupo y sin fila).
  ('c4000000-0000-4000-8000-0000000000b1', 'b1221000-0000-4000-8000-0000000000a4', 'Foursome A', 10, 'approved', NULL, gen_random_uuid()),
  ('c4000000-0000-4000-8000-0000000000b2', 'b1221000-0000-4000-8000-0000000000a4', 'Foursome colocado', 11, 'approved', NULL, gen_random_uuid()),
  ('c4000000-0000-4000-8000-0000000000b3', 'b1221000-0000-4000-8000-0000000000a4', 'Foursome soltado', 12, 'withdrawn', NULL, gen_random_uuid()),
  -- a5 scramble de parejas: b1 aprobado, b2 retirado (conserva su fila), b3 colocado en su lugar.
  ('c5000000-0000-4000-8000-0000000000b1', 'b1221000-0000-4000-8000-0000000000a5', 'Scramble A', 10, 'approved', NULL, gen_random_uuid()),
  ('c5000000-0000-4000-8000-0000000000b2', 'b1221000-0000-4000-8000-0000000000a5', 'Scramble retirado', 11, 'withdrawn', NULL, gen_random_uuid()),
  ('c5000000-0000-4000-8000-0000000000b3', 'b1221000-0000-4000-8000-0000000000a5', 'Scramble colocado', 12, 'approved', NULL, gen_random_uuid()),
  -- a6 max_players = 2: b1 aprobado, b2 aprobado por colocar (D12) mientras b3 estaba retirado.
  ('c6000000-0000-4000-8000-0000000000b1', 'b1221000-0000-4000-8000-0000000000a6', 'Cupo A', 10, 'approved', NULL, gen_random_uuid()),
  ('c6000000-0000-4000-8000-0000000000b2', 'b1221000-0000-4000-8000-0000000000a6', 'Cupo D12', 11, 'approved', NULL, gen_random_uuid()),
  ('c6000000-0000-4000-8000-0000000000b3', 'b1221000-0000-4000-8000-0000000000a6', 'Cupo retirado', 12, 'withdrawn', NULL, gen_random_uuid()),
  -- a7 open: b1 retirado en un grupo sin tarjeta; b2 retirado sin grupo.
  ('c7000000-0000-4000-8000-0000000000b1', 'b1221000-0000-4000-8000-0000000000a7', 'Abierto grupo', 10, 'withdrawn', NULL, gen_random_uuid()),
  ('c7000000-0000-4000-8000-0000000000b2', 'b1221000-0000-4000-8000-0000000000a7', 'Abierto suelto', 11, 'withdrawn', NULL, gen_random_uuid()),
  -- a8 dos rondas, ronda 2 abierta: b1 aprobado; b2 retirado en la ronda 1 (startNextRound no le creó la 2);
  --    b3 retirado en la ronda 2 (tiene su tarjeta de la 2); b4 retirado con la tarjeta de la 2 cerrada.
  ('c8000000-0000-4000-8000-0000000000b1', 'b1221000-0000-4000-8000-0000000000a8', 'Dos rondas A', 10, 'approved', NULL, gen_random_uuid()),
  ('c8000000-0000-4000-8000-0000000000b2', 'b1221000-0000-4000-8000-0000000000a8', 'Retirado en la 1', 11, 'withdrawn', NULL, gen_random_uuid()),
  ('c8000000-0000-4000-8000-0000000000b3', 'b1221000-0000-4000-8000-0000000000a8', 'Retirado en la 2', 12, 'withdrawn', NULL, gen_random_uuid()),
  ('c8000000-0000-4000-8000-0000000000b4', 'b1221000-0000-4000-8000-0000000000a8', 'Retirado 2 cerrada', 13, 'withdrawn', NULL, gen_random_uuid()),
  ('c8000000-0000-4000-8000-0000000000b5', 'b1221000-0000-4000-8000-0000000000a8', 'Retirado 2 completa', 14, 'withdrawn', NULL, gen_random_uuid()),
  -- b6: WD antes del inicio (nunca tuvo tarjeta en ninguna ronda).
  ('c8000000-0000-4000-8000-0000000000b6', 'b1221000-0000-4000-8000-0000000000a8', 'Nunca jugó', 15, 'withdrawn', NULL, gen_random_uuid()),
  -- a9 foursome, tarjeta finalizada: b1+b2 pareja retirada con la tarjeta del EQUIPO completa (sus filas sin golpes:
  --    en bola compartida el score vive en ronda_equipos); b3+b4 pareja retirada con la del equipo a medias.
  ('c9000000-0000-4000-8000-0000000000b1', 'b1221000-0000-4000-8000-0000000000a9', 'Foursome 1A', 10, 'withdrawn', NULL, gen_random_uuid()),
  ('c9000000-0000-4000-8000-0000000000b2', 'b1221000-0000-4000-8000-0000000000a9', 'Foursome 1B', 11, 'withdrawn', NULL, gen_random_uuid()),
  ('c9000000-0000-4000-8000-0000000000b3', 'b1221000-0000-4000-8000-0000000000a9', 'Foursome 2A', 12, 'withdrawn', NULL, gen_random_uuid()),
  ('c9000000-0000-4000-8000-0000000000b4', 'b1221000-0000-4000-8000-0000000000a9', 'Foursome 2B', 13, 'withdrawn', NULL, gen_random_uuid()),
  -- aa dos rondas por grupos, entre la 1 y la 2 (solo hay rounds de la 1): b1 terminó la 1 y se retiró; b2 se retiró
  --    a mitad de la 1.
  ('ca000000-0000-4000-8000-0000000000b1', 'b1221000-0000-4000-8000-0000000000aa', 'Entre rondas', 10, 'withdrawn', NULL, gen_random_uuid()),
  ('ca000000-0000-4000-8000-0000000000b2', 'b1221000-0000-4000-8000-0000000000aa', 'A mitad de la 1', 11, 'withdrawn', NULL, gen_random_uuid()),
  -- ab dos rondas por grupos, ronda 2 abierta: b1 tiene su tarjeta de la 2 abierta (su fila de la 1, en la tarjeta
  --    del grupo ya finalizada, quedó a medias: no es la vigente).
  ('cb000000-0000-4000-8000-0000000000b1', 'b1221000-0000-4000-8000-0000000000ab', 'Ronda 2 abierta', 10, 'withdrawn', NULL, gen_random_uuid()),
  -- ac tres rondas, la 2 terminada (todos cerrados) y la 3 sin abrir: b1 jugó la 1 y la 2; b2 se retiró al final de
  --    la 1 (startNextRound no le creó la 2).
  ('cc000000-0000-4000-8000-0000000000b1', 'b1221000-0000-4000-8000-0000000000ac', 'Tres rondas A', 10, 'approved', NULL, gen_random_uuid()),
  ('cc000000-0000-4000-8000-0000000000b2', 'b1221000-0000-4000-8000-0000000000ac', 'Retirado tras la 1', 11, 'withdrawn', NULL, gen_random_uuid()),
  -- ad foursome de dos rondas, ronda 2 abierta: b1 sigue en su grupo; b2 se retiró y D13 lo soltó del grupo y de la
  --    tarjeta (colocar), pero conserva su `rounds` de la 1.
  ('cd000000-0000-4000-8000-0000000000b1', 'b1221000-0000-4000-8000-0000000000ad', 'Foursome r2 A', 10, 'approved', NULL, gen_random_uuid()),
  ('cd000000-0000-4000-8000-0000000000b2', 'b1221000-0000-4000-8000-0000000000ad', 'Foursome r2 soltado', 11, 'withdrawn', NULL, gen_random_uuid()),
  --    b3: en el grupo pero sin fila enlazada (jugador_ronda_id null), con su `rounds` de la 1.
  ('cd000000-0000-4000-8000-0000000000b3', 'b1221000-0000-4000-8000-0000000000ad', 'Foursome r2 sin fila', 12, 'withdrawn', NULL, gen_random_uuid());

INSERT INTO public.rondas_libres (id, codigo, course_name, fecha, creador_id, formato_juego, holes, estado) VALUES
  ('d1000000-0000-4000-8000-0000000000a1', 'DR1221', 'Cancha', current_date, 'a1221000-0000-4000-8000-0000000000a0', 'stroke_play', 18, 'en_curso'),
  ('d1000000-0000-4000-8000-0000000000a2', 'DR1222', 'Cancha', current_date, 'a1221000-0000-4000-8000-0000000000a0', 'stroke_play', 18, 'finalizada'),
  ('d3000000-0000-4000-8000-0000000000a1', 'DR3221', 'Cancha', current_date, 'a1221000-0000-4000-8000-0000000000a0', 'stroke_play', 18, 'finalizada'),
  ('d4000000-0000-4000-8000-0000000000a1', 'DR4221', 'Cancha', current_date, 'a1221000-0000-4000-8000-0000000000a0', 'foursome', 18, 'en_curso'),
  ('d5000000-0000-4000-8000-0000000000a1', 'DR5221', 'Cancha', current_date, 'a1221000-0000-4000-8000-0000000000a0', 'scramble', 18, 'en_curso'),
  ('d6000000-0000-4000-8000-0000000000a1', 'DR6221', 'Cancha', current_date, 'a1221000-0000-4000-8000-0000000000a0', 'stroke_play', 18, 'en_curso'),
  ('d9000000-0000-4000-8000-0000000000a1', 'DR9221', 'Cancha', current_date, 'a1221000-0000-4000-8000-0000000000a0', 'foursome', 18, 'finalizada'),
  ('da000000-0000-4000-8000-0000000000a1', 'DRA221', 'Cancha', current_date, 'a1221000-0000-4000-8000-0000000000a0', 'stroke_play', 18, 'finalizada'),
  ('db000000-0000-4000-8000-0000000000a1', 'DRB221', 'Cancha', current_date, 'a1221000-0000-4000-8000-0000000000a0', 'stroke_play', 18, 'finalizada'),
  ('dd000000-0000-4000-8000-0000000000a1', 'DRD221', 'Cancha', current_date, 'a1221000-0000-4000-8000-0000000000a0', 'foursome', 18, 'finalizada');

-- Filas de tarjeta reales (la que el inicio o colocar materializan), una por jugador con tarjeta.
INSERT INTO public.ronda_libre_jugadores (id, ronda_id, nombre, handicap) VALUES
  ('f1000000-0000-4000-8000-0000000000b1', 'd1000000-0000-4000-8000-0000000000a1', 'Retirado', 10),
  ('f1000000-0000-4000-8000-0000000000b2', 'd1000000-0000-4000-8000-0000000000a1', 'Pareja A', 11),
  ('f1000000-0000-4000-8000-0000000000b3', 'd1000000-0000-4000-8000-0000000000a1', 'Pareja B', 12),
  ('f1000000-0000-4000-8000-0000000000b4', 'd1000000-0000-4000-8000-0000000000a1', 'Medias A', 13),
  ('f1000000-0000-4000-8000-0000000000b5', 'd1000000-0000-4000-8000-0000000000a1', 'Medias B', 14),
  ('f1000000-0000-4000-8000-0000000000b6', 'd1000000-0000-4000-8000-0000000000a1', 'Descalificado', 15),
  ('f1000000-0000-4000-8000-0000000000b7', 'd1000000-0000-4000-8000-0000000000a1', 'Aprobado', 16),
  ('f3000000-0000-4000-8000-0000000000b1', 'd3000000-0000-4000-8000-0000000000a1', 'Retirado tarjeta cerrada', 10),
  ('f4000000-0000-4000-8000-0000000000b1', 'd4000000-0000-4000-8000-0000000000a1', 'Foursome A', 10),
  ('f4000000-0000-4000-8000-0000000000b2', 'd4000000-0000-4000-8000-0000000000a1', 'Foursome colocado', 11),
  ('f5000000-0000-4000-8000-0000000000b1', 'd5000000-0000-4000-8000-0000000000a1', 'Scramble A', 10),
  ('f5000000-0000-4000-8000-0000000000b2', 'd5000000-0000-4000-8000-0000000000a1', 'Scramble retirado', 11),
  ('f5000000-0000-4000-8000-0000000000b3', 'd5000000-0000-4000-8000-0000000000a1', 'Scramble colocado', 12),
  ('f6000000-0000-4000-8000-0000000000b1', 'd6000000-0000-4000-8000-0000000000a1', 'Cupo A', 10),
  ('f6000000-0000-4000-8000-0000000000b2', 'd6000000-0000-4000-8000-0000000000a1', 'Cupo D12', 11),
  ('f6000000-0000-4000-8000-0000000000b3', 'd6000000-0000-4000-8000-0000000000a1', 'Cupo retirado', 12),
  ('f6000000-0000-4000-8000-0000000000bc', 'd6000000-0000-4000-8000-0000000000a1', 'Fila ajena', 21),
  ('f3000000-0000-4000-8000-0000000000b2', 'd3000000-0000-4000-8000-0000000000a1', 'Terminó y se retiró', 11),
  ('f9000000-0000-4000-8000-0000000000b1', 'd9000000-0000-4000-8000-0000000000a1', 'Foursome 1A', 10),
  ('f9000000-0000-4000-8000-0000000000b2', 'd9000000-0000-4000-8000-0000000000a1', 'Foursome 1B', 11),
  ('f9000000-0000-4000-8000-0000000000b3', 'd9000000-0000-4000-8000-0000000000a1', 'Foursome 2A', 12),
  ('f9000000-0000-4000-8000-0000000000b4', 'd9000000-0000-4000-8000-0000000000a1', 'Foursome 2B', 13),
  ('fa000000-0000-4000-8000-0000000000b1', 'da000000-0000-4000-8000-0000000000a1', 'Entre rondas', 10),
  ('fa000000-0000-4000-8000-0000000000b2', 'da000000-0000-4000-8000-0000000000a1', 'A mitad de la 1', 11),
  ('fb000000-0000-4000-8000-0000000000b1', 'db000000-0000-4000-8000-0000000000a1', 'Ronda 2 abierta', 10),
  ('f1000000-0000-4000-8000-0000000000bd', 'd1000000-0000-4000-8000-0000000000a1', 'Dos grupos', 22),
  ('f1000000-0000-4000-8000-0000000000be', 'd1000000-0000-4000-8000-0000000000a2', 'Dos grupos', 22),
  ('fd000000-0000-4000-8000-0000000000b1', 'dd000000-0000-4000-8000-0000000000a1', 'Foursome r2 A', 10);

-- Golpes de las tarjetas finalizadas (como las deja el scorer: claves = número de hoyo).
UPDATE public.ronda_libre_jugadores SET scores = (SELECT jsonb_object_agg(h::text, 5) FROM generate_series(1, 5) h)
 WHERE id IN ('f3000000-0000-4000-8000-0000000000b1', 'fa000000-0000-4000-8000-0000000000b2', 'fb000000-0000-4000-8000-0000000000b1');
UPDATE public.ronda_libre_jugadores SET scores = (SELECT jsonb_object_agg(h::text, 4) FROM generate_series(1, 17) h),
       fuera_del_hoyo = '{"18": true}'::jsonb
 WHERE id = 'f3000000-0000-4000-8000-0000000000b2';
UPDATE public.ronda_libre_jugadores SET scores = (SELECT jsonb_object_agg(h::text, 4) FROM generate_series(1, 18) h)
 WHERE id = 'fa000000-0000-4000-8000-0000000000b1';
INSERT INTO public.ronda_equipos (id, ronda_id, nombre, scores) VALUES
  ('99000000-0000-4000-8000-0000000000e1', 'd9000000-0000-4000-8000-0000000000a1', 'Pareja 1',
   (SELECT jsonb_object_agg(h::text, 4) FROM generate_series(1, 18) h)),
  ('99000000-0000-4000-8000-0000000000e2', 'd9000000-0000-4000-8000-0000000000a1', 'Pareja 2',
   (SELECT jsonb_object_agg(h::text, 4) FROM generate_series(1, 9) h));
INSERT INTO public.ronda_equipo_jugadores (equipo_id, jugador_id, orden) VALUES
  ('99000000-0000-4000-8000-0000000000e1', 'f9000000-0000-4000-8000-0000000000b1', 1),
  ('99000000-0000-4000-8000-0000000000e1', 'f9000000-0000-4000-8000-0000000000b2', 2),
  ('99000000-0000-4000-8000-0000000000e2', 'f9000000-0000-4000-8000-0000000000b3', 1),
  ('99000000-0000-4000-8000-0000000000e2', 'f9000000-0000-4000-8000-0000000000b4', 2);

INSERT INTO public.tournament_groups (id, tournament_id, name, ronda_libre_id) VALUES
  ('e1000000-0000-4000-8000-0000000000a1', 'b1221000-0000-4000-8000-0000000000a1', 'G1', 'd1000000-0000-4000-8000-0000000000a1'),
  ('e1000000-0000-4000-8000-0000000000a2', 'b1221000-0000-4000-8000-0000000000a1', 'G1b', 'd1000000-0000-4000-8000-0000000000a2'),
  ('e3000000-0000-4000-8000-0000000000a1', 'b1221000-0000-4000-8000-0000000000a3', 'G3', 'd3000000-0000-4000-8000-0000000000a1'),
  ('e4000000-0000-4000-8000-0000000000a1', 'b1221000-0000-4000-8000-0000000000a4', 'G4', 'd4000000-0000-4000-8000-0000000000a1'),
  ('e5000000-0000-4000-8000-0000000000a1', 'b1221000-0000-4000-8000-0000000000a5', 'G5', 'd5000000-0000-4000-8000-0000000000a1'),
  ('e6000000-0000-4000-8000-0000000000a1', 'b1221000-0000-4000-8000-0000000000a6', 'G6', 'd6000000-0000-4000-8000-0000000000a1'),
  ('e7000000-0000-4000-8000-0000000000a1', 'b1221000-0000-4000-8000-0000000000a7', 'G7', NULL),
  ('e9000000-0000-4000-8000-0000000000a1', 'b1221000-0000-4000-8000-0000000000a9', 'G9', 'd9000000-0000-4000-8000-0000000000a1'),
  ('ea000000-0000-4000-8000-0000000000a1', 'b1221000-0000-4000-8000-0000000000aa', 'GA', 'da000000-0000-4000-8000-0000000000a1'),
  ('eb000000-0000-4000-8000-0000000000a1', 'b1221000-0000-4000-8000-0000000000ab', 'GB', 'db000000-0000-4000-8000-0000000000a1'),
  ('ed000000-0000-4000-8000-0000000000a1', 'b1221000-0000-4000-8000-0000000000ad', 'GD', 'dd000000-0000-4000-8000-0000000000a1');

INSERT INTO public.tournament_group_players (group_id, player_id, jugador_ronda_id) VALUES
  ('e1000000-0000-4000-8000-0000000000a1', 'c1000000-0000-4000-8000-0000000000b1', 'f1000000-0000-4000-8000-0000000000b1'),
  ('e1000000-0000-4000-8000-0000000000a1', 'c1000000-0000-4000-8000-0000000000b2', 'f1000000-0000-4000-8000-0000000000b2'),
  ('e1000000-0000-4000-8000-0000000000a1', 'c1000000-0000-4000-8000-0000000000b3', 'f1000000-0000-4000-8000-0000000000b3'),
  ('e1000000-0000-4000-8000-0000000000a1', 'c1000000-0000-4000-8000-0000000000b4', 'f1000000-0000-4000-8000-0000000000b4'),
  ('e1000000-0000-4000-8000-0000000000a1', 'c1000000-0000-4000-8000-0000000000b5', 'f1000000-0000-4000-8000-0000000000b5'),
  ('e1000000-0000-4000-8000-0000000000a1', 'c1000000-0000-4000-8000-0000000000b6', 'f1000000-0000-4000-8000-0000000000b6'),
  ('e1000000-0000-4000-8000-0000000000a1', 'c1000000-0000-4000-8000-0000000000b7', 'f1000000-0000-4000-8000-0000000000b7'),
  ('e1000000-0000-4000-8000-0000000000a1', 'c1000000-0000-4000-8000-0000000000b9', NULL),
  ('e3000000-0000-4000-8000-0000000000a1', 'c3000000-0000-4000-8000-0000000000b1', 'f3000000-0000-4000-8000-0000000000b1'),
  ('e4000000-0000-4000-8000-0000000000a1', 'c4000000-0000-4000-8000-0000000000b1', 'f4000000-0000-4000-8000-0000000000b1'),
  ('e4000000-0000-4000-8000-0000000000a1', 'c4000000-0000-4000-8000-0000000000b2', 'f4000000-0000-4000-8000-0000000000b2'),
  ('e5000000-0000-4000-8000-0000000000a1', 'c5000000-0000-4000-8000-0000000000b1', 'f5000000-0000-4000-8000-0000000000b1'),
  ('e5000000-0000-4000-8000-0000000000a1', 'c5000000-0000-4000-8000-0000000000b2', 'f5000000-0000-4000-8000-0000000000b2'),
  ('e5000000-0000-4000-8000-0000000000a1', 'c5000000-0000-4000-8000-0000000000b3', 'f5000000-0000-4000-8000-0000000000b3'),
  ('e6000000-0000-4000-8000-0000000000a1', 'c6000000-0000-4000-8000-0000000000b1', 'f6000000-0000-4000-8000-0000000000b1'),
  ('e6000000-0000-4000-8000-0000000000a1', 'c6000000-0000-4000-8000-0000000000b2', 'f6000000-0000-4000-8000-0000000000b2'),
  ('e6000000-0000-4000-8000-0000000000a1', 'c6000000-0000-4000-8000-0000000000b3', 'f6000000-0000-4000-8000-0000000000b3'),
  ('e7000000-0000-4000-8000-0000000000a1', 'c7000000-0000-4000-8000-0000000000b1', NULL),
  ('e1000000-0000-4000-8000-0000000000a1', 'c1000000-0000-4000-8000-0000000000bc', 'f6000000-0000-4000-8000-0000000000bc'),
  ('e3000000-0000-4000-8000-0000000000a1', 'c3000000-0000-4000-8000-0000000000b2', 'f3000000-0000-4000-8000-0000000000b2'),
  ('e9000000-0000-4000-8000-0000000000a1', 'c9000000-0000-4000-8000-0000000000b1', 'f9000000-0000-4000-8000-0000000000b1'),
  ('e9000000-0000-4000-8000-0000000000a1', 'c9000000-0000-4000-8000-0000000000b2', 'f9000000-0000-4000-8000-0000000000b2'),
  ('e9000000-0000-4000-8000-0000000000a1', 'c9000000-0000-4000-8000-0000000000b3', 'f9000000-0000-4000-8000-0000000000b3'),
  ('e9000000-0000-4000-8000-0000000000a1', 'c9000000-0000-4000-8000-0000000000b4', 'f9000000-0000-4000-8000-0000000000b4'),
  ('ea000000-0000-4000-8000-0000000000a1', 'ca000000-0000-4000-8000-0000000000b1', 'fa000000-0000-4000-8000-0000000000b1'),
  ('ea000000-0000-4000-8000-0000000000a1', 'ca000000-0000-4000-8000-0000000000b2', 'fa000000-0000-4000-8000-0000000000b2'),
  ('eb000000-0000-4000-8000-0000000000a1', 'cb000000-0000-4000-8000-0000000000b1', 'fb000000-0000-4000-8000-0000000000b1'),
  ('e1000000-0000-4000-8000-0000000000a1', 'c1000000-0000-4000-8000-0000000000bd', 'f1000000-0000-4000-8000-0000000000bd'),
  ('e1000000-0000-4000-8000-0000000000a2', 'c1000000-0000-4000-8000-0000000000bd', 'f1000000-0000-4000-8000-0000000000be'),
  ('ed000000-0000-4000-8000-0000000000a1', 'cd000000-0000-4000-8000-0000000000b1', 'fd000000-0000-4000-8000-0000000000b1'),
  ('ed000000-0000-4000-8000-0000000000a1', 'cd000000-0000-4000-8000-0000000000b3', NULL);

-- a8: tarjetas individuales (rounds). Ronda 1 cerrada para todos; la 2 la abrió startNextRound solo para quienes
-- estaban aprobados (b1, b3, b4); b2 se retiró al terminar la 1; b3 y b4 se retiraron después, b4 con su tarjeta de
-- la 2 ya cerrada.
INSERT INTO public.rounds (tournament_id, player_id, round_number, status) VALUES
  ('b1221000-0000-4000-8000-0000000000a8', 'c8000000-0000-4000-8000-0000000000b1', 1, 'closed'),
  ('b1221000-0000-4000-8000-0000000000a8', 'c8000000-0000-4000-8000-0000000000b2', 1, 'closed'),
  ('b1221000-0000-4000-8000-0000000000a8', 'c8000000-0000-4000-8000-0000000000b3', 1, 'closed'),
  ('b1221000-0000-4000-8000-0000000000a8', 'c8000000-0000-4000-8000-0000000000b4', 1, 'closed'),
  ('b1221000-0000-4000-8000-0000000000a8', 'c8000000-0000-4000-8000-0000000000b1', 2, 'in_progress'),
  ('b1221000-0000-4000-8000-0000000000a8', 'c8000000-0000-4000-8000-0000000000b3', 2, 'in_progress'),
  ('b1221000-0000-4000-8000-0000000000a8', 'c8000000-0000-4000-8000-0000000000b4', 2, 'closed'),
  ('b1221000-0000-4000-8000-0000000000a8', 'c8000000-0000-4000-8000-0000000000b5', 1, 'closed'),
  ('b1221000-0000-4000-8000-0000000000a8', 'c8000000-0000-4000-8000-0000000000b5', 2, 'closed'),
  -- aa: entre la 1 y la 2, solo tarjetas de la 1. ab: startNextRound ya abrió la 2.
  ('b1221000-0000-4000-8000-0000000000aa', 'ca000000-0000-4000-8000-0000000000b1', 1, 'closed'),
  ('b1221000-0000-4000-8000-0000000000aa', 'ca000000-0000-4000-8000-0000000000b2', 1, 'closed'),
  ('b1221000-0000-4000-8000-0000000000ab', 'cb000000-0000-4000-8000-0000000000b1', 1, 'closed'),
  ('b1221000-0000-4000-8000-0000000000ab', 'cb000000-0000-4000-8000-0000000000b1', 2, 'in_progress'),
  -- ac: la 1 y la 2 cerradas; b2 solo tiene la 1.
  ('b1221000-0000-4000-8000-0000000000ac', 'cc000000-0000-4000-8000-0000000000b1', 1, 'closed'),
  ('b1221000-0000-4000-8000-0000000000ac', 'cc000000-0000-4000-8000-0000000000b1', 2, 'closed'),
  ('b1221000-0000-4000-8000-0000000000ac', 'cc000000-0000-4000-8000-0000000000b2', 1, 'closed'),
  -- ad: los dos jugaron la 1; startNextRound abrió la 2 solo para b1 (b2 ya estaba retirado).
  ('b1221000-0000-4000-8000-0000000000ad', 'cd000000-0000-4000-8000-0000000000b1', 1, 'closed'),
  ('b1221000-0000-4000-8000-0000000000ad', 'cd000000-0000-4000-8000-0000000000b2', 1, 'closed'),
  ('b1221000-0000-4000-8000-0000000000ad', 'cd000000-0000-4000-8000-0000000000b3', 1, 'closed'),
  ('b1221000-0000-4000-8000-0000000000ad', 'cd000000-0000-4000-8000-0000000000b1', 2, 'in_progress');
-- a8 b5: su tarjeta de la 2 cerrada con los 18 hoyos (b4 la tiene cerrada sin golpes).
INSERT INTO public.hole_scores (round_id, hole_number, par, gross_score)
SELECT r.id, h, 4, 5 FROM public.rounds r, generate_series(1, 18) h
 WHERE r.player_id = 'c8000000-0000-4000-8000-0000000000b5' AND r.round_number = 2;

-- Ayuda (pg_temp, sesión de la prueba): la RPC tiene que fallar con P0003 y este hint, sin escribir nada.
CREATE FUNCTION pg_temp.espera_hint(p_t uuid, p_ids uuid[], p_tope integer, p_hint text, p_caso text) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE v_hint text; v_antes text[]; v_despues text[];
BEGIN
  v_antes := ARRAY(SELECT status FROM public.players WHERE id = ANY (p_ids) ORDER BY id);
  BEGIN
    PERFORM public.deshacer_retiro(p_t, p_ids, p_tope);
  EXCEPTION WHEN SQLSTATE 'P0003' THEN
    GET STACKED DIAGNOSTICS v_hint = PG_EXCEPTION_HINT;
  END;
  IF v_hint IS DISTINCT FROM p_hint THEN
    RAISE EXCEPTION 'FALLA (%): esperaba P0003 %, salió %', p_caso, p_hint, COALESCE(v_hint, 'sin error');
  END IF;
  v_despues := ARRAY(SELECT status FROM public.players WHERE id = ANY (p_ids) ORDER BY id);
  IF v_antes IS DISTINCT FROM v_despues THEN
    RAISE EXCEPTION 'FALLA (%): falló pero cambió el estado (% → %)', p_caso, v_antes, v_despues;
  END IF;
  RAISE NOTICE 'OK %: %', p_hint, p_caso;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.espera_hint(uuid, uuid[], integer, text, text) TO service_role;

-- ── El organizador, desde el cliente (authenticated) ─────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"a1221000-0000-4000-8000-0000000000a0","role":"authenticated"}';

DO $$
DECLARE bloqueado boolean := false;
BEGIN
  BEGIN
    PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a1', ARRAY['c1000000-0000-4000-8000-0000000000b1']::uuid[]);
  EXCEPTION WHEN insufficient_privilege THEN
    bloqueado := true;
  END;
  IF NOT bloqueado THEN RAISE EXCEPTION 'FALLA: authenticated ejecutó deshacer_retiro'; END IF;
  RAISE NOTICE 'OK authenticated no ejecuta deshacer_retiro';
END $$;

DO $$
DECLARE bloqueado boolean := false;
BEGIN
  BEGIN
    UPDATE public.players SET status = 'approved' WHERE id = 'c1000000-0000-4000-8000-0000000000b1';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'El torneo ya empezó%' THEN RAISE; END IF;
    bloqueado := true;
  END;
  IF NOT bloqueado THEN RAISE EXCEPTION 'FALLA: en juego authenticated reaprobó a un retirado con un UPDATE directo'; END IF;
  RAISE NOTICE 'OK en juego authenticated no reaprueba con un UPDATE directo';
END $$;

-- ── service_role (la ruta /api/game) ─────────────────────────────────────────────────────────────────────────
-- Desde acá todo corre como service_role real hasta el ROLLBACK (authenticated no es miembro de service_role: para
-- cambiar de un rol al otro hay que volver a postgres una sola vez).
RESET ROLE;
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';

DO $$
BEGIN
  IF current_user <> 'service_role' THEN RAISE EXCEPTION 'FALLA: la prueba no corre como service_role (%)', current_user; END IF;
  IF has_function_privilege('anon', 'public.deshacer_retiro(uuid, uuid[], integer)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.deshacer_retiro(uuid, uuid[], integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALLA: anon o authenticated tienen EXECUTE sobre deshacer_retiro';
  END IF;
  IF NOT has_function_privilege('service_role', 'public.deshacer_retiro(uuid, uuid[], integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALLA: service_role no ejecuta deshacer_retiro';
  END IF;
  -- Los dos predicados de cupo, para los tres roles de la API: ninguno los ejecuta (son internos de las RPC).
  IF EXISTS (SELECT 1 FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) AS rol,
                           unnest(ARRAY['public.cupo_del_torneo_excedido(uuid, integer)',
                                        'public.equipo_excede_su_tope(uuid, integer, integer)']) AS fn
              WHERE has_function_privilege(rol, fn, 'EXECUTE')) THEN
    RAISE EXCEPTION 'FALLA: un predicado de cupo quedó ejecutable por anon, authenticated o service_role';
  END IF;
  IF to_regprocedure('public.deshacer_retiro(uuid, uuid[])') IS NOT NULL THEN
    RAISE EXCEPTION 'FALLA: quedó la firma vieja de deshacer_retiro';
  END IF;
  RAISE NOTICE 'OK corre como service_role; anon y authenticated sin EXECUTE; predicados internos';
END $$;

-- El trigger sigue cortando el UPDATE directo (el bug original: la ruta hacía esto y respondía 500).
DO $$
DECLARE bloqueado boolean := false;
BEGIN
  BEGIN
    UPDATE public.players SET status = 'approved' WHERE id = 'c1000000-0000-4000-8000-0000000000b1';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'El torneo ya empezó%' THEN RAISE; END IF;
    bloqueado := true;
  END;
  IF NOT bloqueado THEN RAISE EXCEPTION 'FALLA: en juego service_role reaprobó con un UPDATE directo'; END IF;
  RAISE NOTICE 'OK el trigger aprobar_en_juego sigue cortando el UPDATE directo de service_role';
END $$;

-- ── Atajo para aprobar: sin su tarjeta no vuelve (P1) ──────────────────────────────────────────────────────
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a1', ARRAY['c1000000-0000-4000-8000-0000000000b8']::uuid[], NULL,
  'sin_tarjeta', 'pendiente marcado WD, sin grupo');
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a1', ARRAY['c1000000-0000-4000-8000-0000000000b9']::uuid[], NULL,
  'sin_tarjeta', 'WD de antes del inicio: en el grupo pero sin jugador_ronda_id');
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a4', ARRAY['c4000000-0000-4000-8000-0000000000b3']::uuid[], NULL,
  'sin_tarjeta', 'foursome: WD que D13 soltó del grupo y de la tarjeta');
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a8', ARRAY['c8000000-0000-4000-8000-0000000000b6']::uuid[], NULL,
  'sin_tarjeta', 'dos rondas: WD de antes del inicio, nunca tuvo tarjeta');
-- Por grupos desde la ronda 2: su `rounds` de la 1 no alcanza si ya no está en un grupo (D13 lo soltó).
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000ad', ARRAY['cd000000-0000-4000-8000-0000000000b2']::uuid[], NULL,
  'sin_tarjeta', 'foursome de dos rondas, ronda 2: WD que D13 soltó del grupo, con su rounds de la 1');
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000ad', ARRAY['cd000000-0000-4000-8000-0000000000b3']::uuid[], NULL,
  'sin_tarjeta', 'foursome de dos rondas, ronda 2: en el grupo sin fila enlazada, con su rounds de la 1');
-- La pareja con uno sin tarjeta tampoco vuelve a medias.
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a1',
  ARRAY['c1000000-0000-4000-8000-0000000000b1', 'c1000000-0000-4000-8000-0000000000b9']::uuid[], NULL,
  'sin_tarjeta', 'pareja con uno sin fila: nadie cambia');
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a1', ARRAY['c1000000-0000-4000-8000-0000000000bc']::uuid[], NULL,
  'sin_tarjeta', 'jugador_ronda_id apunta a una fila de otra tarjeta');

-- ── Su lugar ocupado mientras estaba retirado (P2) ─────────────────────────────────────────────────────────
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a5', ARRAY['c5000000-0000-4000-8000-0000000000b2']::uuid[], 2,
  'equipo_lleno', 'scramble de parejas: colocar ocupó su lugar en el equipo');

-- ── Estado ─────────────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a1',
  ARRAY['c1000000-0000-4000-8000-0000000000b4', 'c1000000-0000-4000-8000-0000000000b5']::uuid[], NULL,
  'estado_cambio', 'pareja a medias (WD + aprobado): todo o nada');
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a1', ARRAY['c1000000-0000-4000-8000-0000000000b6']::uuid[], NULL,
  'estado_cambio', 'un DQ no cambia');
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a1', ARRAY['c1000000-0000-4000-8000-0000000000b7']::uuid[], NULL,
  'estado_cambio', 'un aprobado no cambia');
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a1', ARRAY['c1000000-0000-4000-8000-0000000000ba']::uuid[], NULL,
  'estado_cambio', 'un pending no se aprueba por acá');
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a1', ARRAY['c1000000-0000-4000-8000-0000000000bb']::uuid[], NULL,
  'estado_cambio', 'un waitlist no se aprueba por acá');
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a1', ARRAY['c2000000-0000-4000-8000-0000000000b1']::uuid[], NULL,
  'estado_cambio', 'un jugador de otro torneo no se toca');
SELECT pg_temp.espera_hint('b1221000-0000-4000-8000-0000000000a2', ARRAY['c2000000-0000-4000-8000-0000000000b1']::uuid[], NULL,
  'torneo_cerrado', 'torneo finalizado: el WD queda');

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.players WHERE id = 'c1000000-0000-4000-8000-0000000000b6'
                  AND status = 'disqualified' AND status_reason = 'firma') THEN
    RAISE EXCEPTION 'FALLA: el DQ cambió';
  END IF;
  RAISE NOTICE 'OK el DQ conserva su motivo';
END $$;

-- ── Casos felices ──────────────────────────────────────────────────────────────────────────────────────────
-- En juego, con su fila en la tarjeta del grupo: vuelve a approved y sigue en su grupo con la misma fila.
DO $$
DECLARE n integer;
BEGIN
  n := public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a1', ARRAY['c1000000-0000-4000-8000-0000000000b1']::uuid[]);
  IF n <> 1 THEN RAISE EXCEPTION 'FALLA: deshacer devolvió % filas', n; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.players WHERE id = 'c1000000-0000-4000-8000-0000000000b1'
                  AND status = 'approved' AND status_reason IS NULL AND status_changed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'FALLA: el retirado no quedó approved con status_reason limpio';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tournament_group_players WHERE player_id = 'c1000000-0000-4000-8000-0000000000b1'
                  AND group_id = 'e1000000-0000-4000-8000-0000000000a1'
                  AND jugador_ronda_id = 'f1000000-0000-4000-8000-0000000000b1') THEN
    RAISE EXCEPTION 'FALLA: el jugador no sigue en su grupo con su fila';
  END IF;
  RAISE NOTICE 'OK en juego deshacer devuelve al retirado a approved, en su grupo y con su fila';
END $$;

-- Pareja retirada completa: vuelven los dos.
DO $$
DECLARE n integer;
BEGIN
  n := public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a1',
         ARRAY['c1000000-0000-4000-8000-0000000000b2', 'c1000000-0000-4000-8000-0000000000b3']::uuid[]);
  IF n <> 2 OR (SELECT count(*) FROM public.players WHERE id IN ('c1000000-0000-4000-8000-0000000000b2',
                'c1000000-0000-4000-8000-0000000000b3') AND status = 'approved') <> 2 THEN
    RAISE EXCEPTION 'FALLA: la pareja no volvió completa (% filas)', n;
  END IF;
  RAISE NOTICE 'OK la pareja retirada vuelve completa';
END $$;

-- Con tope de equipo holgado (o sin tope) el retirado del scramble sí vuelve: el freno es el tope, no el formato.
DO $$
BEGIN
  PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a5', ARRAY['c5000000-0000-4000-8000-0000000000b2']::uuid[], 3);
  IF NOT EXISTS (SELECT 1 FROM public.players WHERE id = 'c5000000-0000-4000-8000-0000000000b2' AND status = 'approved') THEN
    RAISE EXCEPTION 'FALLA: con tope 3 el retirado del scramble no volvió';
  END IF;
  RAISE NOTICE 'OK scramble: con lugar en el equipo vuelve';
END $$;

-- Dos rondas: retirado durante la ronda 2, con su tarjeta de la 2 abierta, vuelve.
DO $$
BEGIN
  PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a8', ARRAY['c8000000-0000-4000-8000-0000000000b3']::uuid[]);
  IF NOT EXISTS (SELECT 1 FROM public.players WHERE id = 'c8000000-0000-4000-8000-0000000000b3' AND status = 'approved') THEN
    RAISE EXCEPTION 'FALLA: el retirado con tarjeta de la ronda 2 no volvió';
  END IF;
  RAISE NOTICE 'OK dos rondas: con su tarjeta de la ronda vigente vuelve';
END $$;

-- Tarjeta cerrada y COMPLETA: terminó (17 golpes + una X) y se retiró después; vuelve.
DO $$
BEGIN
  PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a3', ARRAY['c3000000-0000-4000-8000-0000000000b2']::uuid[]);
  IF NOT EXISTS (SELECT 1 FROM public.players WHERE id = 'c3000000-0000-4000-8000-0000000000b2' AND status = 'approved') THEN
    RAISE EXCEPTION 'FALLA: con la tarjeta finalizada y completa no volvió';
  END IF;
  RAISE NOTICE 'OK tarjeta del grupo finalizada y completa (con una X): vuelve';
END $$;

-- Bola compartida: la tarjeta completa es la del equipo (sus filas no tienen golpes); la pareja vuelve.
DO $$
BEGIN
  PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a9',
    ARRAY['c9000000-0000-4000-8000-0000000000b1', 'c9000000-0000-4000-8000-0000000000b2']::uuid[]);
  IF (SELECT count(*) FROM public.players WHERE id IN ('c9000000-0000-4000-8000-0000000000b1',
       'c9000000-0000-4000-8000-0000000000b2') AND status = 'approved') <> 2 THEN
    RAISE EXCEPTION 'FALLA: foursome con la tarjeta del equipo completa no volvió';
  END IF;
  RAISE NOTICE 'OK foursome: tarjeta del equipo finalizada y completa, la pareja vuelve';
END $$;

-- Varias rondas por grupos, entre la 1 y la 2, con la 1 completa: vuelve (retirarse entre rondas es legítimo).
DO $$
BEGIN
  PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000aa', ARRAY['ca000000-0000-4000-8000-0000000000b1']::uuid[]);
  IF NOT EXISTS (SELECT 1 FROM public.players WHERE id = 'ca000000-0000-4000-8000-0000000000b1' AND status = 'approved') THEN
    RAISE EXCEPTION 'FALLA: entre rondas con la 1 completa no volvió';
  END IF;
  RAISE NOTICE 'OK dos rondas por grupos: entre la 1 y la 2, con la 1 completa, vuelve';
END $$;

-- Varias rondas por grupos, ronda 2 abierta: manda su tarjeta de la 2 (rounds), no la del grupo (que es de la 1).
DO $$
BEGIN
  PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000ab', ARRAY['cb000000-0000-4000-8000-0000000000b1']::uuid[]);
  IF NOT EXISTS (SELECT 1 FROM public.players WHERE id = 'cb000000-0000-4000-8000-0000000000b1' AND status = 'approved') THEN
    RAISE EXCEPTION 'FALLA: con su tarjeta de la ronda 2 abierta no volvió';
  END IF;
  RAISE NOTICE 'OK dos rondas por grupos: en la 2 manda su tarjeta de rounds de la 2';
END $$;

-- Dos rondas (rounds): su tarjeta de la 2 cerrada con los 18 hoyos; vuelve.
DO $$
BEGIN
  PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a8', ARRAY['c8000000-0000-4000-8000-0000000000b5']::uuid[]);
  IF NOT EXISTS (SELECT 1 FROM public.players WHERE id = 'c8000000-0000-4000-8000-0000000000b5' AND status = 'approved') THEN
    RAISE EXCEPTION 'FALLA: con su tarjeta de rounds cerrada y completa no volvió';
  END IF;
  RAISE NOTICE 'OK dos rondas: tarjeta de rounds cerrada y completa, vuelve';
END $$;

-- Tarjeta cerrada SIN TERMINAR: no frena (decisión de CTO, 21-dic; el organizador deshace a propósito). Por grupos,
-- en rounds, en bola compartida y por grupos en varias rondas.
DO $$
BEGIN
  PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a3', ARRAY['c3000000-0000-4000-8000-0000000000b1']::uuid[]);
  PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a8', ARRAY['c8000000-0000-4000-8000-0000000000b4']::uuid[]);
  PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a9', ARRAY['c9000000-0000-4000-8000-0000000000b3', 'c9000000-0000-4000-8000-0000000000b4']::uuid[]);
  PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000aa', ARRAY['ca000000-0000-4000-8000-0000000000b2']::uuid[]);
  IF (SELECT count(*) FROM public.players WHERE status = 'approved' AND id IN (
        'c3000000-0000-4000-8000-0000000000b1', 'c8000000-0000-4000-8000-0000000000b4', 'c9000000-0000-4000-8000-0000000000b3',
        'c9000000-0000-4000-8000-0000000000b4', 'ca000000-0000-4000-8000-0000000000b2')) <> 5 THEN
    RAISE EXCEPTION 'FALLA: con la tarjeta cerrada a medias no volvieron todos';
  END IF;
  RAISE NOTICE 'OK tarjeta cerrada sin terminar: vuelve (grupo, rounds, foursome, grupos en varias rondas)';
END $$;

-- Jugador de la llave en dos grupos (un cruce cerrado y otro abierto), con su fila en cada tarjeta: vuelve.
DO $$
BEGIN
  PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a1', ARRAY['c1000000-0000-4000-8000-0000000000bd']::uuid[]);
  IF NOT EXISTS (SELECT 1 FROM public.players WHERE id = 'c1000000-0000-4000-8000-0000000000bd' AND status = 'approved') THEN
    RAISE EXCEPTION 'FALLA: el jugador en dos grupos no volvió';
  END IF;
  RAISE NOTICE 'OK jugador en dos grupos (cruce cerrado y abierto): vuelve';
END $$;

-- 36 hoyos: WD al terminar la 1, se abre la 2 sin él, deshacer → vuelve con su tarjeta de la 2 abierta.
DO $$
DECLARE v_estado text;
BEGIN
  PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a8', ARRAY['c8000000-0000-4000-8000-0000000000b2']::uuid[]);
  IF NOT EXISTS (SELECT 1 FROM public.players WHERE id = 'c8000000-0000-4000-8000-0000000000b2' AND status = 'approved') THEN
    RAISE EXCEPTION 'FALLA: el retirado entre rondas no volvió';
  END IF;
  SELECT r.status INTO v_estado FROM public.rounds r
   WHERE r.tournament_id = 'b1221000-0000-4000-8000-0000000000a8' AND r.player_id = 'c8000000-0000-4000-8000-0000000000b2' AND r.round_number = 2;
  IF v_estado IS DISTINCT FROM 'in_progress' THEN
    RAISE EXCEPTION 'FALLA: volvió sin su tarjeta de la ronda 2 abierta (%)', COALESCE(v_estado, 'sin tarjeta');
  END IF;
  RAISE NOTICE 'OK 36 hoyos: retirado entre rondas vuelve con su tarjeta de la ronda 2';
END $$;

-- Tres rondas, la 2 terminada y la 3 sin abrir: vuelve sin tarjeta nueva (startNextRound le dará la 3).
DO $$
BEGIN
  PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000ac', ARRAY['cc000000-0000-4000-8000-0000000000b2']::uuid[]);
  IF NOT EXISTS (SELECT 1 FROM public.players WHERE id = 'cc000000-0000-4000-8000-0000000000b2' AND status = 'approved') THEN
    RAISE EXCEPTION 'FALLA: con la ronda vigente terminada no volvió';
  END IF;
  IF EXISTS (SELECT 1 FROM public.rounds WHERE player_id = 'cc000000-0000-4000-8000-0000000000b2' AND round_number > 1) THEN
    RAISE EXCEPTION 'FALLA: le creó una tarjeta en una ronda que ya terminó';
  END IF;
  RAISE NOTICE 'OK entre rondas, con la vigente terminada: vuelve sin tarjeta nueva';
END $$;

-- El cupo del torneo no frena: con max_players 2 y 2 aprobados (colocar aprobó a otro mientras estaba retirado), el
-- retirado vuelve igual; ya ocupaba su lugar y pasarse de max_players es decisión del organizador.
DO $$
BEGIN
  PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a6', ARRAY['c6000000-0000-4000-8000-0000000000b3']::uuid[]);
  IF (SELECT count(*) FROM public.players WHERE tournament_id = 'b1221000-0000-4000-8000-0000000000a6' AND status = 'approved') <> 3 THEN
    RAISE EXCEPTION 'FALLA: el cupo del torneo frenó el deshacer';
  END IF;
  RAISE NOTICE 'OK max_players no frena el deshacer';
END $$;

-- Antes del inicio (open): deshace como siempre, con grupo sin tarjeta o sin grupo.
DO $$
DECLARE n integer;
BEGIN
  n := public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a7',
         ARRAY['c7000000-0000-4000-8000-0000000000b1', 'c7000000-0000-4000-8000-0000000000b2']::uuid[]);
  IF n <> 2 OR (SELECT count(*) FROM public.players WHERE tournament_id = 'b1221000-0000-4000-8000-0000000000a7'
                 AND status = 'approved') <> 2 THEN
    RAISE EXCEPTION 'FALLA: antes del inicio no deshizo (% filas)', n;
  END IF;
  RAISE NOTICE 'OK antes del inicio deshace como siempre';
END $$;

-- ── Predicados de cupo (los mismos de colocar) ─────────────────────────────────────────────────────────────
RESET ROLE;
DO $$
BEGIN
  -- a6: 3 aprobados (volvió el retirado), max 2.
  IF NOT public.cupo_del_torneo_excedido('b1221000-0000-4000-8000-0000000000a6', 0)
     OR public.cupo_del_torneo_excedido('b1221000-0000-4000-8000-0000000000a7', 50)
     OR public.cupo_del_torneo_excedido('b1221000-0000-4000-8000-0000000000a1', 50) THEN
    RAISE EXCEPTION 'FALLA: cupo_del_torneo_excedido (max 2 con 3 aprobados; sin tope nunca)';
  END IF;
  -- G5 tras volver el retirado: 3 aprobados.
  IF NOT public.equipo_excede_su_tope('e5000000-0000-4000-8000-0000000000a1', 1, 3)
     OR public.equipo_excede_su_tope('e5000000-0000-4000-8000-0000000000a1', 0, 3) THEN
    RAISE EXCEPTION 'FALLA: equipo_excede_su_tope';
  END IF;
  IF position('public.equipo_excede_su_tope(p_grupo_destino, 1, v_max)' IN
              pg_get_functiondef('public.colocar_inscrito_en_grupo(uuid,uuid,uuid,jsonb,jsonb,jsonb,jsonb,boolean)'::regprocedure)) = 0
     OR position('public.cupo_del_torneo_excedido(p_tournament_id, 1)' IN
              pg_get_functiondef('public.colocar_inscrito_en_grupo(uuid,uuid,uuid,jsonb,jsonb,jsonb,jsonb,boolean)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'FALLA: colocar_inscrito_en_grupo no usa los predicados extraídos';
  END IF;
  IF position('cupo_del_torneo_excedido' IN
              pg_get_functiondef('public.deshacer_retiro(uuid,uuid[],integer)'::regprocedure)) > 0 THEN
    RAISE EXCEPTION 'FALLA: deshacer_retiro mira el cupo del torneo';
  END IF;
  RAISE NOTICE 'OK predicados de cupo, colocar los usa y deshacer no mira el cupo del torneo';
END $$;
SET LOCAL ROLE service_role;

-- Entrada inválida: ids repetidos o vacíos, tope < 1.
DO $$
DECLARE n integer := 0;
BEGIN
  BEGIN
    PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a1',
              ARRAY['c1000000-0000-4000-8000-0000000000b4', 'c1000000-0000-4000-8000-0000000000b4']::uuid[]);
  EXCEPTION WHEN SQLSTATE '22023' THEN n := n + 1;
  END;
  BEGIN
    PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a1', ARRAY[]::uuid[]);
  EXCEPTION WHEN SQLSTATE '22023' THEN n := n + 1;
  END;
  BEGIN
    PERFORM public.deshacer_retiro('b1221000-0000-4000-8000-0000000000a1', ARRAY['c1000000-0000-4000-8000-0000000000b4']::uuid[], 0);
  EXCEPTION WHEN SQLSTATE '22023' THEN n := n + 1;
  END;
  IF n <> 3 THEN RAISE EXCEPTION 'FALLA: entrada inválida no dio 22023 (% de 3)', n; END IF;
  RAISE NOTICE 'OK ids repetidos o vacíos y tope < 1: 22023';
END $$;

ROLLBACK;
