# Plan: llaves de match play (eliminación directa) — 19-dic-2026

Diseño de `refactor-arquitecto` (Fable). Decisiones D1–D6 cerradas (ver §9).

## 1. Estado actual: la llave es maqueta
- Apagada en `src/lib/draft/modos-de-match-play.ts:14` (`LLAVES_DE_MATCH_PLAY_VISIBLES = false`); `modoDeMatchPlayEfectivo` (:20) cae a `one_vs_one`.
- `tournaments` no tiene `bracket_mode` (schema.sql:1027-1065); `LiveView.tsx:49-51` lo inventa en un tipo local.
- `MatchPlayBracket` nunca recibe datos reales (LiveView.tsx:56,88: `matches` default `[]`) → solo el placeholder (:356).
  Adivina la ronda con un regex sobre el id (:16-22), no marca ganador (:34-42), `div role="button"` sin teclado ni 44 px (:111-115).
- Simulador `src/lib/draft/simulators/match-play-bracket.ts:49-111`: 8 jugadores fijos, resultados al azar, empate «a favor de A» (:76); lo pinta `HojaVerEjemplo.tsx:93`.
- Match play real hoy = copa (`src/lib/torneo/componente-del-leaderboard.ts:45,57-59`): cada grupo es un match de 2 con su tarjeta; todas nacen en «Iniciar torneo» (`startTournament.ts:346`).
- `extra_holes_on_tie` (`MatchPlaySection.tsx:147`) no llega a ninguna parte; el motor da `winner: null` con AS al 18 (`match-play.ts:421-423`).

Falta: persistir el modo, tabla de cruces, siembra con byes, crear tarjetas después del inicio (hoy los grupos quedan fijos,
migración 20261117120000), avance en servidor, desempate, walkover, vista.

## 2. Alcance
Entra: eliminación directa individual, 2–64 jugadores, neto o gross, 9 o 18 hoyos, una cancha.
No entra: todos contra todos (flag propio, sigue apagado), parejas, tercer puesto, hoyos extra golpe a golpe, el latente chip dotHcp vs total.

## 3. Modelo de datos
Principio: un match de la llave sigue siendo un grupo con su tarjeta (anotador único, golpes tardíos, SI del que recibe, 4&3 y en vivo se reutilizan). Lo nuevo es el árbol.

Migración A (zona crítica):
- `tournaments.bracket_mode text NULL CHECK IN ('one_vs_one','single_elimination')` (NULL = hoy).
- `tournament_bracket_matches`: id, tournament_id (FK cascade), ronda smallint ≥1, posicion smallint ≥0, UNIQUE(tournament_id, ronda, posicion);
  player_a_id, player_b_id (FK players, NULL = por definir), siembra_a, siembra_b; group_id uuid NULL UNIQUE (FK tournament_groups);
  ganador_player_id NULL, decision CHECK IN ('jugado','bye','walkover','retiro','desempate'), resultado text, decidido_at, decidido_por; plazo date NULL.
  CHECK ganador ∈ {A,B}; decision y ganador nulos a la vez.
- Cruce siguiente derivado: (ronda+1, posicion/2), lado por paridad.
- RLS: SELECT como `tournament_groups`; sin INSERT/UPDATE/DELETE; REVOKE escritura a anon/authenticated: solo service_role.
- `avanzar_llave(p_match_id, p_ganador, p_decision, p_resultado, p_por)` (solo service_role): FOR UPDATE, fija ganador si NULL,
  llena el lado siguiente si NULL **con el jugador y su siembra** (`player_x_id` y `siembra_x`: `llaveDesdeFilas` exige siembra
  en todo lado puesto; la prueba SQL del PR 2 lo verifica), idempotente (mismo ganador no-op; otro = error).
- `deshacer_avance_llave(p_match_id)`: solo si el siguiente no tiene anotaciones (`tarjeta_tiene_anotaciones`).
- Prueba SQL `scripts/ci/pruebas-sql/llave-match-play.sql`, rollback, schema.sql.

Reglas: byes a los mejores sembrados, tamaño = siguiente potencia de 2, el cruce con bye nace decidido y sin tarjeta.
Toda decisión que no es bye exige los dos jugadores puestos (CHECK `decidido_con_rival`, también walkover y retiro): un cruce
decidido nunca tiene un lado por llenar.
Empate al 18 = D1. Plazos informativos (nunca walkover automático). Walkover/retiro los adjudica el organizador; un WD por
`/api/game` adjudica el match del jugador en la misma acción; la adjudicación manda sobre los golpes (`copa-match-play.ts:38`).

## 4. Golf: todo canónico
Golpes: 100 % de la diferencia de CH con `calcularDiferenciaHandicap` (match-play.ts:112), `hcp_pct` viaja en la tarjeta.
Comité: `ventajaDelMatch`, `hcpDeJuegoDeLosInscritos`. SI del que recibe: `canchaDeLaTablaDeSi`/`conLaTablaDeSi`.
Ganador y 4&3: `calcularMatchPlay` vía `buildMatchResult` (cadena de `copa.ts:264-277`). Siembra: `compararParaElCruce` (armado-de-matches.ts:58).

