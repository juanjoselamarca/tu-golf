# Plan #814 — gestión flexible de jugadores con el torneo en juego

Diseño: `refactor-arquitecto` (Fable), 18-nov-2026, verificado contra `main`. Decisiones de producto: Juanjo, 18-nov
(también en el comentario del issue #814).

## Decisiones de Juanjo (18-nov)

- **D1. Borrar con golpes:** el jugador pasa a WD y queda al pie con sus golpes. Sin golpes se elimina del todo.
- **D2. Mover con golpes (individual / mejor bola):** se mueve llevándose sus golpes, con una confirmación del tipo
  "lleva N hoyos; el grupo destino va en el M". En mejor bola, si cualquiera de los dos equipos tiene golpes, no
  se puede cambiar de equipo.
- **D3. Bola compartida (scramble / foursome):** se permite **siempre**, recalculando el hándicap del equipo aunque ya
  haya golpes. Juanjo lo eligió sabiendo que cambia el neto de los hoyos ya jugados. Invariantes que se mantienen igual:
  el equipo nunca queda fuera de `jugadoresPorEquipo`, nunca queda sin un hándicap calculable, y un equipo con golpes
  nunca se queda sin miembros.
- **D4. Agregar:** el organizador elige el grupo. Si el grupo ya tiene golpes, se le pide confirmar. Los hoyos que no
  jugó quedan vacíos; nunca se inventan golpes.
- **D5. Grupo nuevo en juego:** sí, con su tarjeta. En formatos por equipos, el grupo tiene que estar completo antes de
  poder anotar.
- **D6. Match play:** se puede mover o agregar solo si ningún grupo implicado tiene golpes.

## 1. Hallazgos que condicionan el diseño

- **En formato por equipos, grupo = equipo.** `materializeGroupScorecard` crea un solo `ronda_equipos` por grupo
  (`src/lib/data/tournaments/startTournament.ts:505-547`). "Mover un miembro" es lo mismo que cambiarlo de equipo.
- **Los golpes viven en dos lugares.** En individual y mejor bola están en `ronda_libre_jugadores.scores`; en bola
  compartida, en `ronda_equipos.scores`. Por eso "tiene golpes" depende del formato.
- **El scorer bloquea una sola fila** (`FOR UPDATE OF rlj` o `OF re`,
  `supabase/migrations/20261020190000_orden_guardados_ronda_libre.sql:57`) y valida `rl.codigo = p_codigo`. Un
  dispositivo con la tarjeta vieja recibe `RONDA_NOT_FOUND`, así que falla de forma segura.
- **Match play:** el formato de la tarjeta depende de que el grupo tenga exactamente 2 jugadores
  (`src/golf/ronda-libre/formato-tarjeta-de-grupo.ts:9`). Agregar o mover a alguien cambia ese formato.
- **Timba:** sus tablas guardan `(ronda_id, jugador_id)` (`20261027180000_timba_libre_datos.sql:92,109`). Si el jugador
  tiene filas de timba, la RPC hace `RAISE` (falla cerrada).
- **El alta en juego ya funciona hoy, pero el jugador queda sin grupo** (`NOTA_GRUPOS_FIJOS.altaSinGrupo`,
  `useGroups.ts:299`).
- **Solo se materializa la ronda 1.** Los torneos de varias rondas quedan fuera del alcance.

## 2. Arquitectura

Hay una sola primitiva: **colocar a un inscrito en un grupo destino, o en ninguno**.

- Agregar = `enrollPlayer` (ya existe) + colocar.
- Mover = colocar en otro grupo.
- Borrar = colocar en ninguno + `DELETE players`. Con golpes no se borra: pasa a WD (D1).

Sigue el patrón de #812: la app lee y planifica con funciones puras (las mismas del inicio), y una RPC solo escribe,
con control optimista y locks. La ejecuta solo `service_role`; la ruta valida la sesión y el `organizer_id`.

**Mover = `UPDATE ronda_libre_jugadores.ronda_id`.** La fila conserva su id, así que se mantienen el
`jugador_ronda_id`, los golpes, `ronda_libre_scores_orden` y el pie WD/DQ.

### RPC `colocar_inscrito_en_grupo`

Parámetros: `p_tournament_id`, `p_player_id`, `p_grupo_destino` (null = sin grupo), `p_esperado jsonb`,
`p_fila jsonb`, `p_equipos jsonb`, `p_formato_tarjetas jsonb`, `p_politica jsonb` y `p_borrar_inscrito boolean`.

Los locks se toman en un orden fijo, compatible con `editar_handicap_inscrito` (players → rlj → re):

1. `pg_advisory_xact_lock(hashtextextended('grupos:'||p_tournament_id, 0))`.
2. `tournaments ... FOR SHARE`, exigiendo `status = 'in_progress'` y `rondas_libres.estado = 'en_curso'` en las tarjetas
   involucradas.
3. `players` afectados, `ORDER BY id FOR NO KEY UPDATE`.
4. `ronda_libre_jugadores` de ambas tarjetas, `ORDER BY id FOR UPDATE`. Esto serializa contra el scorer.
5. `ronda_equipos` de ambas tarjetas, `ORDER BY id FOR UPDATE`.

Ya con todo bloqueado, la RPC:

- vuelve a verificar `p_esperado`; si no calza, devuelve `conflicto` y la app replanifica (máximo 3 veces);
- evalúa "tiene golpes" en SQL, **solo bajo lock** (espejo del predicado de TypeScript, comentados entre sí), y aplica
  `p_politica` (D1, D2, D6). Si se viola, devuelve `{ok:false, motivo}`;
- escribe todo en la transacción y verifica `ROW_COUNT` en cada escritura. Nunca deja una tarjeta huérfana. Si queda un
  `ronda_equipos` sin miembros y con golpes, hace `RAISE`.

Antes de escribir el `UPDATE ronda_id` hay que enumerar todos los FK que apuntan a `ronda_libre_jugadores`.

## 3. PRs

1. **PR1 — Predicados puros (zona crítica, sin cambio de comportamiento).** Crear
   `src/golf/torneo/gestion-en-juego.ts` con:
   - `tarjetaTieneGolpes` (quedó como `tarjetaTieneAnotaciones`: cuenta también el CONCEDE), reutilizando `hoyosAnotados` de `src/golf/ronda-libre/progreso-de-ronda.ts:33`. El
     `hoyoAnotado` privado de `src/golf/leaderboard/fuera-del-ranking.ts` debe pasar a usar esa misma fuente.
   - `motivoParaNoColocar`.
   - `motivoTamanoDeEquipo`, extraído de `motivoParaNoIniciar` (`motivo-para-no-iniciar.ts:92-106`) para que el inicio y
     la gestión usen el mismo.

   Tests: una tabla formato × operación × golpes, con D1-D6.
2. **PR2 — Migración + RPC + prueba SQL.** Incluye el rollback y `scripts/ci/pruebas-sql/colocar-inscrito-en-grupo.sql`,
   con estos casos:
   - mover con golpes conserva los golpes y el enlace;
   - un conflicto optimista no escribe;
   - torneo cerrado;
   - equipo creado y equipo borrado;
   - borrar sin golpes, y borrar con golpes que se rechaza;
   - `anon`/`authenticated` sin EXECUTE;
   - los triggers `grupos_fijos_*` siguen intactos.

   También hay que actualizar el comentario "falla ABIERTA" de `20261117120000_grupos_fijos_torneo_iniciado.sql`.
3. **PR3 — Capa de datos + rutas.**
   - `src/lib/data/tournaments/colocarInscrito.ts`.
   - `PUT /api/torneos/[slug]/players/[playerId]/grupo`.
   - `DELETE /api/torneos/[slug]/players/[playerId]`.
   - `POST /api/torneos/[slug]/players` con un `groupId` opcional. Responde 207 si la inscripción salió bien pero la
     colocación falló.
4. **PR4 — Grupo nuevo o vacío en juego (D5).** `POST /api/torneos/[slug]/grupos`, que usa
   `materializeGroupScorecard`, y `DELETE /api/torneos/[slug]/grupos/[groupId]`, permitido solo si el grupo no tiene
   jugadores ni golpes.
5. **PR5 — UI (pantalla de cancha: `revisor-fable` con checklist visual).**
   **Principio de Juanjo (18-nov):** flexible por dentro, casi imperceptible a la vista. No hay que llenar la pantalla
   del organizador con botones ni avisos. Divulgación progresiva:
   - La fila del jugador y el encabezado del grupo se ven igual que hoy. No se agregan íconos ni botones por fila.
   - Al tocar al jugador se abre una sola hoja de acciones con lo que corresponda a ese jugador en ese momento:
     "Cambiar de grupo", "Retirar" o "Eliminar" (sin golpes). Las acciones que no aplican se omiten, no se muestran
     deshabilitadas. El motivo se da solo si el organizador lo intenta.
   - Hay un único punto de entrada para agregar, el que ya existe, con el selector de grupo dentro del mismo formulario.
     El "grupo nuevo" es una opción más de ese selector, no un botón aparte.
   - Las confirmaciones aparecen solo cuando la acción toca golpes ("lleva 6 hoyos…"). Sin golpes, la acción es
     directa y se puede deshacer con un toast.
   - Las variantes se generan con `design-shotgun`, y Juanjo elige con botones si no hay una ganadora clara.
   - `useGestionEnJuego`.
   - `MoverJugadorSheet`.
   - `useGroups`, `usePlayers`, `desinscribir.ts` (D1) e `InscribirPlayerForm` (D4).
   - `PlayersTable` y `GroupsSection`.

## 4. Riesgos

- **El scorer anota un golpe entre el plan y la RPC.** Por eso la regla de golpes se evalúa solo en la RPC, bajo lock.
- **Carrera con el cierre del torneo.** La RPC exige `in_progress` y las tarjetas `en_curso`.
- **Modo raw (individual con cuenta).** `filaDeHandicapDeTorneo` devuelve `{}`, igual que `planDeEdicion` en
  `editarHandicapInscrito.ts:107`.
- **Jugador WD/DQ.** No se cambia de grupo (D11): sigue al pie en el suyo y no cuenta para el tamaño de equipo.
- **`players_identity_check`.** La RPC no inserta en `players`: el alta sigue pasando por `enrollPlayer`.

## 5. Criterio de terminado

- Ninguna ruta nueva hace escrituras multi-tabla fuera de la RPC.
- Las funciones del inicio se reutilizan, sin copias.
- "Tiene golpes" tiene una sola fuente en TypeScript, más su espejo en SQL.
- La prueba SQL cubre concurrencia, permisos y cada `motivo`.
- Los triggers `grupos_fijos_*` quedan intactos.
- No hay `console.*` ni `supabase.from()` en `src/app/` fuera de `api/`.
- No se toca ningún archivo protegido.

## Decisiones de Juanjo (18-nov, segunda tanda)
- **D7. Equipo bajo el mínimo y sin golpes:** se permite. El equipo queda marcado como incompleto y no puede anotar hasta completarse (misma regla que D5).
- **D8. Match play: borrar a un jugador sin golpes cuando el rival ya anotó:** pasa a WD, no se elimina. El match ya empezó (misma lógica que D6).
- **D9. Mejor bola: agregar a un equipo que ya tiene golpes, con cupo libre:** se permite con confirmación (R23.4). Juega desde que llega.
- **D10. Match play: un tercer jugador en un grupo:** se bloquea siempre, aunque no haya golpes. Un grupo de match play admite como máximo 2 jugadores.
- **D11. WD/DQ no se coloca ni se cambia de grupo:** con el torneo en juego se queda donde está (en su grupo, o sin grupo si no tenía), al pie y con sus golpes, en todos los formatos. Vale para agregar y mover; borrar sigue D1.
- **D12. Colocar a un sin aprobar lo aprueba:** con el torneo en juego, asignar a un grupo (agregar o mover) a un inscrito pendiente o en lista de espera lo aprueba en el mismo acto. Para el destino se evalúa como si ya compitiera (cuenta para el tamaño, aplica D10 y el resto). La aprobación la escribe la ruta/RPC (PR2/PR3), no `motivoParaNoColocar`. Borrar a un sin aprobar no cambia: se elimina sin tocar ninguna tarjeta.
- **D13. Foursome: completar una pareja con un WD/DQ:** se puede solo si la pareja todavía no tiene golpes (`equipo-al-pie` exige `destino.tieneGolpes`). Cierra la contradicción con borrar al WD y agregar en dos pasos.

## Pendientes que deja el PR1 para el PR2/PR3

- **Hándicap de equipo: ¿con quiénes se calcula?** `motivoParaNoColocar` valida que sea calculable con los que
  COMPITEN (`miembros`, sin WD/DQ), pero `editarHandicapInscrito` lo recalcula con todos los miembros materializados
  del equipo (WD incluidos). La RPC tiene que usar un solo conteo y esta función alinearse con él.
- **Inscrito sin grupo con golpes (#828):** sin grupo anota en su tarjeta individual del torneo (`tournament_rounds`
  vía `asegurar_tarjeta_vigente`), no en `ronda_libre_jugadores`. Para D1, `InscritoAColocar.tieneGolpes` tiene que
  incluir esa tarjeta. Al colocarlo en un grupo, falta decidir qué pasa con esos golpes (hoy no viajan a la tarjeta
  del grupo). Mientras tanto el PR1 falla cerrado: agregar a un inscrito con golpes da `agregar-con-tarjeta-individual`.
  El PR3 tiene que resolver el traslado y recién ahí levantar ese motivo.
- **Mejor bola, retirar en vez de borrar (resuelto por D14):** borrar a un integrante sin golpes de una pareja con
  golpes se permite y el compañero sigue solo (R23.4), igual que el flujo WD. Solo se frena eliminar al ÚLTIMO que
  compite de un equipo con golpes (`equipo-con-golpes-incompleto`): el equipo iría al pie con los golpes de sus WD.
- **Tope de filas por tarjeta de grupo (revisado en el PR1, vueltas 3 y 4):** no existe. `MAX_JUGADORES_POR_RONDA` (4)
  solo lo aplica `validarNuevaRonda` al crear una ronda libre; ni `materializeGroupScorecard`, ni el scorer de grupo,
  ni un CHECK limitan las filas de un grupo de torneo (`materializeGroupScorecard` recorre `group.players` sin tope; en
  `src/app/ronda-libre/[codigo]` no hay `slice` ni conteo fijo de filas, solo los `=== 2` del match play). Por eso no hay motivo `grupo-lleno`: el cupo de equipo se mide
  con los que compiten (`miembros`) y un individual no tiene tope. Si Juanjo quiere un tope de filas, es decisión de
  producto y se agrega con `integrantes`.
- **Pendientes y lista de espera con el torneo en juego (D12, PR2/PR3):** `motivoParaNoColocar` separa `compite`,
  `retirado` y `sin-aprobar`; colocar a un sin aprobar está permitido y lo aprueba (D12). La RPC tiene que, en la misma
  transacción: pasar `players.status` a `approved`, crearle la fila en la tarjeta del grupo (hoy
  `asegurar_tarjeta_vigente` solo se la da a un aprobado) y recién ahí colocarlo. No hay en el código un camino que
  apruebe a un pendiente con el torneo `in_progress`: es nuevo.
- **Pregunta para el PR3: ¿aprobar desde la lista de espera respeta el cupo?** Lo que hay hoy (`enrollPlayer.ts`,
  `cupo.ts`): el cupo es `tournaments.max_players` y solo lo ocupan los `approved` (`waitlist`, `withdrawn` y
  `disqualified` no). La política es "bloquear + ampliar": toda alta sobre el cupo se rechaza y el organizador sube
  `max_players` para que entren más; el enforcement atómico vive en la RPC `enroll_player` (lock de la fila del
  torneo), y `cupo.ts` no deja fijar el cupo bajo los ya aprobados. Aprobar a alguien de la lista de espera en juego
  suma un `approved`: si la RPC no chequea el cupo, puede pasarlo. Hay que decidir si se bloquea (como el alta) o si
  colocar en juego es una ampliación implícita; si se chequea, tiene que ser bajo el mismo lock que `enroll_player`.
- **Equipo al pie (PR1, vuelta 5 de Opus):** a un equipo con golpes que ya está al pie no se le agregan jugadores
  (`equipo-al-pie`, `equipoAlPie`): foursome con un WD/DQ, o mejor bola sin nadie compitiendo. Y un equipo con golpes
  nunca queda bajo el mínimo de los que compiten, ni en el origen ni en el destino (`equipo-con-golpes-incompleto`).
  `equipoAlPie` trabaja por conteos y no ve el DQ de mejor bola por un hoyo que solo anotó el descalificado: la RPC
  (PR2) tiene los golpes y debe usar `estadoDelEquipoMejorBola` sobre la tarjeta real.
- **BLOQUEO OBLIGATORIO del PR3: aprobar en juego pasa por `motivoParaNoColocar`.** Revisado en la vuelta 5: hoy NO
  hay camino que apruebe a un pendiente. `PlayersTable` no tiene "Aprobar" (filtra por estado, nada más);
  `player-status-actions.ts` solo escribe `withdrawn`/`disqualified`; en `src/` no hay `update` de
  `players.status` a `approved`, y en las migraciones `approved` solo lo escribe el alta (`enroll_player`). Pero
  `authenticated` tiene `UPDATE` sobre `players` (lo acota la RLS) y un pendiente puede estar ya en un grupo: el día
  que exista un "Aprobar" con el torneo en juego, si `asegurar_tarjeta_vigente` le da fila sin pasar por
  `motivoParaNoColocar` sobre su grupo actual (`mover`/`agregar` con D12), puede quedar de tercero en un match
  (esquiva D10) o dejar un equipo sobre el máximo. Cualquier aprobación en juego tiene que ir por la misma RPC.
- **D13 en la RPC (PR2):** colocar a alguien en un equipo de foursome SIN golpes que tiene WD/DQ tiene que borrar
  TODAS las filas WD/DQ de ese equipo en el mismo acto, no solo una. Si queda alguna, `estadoDelEquipoFoursome` manda
  a la pareja entera al pie (y con dos WD el equipo tendría filas de más).

## Decisión de Juanjo (18-nov, D14)
- **D14. Jugador que queda solo en su equipo, con el campeonato iniciado:**
  - **Mejor bola:** juega solo, en cualquier momento (R23.4). Una pareja de mejor bola nunca está incompleta mientras
    tenga al menos una fila; vale también para un grupo nuevo de mejor bola con un jugador. D5/D7 aplican solo a bola
    compartida.
  - **Scramble y foursome:** sin golpes, el equipo está incompleto mientras `miembros < min` (los WD/DQ no cuentan) y
    no anota hasta que el organizador lo complete o lo retire. Con golpes, cuentan las filas (`integrantes`).
  - Sin regla nueva de hándicap.
  - `equipoIncompleto(format, {miembros, integrantes, tieneGolpes})`: false fuera de bola compartida o con
    `integrantes === 0`; si no, `tieneGolpes ? integrantes < min : miembros < min`.

## Pendientes que deja el PR2 para el PR3 (y PR5)
La RPC `colocar_inscrito_en_grupo` (migración 20261122100000) quedó con firma de 8 argumentos, sin
`p_formato_tarjetas`: el formato de cada tarjeta tocada lo decide ella. D13 aplica solo a foursome
(`al_pie_con_retirado`); en scramble y mejor bola el WD/DQ conserva su fila.
- **(a) `InscritoAColocar.tieneFila`:** hoy TS le resta una fila al grupo de origen aunque el que sale sea un WD/DQ sin
  fila; SQL no (`v_sale_f` = 0 si no tiene `jugador_ronda_id`). Falla cerrado (TS niega de más), pero hay que
  alinearlos: TS tiene que restar la fila solo si existe.
- **(b) `p_politica` sale del servidor:** la ruta la arma solo con `resolveFormatoJuego(torneo)` leído de la base y las
  fuentes canónicas (`isTeamFormat`, `isSharedBallFormat`, `jugadoresPorEquipo`, `JUGADORES_POR_MATCH`), nunca con
  datos del cliente.
- **(c) Un solo predicado de match play:** `FORMAT_META[...].requiereParejas` (`formatoDeLaTarjetaDelGrupo`) e
  `isMatchPlayFormat` dicen lo mismo con dos nombres; unificarlos en uno.
- **(d) Mensajes:** copy para los motivos que solo devuelve la RPC: `tarjeta-con-timba`, `torneo-varias-rondas` y
  `mismo-grupo` (además de `conflicto`, `torneo-no-en-juego`, `tarjeta-cerrada`, `grupo-sin-tarjeta`, `cupo-lleno`).
- **(e) Cola offline tras mover (PR5):** un dispositivo con la tarjeta vieja recibe RONDA_NOT_FOUND al reintentar un
  golpe de la fila movida; la cola no puede reintentar para siempre: debe descartar o reencauzar ese golpe.
- **(f) `editarHandicapInscrito` contando solo a los que compiten: DESCARTADO** (vuelta 1 de Fable del PR3, D14 "sin
  regla de hándicap nueva"): la edición conserva la composición del inicio (miembros materializados, WD incluidos,
  también en `p_base`). Contar solo a los que compiten (`miembrosQueCompiten`) aplica al colocar, cuando cambia la
  composición (`colocarInscrito`).
- **Pendiente (PR siguiente): `p_confirmado` en la RPC.** Hoy la confirmación de las acciones que tocan golpes la exige
  solo la ruta (`requiere-confirmacion`); la RPC no la vuelve a mirar bajo lock. Si aparecen golpes entre la lectura y
  el lock, la RPC escribe sin confirmación. Agregar `p_confirmado` y que la RPC niegue con golpes sin él.
- `p_esperado` lleva por jugador la huella `status`, `handicap`, `tee_id`, `genero`, `category_id` (lo que entra al
  hándicap de equipo).

## Pendientes que deja el PR4 para el PR5
Migración 20261222190000: `crear_grupo_en_juego(p_tournament_id, p_group_id, p_nombre, p_tarjeta)` y
`borrar_grupo_en_juego(p_tournament_id, p_group_id)`; rutas `POST /api/torneos/[slug]/grupos` y
`DELETE /api/torneos/[slug]/grupos/[groupId]` (capa `src/lib/data/tournaments/grupoEnJuego.ts`).
- **Tarjeta del grupo nuevo:** nace vacía y sin `ronda_equipos`, con `tarjetaDeGrupoDeTorneo(t, ronda1, 0)` (la misma
  función que ahora usa `materializeGroupScorecard`). En match play nace en stroke play; el primero que llega entra por
  `colocar_inscrito_en_grupo`, que crea el equipo y fija el formato. La RPC exige que la tarjeta calce con alguna del
  inicio (cancha, hoyos, tees, fecha, modo, %): si el torneo se editó después del inicio, `tarjeta-distinta` (Sentry).
- **"Grupo nuevo" en el selector (PR5):** POST sin body → "Grupo N"/"Equipo N" (`nombreDeGrupoNuevo`), y después el PUT
  de colocar con el `groupId` devuelto. Son dos llamadas: si la segunda falla queda un grupo vacío, que se borra con el
  DELETE (o se reutiliza).
- **Grupo vacío del inicio:** el inicio no arma grupos sin aprobados, así que un grupo vacío creado antes de iniciar
  queda sin tarjeta (`grupo-sin-tarjeta` al colocar). POST con `{ groupId }` le arma la suya. Un grupo sin tarjeta con
  solo pendientes/lista de espera falla cerrado (`grupo-con-jugadores`); sus inscritos no se pueden colocar hasta que
  alguien decida qué hacer con ese caso.
- **Nombre repetido:** en juego la RPC rechaza un nombre que ya existe (sin mayúsculas ni espacios). Antes de iniciar,
  `createGroup` (cliente) los deja repetir: inconsistencia preexistente, sin tocar.
- **Qué no ofrecer en pantalla:** «Grupo nuevo» si ningún grupo tiene tarjeta (`torneo-sin-tarjetas`: ahí cada jugador
  anota lo suyo) ni «Borrar» en el único grupo con tarjeta (`unica-tarjeta`).
- **Hora de salida del grupo nuevo:** la ruta no la recibe (queda null).
