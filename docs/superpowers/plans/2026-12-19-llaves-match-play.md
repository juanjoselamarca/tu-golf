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
| 6 | Panel «Llave» (`useLlave`) y destino al finalizar. Requisitos del 4b (abajo, «Anotado en la revisión del PR 4b»): reincorporar a un jugador de la llave y el toast de WD/DQ que dice que adjudicó el match. | visual |
| 7 | **Bloqueado hasta que el PR 6 cumpla sus dos requisitos del 4b.** Encender por modo (`MODOS_DE_MATCH_PLAY_VISIBLES`), variantes, prompt, normalize-ai-partial. e2e 5 jugadores (3 byes) hasta campeón con 4&3, AS+desempate y walkover; `/pre-torneo`. | sí |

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
  **Decidido en el 4b: el inicio NO la omite.** `rounds` es la tarjeta individual de la RONDA DEL TORNEO, no del cruce: el
  que pasa con bye sigue compitiendo en esa misma ronda (la ronda 2 de la llave también es `round_number` 1), el scorer
  la crea igual si falta (`asegurar_tarjeta_vigente`, y reporta como error a un aprobado en juego sin ella) y en un torneo
  de tarjetas de grupo queda vacía para TODOS (el eliminado y el que espera rival también). Omitirla no quitaría nada de
  las vistas y rompería esa invariante. Las vistas de un torneo con llave (PR 5/6) leen la llave, no `rounds`, para
  «sin empezar» o «faltan por terminar». Test: `start/route.test.ts` (con llave, el del bye recibe su tarjeta).
- Candado de la llave (revisión 2 y 3 del PR 2): todo UPDATE o DELETE de `tournament_bracket_matches` va por una RPC que llame a
  `bloquear_llave` antes de tocar filas; nunca un `.update()` directo (en un UPDATE la fila se bloquea antes del trigger
  BEFORE y el orden «torneo, después filas» se invierte). Borrar el grupo de un cruce vivo también va por RPC con el
  candado (el FK SET NULL actualiza el cruce). El re-armado del PR 3 (borrar + insertar) es una RPC cuya primera sentencia es `bloquear_llave`. Las rutas de la llave reintentan 40P01 (deadlock_detected).
- PR 4: el finalizador avanza la llave en una transacción aparte, después del commit del cierre de la tarjeta. Si algún
  día va en una sola RPC, toma `bloquear_llave` antes de bloquear la ronda (`rondas_libres`), el mismo orden que
  `deshacer_avance_llave` (torneo → cruces → tarjeta).

## Anotado en la revisión del PR 4a (verificado 20-dic, para 4b o el PR que se indica)

1. **P1 abierto, bloquea el PR 7 (prender el flag): el cierre desde el scorer de grupo rellena con par los hoyos sin
   jugar de un match NO terminado.** `useFinalizeGrupo` → `hoyosQueNoSeRellenan` solo excluye los hoyos posteriores a
   un match YA decidido (`hoyosSinTerminarDeJugador`); en uno abandonado rellena con par a los dos y la tarjeta cerrada
   puede dar un ganador (con golpes de ventaja, los hoyos rellenados los gana el que recibe). La reconciliación lo
   avanzaría solo. El servidor no puede distinguir un par rellenado de uno jugado: el arreglo va en el scorer (un cruce
   de llave sin terminar no se rellena y queda `sin_terminar` → comité), con la decisión de producto del aviso
   «se marcan como par» en ese caso. Necesita saber en el scorer que la tarjeta es de un cruce (`tournament_bracket_matches`
   por `group_id` tiene lectura pública; en una base sin la tabla, fallar a «no es llave»). PR propio, zona crítica
   (scorer), con Fable. El cierre del torneo, el forzado y el del admin NO rellenan: ahí un match sin terminar va al comité.
   **Bloqueo con test:** `src/__tests__/bloqueos-de-la-llave.test.ts` se salta con `LLAVES_DE_MATCH_PLAY_VISIBLES`
   apagado; el PR que lo encienda lo corre y falla (comprobado: `expected [] to deeply equal [11..18]`) hasta que el
   scorer no rellene un cruce sin terminar. Ese mismo PR propio cubre el reintento del aviso de /api/push/round-update.
