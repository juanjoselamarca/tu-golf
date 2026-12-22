# Plan: scramble «Solo equipos» en Neto sin hándicap al crear

> Plan de `refactor-arquitecto` (Fable), 28-nov-2026. Bug de usuario real: el socio eligió Neto + «Solo equipos» en el
> scramble del 28-nov y el validador no lo dejó crear («Falta el hándicap»): el hcp del club no se sabe al salir → papel.
> Decisión de Juanjo: partir sin hcp y ponerlo después; el equipo sin hcp se ve en gross con aviso «falta tu hándicap»,
> editable en cualquier momento de la ronda; finalizar / «Terminar mi equipo» lo exige.

## Hecho base
El motor ya juega hcp `null` como 0 (`src/golf/formats/scramble.ts:83`, `team-handicap.ts:172-173`) → neto = gross sin
tocar el motor. Falta: crear, escribir, avisar, cerrar.

## Fuentes canónicas
- Rango: `esHandicapDeClubValido` / `handicapDeClubMaximo` (`src/golf/ronda-libre/equipos-de-club.ts:42-49`).
- Derivación: `handicapsDeEquipoDeClub(v)` (`:56`) → `{completo: v, juego: v}` (mismo entero en `handicap_equipo` y
  `handicap_equipo_juego`; 9h no se parte, tope `2*holes`). La RPC escribe ambas columnas con el mismo valor.
- Predicado nuevo único (mismo archivo): `faltaHandicapDeClub(equipo, modo)` = neto ∧ `esEquipoDeClub` ∧
  `handicap_equipo == null`; `equiposSinHandicapDeClub(equipos, modo)`. Espejo SQL:
  `public.ronda_libre_falta_handicap_de_club(p_ronda_id uuid) RETURNS boolean`.

## PR-A — migración sola (promoción 1)
`supabase/migrations/20261129xxxxxx_handicap_de_equipo_de_club.sql` + rollback + `scripts/ci/pruebas-sql/handicap-equipo-club.sql`.
Inocua sola (hoy ningún camino crea equipo de club neto con hcp null; confirmar con SELECT de lectura en prod).

1. `escribir_handicap_de_equipo_de_club(p_codigo text, p_equipo_id uuid, p_handicap integer) RETURNS jsonb` — SECURITY
   DEFINER, `search_path=''`, nombres calificados, REVOKE PUBLIC/anon, GRANT authenticated. Lock ronda+equipo FOR UPDATE
   como `terminar_equipo_de_ronda` (l.86-98). Rechazos: sin sesión, demo, ronda de torneo, origen ≠ `club` → P0003 con
   DETAIL existentes; estado ≠ `en_curso` → P0002; modo ≠ `neto`, null o fuera de `0..2*holes` → 22023. Permiso
   (`admin_mode IS NOT TRUE`): bloque l.117-121 (anotador, o creador si no hay anotador; DETAIL
   `equipo_de_otro_anotador`); `admin_mode TRUE`: solo creador. Equipo con `terminado_at` → P0003 DETAIL
   `equipo_terminado`. Escribe ambas columnas; devuelve `{estado:'ok', handicap}`. Idempotente.
2. Guarda por tabla: la policy `manage_ronda_equipos` deja al creador escribir la fila entera → trigger
   `ronda_equipos_handicap_de_club_solo_por_rpc` BEFORE UPDATE OF ambas columnas, `current_user IN
   ('anon','authenticated')` ∧ `OLD.handicap_origen='club'` → 42501. Antes: grep de UPDATE directos a esas columnas.
3. Equipo terminado bloquea (se corrige con reabrir + escribir). No tocar `terminado_guard`.
4. `terminar_equipo_de_ronda`: tras completitud (l.128), neto ∧ hcp null → `{estado:'falta_handicap'}`.
5. `finalizar_ronda_libre` (vigente: `20261019200001_baseline.sql:1346`, RETURNS boolean): antes del UPDATE, si
   `ronda_libre_falta_handicap_de_club(v_id)` → P0003 DETAIL `falta_handicap_equipo`. De paso usar
   `ronda_libre_tarjeta_completa` (P2 de la migración del 27-nov).