Módulo nuevo `src/golf/torneo/llave.ts` (puro, zona crítica): `tamanoDeLaLlave`, `ordenDeSiembra` (8 → [1,8,4,5,2,7,3,6]),
`sembrarPorIndice`, `armarLlave`, `siguienteCruce`, `nombreDeLaRonda` (reemplaza `roundLabel` y literales del simulador),
`ganadorDelMatchJugado`, `campeonDeLaLlave`, `motivoLlave`, `JUGADORES_MAX_DE_LA_LLAVE = 64`.

## 5. Flujos
- Crear: variante «Llaves» escribe `bracket_mode`; el publicador lo persiste.
- Sembrar (antes de iniciar): pantalla «Llave» en el panel; `POST /api/torneos/[slug]/llave` arma/re-arma cruces y grupos de ronda 1
  (índice o manual), solo con `torneoSinEmpezar`. Con llave, Grupos no mueve jugadores (hora y anotador sí).
- Iniciar: `motivoParaNoIniciar` suma `motivoLlave`. `startTournament` no cambia.
- Anotar: scorer de grupo actual.
- Avanzar: `POST …/llave/reconciliar`, idempotente, recalcula desde la base; crea grupo+tarjeta del cruce completo con
  `materializarGrupoDelTorneo` (extraído de la ruta de inicio). Lo llaman el finalizador, el panel y la vista. Nada depende de un teléfono.
- Desempate/adjudicación: `POST …/llave/decidir`. Reabrir tarjeta solo si el match siguiente no tiene golpes (deshace).
- Vistas: organizador (siembra, plazos, adjudicar); jugador (su match, golpes, próximo rival); espectador (selector de ronda +
  `FilaDelMatchDeLaCopa` con tira de hoyos; sin árbol horizontal a 390 px; design-shotgun + revisión visual).

## 6. PRs (flag apagado hasta el 7)
| PR | Contenido | Crítica |
|---|---|---|
| 0 | Verificación (Haiku) de supuestos «un jugador = un grupo» y archivos no leídos (start route, en-vivo.ts, auto-close, Grupos, publicador, policies). | no |
| 1 | `src/golf/torneo/llave.ts` + tests (N=2..64, byes, 1 y 2 solo en la final, AS cerrado = empate, 4&3 sin cerrar = null). | sí |
| 2 | Migración A + prueba SQL (authenticated no escribe; doble avance no-op; otro ganador error; deshacer con golpes error). | sí |
| 3 | `src/lib/data/tournaments/llave.ts`, ruta `llave`, publicador con `bracket_mode`, `motivoLlave` en el inicio. | sí |
| 4 | `materializarGrupoDelTorneo`, reconciliar, decidir, WD, reabrir, bloqueo de «colocar». Ordenar `/start` si >600 LOC. | sí |
| 5 | `leerMatchDelGrupo` (una fuente copa+llave), campo `llave` en el en vivo, `LlaveDeMatchPlay`, `componenteDelLeaderboard`, HojaVerEjemplo con `armarLlave`; borrar SingleEliminationBracket y el simulador. | sí |
| 6 | Panel «Llave» (`useLlave`) y destino al finalizar. | visual |
| 7 | Encender por modo (`MODOS_DE_MATCH_PLAY_VISIBLES`), variantes, prompt, normalize-ai-partial. e2e 5 jugadores (3 byes) hasta campeón con 4&3, AS+desempate y walkover; `/pre-torneo`. | sí |

## 7. Riesgos
Cierre automático por fecha (`tournament-auto-close.ts`, `tournament-live-status.ts`: predicado `campeonDeLaLlave != null`);
matches de una ronda en días distintos (cada tarjeta con su fecha); retiro a mitad (avanza el rival actual); siembra congelada al iniciar;
código que asume un jugador = un grupo (PR 0); carga del en vivo (decididos desde `resultado`); historial por match (P1 latente CONCEDE).

## 8. Terminado
Escrituras solo en servidor; cero cálculo fuera de las fuentes; copa y uno-contra-uno idénticos con fixtures; flag por modo;
sin console ni supabase.from en src/app fuera de api; protegidos sin tocar.

## 9. Decisiones
Decididas por Juanjo (20-dic):
- **D1 empate al 18: lo decide el comité.** La tarjeta queda AS; SOLO el organizador asigna ganador (`decidir`, decision='desempate'). El anotador NO puede.
- **D2 siembra: por índice + ajuste manual** antes de iniciar.
- **D3 hándicap: el de la inscripción** para toda la llave (el organizador puede corregir un índice).
- **D4 plazos: informativos.** El walkover lo decide el comité.
- D5 tercer puesto y todos contra todos: después (decidido CTO). D6 tope 64 (decidido CTO).