2. **Golpes tardíos o corrección de una tarjeta cerrada después del avance** (`/api/admin/rondas-libres/[id]/scores`,
   golpes tardíos con sello): la reconciliación solo mira cruces SIN ganador, así que una corrección que cambia el
   ganador no se refleja ni falla: la llave queda con el ganador viejo en silencio. 4b: al corregir/aceptar golpes de
   una tarjeta de cruce con ganador, si el motor da otro ganador y el cruce siguiente no tiene golpes, `deshacer_avance_llave`
   y reconciliar; si ya tiene golpes, avisar al comité (nunca reescribir solo).
3. **`colocar_inscrito_en_grupo` no conoce la llave** (verificado en la 2ª revisión: hoy sus tres caminos pasan por
   `colocarInscrito`, que ya rechaza con `grupos-de-la-llave` si `juegaConLlave` + llave armada; y
   `assignPlayerToGroup` es del cliente, que los triggers `grupos_fijos_*` cortan con el torneo empezado. Lo de abajo
   queda para quien llame a la RPC sin pasar por `colocarInscrito`). Toma `grupos:<torneo>` → `tournaments FOR UPDATE`, sin
   `bloquear_llave`. No hay inversión con las RPC de la llave (todas: `bloquear_llave` → `grupos:` → fila), pero en un
   torneo con llave (a) un jugador que avanzó está en dos grupos y colocarlo falla con «el inscrito está en más de un
   grupo», y (b) podría mover a alguien dentro o fuera del grupo de un cruce y descuadrar cruce y tarjeta. 4b (o el PR
   del panel): rechazar `colocar` en torneos con llave (o sobre grupos con cruce) con un mensaje para el organizador; si
   se permitiera, tomar `bloquear_llave` antes de `grupos:`.
4. **Cierre automático por fecha (§7):** hoy no tiene ejecutor (solo `decisionDeCierre` en `tournament-live-status.ts`).
   Cuando se cablee debe cerrar con `closeTournament`, que ya agenda el avance de la llave de las tarjetas que cierra
   (PR 4a). Un match que el cierre deja sin terminar queda para el comité; con la llave sin campeón, el cierre
   automático de un torneo con llave debería esperar o avisar al comité (decisión de producto pendiente).
5. **Tabla de SI del cruce (P2-5):** se fija después de enlazar la tarjeta porque `fijarTablaDeSiDelMatch` lee el tee
   de cada jugador por el enlace del grupo. Ventana de milisegundos con la SI de la ronda; si falla, la tarjeta se
   deshace. Cerrarla del todo exige que `fijarTablaDeSiDelMatch` reciba los jugadores en vez de leerlos.
6. **El cierre forzado del admin (`/api/admin/actions/force-close`) finaliza toda tarjeta `en_curso` creada hace más de
   24 h.** Un cruce de ronda 1 nace con el inicio del torneo: si se juega días después y el admin fuerza el cierre
   antes, su tarjeta queda cerrada sin terminar y el cruce va al comité (no avanza solo, pero tampoco se juega). PR 7 /
   panel: excluir las tarjetas de cruces de llave del forzado, o contar el plazo desde el primer golpe.
7. **Tarjeta a medio armar (2ª revisión, cerrado en 4a):** la reconciliación ya no la borra por edad; la suelta la RPC
   `deshacer_tarjeta_del_cruce` solo si sigue en curso, sin un golpe y con el grupo de 2 (bajo `bloquear_llave`, en la
   misma transacción del borrado). Si no, el cruce va al comité.
8. **Duración de `after()`:** las rutas que agendan el avance (round-update, force-close, admin de rondas, cierre del
   torneo en /api/game) no fijan `maxDuration`: con Fluid Compute el tope es 300 s y un cuadro de 64 en el peor caso
   son decenas de segundos. Si se corta, la próxima pasada sigue (idempotente).
9. **Doble embed verificado contra la base de pruebas (20-dic):** `tournament_groups → tournaments(bracket_mode),
   tournament_bracket_matches(ganador_player_id)` resuelve; el grupo con cruce trae el objeto y el sin cruce, `null`.
10. **(4b) `deshacerGrupo` tras fallar la tabla de SI** (`llave-reconciliar.ts`, paso 3) borra la tarjeta recién armada
    sin mirar golpes, tardíos ni FK. La ventana es de milisegundos, pero debe pasar por una RPC equivalente a
    `deshacer_tarjeta_del_cruce` (que hoy exige el grupo incompleto: hará falta una variante para la tarjeta completa).