6. Prueba SQL con roles reales: anotador escribe; creador no con equipo tomado / sí libre; anon 42501; rango 9/18;
   gross rechaza; terminado rechaza, reabrir+escribir pasa; UPDATE directo rechaza; finalizar y terminar rechazan sin
   hcp y pasan con él; ronda de torneo intacta.

## PR-B — código (promoción 2, con la migración ya aplicada)
1. Validador (`src/golf/ronda-libre/validar-nueva-ronda.ts:171-184`): quitar la rama `handicap == null`; rango con
   `equipo.handicap != null &&`. `POST /api/ronda-libre/create` ya es nullable (`route.ts:79`, l.315 graba null).
   Tests: neto con null pasa; 37 en 18h y 8.5 fallan; `route.test.ts` graba null en ambas columnas.
2. Datos (`src/lib/data/ronda-libre-anotador.ts`): `escribirHandicapDeEquipo(supabase, codigo, equipoId, handicap)`
   reusando `llamar`/`errorDeEquipo` + `triggerRoundUpdatePush`; `ResultadoTerminarEquipo` suma
   `{estado:'falta_handicap'}` (l.147); `ronda-libre-cierre.ts`: `FALTA_HANDICAP_EQUIPO_DETAIL`,
   `esRechazoPorFaltaDeHandicap`.
3. Scorer: hook `score-grupo/hooks/useHandicapDeEquipo.ts` (mover `textoDeHandicapDeClub`/`handicapDeClubDesdeTexto`
   a `equipos-de-club.ts`, no duplicar); `components/HandicapDeEquipoSheet.tsx` (teclado numérico, ≥44px);
   `SharedBallTeamCard.tsx:51-83`: chip «Falta tu hándicap» que abre el sheet (solo para quien puede escribir), y el
   chip «HCP n» también lo abre; `useTerminarEquipo.ts:143` y `useFinalizeGrupo.ts:343`: pre-chequeo con
   `equiposSinHandicapDeClub` + manejo del rechazo → abren el sheet; si lo anota otro celular: «Falta el hándicap de
   Equipo N: lo escribe quien lo anota».
4. Lectores: `TeamLeaderboards.tsx:80` y `components/TeamLeaderboard.tsx:183` prop `sinHandicap` → «Sin HCP · gross»;
   % de ganar (`TeamLeaderboards.tsx:175`) se oculta entero si falta alguno (documentar en
   `docs/claude/gwi-scramble.md`); `vista-publica.ts:235-250` y `/hcp/route.ts:48` ya llevan null → test de
   regresión; `team-ranking.ts:134` (`TeamShareRow`) campo `sinHandicap` → imagen rotula «Gross» (ubicar consumidor en
   `share-card.ts`). Resultado final: NO siempre trae hcp (force-close y health-check/fix cierran por UPDATE con service role, P2-2 de
   Fable 28-nov) → resultado e imagen también rotulan «Sin HCP · gross»; test con `estado='finalizada'` y hcp null.
5. Formulario: «Hándicap (puedes ponerlo después)».

## l.141 de useEquiposDeClub
No cambiar: el agravante desaparece al dejar de bloquear.

## Riesgos
9h (tope 18, nunca `courseHandicapParaHoyos`); 2 celulares (verificar que el poll relee `handicap_equipo`); offline
(hcp no va a la cola: «Sin conexión», valor queda en el campo); cliente viejo cacheado (`falta_handicap` → respuesta
desconocida, no cierra: aceptable); torneo (todo exige `handicap_origen='club'`). PR-B no se promueve hasta que
`migraciones-prod` aplicó PR-A; nada durante evento en vivo.

## Terminado (revisor-fable, zona crítica)
Un predicado TS + uno SQL, sin `== null` inline; RPC escribe ambas columnas igual; ningún «HCP 0» falso; % oculto
mientras falte uno; sin `supabase.from()` nuevo fuera de `src/lib/data`; tests fallan al revertir.