## Anotado en la revisión del PR 1 (para PR 2–4)
- Migración A: CHECKs `player_a_id <> player_b_id`, `player_x_id IS NULL OR siembra_x IS NOT NULL`, `decision <> 'bye' OR (ronda = 1 AND ((player_a_id IS NULL) <> (player_b_id IS NULL)))`, para que el esquema nunca acepte una fila que `llaveDesdeFilas` rechace. `avanzar_llave` rechaza `p_decision = 'bye'`.
- Cruce desierto (los dos se retiran): se resuelve en dos adjudicaciones, nunca con un lado nulo. El comité adjudica el cruce
  anterior a uno de los dos (retiro del otro) y después da `walkover` a su rival en el cruce siguiente. Nunca `bye`.
  (Revisión del PR 2: un walkover con un lado nulo dejaba que el ganador tardío del cruce anterior cayera en un cruce ya decidido.)
- PR 3: leer todas las filas del torneo sin paginar; re-armar = borrar + insertar en una transacción.
- PR 3: antes de insertar, validar las filas con `llaveDesdeFilas`. Los CHECK de la migración A son por fila y con los topes del
  cuadro de 64: no ven la posición ni la siembra contra el tamaño real de la llave, ni un cruce faltante.
- Prueba SQL del PR 2: el ganador figura en el cruce siguiente; nadie en dos cruces de ronda 1.
- PR 4: el WD de quien espera rival no se adjudica hasta que el rival exista. Quien arme `jugadores {a,b}` en orden de tarjeta lleva el test de orden inverso al cruce.
- PR 5: `LiveView.tsx:50` declara su propia unión de `bracket_mode`; que use `ModoDeMatchPlayGuardado`
  (`src/lib/draft/modos-de-match-play.ts`, fuente única del CHECK `tournaments_bracket_mode_check` desde el PR 2).
- PR 3/4: los FK de `tournament_bracket_matches` a `players` son NO ACTION: borrar un inscrito que está en la llave da 23503.
  Lo sufren `deletePlayer` (`src/lib/data/tournaments/players.ts:141`) y `colocar_inscrito_en_grupo('borrar')`
  (`src/lib/data/tournaments/colocarInscrito.ts`): antes de iniciar, re-armar la llave sin él (o traducir el 23503 a un
  mensaje claro); después de iniciar, el retiro es WD/adjudicación, nunca borrar. `admin/tournaments/[id]` (DELETE)
  ya no lo ignora en silencio: registra el error y sigue, porque el DELETE de `tournaments` arrastra jugadores y cruces juntos.
- PR 6 (revisión del PR 3): borrar antes de iniciar a un inscrito que está en la llave. Hoy da 23503 y
  `MENSAJE_JUGADOR_EN_LA_LLAVE` (`src/lib/data/tournaments/llave-errores.ts`) remite a la pestaña Llave. Falta la acción de
  servidor que, bajo `bloquear_llave`, desarme la llave (los cruces y sus grupos de ronda 1: el mismo bloque de reemplazo de
  `armar_llave`) y borre al inscrito en la misma transacción, con una confirmación que avise que hay que volver a armarla.
  Al terminarla, ajustar el copy del mensaje a esa acción.
- PR 4/5 (verificado en la revisión del PR 3): `ensureRound1Cards` (`startTournament.ts`) crea una `rounds` de ronda 1
  `in_progress` para TODOS los aprobados, también los que pasan con bye y no tienen grupo. No rompe el cierre: el cierre
  automático decide por fechas, `closeTournament` cierra todas las `rounds` y `guardarRondaDeTorneoEnHistorial` saca del
  historial una ronda sin golpes. Pero esa tarjeta vacía puede aparecer como «sin empezar» o pendiente en el en vivo, en la
  vista del jugador y en cualquier «faltan por terminar». Decidir en el PR 4/5 si el inicio la omite para los byes
  (`jugadoresConBye`) o si las vistas de llave la ignoran.
- Candado de la llave (revisión 2 y 3 del PR 2): todo UPDATE o DELETE de `tournament_bracket_matches` va por una RPC que llame a
  `bloquear_llave` antes de tocar filas; nunca un `.update()` directo (en un UPDATE la fila se bloquea antes del trigger
  BEFORE y el orden «torneo, después filas» se invierte). Borrar el grupo de un cruce vivo también va por RPC con el
  candado (el FK SET NULL actualiza el cruce). El re-armado del PR 3 (borrar + insertar) es una RPC cuya primera sentencia es `bloquear_llave`. Las rutas de la llave reintentan 40P01 (deadlock_detected).
- PR 4: el finalizador avanza la llave en una transacción aparte, después del commit del cierre de la tarjeta. Si algún
  día va en una sola RPC, toma `bloquear_llave` antes de bloquear la ronda (`rondas_libres`), el mismo orden que
  `deshacer_avance_llave` (torneo → cruces → tarjeta).