11. **(Hecho en el 4b: `completar_enlace_del_cruce` + `tablaDeSiDelMatchAlDia`) Tarjeta incompleta con golpes que se cierra:** `deshacer_tarjeta_del_cruce` ya no la borra (va al comité),
    pero si se cierra, el paso 1 lanza «la tarjeta del cruce no calza» (falta la fila de un jugador) en cada pasada.
    Lo correcto es completar el enlace (crear la fila del jugador faltante y enlazarla), nunca borrar.
12. **(PR 7) El test de bloqueo del scorer** (`src/__tests__/bloqueos-de-la-llave.test.ts`) se salta según
    `LLAVES_DE_MATCH_PLAY_VISIBLES`. Hoy ese flag solo lo leen `variantes.ts` (paso 3 de crear torneo) y los tests;
    si el PR 7 enciende las llaves por otro mecanismo (`MODOS_DE_MATCH_PLAY_VISIBLES` por modo, §6), el test debe
    atarse a ese mecanismo real en el mismo PR. Además, hoy ningún código le pasa `esCruceDeLlave` al scorer
    (`useFinalizeGrupo` → `hoyosQueNoSeRellenan`): el arreglo tiene que leerlo de `tournament_bracket_matches` por
    `group_id` y el test debe ejercer ese camino, no solo la función pura.
13. **(4b) Agrupar el aviso «incompleto-no-soltable» por cruce.** La revisión pidió un fingerprint por `groupId` para
    el warning `llave.reconciliar.incompleto-no-soltable` (`llave-reconciliar.ts`, `soltarEnlacesVencidos`), pero
    `captureError` (`src/lib/error-tracking.ts`) no admite fingerprint: ya no hay Sentry (PostHog en cliente +
    `error_logs`), y `error_logs` agrupa por `source` (= `context`) y `message`. Hoy `groupId` va en `meta`. Si en el 4b
    hace falta agrupar por cruce, agregar `fingerprint?: string[]` a `CaptureErrorOptions` (a `meta`/columna propia
    de `error_logs` y a `ph.captureException` con `$exception_fingerprint`) para todos los llamadores, no un parche local.
14. **Hecho en el 4a (revisión final):** «la tarjeta se jugó» es UNA función SQL, `public.tarjeta_jugada(uuid)`
    (migración 20261220140000), que usan `deshacer_tarjeta_del_cruce` y `deshacer_avance_llave`. Toda RPC futura que
    suelte, borre o rehaga una tarjeta de cruce (el `deshacerGrupo` del punto 10, reabrir del 4b) debe usarla.
- 4b (revisión final del 4a, P2): `tarjeta_jugada` repite parte de predicados que ya existen (`ronda_libre_tarjeta_tiene_golpes`,
  `ronda_libre_tiene_golpes`, `skins_ronda_empezada`). En la migración del 4b, reescribirla como
  `skins_ronda_empezada(r) OR EXISTS(ronda_equipos …) OR EXISTS(golpes_tardios …) OR EXISTS(juego_orden …)`, para que una forma
  nueva de registrar juego en Skins/timbas cuente sola. Verificado 21-dic: prod tiene todas las tablas que lee `tarjeta_jugada`.

## Anotado en la revisión del PR 4b (21-dic, para el PR que se indica)

- **PR 6, requisito (bloquea el PR 7): el panel ofrece reincorporar a un jugador de la llave.** «Deshacer Se retiró»
  (`reinstate_player` → RPC `deshacer_retiro`) es la única salida de un WD en la llave: devuelve al jugador y deshace el
  walkover/retiro automático que ese WD produjo. Hoy el scorer no lo ofrece en match play, así que sin el panel no hay
  camino. Incluye al que tiene bye y espera rival (no tiene grupo: `deshacer_retiro` lo acepta por su cruce sin ganador,
  20261221150000 §8). Sin esto, un WD por error deja el walkover sin salida.
- **PR 6, requisito (bloquea el PR 7): el toast de WD/DQ del panel dice que adjudicó el match.** Hoy
  `usePlayers.ts` (`showSuccess` de «Jugador retirado (WD)» y «Jugador descalificado (DQ)», líneas 195 y 240) solo dice
  que se marcó al jugador; en una llave ese WD/DQ además le da el match al rival (`adjudicar_por_retiro`: walkover o
  retiro) y lo pone en el cruce siguiente. El toast tiene que decirlo (o que espera rival / queda al comité, según lo que
  respondió la reconciliación), con el copy que se decida en el PR 6.
- **PR 6 (panel «Llave»): mostrar el `aviso` de «Deshacer Se retiró».** `reinstate_player` en un torneo con llave
  responde 200 con `aviso` (`AVISO_RETIRO_EN_LA_LLAVE`) cuando el match adjudicado por ese retiro ya siguió en la llave
  o su tarjeta tiene datos: lo resuelve el comité. Hoy NINGÚN cliente lo lee y no se cableó en el 4b porque no hay
  camino que lo dispare: el único llamador, `useRetirosDelScorer`, no ofrece «Se retiró» ni «Deshacer» en match play
  (`retirosDelScorer` → `esMatchPlay`, test «torneo de match play (Ryder): no se ofrece»), y todas las tarjetas de una
  llave son de match play. Quien deshaga un retiro en una llave (el organizador, desde el panel del PR 6) tiene que
  ver ese aviso: toast `warning` con el patrón de `addToast` del scorer (ícono + texto mínimo, copy en tú). Si un PR
  prende el retiro en el scorer de match play, el aviso se cablea en `cambiarEnTorneo` en ese mismo PR.
- **DQ no tiene deshacer.** «Deshacer» de un walkover/retiro con el perdedor en DQ y el ganador compitiendo responde
  409 «Está descalificado: este match no se puede deshacer.» (`MENSAJES_DECIDIR.sigueDescalificado`); con WD, «Sigue
  retirado: reincorpóralo primero.». Con los dos fuera (cruce desierto) o el ganador fuera, el comité sí lo deshace.
- **Hándicap fijo en las tarjetas de cruce (verificado 21-dic).** La tarjeta de un cruce se arma con la del inicio
  (`materializarGrupoDelTorneo` → `materializeGroupScorecard` → `filaDeHandicapDeTorneo`): en modo WHS cada fila nace con
  `handicap` = lo inscrito y `handicap_de_inscripcion = true`, así que `indiceVieneDelPerfil` es falso y un sync de
  FedeGolf no mueve el neto del match. Solo en modo `raw` (torneos viejos) un individual con cuenta toma el índice del
  perfil. `raw` no se puede crear hoy (default `whs`, ninguna ruta lo escribe) y prod tiene 0 torneos `raw` (consulta
  del 21-dic): no se agrega un freno. **PR 7 (encender):** volver a consultarlo; si apareciera un `raw`, la llave tiene
  que exigir WHS al armarse (`motivoDeLaLlaveParaIniciar`), porque la huella no ve el índice del perfil.
- **Huella de la tarjeta = columnas del motor.** `huella_de_la_tarjeta` lista las columnas que lee el motor del match
  (ver su cabecera); una columna nueva que lea el motor va también ahí.

## Anotado en la revisión del PR 5a (22-dic, para el 5b o el PR que se indica)
- **5b, condición para el PR 7:** con llave, el en vivo deja de armar la copa (hoy se lee cada tarjeta dos veces: copa + llave).
- **5b, condición para el PR 7:** estado vacío para una llave sin copa (antes de iniciar no hay grupos y `LiveView.tsx` deja el cuerpo en `null`; lo fija `LiveView-componente.test.tsx`).
- **5b:** `llave-en-vivo-lectura.ts` relee `tournament_groups` aunque `row.tournament_groups` (`en-vivo.ts`) ya trae los enlaces: pasarlos y ahorrar una ida por armado (live, neto, push).
- **5b:** AS al último hoyo con tarjeta abierta = `por_cerrar` con `lider: null`; no pintarlo como «ganó, falta cerrar». Con tarjeta cerrada y sin decisión del comité = `sin_terminar` (D1).
- **PR 7:** la vista previa del editor muestra matches 1v1 cuando el torneo es con llave.
- La lectura de la llave en el en vivo va con el cliente de servicio, solo después de que `fetchTorneoEnVivoRow` (cliente del visitante, RLS «Torneos publicos») devolvió el torneo; no viaja `decidido_por` ni el id del cruce. Previo: la policy deja a cualquier `authenticated` leer la llave de cualquier torneo, borradores incluidos (evaluar restringirla).
