# Tracking del reordenamiento — Regla "El que toca, ordena"

**Vigente desde:** 24-may-2026
**Referencia:** `CLAUDE.md` sección "ORDEN DEL CÓDIGO" (detalle en `docs/claude/regla-el-que-toca-ordena.md`)
**Informe:** `docs/INFORME_CTO_2026-05-22.md`

---

## Cómo se usa este archivo

Cada vez que un agente refactorice un archivo "sucio", actualiza este tracking:
- Marca el archivo con ✅ + fecha + PR
- Anota LOC antes / LOC después
- Si el archivo no estaba en la lista pero ahora aplica (creció >600), agregar fila

Al iniciar cada sesión, agente principal revisa este archivo. Si hay items >60 días sin tocar, propone refactor proactivo aunque no haya pedido pendiente.

---

## Archivos productivos >1000 LOC (snapshot 22-may-2026)

| # | Archivo | LOC antes | LOC después | Estado | PR | Fecha |
|---|---|---|---|---|---|---|
| 1 | `src/app/ronda-libre/nueva/page.tsx` | 2120 | 219 | ✅ Hecho | `c11f50ab` (hooks/components + `lib/data/ronda-libre-nueva.ts` + `src/golf/ronda-libre/`) | 9 ago |
| 2 | `src/app/ronda-libre/[codigo]/page.tsx` | 2038 | 275 | ✅ Hecho | `3267d66` | 17-18 jun |
| 3 | `src/app/perfil/historial/page.tsx` | 1408 | 54 | ✅ Hecho | PR #75 (hooks/components) + RSC jul-2026 (Server Component, capa `lib/data/historial.ts`, golf en `src/golf/stats/historial.ts`) | 28 may / 15 jul |
| 4 | `src/app/ronda-libre/[codigo]/score-grupo/page.tsx` | 1305 (1543 al 1-oct) | 287 | ✅ Hecho — hooks `useRondaGrupoData` / `useGrupoScoreSave` / `useTeamScoreSave` / `useFinalizeGrupo` / `useGrupoScoreboard`, componentes `GrupoScorerHeader` / `HoleProgressRow` / `GrupoHoleInfoRow` / `SharedBallTeamCard` / `PlayerScoreCard` / `GrupoNavBar` / `DiscardRoundModal`, capa de datos `lib/data/ronda-libre-scorer.ts` + `lib/data/ronda-libre-finalizar.ts` (compartidas con el scorer individual), 0 `supabase.from` en la página. Ver sección "Scorers de ronda libre (1-oct-2026)" | `feat/refactor-scorers-juanjo-claude` | 1 oct |
| 5 | `src/app/organizador/[slug]/jugadores/JugadoresPanel.tsx` | 1112 | — | ⏳ Pendiente | — | — |
| 6 | `src/components/import/ImportGuide.tsx` | 1077 | — | ⏳ Pendiente | — | — |
| 7 | `src/app/admin/golf-ops/page.tsx` | 1033 | — | ⏳ Pendiente | — | — |
| 8 | `src/app/ronda-libre/[codigo]/score/page.tsx` | 1951 | 1025 → 1157 → 474 | ✅ Hecho (segunda pasada 1-oct) — hooks nuevos `useHoleScoreInput` / `useMatchPlayState` / `useMiniRanking` / `useGwiLeaderboard` / `useOfflineResync` / `useScoreCelebrations`, componentes `ScorerHeader` / `HoleInfoRow` / `ScoreDisplay` / `MatchPlayHoleCard` / `LeaderboardView` / `ScorerNavBar` / `DiscardRoundButton` / `SaveStatusBadge` / `ScorerCelebrations` / `ScorerViewTabs`; `useRondaScoreData` y `useFinalizeRonda` pasaron a la capa de datos (0 `supabase.from` en `score/`). Ver sección "Scorers de ronda libre (1-oct-2026)" | `e98e3e3` + `feat/refactor-scorers-juanjo-claude` | 14-15 may / 1 oct |
| 9 | `src/components/CourseSelector.tsx` | 1018 (971 al 18-dic) | 224 | ✅ Hecho — hook `course-selector/useCourseSelector`, catálogo puro `course-selector/catalogo` (con tests), lecturas `lib/data/catalogo-de-canchas.ts`, vista `CanchaElegida` / `ItemDeCancha` / `ItemDeClub` / `piezas`. Sin cambio de comportamiento. `cleanCourseName`/`isDamas` siguen en `course-selector/nombre-cancha.ts` (migrar a `gender-variant.ts` queda pendiente) | `feat/varios-recorridos-claude` | 18 dic |

### Archivos >600 LOC refactorizados "al pasar" (no estaban en el snapshot)

| Archivo | LOC antes | LOC después | Qué salió | PR | Fecha |
|---|---|---|---|---|---|
| `src/app/organizador/nuevo/TournamentDraftEditor.tsx` | 888 | 183 | `hooks/useDraftSession.ts`, `hooks/useDraftActions.ts`, `components/StartModal.tsx`, `components/AssistantHero.tsx`, `components/DraftEditorStyles.tsx`, `tournament-templates.ts`, capa `lib/data/tournament-drafts.ts` (todo el fetch a `/api/torneos/draft/*`, incluido el PATCH del autosave que antes vivía en `lib/draft/store.ts`). Gatillado por el bug inbox c894c74c (autosave borraba texto): fix en `store.ts` con `reconcileWithServer()` como única puerta de entrada de una config del server + drenaje serializado | PR #419 | 25 sep |
| `scripts/ceo-autonomo.mjs` (scheduler nocturno) | 1255 | 144 | Lógica a `scripts/ceo/`: `quota` (cupo y techo semanal), `failure` (clasificación + candados), `state` (cola persistente), `night` (orquestación), `runner`, `windows`, `worktree`, `sql-proxy`, `telegram`, `coverage`, `auth`. 89 tests en `scripts/ceo/__tests__/`. Plan: `docs/superpowers/plans/2026-10-01-scheduler-nocturno-v4.md` | (este PR) | 1 oct |
| `src/app/organizador/nuevo/DraftPreviewModal.tsx` | 602 | 248 | `components/SimulationView.tsx` (leaderboard simulado + estilos) | feat/hcp-pct-torneo-claude (`f7315ee5`) | 19 oct |
| `src/app/ronda-libre/[codigo]/score-grupo/hooks/useRondaGrupoData.ts` | 606 | 465 | La lectura del servidor (`cargarDelServidor` y el tipo `Carga`) a `score-grupo/hooks/server-load.ts`, sin cambio de comportamiento | feat/paridad-tarjetas-max | 7 dic |

#### Pendiente "al pasar" (anotado 19-oct, revisión Fable del % de handicap)

| Archivo | LOC | Por qué sigue sucio | Qué se hizo al tocarlo |
|---|---|---|---|
| `src/components/TournamentTabs.tsx` | 633 | >600 LOC (ya lo estaba en main: 624). El refactor completo (toggle de tabs, filas del leaderboard, tarjeta de grupo → `components/` + `hooks/`) es más grande que el encargo del % y toca el board público | El aviso "Handicap al N %" salió a `src/components/AvisoHcpPct.tsx`; en TournamentTabs queda 1 línea. Refactorizar en el próximo cambio que lo toque |

#### Deuda previa del autosave del borrador, anotada en el review del PR #419 (no se tocó ahí)

| Deuda | Dónde | Riesgo |
|---|---|---|
| `reset()` borra la cola offline de localStorage al desmontar el editor, aunque tenga cambios sin confirmar | `src/lib/draft/store.ts` `reset()` (decisión técnica #12 del diseño original) | Navegar fuera del wizard sin red pierde lo que la cola offline debía proteger |
| Dos pestañas del mismo borrador comparten la key `draft:{id}:queue` (y ahora también `draft:{id}:invalid`) | `src/lib/draft/offline-queue.ts` | Una pestaña puede reenviar/pisar la cola de la otra; el 409 reconcilia, pero es last-write-wins. Fix: sufijo por pestaña (`sessionStorage` id) o `BroadcastChannel` |
| No hay listener `online`: en modo offline el reintento es solo por backoff (máx 30s) | `src/lib/draft/store.ts` | Vuelve la red y el chip sigue "Sin conexión" hasta 30s |
| Last-write-wins en sub-objetos con colaboradores: el 409 re-aplica el partial local entero (`registration`, `team_config`) encima del server | `reconcileWithServer()` + secciones que mandan el sub-objeto completo (`{ registration: { ...reg, patch } }`) | Dos admins editando campos distintos del mismo sub-objeto: gana el último en guardar |
| Borrar categoría/premio/ronda es no-op: `mergeArrayByKey` conserva los items que no vienen en el partial | `src/lib/draft/deep-merge-config.ts` + `CategoriasSection:38`, `PremiosSection:47`, `RondasSection:51` | PR aparte después de #419, rondas-por-cancha y tee-categoría. Semántica decidida: tombstone `{ id, _delete: true }` en `mergeArrayByKey` + schema parcial; las rondas necesitan id estable |
| `tournamentFormatSchema` (`schema.ts:4`) es un `z.enum` escrito a mano que duplica `KNOWN_FORMAT_KEYS` de `src/golf/formats` | `src/lib/draft/schema.ts` | Un formato nuevo en el registry no entra al borrador hasta tocar el enum. Derivarlo: `z.enum(KNOWN_FORMAT_KEYS)` |
| La vista previa (`DraftPreviewModal` → `preview/route.ts`) muestra la config del server: no avisa que hay campos inválidos en pantalla sin guardar | `src/app/organizador/nuevo/DraftPreviewModal.tsx` | El organizador ve una vista previa que no coincide con lo que está editando. Pasarle `invalidChanges` y mostrar un aviso |
| El asistente IA lee `version` ANTES de llamar al LLM y hace el UPDATE con `.eq('version', v)` después (ventana de varios segundos) | `src/app/api/torneos/draft/[id]/assistant/route.ts:68` (lectura) y `:197` (update) | Si el organizador tipea durante la respuesta del LLM, el autosave avanza la versión y la IA recibe 409 → el panel muestra "Otro admin editó este borrador. Recarga la página" aunque sea el mismo usuario. Fix: releer `version`/`config` justo antes del UPDATE y re-mergear el partial de la IA, o hacer el merge en una RPC atómica |

---

## API routes monstruo (>500 LOC)

| # | Archivo | LOC antes | LOC después | Estado | PR | Fecha |
|---|---|---|---|---|---|---|
| 1 | `src/app/api/import/screenshot/route.ts` | 767 | — | ⏳ Pendiente | — | — |
| 2 | `src/app/api/admin/health-check/route.ts` | 725 | 19 | ✅ Ruta delgada (solo admin) + `src/lib/data/health-check-admin/` (una categoría por archivo, todas <235) + test | nocturno data-quality | 26 nov |
| 3 | `src/app/api/import/garmin-zip/route.ts` | 540 | — | ⏳ Pendiente | — | — |
| 4 | `src/app/api/inbox/webhook/route.ts` | 505 | — | ⏳ Pendiente | — | — |

---

## Dominio en `src/lib/` por mover a `src/golf/`

| # | Item | Destino | Estado | PR | Fecha |
|---|---|---|---|---|---|
| 1 | `src/lib/coach/` (directorio vacío) | Borrar | ⏳ Pendiente (ola 1) | — | — |
| 2 | `src/lib/scoring.ts` (shim) | Borrar + migrar imports | ⏳ Pendiente (ola 1) | — | — |
| 3 | `src/lib/ronda/` | `src/golf/ronda/` | ⏳ Pendiente | — | — |
| 4 | `src/lib/mi-golf/` | `src/golf/mi-golf/` o `src/golf/stats/` | ⏳ Pendiente | — | — |
| 5 | `src/lib/cpi.ts` | `src/golf/stats/cpi.ts` | ⏳ Pendiente | — | — |
| 6 | `src/lib/share-card.ts` | `src/golf/share/imagen-del-resultado.ts` (datos) + `src/lib/share-card/` (dibujo) | ✅ Reemplazado | 2026-12-31 | #1294 |
| 7 | `src/lib/gwi.ts` | `src/golf/stats/gwi.ts` | ⏳ Pendiente | — | — |
| 8 | `src/lib/course-matching.ts` | `src/golf/courses/matching.ts` | ⏳ Pendiente | — | — |
| 9 | `src/lib/courses.ts` | `src/golf/courses/api.ts` | ⏳ Pendiente | — | — |
| 10 | `src/lib/course-types.ts` | `src/golf/courses/types.ts` | ⏳ Pendiente | — | — |
| 11 | `src/lib/garmin-colors.ts` | `src/golf/core/colors.ts` o `src/golf/stats/` | ⏳ Pendiente | — | — |
| 12 | `src/lib/score-colors.ts` | `src/golf/core/colors.ts` | ⏳ Pendiente | — | — |
| 13 | `src/lib/indice-golfers.ts` | `src/golf/stats/indice.ts` | ⏳ Pendiente | — | — |

---

## Capa de datos (`src/lib/data/`)

Hoy: 41 archivos en `src/app/` (fuera de `api/`) hacen `supabase.from(...)` directo.

Meta: <10 archivos. Resto vía funciones tipadas en `src/lib/data/<dominio>.ts`.

| Archivo de UI con acceso directo | Migrado a `lib/data/` | Fecha |
|---|---|---|
| (lista completa se llena cuando arranque la ola 4) | | |
| Mi Golf (`/dashboard`, rediseño 9-dic PR4): las tres pestañas leen una sola vez `cargarMiGolf` (`src/lib/data/mi-golf.ts`) y la UI consume solo view-models (`src/lib/mi-golf/view-models.ts`). Borrados `CompetenciaTab/Section/Skeleton/Hero`, `UltimaRondaHero`, `TusTarjetas`, `competencia-tokens`, `lib/mi-golf/ultima-ronda.ts`; `lib/data/dashboard.ts` queda solo con `isNewUser`; `dashboard-derive.ts` sin el emparejamiento ronda libre ↔ historial (la lista de Rondas lee el historial directo) | `src/lib/data/mi-golf.ts` | 9 dic |

---

## Observabilidad — migración `console.*` → `captureError`/`logger`

Hoy: 465 `console.*` en 66 archivos productivos.
Meta: <50 ocurrencias.

Cada vez que se toque un archivo con `console.*`, se migra a `captureError(err, 'contexto.operacion', {meta})` o al logger correspondiente.

---

## Métricas globales — escala 1-10

Actualizar al cierre de cada PR de refactor:

| Fecha | Archivos >1000 LOC | Archivos >600 LOC | Endpoints >500 LOC | UI con supabase directo | console.* | Escala global |
|---|---|---|---|---|---|---|
| 22-may-2026 (baseline) | 9 | ~20 | 4 | 41 | 465 | 5-6/10 |

Meta post-reordenamiento: **8/10** (nivel The Grint / V-Par).

---

## "Un concepto, una fuente" — duplicaciones de concepto (regla 22-jun-2026)

Cada concepto de dominio vive en UN solo lugar canónico. Lista de duplicaciones detectadas y su estado.

### PENDIENTE (22-dic, rescate #1131): fila embebida de PostgREST (objeto o lista) → `unoODeLista()` en `src/lib/data/postgrest-embebido.ts`
Ya la usan `ronda-libre-nueva.ts` y `mi-golf.ts`. Quedan dos copias privadas (`uno` en `tournaments/anotador-del-inscrito.ts`, `unaFila` en `tournaments/llave-reconciliar.ts`) y versiones inline en `tarjetas-que-anoto.ts`, `ronda-libre-finalizar.ts`, `actividad-de-salidas.ts`, `editarHandicapInscrito.ts`, `hcp-visible-de-las-tarjetas.ts` y `lifecycle.ts`. Zona crítica de torneo: el próximo que toque cada archivo importa el helper.

### PENDIENTE (22-dic, rescate #1131): `clubOficial` deja como recorrido un prefijo del club
«Club De Polo y Equitacion S.C. - Club de Polo» muestra «Club de Polo» como recorrido (igual «C.G. Rinconada De Chillan - Rinconada»). `recorridoDe` en `src/golf/courses/club-oficial.ts` solo descarta el recorrido idéntico al club; falta descartar el que es prefijo por palabras completas, con test contra todos los nombres del seed. PR propio: `clubOficial` tiene varios consumidores.

### PENDIENTE (23-nov, scramble rápido PR3): «Neto»/«Gross» escrito a mano → `nombreDelModo()` en `src/golf/core/rules.ts`
Ya migrados: `formatLabel` (mismo archivo), `TeamLeaderboards.tsx` (ronda libre) y `components/TeamLeaderboard.tsx`.
Quedan escribiendo el texto a mano (mismo resultado, sin cambiar textos visibles al migrar):
`ronda-libre/[codigo]/components/CourseInfoCard.tsx:49`, `IndividualLeaderboard.tsx:60,82,173`,
`WinnerCelebration.tsx:39`, `ronda-libre/[codigo]/layout.tsx:66`, `nueva/components/timba/ElegirJuegoTimba.tsx:131`,
`organizador/nuevo/sections/PremiosSection.tsx:173`, `components/TournamentTabs.tsx:197` y
`golf/ronda-libre/resultado-de-la-timba.ts:210`. Ojo en `IndividualLeaderboard.tsx:60`: es el modo *contrario*
(«secundario»), no el de la ronda.

### PENDIENTE (23-oct, PR-C hándicap de equipos): `tournaments.tees` guarda el MODO y se copia como tee de la tarjeta
`tournaments.tees` no es siempre un tee: cuando cada jugador sale de su tee guarda el modo (`'per_player'`). `materializeGroupScorecard` (`src/lib/data/tournaments/startTournament.ts`, insert de `rondas_libres`) lo copia tal cual a `rondas_libres.tees`, así que la tarjeta del grupo queda con `tees = 'per_player'` y cualquier lector que lo tome como nombre de tee (`teeDelJugador`, `resolverCourseData` en el scorer de ronda libre) no encuentra fila y cae al rating de la cancha. Preexistente; el handicap del torneo (board y handicap de equipo) no lo usa: resuelve el tee por jugador (`resolvePlayerTee`). Arreglo: separar modo y tee (columna `tee_assignment_mode`) o copiar el tee resuelto de cada jugador a `ronda_libre_jugadores.tees`. Requiere decidir qué muestra la tarjeta.

### PENDIENTE (23-oct, PR-C, producto): jugador sin índice en equipos juega con índice 0
En scramble/foursome el handicap de equipo sale del course handicap de cada integrante. Un jugador sin índice (invitado sin `handicap_at_registration`, o creador de ronda libre que no fijó índice en la tarjeta) cuenta como índice 0 → course handicap = CR − par, y BAJA el handicap del equipo. Es la misma regla que el board individual (`handicapInscrito`, `courseHandicapsDeRonda`), así que hoy es coherente, pero en equipos castiga a los compañeros. Follow-up de producto: avisar al organizador al iniciar ("Equipo X tiene un jugador sin índice") o pedir el índice antes de iniciar. Fuentes: `handicapsDeEquipoDelGrupo` (`teamRounds.ts`) y `handicapsDeEquipoDeRondaNueva` (`src/lib/data/ronda-libre-equipos.ts`).
Ojo: la fila del jugador en la tarjeta (`resolvePlayerHandicap`, `startTournament.ts`) prefiere `profiles.indice` sobre el snapshot, así que un inscrito sin snapshot pero con índice en el perfil se VE con su índice y PUNTÚA con 0 (individual y equipo). 0 casos en prod al 23-oct; unificar la precedencia con el motor cuando se resuelva este pendiente.

### PENDIENTE (23-oct, PR-C, verificar): torneo raw de 9 hoyos reparte el course handicap de 18 en el individual
La inscripción en modo raw guarda un course handicap de 18 hoyos (`inscribirse/route.ts`, ratings de 18) y `resolveScoringCourseHcp` lo devuelve tal cual, sin partirlo para 9 hoyos. El handicap de equipo raw sí se parte (`handicapDeEquipoParaHoyos`). Al 23-oct los raw de 9 hoyos vivos son scramble (camino de equipo, correcto) o borradores sin jugadores: sin exposición hoy, pero confirmar. Además, en una cancha de 9 la inscripción convierte con `courses.course_rating`/`par_total` en escala de 9, así que ese "course handicap de 18" lleva un CR−par de 9. Confirmar si el neto individual recibe el doble de golpes y corregir en el motor (`compute-player-course-hcp.ts`).

### PENDIENTE (19-oct, #517): regex de UUID copiada en 10 archivos → `isUuid()` en `src/lib/uuid.ts`
La canónica nació en #517 (`/api/game`). Quedan copias inline en: `api/admin/rondas-libres/[id]/scores`, `api/taiger/plans/[id]/accept`, `api/torneos/draft/[id]` (+ `collaborators`, `transfer-ownership`), `api/torneos/[slug]/guest-claim`, `guest-join`, `golf/coach/tools.ts`, `lib/data/coach-handicap.ts`, `lib/data/coach-rounds.ts`. "El que toca, ordena": quien abra uno de esos archivos importa `isUuid`.

### PENDIENTE (13-oct, #545): la fila de `course_tees` se elige sin género y sin orden

`course_tees` guarda el tee de varones y el de damas con el MISMO `nombre` y la columna `genero` ('M'|'F'). El tope WHS 3.1 ya no depende de esto: `grossAjustadoDeFila` calcula el course handicap con los mismos ratings del diferencial (`opts.ratings`). Queda la deuda previa: `resolverCourseData` (`src/golf/core/course-handicap.ts`) y `fetchRatingsDelTee` (`src/lib/data/ronda-libre-finalizar.ts`) hacen `ilike tee% limit(1)` sin género y sin ORDER BY, así que con M y F devuelven una fila cualquiera (diferencial de ronda libre y CH del scorer de las jugadoras). Fix: recibir `genero`, filtrar y ordenar de forma determinista. También: un back 9 de una ronda de 18 se califica con el rating del front (recompute) o con CR/2 (finalizador). Detalle en `docs/superpowers/plans/2026-10-13-tope-whs-545.md` §7.

### PENDIENTE (13-oct, #545): `ratingsDe9DelDiferencial` es dominio de golf en `src/lib`

`ratingsDe9DelDiferencial` (CR/slope de 9 hoyos de un diferencial: publicados o CR/2) vive en `src/lib/indice-golfers.ts` junto a `calcularDiferencial`, y lo usa el tope WHS 3.1 (`src/lib/data/ajuste-whs-fila.ts`). Es dominio de golf: candidato a moverse a `src/golf/core` junto con `calcularDiferencial` y `diferencialDeTarjeta`.

### Concepto "quién queda fuera del ranking (WD/DQ)" → `src/golf/leaderboard/fuera-del-ranking.ts` (#813, 17-nov)

- Regla (tarjeta/equipo fuera, foursome al pie, mejor bola DQ) en `src/golf/leaderboard/fuera-del-ranking.ts`;
  lectura mínima no fatal en `src/lib/data/tournaments/inscritos-fuera.ts`; pie en `fuera-del-ranking.ts` (datos).
- ~~`tvBoard.ts` tenía una 3ª copia de la consulta de retirados~~ — unificada: usa `fetchWithdrawnPlayers` (#813).
- El score del pie sale del mismo motor que la tabla (`boardPublicoRondaLibre`): no hay bucle de bruto duplicado.

### Concepto "formato por equipos" → `TEAM_FORMAT_KEYS` / `isTeamFormat()` en `src/golf/formats`

| Sitio | Estado |
|---|---|
| `src/golf/formats/index.ts` (fuente canónica + `SHARED_BALL_FORMAT_KEYS`) | ✅ creado (22-jun) |
| `[codigo]/page.tsx`, `[codigo]/layout.tsx`, `score/hooks/useRondaScoreData.ts`, `score-grupo/page.tsx`, `nueva/page.tsx` | ✅ migrado |
| `organizador/[slug]/jugadores/types.ts`, `organizador/nuevo/sections/EquiposSection.tsx` | ✅ migrado |
| `lib/data/ronda-libre.ts`, `lib/data/ronda-metadata.ts`, `lib/data/tournaments/teamRounds.ts`, `lib/ronda/share.ts`, `lib/ronda/team-ranking.ts`, `lib/share-card.ts` | ✅ migrado |
| `api/ronda-libre/create/route.ts` | ✅ migrado |
| `torneo/[slug]/en-vivo/LiveView.tsx` (render path del torneo en vivo) | ✅ migrado (22-jun, cerró finding del code-reviewer) |

### Concepto "lista completa de formatos válidos" → `KNOWN_FORMAT_KEYS` en `src/golf/formats`

| Sitio | Estado |
|---|---|
| `api/ronda-libre/create/route.ts` (`LATAM_FORMATOS`) | ✅ migrado (27-oct, Timba libre PR B) — valida contra `KNOWN_FORMAT_KEYS` + `esFormatoPersonalizado()` |
| `api/torneos/create/route.ts` (`FORMATOS`) | ✅ migrado (25-sep); ruta legacy **eliminada** (19-oct, fix/gate-neto-pro: sin callers, era puerta trasera del gate Pro de neto) |

### Concepto "¿hay puntajes para mostrar?" → `hasPlayData()` en `src/golf/leaderboard/board-rules.ts`

| Sitio | Estado |
|---|---|
| `src/golf/leaderboard/board-rules.ts` (fuente canónica) | ✅ creado (29-jul, board individual unificado) |
| `torneo/[slug]/en-vivo/formats/IndividualLeaderboard.tsx` | ✅ migrado (29-jul) |
| `torneo/[slug]/tv/page.tsx` | ✅ migrado (29-jul) |
| `components/TournamentTabs.tsx` — 6 copias inline (`p.holes > 0` / `=== 0`) + la columna Pos, que mostraba `T1` para el field entero con el torneo recién abierto | ✅ migrado (29-jul, findings I2 y F3 del code-reviewer) |
| `[codigo]/page.tsx` — 3 definiciones inconsistentes (`leaderboard[0]` vs `leaderboard.some(...)`) | ⏳ pendiente — migrar a `hasPlayData` al tocar resultados de ronda libre |

### Concepto "nombre del jugador de torneo" → `resolveLegacyPlayerName()` en `src/golf/leaderboard/board-rules.ts`

Antes el mismo invitado se llamaba distinto en cada pantalla: `"Sin nombre"` en /en-vivo,
`"Jugador"` en el board de la landing y su `player_name` real en el TV.

| Sitio | Estado |
|---|---|
| `src/golf/leaderboard/board-rules.ts` (fuente canónica) | ✅ creado (29-jul) |
| `build-from-legacy.ts` (entries + `noRound` + gwiInputs) | ✅ migrado (29-jul) |
| `torneo/[slug]/en-vivo/page.tsx`, `torneo/[slug]/tv/page.tsx` | ✅ migrado — consumen el motor, ya no resuelven nombre |

### Concepto "¿contra qué par se mide *a par*?" → `parOfPlayedHoles()` en `src/golf/leaderboard/board-rules.ts`

P0 cerrado el 29-jul: las tres pantallas medían contra el par de la vuelta COMPLETA
mientras la vuelta estaba a medias, así que el jugador con menos hoyos encabezaba el
leaderboard (−60 con 3 hoyos en 18h). El orden tenía el mismo defecto: `rankEntries`
ordenaba por golpes crudos, no por score a par.

| Sitio | Estado |
|---|---|
| `src/golf/leaderboard/board-rules.ts` (fuente canónica) | ✅ creado (29-jul) |
| `build-from-legacy.ts` (`parPlayed`, neto derivado de `hole_scores`) | ✅ migrado (29-jul) |
| `build-from-ronda-libre.ts` (ya lo calculaba; ahora lo expone en el entry) | ✅ migrado (29-jul) |
| `rank-entries.ts` (`vsParFor` + orden + countback sobre score a par) | ✅ migrado (29-jul) |

**Decisión asociada — el countback es sólo para tarjetas terminadas.** Pasar el orden a
"score a par" tuvo un efecto de segundo orden que cazó el code-reviewer: los empates
pasaron de raros (requerían colisión exacta de golpes) a ser la norma (enteros chicos
alrededor de 0), y el countback empezó a correr sobre todo el field. Como
`compareCountback` suma los hoyos sin jugar como **0 golpes**, con `lower_wins` el
desempate se lo llevaba siempre el que menos había jugado — el P0 reaparecía por otra
puerta — y además el 100% del field quedaba con "(empate)" pegado al nombre.
`rankEntries` ahora aplica countback **sólo** dentro de grupos donde todas las tarjetas
están completas; los empates en vuelta se ordenan por hoyos jugados (desc) y no se anotan.

**Sub-decisión — el gate mira la TARJETA, no el contador.** `cardIsComplete` cuenta los
hoyos con score en `entry.scores` (la tarjeta que el countback efectivamente lee) y no
`holesPlayed`. No son lo mismo: una ronda con sólo los totales cargados suma al contador
pero llega con la tarjeta vacía, y esos nulls se leen como ceros que barren todos los
segmentos — el jugador sin tarjeta le ganaba a una vuelta real del mismo score. Además el
orden desempata por hoyos jugados y, si persiste, por hoyos en tarjeta.

**Follow-ups conocidos del countback (no bloquean, anotados para no re-diagnosticarlos):**

| Caso | Estado |
|---|---|
| `holeCount` se deriva de `max(scores.length)` en vez del `ctx.totalHoyos` autoritativo. Una ronda de 9h guardada en los hoyos 10-18 daría `holeCount=18` y el countback no dispararía. **No existe hoy en prod** (los torneos de 9h usan hoyos 1-9). | ⏳ latente — arreglar pasando `totalHoyos` a `rankEntries` |
| Multi-ronda de largos distintos (18 + 9): `cardIsComplete` mira la última tarjeta, así que funciona; pero el `holeCount` global sigue saliendo del máximo. | ⏳ latente — mismo fix |
| Una sola tarjeta incompleta en un grupo empatado desactiva el countback para todo el grupo. Correcto mientras se juega; al cierre de un torneo, un hoyo faltante por hueco de data deja el podio sin resolver. | ⏳ pendiente — decidir si al cerrar el torneo se fuerza el countback |
| `Player.today` muestra el score NETO también en el tab GROSS (`applyToday` lo pisa en `playersByGross`). Preexistente, se renderiza en `LeaderboardTable.tsx`. | ⏳ pendiente — fuera del alcance de este PR |

**Decisión asociada — `PAR_FALLBACK`.** El par asumido para un hoyo ausente del catálogo
vive una sola vez en `board-rules.ts` y lo consume también `buildFallbackCourseHoles`.
NO se reusa `STANDARD_PARS` de `golf/coach/hole-pars`: es un layout par-72 concreto (su
propio doc avisa que miente en canchas par 70/71, varias de las nuestras) y no cubre los
hoyos >18 de canchas multi-recorrido. Conceptos parecidos, no el mismo.

### Concepto "¿es stableford?" → `isStablefordFormat()` en `src/golf/formats`

Detectado el 30-jul por el code-reviewer. El predicado `formato_juego === 'stableford'`
está reescrito inline en ~10 archivos productivos (`TeamLeaderboard`,
`compute-tournament-results`, `lib/ronda/leaderboard`, `share-card`, `api/en-vivo`, los
dos `IndividualLeaderboard`, entre otros). Es el mismo smell que `TEAM_FORMAT_KEYS`
resolvió para los formatos por equipo: corresponde un `isStablefordFormat()` en
`src/golf/formats`, derivado del registry.

NO se migró en el PR del board individual a propósito: habría ensanchado el blast radius
de un PR de display hacia el motor de share cards y el de equipos. Migrar al tocar cada
flujo.

| Sitio | Estado |
|---|---|
| `src/golf/formats` — `isStablefordFormat()` | ✅ creada (2-ago, refactor del scorer del organizador) |
| Scorer del organizador (`useScoreEntry` + `ScorecardPanel`; además los puntos salen de `puntosStablefordHoyo`, no de la fórmula inline) | ✅ migrado (2-ago) |
| ~8 call-sites productivos restantes con el predicado inline (`TeamLeaderboard`, `compute-tournament-results`, `lib/ronda/leaderboard`, `share-card`, `api/en-vivo`, los dos `IndividualLeaderboard`, …) | ⏳ pendiente — migrar al tocar cada flujo |

### P0 CERRADO (30-jul) — el board legacy usaba `handicap_at_registration` crudo como course handicap

Detectado el 29-jul al verificar el board unificado contra la data real del gate.
`build-from-legacy.ts` tomaba `handicap_at_registration` tal cual para repartir golpes,
sin ajuste a 9h ni por slope del tee — mientras la tarjeta del organizador ya repartía el
course handicap WHS (PR #289). Las dos pantallas del mismo torneo mostraban netos
distintos; en una vuelta de 9 hoyos el board daba **el doble** de golpes.

Evidencia (Las Brisas Norte-Sur, par 72 / slope 113 / CR 71.9, vuelta de 9h): índice 12 →
el board repartía **12 golpes**; el course handicap 9h correcto es **6**
(`round(12/2 × 113/113 + (35.95 − 36))`).

Cerrado en `fix/board-publico-hcp-9h-claude` (va DESPUÉS de #289): el board llama a
`resolveScoringCourseHcp` — la MISMA función que el scorer — con el contexto que arma
`fetchLegacyHcpContext` (fuente única para `/torneo`, `/tv` y `/en-vivo`). En **el board
individual legacy** el gate `hcp_calc_mode` se respeta: los torneos que no son `'whs'`
siguen con el índice crudo. El ÍNDICE que se MUESTRA (`hcpDisplay`) no se toca: sigue
siendo el de inscripción.

| Sitio | Estado |
|---|---|
| `build-from-legacy.ts` (golpes vía `resolveScoringCourseHcp`, display vía índice) | ✅ migrado (30-jul) |
| `leaderboard.ts::fetchLegacyHcpContext` (canónica del contexto de handicap del board) | ✅ creada (30-jul) |
| `/torneo`, `/torneo/tv`, `/torneo/en-vivo` | ✅ los tres consumen la canónica |
| `COURSE_TEE_COLUMNS` en `resolve-player-tee.ts` (columnas de las que depende que board y scorer coincidan) | ✅ canónica creada — la consumen el board y `scoring/page.tsx` |
| `LEGACY_PLAYER_SELECT` compartido `leaderboard.ts` ↔ `tvBoard.ts` | ✅ una sola copia (eran dos listas byte-idénticas) |
| **El gate `hcp_calc_mode` NO se consulta en los caminos hermanos** | ⏳ **abierto** — `fetchRondaLibreJugadoresConCourseHcp` y los standings por equipo (best_ball/scramble/foursome) convierten índice → course handicap incondicionalmente, en `/torneo` y en `/en-vivo`. Deuda preexistente, no la introduce este PR. Migrar al tocar cada flujo. |
| **Catálogo: 9 de 11 canchas de 9 hoyos tienen `course_rating` de 18h** | ⏳ **P1 abierto** — `(CR − par)` infla el course handicap ~36 golpes en el scorer Y en el board (misma clase que el negativo de #289, por el otro lado). Hoy sólo apunta ahí el torneo semilla `gate-scorer-9h-individual`; ningún torneo real. Es data, no motor: se arregla en el catálogo, no acá. |

### P0 CERRADO (09-ago) — los tres write-paths que quedaban repartían con el índice crudo

Continuación directa del P0 de arriba. Ese cerró el camino de **lectura** (el board);
quedaban vivos los de **escritura**. Detectado al auditar completitud: `git grep` de
`strokesRecibidosEnHoyo` / `puntosStablefordHoyo` mostró tres call sites de torneo
alimentados con `handicap_at_registration`.

Evidencia (Club de Golf Los Leones, par 72 / slope 142 / CR 75.1, 18h): índice 12 → el
course handicap correcto es **18**. Los tres repartían **12**. Seis golpes por jugador.

Dejó de ser latente el **30-jul**, cuando el default de `hcp_calc_mode` pasó de `'raw'` a
`'whs'`: 10 torneos en ese modo, 9 con neto o stableford, todos creados desde julio.
Ninguno con scores de jugadores reales todavía — daño armado, no consumado.

| Sitio | Estado |
|---|---|
| `torneo/[slug]/score/page.tsx` (scorer del JUGADOR — persiste `net_score` y `points`) | ✅ migrado (09-ago) |
| `api/game/actions.ts::upsertScore` (fallback del SERVIDOR) | ✅ migrado (09-ago) — era el peor: `saveHoleStat` y el "deshacer" del organizador mandan sólo el gross, así que **marcar un putt reescribía con el índice el neto correcto que el scorer acababa de guardar** |
| `api/gwi/torneo/[slug]/route.ts` (predicción GWI) | ✅ migrado (09-ago) — `courseHcp` reparte, `handicapIndex` sigue crudo para la varianza de skill |
| `courseHandicapDeScoring()` en `src/golf/core/hole-scoring.ts` (canónica de la composición gate + `parDeLosHoyosJugados`) | ✅ creada (09-ago) — la consumen los tres write-paths **y** el scorer del organizador |
| `puntajeDeHoyo()` en `src/golf/core/hole-scoring.ts` (canónica de neto + puntos de un hoyo) | ✅ creada (09-ago) — el parámetro se llama `courseHandicap`, no `handicapIndex`: ese nombre es lo que hizo que cuatro call sites le pasaran índices durante meses |
| ~~**El scorer del jugador escribe en `rounds[0]`, el organizador en `max(round_number)`**~~ | ✅ **Cerrado (PR #421)** — los dos escritores usan `activeRoundOf` (`src/golf/tournament-rounds.ts`): la tarjeta abierta de mayor número. Texto original: en un torneo de 2+ rondas los dos escritores podían apuntar a rondas distintas. Misma familia de bug. Hoy **cero** exposición: 0 torneos multi-ronda en prod, 0 rondas con `round_number > 1`. No se metió en el PR para no ensanchar su blast radius hacia la selección de ronda; migrar al tocar ese flujo. |
| **`parDeLosHoyosJugados` vs `parDeLaRondaDelTorneo` con catálogo vacío** | ⏳ **abierto** — sin `course_holes`, el primero devuelve `holeCount × 4` (72) y el segundo cae a `par_total × vueltas`. En una cancha par 71 sin catálogo eso da 1 golpe de diferencia board vs. scorers. Preexistente en `main` (el organizador ya lo tenía); hoy no muerde porque el único torneo `whs` sin catálogo tampoco tiene cancha. |

#### Follow-ups nombrados del PR #302 (5 rondas de `superpowers:code-reviewer`)

| Follow-up | Por qué no entró | Qué costaría |
|---|---|---|
| **Extraer `scoresParaMostrar(delServidor, pendientesLocales)`** de `torneo/[slug]/score/page.tsx` | El invariante "lectura fallida + sin pendientes → mapa vacío, NUNCA los del jugador anterior" hoy está defendido por un tripwire de texto. El reviewer encontró que se esquiva moviendo `setCurrentScores(map)` adentro del `try` — refactor que se le ocurre a cualquiera que ordene la función, y ningún regex lo tapa. | ~20 LOC. Un reductor casi puro, testeable de verdad, que jubila el tripwire. |
| **El hueco del alias en los canarios de fuente** | Los bloques de fuente cuentan ocurrencias del símbolo en la ruta. Si alguien aliasea el campo aguas arriba (`{...p, hcp: p.handicap_at_registration}` en `scoring.ts`) o extrae la composición a `src/golf/`, quedan verdes cubriendo nada. Taparlo con un test puntual de `scoring.ts` cierra 1 de 3 huecos y da falsa sensación de cobertura — que es el problema original. | El cierre real es una aserción **e2e contra un torneo `whs` de prod** (índice 12 en Los Leones → neto persistido con 18 golpes, no 12). Va a la suite de canarios contra prod, no al archivo de canarios de fuente. |
| **La rama `else` de `undoLast`** (`useScoreEntry.ts`) | Deshacer un hoyo que NO tenía score previo borra el valor **sólo en pantalla**: la fila sigue en `hole_scores` con el gross viejo y el leaderboard la cuenta. Misma familia pantalla↔base que cierra este PR, pero es preexistente y arreglarlo requiere una acción de borrado que hoy no existe en `/api/game`. | Endpoint nuevo + su verificación. |
| ~~**El scorer del jugador escribe en `rounds[0]`**~~ | ✅ Cerrado (PR #421): `activeRoundOf` (fuente única) en el scorer del jugador, el GWI y el motor. | — |

### Concepto "par de un hoyo con fallback estándar" → `STANDARD_PARS` / `parForHoleWithFallback()` en `src/golf/coach/hole-pars.ts`

| Sitio | Estado |
|---|---|
| `src/golf/coach/hole-pars.ts` (fuente canónica: `STANDARD_PARS` + `parForHoleWithFallback`) | ✅ creado (1-jul, PR #233) |
| `coach/analysis.ts`, `coach/mental-index.ts`, `coach/patterns.ts` | ✅ migrado — borradas sus copias locales de `STANDARD_PARS` |
| `coach/metrics/helpers.ts` | ✅ re-exporta la canónica (no rompe `import { STANDARD_PARS } from '@/golf/coach/metrics'`) |
| `src/golf/core/compare.ts` (fallback `par_total ?? (holes<=9?36:72)` y `?? 4` / `push(4)`) | ⏳ pendiente — **write/scoring path app-wide** (leaderboards/resultados), y usa OTRO modelo de fallback (flat-4, no el layout estándar). Migrar/reconciliar al tocar ese flujo de scoring. Gap latente conocido: un hoyo sin par da vsPar layout-aware en el motor del coach pero flat-4 en leaderboards. |

### Concepto "inscribir un jugador a un torneo" → `enrollPlayer()` en `src/lib/data/tournaments/enrollPlayer.ts`

Antes: 3 caminos insertaban en `players`+`rounds` reimplementando la lógica, y el cupo (`max_players`) se validaba SOLO en self-service. Fuente única creada (feat/cupo-inscripcion, jul-2026); política de cupo "bloquear + ampliar" (decisión PM 2026-07-09).

| Sitio | Estado |
|---|---|
| `src/lib/data/tournaments/enrollPlayer.ts` (canónica: `enrollPlayer` + `tournamentCapacity`) | ✅ creado — gate status + cupo + INSERT players/rounds en un lugar |
| `src/lib/data/tournaments/cupo.ts` (`updateMaxPlayers`, valida no-bajar-de-inscritos) | ✅ creado |
| Camino A — self-service (`joinFlow.registerPlayerAndRound`) | ✅ migrado — wrapper delgado sobre `enrollPlayer` |
| Camino B — alta registrado del organizador (`usePlayers.inscribirPlayer`) | ✅ migrado — POST `/api/torneos/[slug]/players` → `enrollPlayer` (cupo enforced) |
| Camino B — alta invitado del organizador (`usePlayers.inscribirGuest`) | ✅ migrado — mismo endpoint (cupo enforced) |
| `players.ts::inscribePlayer` (dead code, insertaba `profile_id` inexistente) | ✅ eliminado (era trampa "parece canónico") |
| `calcCourseHandicap` duplicado (18h only) en `usePlayers` | ✅ eliminado — course handicap ahora vía `resolverCourseHandicap` (fuente única 9h/18h) en el endpoint |
| **Cupo atómico** (check-then-insert, race bajo concurrencia) | ⏳ pendiente — constraint/trigger DB `count(approved)<=max_players`. Riesgo bajo a cadencia de inscripción; documentado en `enrollPlayer.tournamentCapacity`. |
| **RPC transaccional** players+rounds (hoy round es best-effort) | ⏳ pendiente — un jugador puede quedar sin `rounds` si el 2º insert falla (comportamiento preexistente, no regresión) |
| **Gate de status en camino organizador** | ⏳ decisión PM pendiente — hoy `enforceStatusGate:false` (el organizador puede inscribir en draft/open; NO se bloquea en closed/published). Definir si el organizador debe bloquearse en algún status. |
| Camino C — grupos/parejas (`useGroups` + `groups.ts::createGroup/assignPlayerToGroup` muertos) | ⏳ pendiente — no toca cupo; consolidar `useGroups` → endpoint sobre `groups.ts` al tocar ese flujo |

### Concepto "¿qué hoyos se juegan en esta ronda?" → `hoyosDeLaRonda()` en `src/golf/core/hoyos-jugados.ts` (30-sep-2026)

Una ronda de 9 desde el 10 guarda claves 10..18; casi todo recorría `1..N`. Migrado en el PR
`fix/finalizar-ronda-9h-juanjo-claude`: motor (`calcularScoreRonda`, `calcularStableford`,
`normalizeStrokeIndexMap`, `normalizedStrokeIndexByHole`, `calcularMatchPlay` vía `hoyos?`), ambos
scorers y finalizadores, leaderboard, En Vivo, OG, push, GWI, mini leaderboard, share, coach.
Historial: `armarTarjetaHistorica` (posicional por NÚMERO de hoyo). Pendiente, preexistente:

- [ ] **Course handicap en cancha usa siempre el rating del front 9** (`cargarCourseData`,
  `course-handicap.ts` ~545/568 no selecciona `back_*`): en un back 9 los golpes se reparten con el
  CH del front mientras el diferencial ya usa el back. Pasar por `mitadJugada` + `ratingsPublicadosDe9`.
  Zona crítica (handicap) → PR propio con review Fable.
- [ ] En 23505 (tarjeta ya guardada), `useFinalizeRonda` no recupera el `id` existente → no se
  setea `historicalRoundId` ni corre el post-round del coach. Buscar por `metadata->>'ronda_libre_jugador_id'`.
- [x] `score-grupo/page.tsx` deriva la lista dos veces (`hoyosDeEsta` en finalize y `ordenHoyos` en
  render). ✅ 1-oct: una sola lista (`useHoleNavigation.ordenHoyos`) que la página pasa a `useFinalizeGrupo`.
- [ ] Standings de scramble/foursome en la página de resultados con back 9 (push ya filtra hoyos jugados).

### Hotfix 01-oct-2026 (PR #470) — follow-ups

- [ ] **P1 latente:** el `CONCEDE = -1` del match play llega a `historical_rounds` como si fuera un golpe
  (`armarTarjetaHistorica` → `scoreDe` acepta -1): `total_gross` y `diferencial` quedan mal. Hoy 0 filas
  afectadas (3 rondas match play en historial, ninguna con concesión). Fix con regla WHS: hoyo INICIADO y no
  terminado = resultado más probable (tope doble bogey neto); hoyo NO iniciado = par neto. No fundirlos.
  → golf core, review Fable.
- [ ] `calcular_indice_golfers` es SECURITY INVOKER: en score-grupo, cuando A finaliza por B, el UPDATE del
  índice de B toca 0 filas en silencio. Pasarla a SECURITY DEFINER con autorización explícita y revocar
  `indice_golfers*` del usuario.
- [ ] Canarios contra prod (`profiles-privilegios`, `score-upsert-merge`) se saltan sin credenciales
  (`skipIf`): si CI pierde `E2E_TEST_USER_PASSWORD` desaparecen sin ruido. Exigir las credenciales en el job.
- [x] **GWI público expone historial y patrones** → espectadores reciben `redactarGWIParaPublico`; respuesta
  `private, no-store` (antes `public, s-maxage=30`: el CDN servía la versión completa a cualquiera).
- [ ] **Los participantes siguen viendo historial y patrones del coach de sus rivales** (basta unirse con el código):
  calcular el GWI en el servidor y devolver sólo `GWIResult[]` (`useGWI`, `score/page.tsx`). Tras el refactor de scorers.
- [x] `/coach/progreso` gateaba con `ProGate feature="coach-tracking"` (plan) mientras el resto del coach usa
  `canUseCoach` (beta da acceso): un beta tester con plan free veía upsell en progreso. → PR #495: sin ProGate,
  sólo el guard server-side del layout; canario `canary-coach-sin-progate`.
- [ ] **Switches inline que reimplementan `<Toggle>`** (deuda nueva, PR #495): `NotificationSettings.tsx:57-59` (ON verde,
  rompe la regla "un solo ON dorado"), `NotificationHub.tsx:213-215` (OFF `#d1d5db` hardcodeado),
  `PartidaShotgun.tsx:35-37` (OFF `var(--border)`). Migrar a `src/components/ui/Toggle.tsx` (WCAG 1.4.11 medido).
- [x] `FEATURE_MIN_TIER['coach-tracking' | 'coach-plan']` sin consumidor → PR #495: `canUseCoach` = beta O
  `canAccessServer('coach-plan')` (decisión Juanjo 03-oct, sólo con paywall encendido); `'coach-tracking'` borrada.
- [x] **`/api/coach/post-round-trigger` falla siempre en silencio** (hallado en review de PR #495): insertaba
  `event_type: 'round_completed'` en `coach_events`, pero la columna es `type` con CHECK (`034_cerebro_foundation.sql:130`;
  ninguna migración posterior agrega `event_type` ni `round_completed`). El insert nunca entró → PR #627: ruta borrada y
  el único aviso al coach queda en `/api/coach/plan-outcome`, con test de regresión (`scorer/avisar-al-coach.test.ts`).
- [ ] **`historical_rounds.notes` sigue legible por cualquier usuario CON cuenta** (hallado en la review de
  PR #644, que cerró el agujero de `anon`): `authenticated` tiene SELECT de tabla y la policy `public_rounds`
  abre las filas `privacy='public'`, así que `?select=notes&privacy=eq.public` devuelve las notas de todos.
  No se arregla con GRANT (los privilegios de columna no son por fila): pide mover `notes` a una tabla sólo
  del dueño o leerlas por un RPC security definer. Zona crítica → review Fable.
- [ ] **`/api/taiger/context` e `/api/taiger/intro` sin gate de coach ni rate limit** (sólo `getUser`). Pasarlos por
  `canUseCoach` + `checkRateLimit` (intro gasta IA).
- [ ] **`trial_ends_at` lo lee `getSubscription` pero `canAccess` lo ignora**: un trial vencido sigue con acceso mientras
  `subscription_status` no cambie, y no hay webhook de pagos que lo cambie. Resolver al integrar el proveedor de pagos.
- [x] Privilegios de tabla: TRUNCATE/TRIGGER/REFERENCES/MAINTAIN de `anon`/`authenticated` en las 68 tablas de `public` y tablas futuras + EXECUTE de las 3 funciones de trigger (PR #498, F1) — **aplicado en prod el 03-oct** (verificado: registro crea perfil, editar perfil, canarios privilegios-tablas y profiles-privilegios 16/16). **F2 (anon) cerrada**: `20261029120000_anon_sin_permisos_de_tabla.sql` (PR #677) le saca a `anon` todo privilegio de tabla salvo los 8 que lee una página sin sesión, `20261029200000_anon_restos_capa3.sql` (PR #680) las secuencias y las columnas de `profiles` que nadie sin sesión lee, y este PR deja `historical_rounds` en SELECT por columna. Sigue **F3 (`authenticated`)** con Juanjo: de ella depende el ítem de `historical_rounds.notes` de más arriba.
- [ ] PR #468 (agente nocturno): antes de mergear, sus archivos `20261001` y `20261001b` deben converger al
  estado final (validador con `-1`, GRANT con las 18 columnas) sin renombrarse; si se renombran con fecha
  posterior, `b` pisa a `c` y el `REVOKE` de tabla borra los GRANT de columna de `d`.

### Concepto "link a /login con ruta de vuelta" → `loginUrl(next)` / `registerUrl(next)` + `DEFAULT_NEXT` en `src/lib/auth/login-url.ts` (PR #496, 3-oct-2026)

Fuente única creada; `sanitizeNext` se movió ahí (se borró `src/lib/auth-helpers.ts`). Canario: `src/__tests__/login-url.test.ts`.
- [x] Hardcodes `/login?next=`, `/login?redirect=` y `/register?next=` → `loginUrl()`/`registerUrl()` (22 sitios + register y ranking).
- [x] Centinela `redirectTo !== '/dashboard'` → `DEFAULT_NEXT`.
- [x] Navbar "Entrar" / "Iniciar sesión" → `loginUrl(pathname)` (commit individual, protocolo anti-caída).
- [ ] **Registro por email pierde el `next`** (`src/app/register/page.tsx` ~122-131): `supabase.auth.signUp` no pasa
  `options.emailRedirectTo` (`/auth/callback?next=…`) ni guarda `golfers_post_login_redirect` en localStorage, así que el
  usuario que se registra con email y confirma desde el correo cae en el Site URL / `DEFAULT_NEXT`, no en la página de
  donde venía. Google sí lo conserva. Arreglarlo cuando se toque el flujo de registro (verificar Redirect URLs en Supabase).
- [ ] Navbar "Registrarse gratis" (sidebar) sigue sin `next` (fuera del alcance de 2 líneas en archivo protegido).

### Concepto "overlay `position: fixed` montado en body" → `<Portal>` en `src/components/ui/Portal.tsx` (3-oct-2026, PR #494)

`createPortal` sólo existe en `Portal.tsx` (canario `canary-main-sin-transform`). Migrados: ShareSheet, ShareToast, ConfirmModal,
TournamentBottomSheet, QRModal, AuthModal, ShareMenu, FollowRoundButton, RoundMenu (menú + ConfirmDeleteSheet), FedegolfVincularModal,
IndiceBreakdownModal, FedegolfIndiceModal, DiscardRoundModal (score-grupo), SaveStatusBadge (score) y el modal de registro de
invitados de `torneo/[slug]/score/page.tsx` (cambio trivial: import + envolver + `Z_OVERLAY`). Pendiente:
- [ ] El resto de los ~40 `fixed` inline dentro de `<main>` (celebraciones, banners) se migran a `<Portal>` al tocarlos.
- [ ] **Escala de z-index de overlays.** Fuente única: `Z_OVERLAY_BACKDROP = 240` / `Z_OVERLAY = 250` en `Portal.tsx` (canario prohíbe
  copiar 240/250 a mano). Quedan escalas paralelas sin unificar: modales de perfil e historial en **999-1001** (RoundMenu backdrop 999 /
  menú 1000 / ConfirmDeleteSheet 1001, FedegolfVincularModal 1000, DeleteAccountModal 1000, IndiceBreakdownModal 1000), admin
  (AdminConfirmModal/AdminDrawer 999-1000), QRModal 1000, ConfirmModal 9999, TournamentBottomSheet 199-200. Todos van montados
  en body o fuera de cancha, así que no compiten hoy; al tocarlos, mapear a la escala de `Portal.tsx` (sumar `Z_MENU`/`Z_TOAST` si hace falta).

### Concepto "GWI del torneo" — DOS armadores con números distintos (anotado 4-oct-2026, revisión del PR #501)

- **`/torneo/[slug]` (página)** arma el GWI con `buildLeaderboardFromLegacy` / `buildLeaderboardFromRondaLibre` → `gwiInputs` **sin
  historial ni patrones** (todo `null`) y se los pasa a `construirRespuestaGWI(…, SIN_FILAS_DEL_VISOR)` (todas las filas enmascaradas:
  no conoce el `user_id` de cada fila legacy).
- **`/api/gwi/torneo/[slug]`** (`src/lib/data/gwi-torneo.ts` → `gwiDeTorneo`) arma el GWI CON historial (40/20) y patrones del back 9
  cuando quien pregunta participa, y aplica la máscara por visor (`filasDelVisorGWI`). **Ninguna página consume hoy este endpoint.**
- Resultado: el mismo torneo, a la misma hora, puede mostrar probabilidades distintas según de dónde salga el GWI.
- [ ] Decidir y dejar UNA fuente: o la página usa `gwiDeTorneo` (y se borra el armado de `gwiInputs` de los dos `build-from-*`), o se
  borra el endpoint. Si la página pasa a `gwiDeTorneo`, traer el `user_id` de cada fila para que la fila propia no salga enmascarada.
- `torneo/[slug]/page.tsx` sigue "sucio" (`supabase.from('players')` en `src/app/`); en el PR de la máscara se tocó sólo la llamada a
  `construirRespuestaGWI` (cambio trivial). Al resolver el punto anterior, mover esa query a `src/lib/data/`.
- Pendiente de producto (no técnico): `winProbability` y los ramos "margen"/"rallye" de la narrativa del rival siguen influidos por su
  historial privado (participante); la máscara por visor no los toca.

### Concepto "hole_scores → mapa hoyo→gross" → `grossPorHoyo()` en `src/golf/core/hole-scoring.ts` (4-oct-2026, PR #506)

Creada canónica al ver la 3ª copia (`gwi-torneo.ts`, que ya la usa). Un hoyo con `gross_score` null no entra. Quedan dos copias inline:
- [x] `src/app/torneo/[slug]/score/page.tsx:208` (`loadScores`) — migrada a `grossPorHoyo` en `hooks/useGuardadoTorneo.ts` (PR #754, 17-nov-2026).
- [ ] `src/app/organizador/[slug]/scoring/hooks/useScoreEntry.ts:129` (mismo mapa, junto con putts/fairway/gir).
Migrarlas a `grossPorHoyo` cuando se toquen (ambos archivos están en pantallas de cancha: probar el scorer al migrar).

### Concepto "stroke index como permutación válida para repartir golpes" → `normalizeStrokeIndexMap()` en `src/golf/core/stroke-index.ts`

| Sitio | Estado |
|---|---|
| `src/golf/core/stroke-index.ts` (canónica: `normalizeStrokeIndexMap` + `isValidStrokeIndexPermutation`) | ✅ creado (7-jul, bug "net +12 Don Jorge") |
| Data catálogo: `course_holes.stroke_index` de 31 canchas rank-normalizado a 1..N | ✅ migración `20260707_normalize_stroke_index.sql` (backup en `course_holes_si_backup`) — arregla los 18h en TODOS los caminos |
| Health guard "Catálogo: stroke index válido" | ✅ anti-regresión de import |
| `src/lib/data/ronda-libre.ts` (`loadRondaLibre` → siMap) | ✅ normaliza en la fuente → leaderboard/compartir/match/notif/detalle coherentes (incl. 9h) |
| `src/lib/ronda/leaderboard.ts` (`buildLeaderboard`) | ✅ normaliza (defense-in-depth, idempotente) |
| Formatos de equipo scramble/foursome (`hole.stroke_index` crudo) | ✅ normalizan en el motor (PR #245, `normalizedStrokeIndexByHole` + `roundHoles` en `calcularScramble`/`calcularFoursome`) |
| Formato de equipo best_ball (motor board + scorer `useTeamScorecard` + `BestBallTeamCard` + hints team-visible de `score-grupo/page.tsx`) | ✅ normalizan (commit `d589a066`, misma fuente canónica; canario `team-standings.test.ts` invariante Σgolpes==CH9h) |
| Residual SI crudo en ruta INDIVIDUAL (no-equipo): `build-from-ronda-libre.ts`, `build-from-legacy.ts`, `torneo/[slug]/score/page.tsx` (L127/182/302), `score-grupo/page.tsx` (bloque `!isTeamFormat`, L1092/1094/1107), `score/hooks/useScoreboardCalc.ts`, `api/gwi/*`, `MiniLeaderboard.tsx`, `Scorecard.tsx`, `api/game/actions.ts` (`hole.stroke_index`/`si` crudo, sin `roundHoles`) | ⏳ pendiente — 18h ya correcto por la migración de catálogo; gap latente SOLO en loops de 9h de canchas 18h (front-9 con SI>9, 166 canchas). Barrer con la fuente canónica al tocar cada flujo (o en el barrido final de la capa de datos). No afecta el board/scorer de EQUIPO (ya cerrado). |

### Concepto "course_id → pares indexados por número de hoyo" → `buildCourseParMap()` en `src/golf/courses/course-par-map.ts`

| Sitio | Estado |
|---|---|
| `src/golf/courses/course-par-map.ts` (canónica: `buildCourseParMap`) | ✅ creado (9-jul, bug inbox 2268163d "los eagles no me calzan") — indexa por `numero-1`, robusto a orden de fetch |
| `src/app/api/historial/stats/route.ts` | ✅ usa la canónica (además arregla la causa raíz: paginaba `course_holes` con `.order('numero')` no-único → drops entre páginas `.range()`). Jul-2026: la lógica se movió intacta a `src/golf/stats/historial.ts` (compute) + `src/lib/data/historial.ts` (paginación determinista) — misma fuente para el route Y el RSC `/perfil/historial` |
| `src/golf/coach/detect-and-save-patterns.ts:53` (`holeParsByCourse[cid][numero-1]=par`, idéntico byte-a-byte) | ⏳ pendiente — converger al tocar el flujo del coach. Sin bug de paginación (fetch acotado por `.in('course_id',…)`) |
| `src/golf/coach/tools.ts:368` y `src/golf/coach/context.ts:217` (variante objeto 1-indexed `parsByCourse[cid][numero]=par`) | ⏳ pendiente — converger al tocar el flujo del coach. Sin bug de paginación (fetch acotado) |

### Follow-ups del PR #269 (P0 scorer — Máquina de Verdad 16-jul)

Marcados por el `code-reviewer` como no-bloqueantes; se registran acá en vez de ensanchar el PR.

| Follow-up | Estado |
|---|---|
| `generarOrdenHoyos`: el default `courseHoles=18` es correcto para el 100% de los inputs alcanzables hoy (multi-loop siempre juega 18h por combos de 2 loops; single-course 9h tiene shotgun deshabilitado → `hoyoInicio ∈ {1,10}`). Si alguna vez se habilita jugar un loop único de ≤9 hoyos con shotgun (start>9), el caller DEBE pasar el `courseHoles` real. | ⏳ latente (documentado en el JSDoc + test `courseHoles` explícito). No reachable hoy |
| Match play sobre un **back-9** de cancha single 18h: `calcularMatchPlay` hace `slice(0, totalHoles)` que toma los 9 hoyos de MENOR número (front-9), no los realmente jugados (10-18). Pregunta de correctitud PREVIA al PR #269 (no la introdujo). | ⏳ pendiente — probar en la re-corrida de la Máquina de Verdad (P0 scorer). Data prod: 1 sola ronda match_play 9h y es GROSS, no se dispara |
| Ronda `OI1KQY` (única back-9 de 9h en prod, test de Juanjo): scores guardados bajo hoyos 1-9; con el fix el scorer muestra 10-18. Re-mapeo 1-9→10-18 pendiente de decisión de PM (su data, reversible). | ⏳ decisión PM |

### Cabecera de torneo canónica — `TorneoHeader` (feat 21-jul)

`src/components/torneo/TorneoHeader.tsx` = fuente única de la identidad visual del torneo
(nombre + cancha + hoyos + formato + estado), un componente con dos estados (navy broadcast
en vivo / editorial claro estático — decisión PM). Consume `tournament-status.ts` (estado) y
`src/golf/formats` (formato). Migración de call-sites, rastreada (no se ensancha el blast
radius de golpe hacia las páginas gigantes):

| Call-site | Estado |
|---|---|
| `src/app/torneo/[slug]/en-vivo/LiveHeader.tsx` | ✅ cableado — elimina su maqueta propia + `FORMAT_LABEL` hardcodeado (duplicaba `src/golf/formats`) |
| `src/app/torneo/[slug]/page.tsx` (cabecera serif + pill dorada + wordmark "Golfers +" redundante) | ⏳ pendiente — migrar al tocar el flujo del torneo público |
| `src/app/organizador/[slug]/scoring/page.tsx` (bloque navy propio, hoy `components/ScoringHeader.tsx`) | ⏳ pendiente — el refactor 2-ago lo aisló en su componente, pero NO lo migró: lleva controles operativos (EN VIVO, Rn/N, guardando, deshacer) que `TorneoHeader` no modela, y el swap visual es decisión de diseño del hilo principal |
| `src/app/ronda-libre/[codigo]` en-vivo (título genérico "Marcador en vivo", no el nombre del torneo) | ⏳ pendiente — migrar al tocar ronda-libre |

---

## Corrección de #289 — la escala se decide por la RELACIÓN rating↔par (PR #293, 2-ago-2026)

#289 cambió la señal de escala a "el par decide, el CR obedece". Eso rompió las
9 filas del catálogo que guardan `par_total = 36` con `course_rating = 72`: no se
partía el rating y quedaba `(72 − 36)` = **+36 golpes** en cada course handicap
de 9 hoyos. En el gate, un índice 30 recibía 52 golpes en vez de 16, y como el
reparto por hoyo topea en 3 los cuatro jugadores terminaban con 27 golpes
iguales, un plus incluido.

Esas 9 filas NO son canchas de 9 hoyos: son los **loops hijos** de Rocas de
Santo Domingo, Brisas y Marbella (clubes de 27), sin tees propios.

Ahora `courseRatingEnEscalaDe9` prueba "ya viene en 9" (`|cr − par9| ≤ 6`),
después "viene en 18" (`|cr/2 − par9| ≤ 6`), y si ninguna cierra devuelve `par9`
para anular el término. Las dos ventanas no se solapan mientras `par9 > 18`
(test explícito).

| Punto | Estado |
|---|---|
| `courseRatingEnEscalaDe9` decide por relación, no por par solo | ✅ (#293) |
| `resolverCourseData` paso 0 (multi-recorrido) normaliza el rating de CADA loop antes de sumar — sumarlos crudos daba +36 con un loop y **+72 con dos**, y la UI preselecciona dos loops sola | ✅ (#293, finding bloqueante del code-reviewer) |
| Canario del catálogo: las 600+ filas de `courses` + `course_tees` pasan por la función; el conjunto "imposible" queda fijado con `toEqual` (contarlas dejaba pasar un swap) | ✅ (#293, `src/__tests__/integration/catalogo-escala-rating.test.ts`) |
| El paso 0 tomaba `parTotal` a ciegas — el único de los tres caminos. Ahora `parDeLosLoops` sólo lo acepta si viene en la MISMA escala que `parSum`; si no, manda el par de los loops. Cierra las dos direcciones: parTotal de 18 en recorrido de 9 (daba −30) y de 9 en recorrido de 18 (daba +108) | ✅ (#293) |
| La rama de fallback por tee del paso 0 no la ejercitaba ningún test — y es la que corre con el catálogo degradado (children sin rating propio). Cubierta con el caso mixto: un loop con `front_course_rating` medido de 9h y otro con `rating` de 18h, que sumados crudos daban 107.5 contra par 72 | ✅ (#293) |
| **La degradación por rating imposible es MUDA** — una cancha nueva mal cargada sirve handicaps aproximados sin avisar. Falta un check en `/api/admin/health-check` que liste los ratings que no cierran en ninguna escala. | ⏳ pendiente |
| `src/lib/data/tee-resolver.ts:148-165` es una **cuarta** derivación de "rating de 9 hoyos" (usa `front_course_rating` o `cr − back_course_rating`, y devuelve `null` si no puede — es segura, pero es otra fuente del mismo concepto) | ⏳ pendiente — converger al tocar el flujo del coach |
| `esEscalaDe18Hoyos(par) = par > 50` tiene borde en 50 exacto (un par-50 daría "es de 9"). No hay filas en 50. | ⏳ latente |
| Los tests de integración **skipean en CI** (sin service-role key), que es por lo que #289 llegó a prod con la regresión. Decisión de producto/infra: exponerlos. | ⏳ decisión de Juanjo |
| `gate-scorer-handicap.test.ts` no envuelve su carga desde prod en try/catch: un rechazo de red marca el archivo failed con los tests skipped (rojo intermitente que no dice nada). Mismo patrón ya arreglado en los otros dos. | ⏳ pendiente |

## Deuda anotada por PR #289 (handicap 9 hoyos) — 30-jul-2026

El PR cerró el bug de los course handicaps negativos en vueltas de 9 hoyos y
unificó la decisión de escala (`esEscalaDe18Hoyos` / `parEnEscalaDe9` /
`courseRatingEnEscalaDe9` / `parDeLosHoyosJugados` / `indiceDe9Hoyos` en
`src/golf/core/course-handicap.ts`). Lo que quedó FUERA de alcance, en orden de
prioridad, con el motivo:

| # | Deuda | Dónde | Por qué quedó fuera |
|---|---|---|---|
| 1 | ~~**P0 — El board público no aplica el course handicap.**~~ | `src/golf/leaderboard/build-from-legacy.ts:62` | ✅ **CERRADO (#290, 30-jul).** `courseHcpDe` resuelve con `resolveScoringCourseHcp` (misma cuenta que la tarjeta en cancha), y el par que entra a la fórmula es el de los hoyos jugados. Verificado en prod tras #293: Paty índice 30 → 16 golpes, Cacho 10 → 5, Nacho 18 → 10, Plus −2 → −1. |
| 2 | **P0 — `handicap_at_registration` carga dos conceptos distintos.** Para jugadores registrados guarda un course handicap de 18h ya resuelto; para invitados, el índice crudo. `computePlayerCourseHcp` lo trata como índice y le aplica la fórmula WHS de nuevo (doble conversión, conocida desde el 8-jun) y ahora también la mitad de 9h. | `src/app/api/torneos/[slug]/inscribirse/route.ts:44`, `.../players/route.ts:107`, `src/golf/core/compute-player-course-hcp.ts` | Arreglarlo toca el motor de INSCRIPCIÓN de torneos. CLAUDE.md: "nunca se ensancha el blast radius de un PR de display hacia el motor de creación". Se migra al tocar ese flujo (ver `project_inscripcion_unificacion`). |
| 3 | **P1 — "Qué hoyos se juegan" contestado de dos formas.** `normalizedStrokeIndexByHole` filtra por `numero <= holeCount` SIN deduplicar; `parDeLosHoyosJugados` deduplica y hace `slice`. Sobre un catálogo con filas repetidas por recorrido operan sobre conjuntos distintos. | `src/golf/core/stroke-index.ts:224` vs `src/golf/core/course-handicap.ts` | Cambiar la normalización del SI altera el reparto de golpes en TODOS los torneos, incluidos los de 18h en curso. Necesita su propio PR con canario. |
| 4 | **Datos sucios — C.G. Río Blanco.** `par_total` 35 con `rating` 55 en sus 4 tees y 0 filas en `course_holes`. Ese 55 no es válido en ninguna escala: +20 sobre el par si fuera de 9, −15 si fuera de 18. | tabla `courses` / `course_tees` | ⚠️ **Contenido desde #293**, no cerrado. El código ya no lo propaga: al no cerrar ninguna hipótesis de escala, el término `(CR − par)` se anula y un índice 12 recibe 6 golpes (antes de #293 daba 26; antes de #289, −1). Sigue siendo un handicap **aproximado** — le falta el ajuste real de rating. Cierra sólo con el CR de 9 hoyos verdadero del club. El canario `catalogo-escala-rating.test.ts` fija estas 4 filas como el conjunto conocido de ratings imposibles. |
| 5 | ~~**`scoring/page.tsx` sigue "sucio"**~~ | `src/app/organizador/[slug]/scoring/page.tsx` | ✅ CERRADO (2-ago-2026, `fix/organizador-resumen-claude`): 1007 → 219 LOC al estándar — datos en `lib/data/tournaments/scoring.ts`, lógica en `hooks/`, vista en `components/`. |

### Resumen del organizador consume el motor del board — fix 2-ago-2026

El tab "Resumen" de `/organizador/[slug]/scoring` era la CUARTA copia del concepto
"quién va mejor en este torneo" con una TERCERA definición de "terminado", y las dos
tarjetas mentían en prod: "N completos" filtraba `rounds.status === 'completed'` (la
columna sólo toma `in_progress`/`closed` — contador clavado en 0) y "Mejor Neto" leía
`rounds[0].total_net` con guard `n !== 0` (19/77 rondas de prod con la columna en 0 →
"--" con el torneo jugado).

| Sitio | Estado |
|---|---|
| `useResumenBoard` → `buildLeaderboardFromLegacy` con contexto idéntico al de `/torneo` (`fetchResumenBoardInputs` = `LEGACY_PLAYER_SELECT` + mismo filtro de status + `fetchLegacyHcpContext`) | ✅ el organizador y el público ven los MISMOS números |
| `computeResumenCards` en `src/golf/leaderboard/resumen-cards.ts` — proyecta `computeTournamentResults` (podio) + `isFinishedCard` + `hasPlayData` | ✅ creada (2-ago) — cero re-derivación |
| Tabla de jugadores del Resumen (orden, gross/neto/pts, estado) | ✅ proyecta el ranking del motor; "Completo" = `isFinishedCard` |


---

## Deuda anotada por PR #292 (guardarrail de rating incoherente) — 31-jul-2026

El PR agregó el guardarrail que impide que un rating mal cargado produzca un
handicap absurdo (A1-A5), y unificó "el HCP que se MUESTRA" en
`resolverHandicapDisplayDeRonda` (`src/golf/core/course-handicap.ts`), que ahora
usan las tres pantallas de ronda libre y el board de torneo. Lo que quedó fuera:

| # | Deuda | Dónde | Por qué quedó fuera |
|---|---|---|---|
| 1 | **P1 — Los dos motores derivan el par de 9 hoyos distinto.** `computePlayerCourseHcp` usa `parEnEscalaDe9(parTotal)` (la mitad del par de la ronda); `resolverCourseData` usa `resolveNineHolePar` (el par REAL del front-9 desde `course_holes`). En una cancha de par 71 dan 36 y 35. Con un delta de rating justo en el borde de la tolerancia, los dos motores pueden clasificar distinto el MISMO rating y separarse 1 golpe. | `src/golf/core/compute-player-course-hcp.ts` vs `src/golf/core/course-handicap.ts` | Preexistente, no lo introdujo este PR. Unificarlo obliga a que `computePlayerCourseHcp` consulte `course_holes` (hoy es una función sincrónica y pura). Se migra al tocar ese motor. |
| 2 | ~~**P2 — `evaluarAptitudTorneo` colapsa los hoyos a 9\|18, pero ronda libre acepta 27.**~~ | `src/golf/courses/aptitud-torneo.ts` | ✅ **Cerrado (6-ago-2026).** `evaluarAptitudRecorridos` deriva los hoyos de la selección igual que el motor (`hoyosDeUnaVuelta` por hijo, sumado) y `veredictoDeRatings` acepta cualquier cantidad, así que la tolerancia escala con ella. Lo destapó el code-reviewer: no era benigno — tres loops con el delta legítimo más grande del catálogo (−3.9, Marbella) suman −11.7 y el gate bloqueaba el club de 27 entero contra la tolerancia de 18. |
| 3 | **`score-grupo/page.tsx` sigue "sucio"** (1300+ LOC). | `src/app/ronda-libre/[codigo]/score-grupo/page.tsx` | Aplicó la excepción de fix acotado: el cambio fue separar el HCP que se muestra del que puntúa (una regresión de este mismo PR). Refactor pendiente. |

**Frente B (datos, no código):** cargar el `front_course_rating` /
`front_slope_rating` real de los tees de **Río Blanco (×2)**. Eso los desbloquea
para torneo neto — y NO necesita la migración A5: la validación de esas columnas
ya acepta el rango de 9 hoyos.

Los 9 recorridos de Brisas, Marbella y Rocas **ya NO están bloqueados**: ver
abajo. Cargar su rating real de 9 hoyos sigue siendo deseable (hoy el motor usa
la mitad del de 18, que es una aproximación), pero dejó de ser bloqueante.

### Reconciliación con el #293 al mergear (6-ago-2026)

El #293 aterrizó en `main` 18 horas después del último commit de esta rama y
cambió la premisa del guardarrail: ahora el rating se **corrige** antes de usarlo
(prueba las dos hipótesis de escala y, si ninguna cierra, devuelve el par para que
`(CR − par)` se anule). Auditando el número ya corregido, el gate quedaba ciego
justo donde importaba.

`resolverRatingEnEscalaDe9` ahora devuelve **por qué** dio ese número —
`ya_en_9` / `era_de_18` (RECUPERADO) / `imposible` — y cada consumidor mira lo
que le corresponde: el motor usa el valor, el guardarrail mira la clasificación y
juzga el dato CRUDO cuando es imposible.

Consecuencia sobre el catálogo real (193 canchas, medido el 6-ago):

| | Antes del merge | Después |
|---|---|---|
| Canchas bloqueadas a 9 y a 18 | 11 | **2** (Río Blanco DAMAS y VARONES) |
| Recorridos bloqueados | 3 clubes de 27 | **0** |
| Advertencias | 1 (Rinconada) | 1 (Rinconada) |

Los 9 loops (par 36 con `course_rating` 72) dejan de estar bloqueados porque su
rating **sí se recupera**: 72 es el de 18 hoyos y la mitad cierra contra el par.
Bloquearlos era un falso positivo que dejaba a tres clubes reales sin torneos
netos. Río Blanco sigue bloqueado: 55 contra par 35 no cierra en ninguna escala.

### Lo que se unificó de paso

| Concepto | Antes | Ahora |
|---|---|---|
| Par de la ronda de torneo | `courses.par_total ?? 72` en `/torneo` y en el Resumen; `sumParDedupByHole(...)` en `/en-vivo` y `/tv` (y las dos en `/en-vivo`) | `parDeLaRondaDelTorneo`, una sola |
| Umbral rating↔par | `BANDA_RATING_VS_PAR = 6` en `vueltas.ts` y `TOLERANCIA_RATING_9H = 5` en `rating-coherente.ts` | uno solo (`rating-coherente.ts`) |
| Par cuando hay dos candidatos | regla inline en el paso 0 del #293, y `parTotal ?? 72` a ciegas en las ramas de 18h | `parEnLaMismaEscala`, en los tres lugares |
| Hoyos de la tarjeta | idiom copiado en `/tarjeta/[id]` y `/perfil/historial/[id]`, con resultados distintos | `hoyosDeLaTarjeta` |
| De qué hoyo del catálogo sale cada hoyo de la ronda | `vueltasDeLaRonda` re-derivado en los dos scorers, sin la guarda de catálogo sucio | campo `origen` de `hoyosDeLaVuelta` |

**Deuda que este PR deja abierta:** `hoyosDeLaVuelta` reparte el stroke index de
las dos vueltas asumiendo la convención chilena (impares la primera vuelta, pares
la segunda). Es la que imprimen los clubes de 9 hoyos del catálogo, pero no es una
regla universal — un club que publique otra tarjeta de 18 necesitaría cargarla.

---

## PR #303 (09-ago-2026) — "los hoyos de esta ronda", un concepto que estaba en 5 lugares

| Concepto | Antes | Ahora |
|---|---|---|
| Cuáles son los hoyos de esta ronda | la misma query inline en `useRondaScoreData`, `score-grupo/page`, `lib/data/ronda-libre` y `lib/data/ronda-metadata` — las 4 mirando `course_id` de la ronda, que en un complejo de 27 hoyos devuelve 0 filas | `fetchHoyosDeLaRonda` (`src/lib/data/course-holes.ts`), con las dos vías |
| Orden de los recorridos elegidos | `.order('recorrido')` — alfabético, así que `['Sur','Norte']` numeraba al revés | el orden de la SELECCIÓN, en `ordenarHoyosDeLosRecorridos` |
| Stroke index de dos nueves compuestos | crudo: cada número aparecía dos veces | normalizado al componer, en el módulo canónico |
| ¿Hay par por hoyo? (gate) | derivado en paralelo, contestaba distinto que el runtime | el gate LLAMA a `resolverHoyosDeLaRonda` |

**Capa de datos:** salen 2 `supabase.from('course_holes')` directos de `src/app/`
(`score/hooks/useRondaScoreData.ts` y `score-grupo/page.tsx`). Quedan ~39 de los 41
del informe original.

**Principio que deja escrito** ([[reference_gate_llama_al_runtime_no_lo_espeja]]):
un gate que ESPEJA la lógica del runtime diverge tarde o temprano, y un gate que
certifica algo roto es peor que no tener gate. Tiene que llamar a la misma
función — y pedir explícitamente el contrato de error que necesita, porque el del
runtime (degradar) es lo contrario del que necesita el gate (fallar cerrado).

**Deuda que este PR deja abierta:** `stroke_index as number` en las dos pantallas
de scoring — la columna es nullable y el cast miente. Cambiarlo toca `HoleData` y
sus consumidores; es otro PR.

---

## fix/rondas-por-cancha (25-sep-2026) — cancha por ronda, fechas y tee por género

**Bug P0 (inbox 652707d2):** crear un torneo de 2+ rondas insertaba la cancha/fecha de
las rondas 2..N en `rounds` (tarjetas por jugador). Decisión PM: cada ronda PUEDE jugarse
en cancha y fecha distintas. Se creó `tournament_rounds` (rondas 2..N; la ronda 1 sigue
en `tournaments.*`, que es lo que edita el organizador) y la regla "qué cancha se juega
en la ronda N" vive en UN lugar: `src/golf/tournament-rounds.ts`.

| Concepto | Antes | Ahora |
|---|---|---|
| Qué cancha/hoyos/fecha se juega en la ronda N | no existía; el motor asumía la de la ronda 1 en todos lados | `resolveRoundPlayConfig` (`src/golf/tournament-rounds.ts`); datos en `lib/data/tournaments/rounds.ts` |
| Contexto de handicap de una ronda | `fetchLegacyHcpContext(id)` = la cancha del torneo | `fetchLegacyHcpContext(id, roundNumber)` + `fetchRoundContexts` → `ctx.rounds` del motor (`buildLeaderboardFromLegacy`) |
| Validación de fecha de torneo | sólo el regex `YYYY-MM-DD` del zod (01-01-0001 pasaba) | `src/golf/tournament-fechas.ts`: `validateGolfRules` (footer + create-tournament), zod del camino legacy, `min`/`max` de los inputs |
| Fecha de inicio vs fecha de la ronda 1 | dos inputs que podían divergir | un concepto: se mueven juntos y `date_start_mismatch` lo rechaza |
| Slug/código de torneo | dos copias idénticas (wizard y legacy) | `genTournamentSlug` / `genTournamentCode` en `createTournament.ts` |
| Categoría wizard→tabla | insert inline que descartaba `gender` y `default_tee_color` (la columna no existía) | `mapCategoryForInsert` + migración `categories.default_tee_color` |
| Orquestación de inserts al publicar | inline en el route handler, con `console.error` | `publishTournamentFromConfig` (`lib/data/tournaments/publishDraft.ts`), handler delgado |
| Tee de una jugadora en torneo apuntado a la fila VARONES | `resolvePlayerTee` matcheaba sólo por nombre → rating masculino (14/96 tees compartidos difieren; Chicureo blanco V 71.6/137 vs D 78.6/142) | `playerGender` en el resolver + tees de la fila hermana (`getTeesWithGenderVariants` sobre `genderVariantIds`) en board, scorer y servidor |

**Capa de datos:** `create-tournament/route.ts` y `api/torneos/create/route.ts` dejan de
tener `console.*` y lógica embebida.

**Deuda que deja abierta (rastreada, no se ensancha el PR):**

| Item | Detalle |
|---|---|
| Torneos por EQUIPOS multi-ronda | `start` materializa `rondas_libres` sólo para la ronda 1 y `start_next_round` sólo crea `rounds`. Preexistente; hoy 0 torneos multi-ronda en prod. Decidir si `start_next_round` materializa una ronda libre por grupo con la cancha de esa ronda. |
| ~~Scorer del JUGADOR escribe en `rounds[0]`~~ | ✅ Cerrado en este mismo PR (re-review): `useRondaActivaDelJugador` + `activeRoundOf`. |
| `players.tee_id` es una sola columna | La asignación manual del admin es de la cancha de la ronda 1 (el PATCH valida contra `tournaments.course_id`). Con canchas distintas por ronda, en la ronda 2 cae al eslabón categoría/global. Modelar `player_round_tees` si un club lo pide. |
| `/organizador/[slug]/editar` no edita `tournament_rounds` | Sólo la ronda 1 (columnas de `tournaments`). Las rondas 2..N se editan sólo desde el wizard antes de crear. |
| Camino de EQUIPOS / ronda libre (`resolverCourseData`) | Sigue leyendo tees de UNA fila (`.eq('course_id')`): el género no se desambigua ahí. Mismo fix que el board legacy, otro PR. |
| 2 filas DAMAS con `rojo/M` | Nueva Frontera, Patagonia Virgin. Es data, no motor: el resolver no se rompe (cae al primer match). Corregir en el catálogo. |
| `profiles.genero` casi vacío | 1 M / 57 null en prod. Sin dato el resolver no desambigua; el eslabón `categories.gender` (categoría "Damas") lo cubre mientras el perfil no lo tenga. |
| Duplicación `isDamas`/`cleanCourseName` en `CourseSelector.tsx` | Migrar a `gender-variant.ts` al refactorizar ese archivo (en lista de sucios). |

**Code review (Opus, PR #421) — lo que cerró en la misma rama:**

| Hallazgo | Fix |
|---|---|
| El handicap dependía de quién mira: `profiles.genero` no es legible por anon | `players.genero` congelado al inscribir (migración `20260925b`, backfill, RPC `enroll_player(p_genero)`, los 4 caminos de inscripción); `playerGenderOf` lee players → categoría, NUNCA profiles |
| Rondas con número salteado ({1,3}) | `validateGolfRules` exige 1..N (`rounds_not_sequential`), `eliminarRonda` renumera, `mapTournamentForInsert` toma la de menor número |
| Pantallas que mezclaban par de la ronda 1 con scores de la ronda 2 | `activeRoundOf` (fuente única de "la ronda activa del jugador"); scorer del jugador con `useRondaActivaDelJugador` + `fetchRoundScoringContext` (compartido con el organizador); `Player.latestRound` → `TournamentTabs` pinta cada tarjeta con los hoyos de SU ronda; `computeStats(…, holesByRound)`; GWI por ronda activa |
| Tee manual ignoraba el género | el manual elige por NOMBRE + género (misma regla que categoría/global) |
| Latencia: 3 queries en serie + `tournament_rounds` resuelto 2× en `upsert_score` | tees hermanos en UNA query (`course_tees … courses!inner`), `fetchLegacyHcpContext` recibe la config ya resuelta |
| Draft atascado en `creating` si fallaba el último update | id del torneo pre-generado y anotado en el draft: el reintento lo encuentra y cierra (idempotente) |
| "Reintenta" sin botón en el scorer del organizador | `retryRondaActiva` + botón; el del jugador también |
| Menores | un solo `normalizeGender`; `tournament_rounds` sin columnas que nadie lee (`custom_si`, `tee_assignment_mode`, `notes`), policy SELECT hereda visibilidad del torneo (EXISTS), FK `ON DELETE RESTRICT` + índice en `course_id`, `repointRounds` mueve también `tournament_rounds`; tees hermanos con orden determinista; `aplicarCambioDeRonda` arrastra `hole_count` |

**Re-review (Opus, segunda vuelta):**

| Hallazgo | Fix |
|---|---|
| CR-1: el lock idempotente escribía el UUID reservado en `tournament_drafts.tournament_id` (FK a `tournaments`) ANTES del insert → 23503 en toda creación | columna `pending_tournament_id` sin FK (migración `20260925d`); `tournament_id` sólo al pasar a `created`. Elegida sobre una RPC transaccional para no portar a plpgsql los 4 mapeos wizard→tabla ya testeados en TS. Test de integración contra la base real: `src/__tests__/integration/publish-draft.test.ts` |
| Carreras del lock | compare-and-set (`.eq('status', leído).select('id')` → `lock_lost`), `creating` reciente (<60 s) → 409 `in_progress`, 23505 en el id reservado → se recupera sin resetear el draft. Toda la lógica en `lockAndPublish`/`findRecoverableTournament` (`publishDraft.ts`); handler delgado |
| "Tarjeta cerrada" definida 3 veces | `esTarjetaCerrada` + `CLOSED_ROUND_STATUSES` en `src/golf/tournament-rounds.ts`; `isClosedRoundStatus` y `actions.ts` delegan |
| Contexto de ronda N con 3 implementaciones | el GWI usa `fetchRoundContexts` + contexto base como `/torneo` |
| Scorer del jugador con la tarjeta cerrada | sólo lectura + banner; 409 → sin reintento ni cola, recarga el roster; polling del roster cada 30 s mientras está cerrada |
| `compute-stats` agrupaba dificultad sólo por número de hoyo | por (cancha de la ronda, hoyo) |
| `normalizeGender('mixed')` daba 'M' | tokens exactos (M/F/masculino/femenino/male/female/hombre/mujer/damas/varones); mixto → null |
| `rondasSonSecuenciales` vivía en `lib` y `golf` la importaba | movida a `src/golf/tournament-rounds.ts`; `lib/draft` re-exporta |
| TV: denominador `hole_count × total_rounds` | `total_holes` = Σ hoyos por ronda |
| `duplicate-from` leía filas crudas | `fetchAllRoundPlayConfigs` (misma fuente que el motor) |

**Cuarta revisión — cerrado en la rama:** `esTarjetaCerrada` también en `build-from-legacy`, `useTournamentLifecycle` (antes ignoraba `official`), `lifecycle.ts` y `startNextRound` (`CLOSED_ROUND_STATUSES_IN`); idempotencia con compare-and-set completo (status + reserva) en lock y reset, recuperación de `creating` sólo si venció, `maxDuration = 30` atado a `CREATING_STALE_MS`, test de integración de dos `lockAndPublish` simultáneos; scorer del jugador: polling sólo si queda ronda por abrir y con la pestaña visible, 409 distinguido por `code` (`round_closed` vs `tournament_inactive`), `savedHoles` por tarjeta; `computeStats` agrupa dificultad por `courseId` real y lo expone.

**Cuarta revisión — queda en tracking (no se ensancha el PR):**

| Item | Detalle |
|---|---|
| Contexto BASE de la ronda 1 armado a mano en 6 lugares | GWI, `torneo/[slug]/page.tsx`, `en-vivo/page.tsx`, `TVBoard.tsx`, `useScoringData.ts`, `scoring.ts` componen `fetchCourseHolesOLanza` + `hoyosDeLaVuelta` + `parDeLaRondaDelTorneo` + `fetchLegacyHcpContext` por su cuenta. Extraer `baseRoundContext(supabase, tournament)` en `lib/data/tournaments/leaderboard.ts` y que `fetchRoundContexts` la reuse; un solo lugar. |
| `TournamentDraftEditor.tsx:312` ante 409 `in_progress` | Hoy muestra el error; debería reintentar solo tras 2-3 s. El archivo lo refactorizó #419 — hacerlo ahí, no en esta rama. |

**`src/app/api/game/actions.ts` (657 LOC, en lista de sucios) — NO se refactorizó en este PR** para no ensanchar el riesgo del write-path de scoring en una rama que ya toca el motor. Plan (PR propio, con el canario de conducta de `upsert_score`):
1. `src/lib/data/tournaments/scoreDerivation.ts`: la derivación del neto/puntos del hoyo (ronda → cancha de la ronda → contexto de handicap → `puntajeDeHoyo`), hoy inline en `upsertScore` (~90 LOC), testeable con cliente falso.
2. `src/lib/data/tournaments/historialDeTorneo.ts`: el guardado no bloqueante en `historical_rounds` al finalizar una ronda (~80 LOC de `finalizeRound`), con `fetchRoundPlayConfig` para la cancha de la ronda.
3. `lifecycle.ts` / `startNextRound`: los filtros SQL `closed/official` salen de `CLOSED_ROUND_STATUSES`.
Objetivo: `actions.ts` < 400 LOC, cada acción un orquestador delgado.

**Equipos multi-ronda (documentado, no cambiado):** `start` materializa `rondas_libres` sólo para la ronda 1 con la cancha de la ronda 1; `start_next_round` crea sólo `rounds`. Un torneo por equipos de 2+ rondas hoy no tiene tarjeta de equipo para la ronda 2 — preexistente, 0 casos en prod, rastreado arriba.

**Course handicap en modo `raw` (documentado en `resolveScoringCourseHcp`):** `handicap_at_registration` es un course handicap congelado con la cancha de la ronda 1; en `raw` la ronda 2 reparte ese mismo número. `whs` (default) sí sigue la cancha de cada ronda.

**GWI (declarado):** `historicalAvg` ahora se mide contra el par de LA RONDA (`parDeLaRondaDelTorneo`): en un torneo de 9 hoyos, contra 36 y no contra `courses.par_total` (72). Cambia el número del GWI en torneos de 9h — era un bug de escala.

**Thru — copias pendientes de migrar a `formatThru` (`src/golf/leaderboard/thru.ts`, PR #448):**
- `src/app/ronda-libre/[codigo]/score/page.tsx:641` muestra `THRU {holesPlayed}/{totalHoles}` (fracción con rótulo Thru). Archivo sucio (>1000 LOC): migrar al refactorizarlo.
- `src/components/MiniLeaderboard.tsx:123-149` muestra `3/9 · H.4` (hoyo en juego, otro concepto, sin rótulo Thru): unificar con un formateador canónico de "hoyo en juego" si se toca.
- ~~TV multi-ronda (`TVBoard.tsx`)~~ — obsoleto: el Modo TV se eliminó el 10-dic-2026 (`/torneo/<slug>/tv` redirige al en vivo). Decía: hoy muestra hoyos ACUMULADOS del torneo hasta "F"; el Thru de PGA es por ronda en curso. Requiere hoyos de la ronda activa por jugador. 0 torneos multi-ronda en prod.
- Otros componentes con `--bg-deep` y colores de texto del tema (posible texto oscuro sobre oscuro en modo claro): `ronda-libre/[codigo]/score/page.tsx`, `components/matchplay/MatchDetailTable.tsx`, `torneo/[slug]/en-vivo/TVMode.tsx`. Auditar contraste.

**PR #449 (notificaciones en vivo) — quinta revisión, queda en tracking (no se ensancha el PR):**
- M4 — Tope de seguidores por ronda (`MAX_WATCHERS_PER_ROUND` = 200) es global a la ronda y el límite por IP de `/api/push/follow` vive en memoria POR INSTANCIA de Vercel: con varias IPs o instancias se llena el tope con dispositivos anónimos y los seguidores reales reciben `WatcherLimitError`. Falta un tope por dispositivo/usuario y expirar watchers anónimos sin entrega.
- M5 — Cierres administrativos (`force-close`, `health-check/fix`, `closeTournament` en `lib/data/tournaments/lifecycle.ts`) llaman `pushRoundUpdate` por ronda en paralelo (`Promise.allSettled`) sin tope de fan-out total: un cierre masivo dispara N×seguidores envíos en una sola función. Encolar o limitar la concurrencia.
- M6 — `/api/push/send` lee `push_subscriptions` sin paginar (PostgREST corta en 1.000 filas sin avisar, memoria `reference_postgrest_db_max_rows_range_no_alcanza`): paginar por clave única al pasar de ~800 suscripciones.
- M7 — El canario `src/__tests__/canary-no-client-push-broadcast.test.ts` busca el string literal `'/api/push/send'` y salta las carpetas `api`: una template literal, comillas dobles o una ruta armada por partes lo evaden. Endurecer (regex sobre `push/send` en cualquier forma + no excluir `api` salvo el propio handler).
- Avisos que no se apoyan sobre la barra de abajo de la ronda en vivo (`PieFijo`): `useToast` y `PWAInstallBanner` solo despejan el menú (`--bottom-nav-height`) y `NotifConfirmationToast` usa `bottom: 100px` fijo. La fuente canónica es `useBottomAnchors` (`src/hooks/useBottomAnchors.ts`: mide del DOM la barra y todo elemento fijo con `data-bottom-anchor`); migrarlos al tocarlos.
- M-c — Watchers de usuarios cuyas suscripciones ya NO existían al empujar (borradas por logout/desactivar o por una limpieza anterior de otra ronda) nunca se retiran: `resolveWatcherSubscriptions` no los ve, así que `watchersToRemove` no los puede listar. Hoy son filas inertes (no reciben nada). Falta un barrido: `round_watchers` por `user_id` sin fila en `push_subscriptions`, y borrar al cerrar la ronda.
- M-d — La prueba del invitado en `/api/push/round-update` es el `jugadorId` (uuid de `ronda_libre_jugadores`), que viaja en el link/QR de la ronda y es legible por cualquier espectador del marcador: en la práctica es pública. Alcance hoy: disparar un push con el estado REAL de la BD (no puede inventar puntajes) y gastar el bucket por ronda. Mitigación futura: token por jugador emitido al inscribirse (misma pieza que necesita la RPC de guardado).

## fix/rls-rondas-libres (30-sep-2026) — P0: las guardas demo eran PERMISSIVE

Cerrado: anónimo ya no escribe `rondas_libres` / `ronda_libre_jugadores` / `tournaments` ajenos. Finalizar (`finalizarRondaLibre` en `src/lib/data/ronda-libre-scores.ts`, con el push) y descartar (`src/lib/data/ronda-libre-cierre.ts`) van por RPC, únicas puertas; canario estático `canary-ronda-libre-no-direct-writes` + integración `rls-rondas-libres` (auditoría de policies). Follow-ups:
- ~~**Botón "Descartar ronda" visible para todos**~~ ✅ 1-oct (rama `feat/refactor-scorers-juanjo-claude`): los dos scorers sólo lo ofrecen si `puedeDescartarRonda(ronda, authUserId)` (`src/golf/ronda-libre/permisos.ts`, espejo del RPC: creador, con sesión, no demo). El servidor sigue siendo quien decide.
- ~~**Reclamo de tarjetas de invitado por NOMBRE**~~ ✅ 3-oct (rama `fix/sin-reclamo-nombre-juanjo-claude`): apagado por decisión de Juanjo (02-oct). El callback de auth ya no reclama nada y `ronda-libre-guest-claim.ts` se borró; canario en `src/app/auth/callback/__tests__/route.test.ts`. Las tarjetas de invitado quedan sin dueño hasta el link tokenizado (plan 2026-10-02, ítem 9). Las 4 tarjetas ya asignadas por nombre en prod no se tocaron.
- **Invitados anotan cualquier tarjeta de invitado** de una ronda en curso conociendo código + id del jugador (los ids se leen con el código). Es el modelo actual de "compartir ronda"; si se quiere más, token por tarjeta.
- **Finalizar no es idempotente** (`score-grupo/page.tsx` y `useFinalizeRonda`): crean `historical_rounds` por jugador ANTES de cerrar la ronda; si el cierre falla (red) la ronda queda `en_curso` y reintentar duplicaría el historial (afecta índice). Mover todo el cierre a un RPC/route transaccional e idempotente.
- **P1 — Rondas de 9 desde el hoyo 10 se corrompen al finalizar** (confirmado en revisión): `useFinalizeRonda.ts:119-125` rellena los hoyos 1..9 con par vía `getMissingHoles(…, ronda.holes)` y los guarda, y el armado de `historical_rounds` lee 1..N. `tarjetaCompleta` ya cuenta bien; `getMissingHoles` y el armado deben usar `generarOrdenHoyos(hoyo_inicio, holes)`. En prod: 1 sola ronda así (abr-2026), sin corrupción.
- **Rival "Con cuenta" no se vincula** (`useCrearRonda.ts:179` manda `user_id: null` aunque `TarjetaDeRival` guarda `profileId`): la ronda no aparece en el historial del amigo. Hoy se anota con el código (regla `user_id IS NULL` del RPC). Mismo patrón en `api/torneos/[slug]/start` para jugadores sin cuenta sin `is_guest`.
- `score-grupo` reintenta 3 veces ante `P0003` (sin permiso) en vez de cortar como `useScoreSave`: unificar el manejo de errcodes al refactorizar score-grupo.

---

## Scorers de ronda libre (1-oct-2026) — `score/page.tsx` 1157 → 474, `score-grupo/page.tsx` 1543 → 287

Rama `feat/refactor-scorers-juanjo-claude` (refactor-arquitecto, Fable). Refactor puro, cero
cambio de comportamiento salvo lo anotado abajo. Las dos pantallas eran dos implementaciones
del mismo flujo; lo común quedó en UNA fuente.

### Qué quedó dónde

| Capa | Archivo | Qué contesta |
|---|---|---|
| golf | `src/golf/ronda-libre/progreso-de-ronda.ts` | `puedeFinalizar` (desde el 9 o en el último), `hoyosAnotados`, `totalesDeTarjeta` (gross/vsPar/OUT/IN sobre `calcularScoreRonda`), `rachaParOMejor` |
| golf | `src/golf/ronda-libre/tarjeta-historica.ts` | `filaHistorialRondaLibre` (la fila de `historical_rounds`, antes armada dos veces), `scoreDelHoyo`, `RatingsDelTee` |
| golf | `src/golf/ronda-libre/tee-del-jugador.ts` | `teeDelJugador` — `(j.tees || ronda.tees || 'azul').toLowerCase()` estaba en 5 lugares |
| golf | `src/golf/ronda-libre/etiqueta-modalidad.ts` | `etiquetaDeModalidad` (header de los dos scorers) |
| lib | `src/lib/indice-golfers.ts` | `diferencialDeTarjeta` — sin ratings / <9 hoyos / bola compartida → null |
| data | `src/lib/data/ronda-libre-scorer.ts` | SELECT canónico de la ronda, par/SI/yardaje por hoyo DE LA RONDA (`cargarHoyosDelScorer`), course handicaps (`resolverHandicapsDelScorer`), equipos (`fetchEquiposDelScorer` sobre `fetchEquiposConAnotador`) |
| data | `src/lib/data/ronda-libre-finalizar.ts` | guard "¿ya finalizada?", ratings del tee (18h + mitad de 9), `guardarTarjetaEnHistorial` (idempotente 23505, `conId` sólo en el individual), recálculo de índice (`recalcularIndiceGolfers`) y nivel |
| hooks compartidos | `src/hooks/ronda/useHoleNavigation.ts`, `useBeforeUnloadWarning.ts` | lista de hoyos (`hoyosDeLaRonda`) + anterior/siguiente/deslizar/centrar; aviso al cerrar con cambios |
| UI compartida | `src/components/ronda/scorer-theme.ts`, `ScorerMessageScreen.tsx`, `finalizar-copy.ts` | tokens, pantallas de error, copy de "¿marcar N hoyos como par?" |

### Conceptos unificados (antes: dos copias)

| Concepto | Fuente única |
|---|---|
| Lista de hoyos de la ronda (score-grupo la derivaba dos veces; score navegaba con `currentHole ± 1`) | `useHoleNavigation.ordenHoyos` ← `hoyosDeLaRonda` |
| Relleno de hoyos sin marcar con par, sólo hoyos de la ronda | `completarHoyosSinMarcarConPar` (ya canónica) en los dos finalizadores |
| Tarjeta → fila de historial, ratings del tee, diferencial, idempotencia | `guardarTarjetaEnHistorial` + `filaHistorialRondaLibre` + `diferencialDeTarjeta` |
| Recálculo de índice y nivel tras finalizar | `recalcularIndiceGolfers` / `actualizarNivelDelJugador` |
| Carga de ronda / hoyos / handicaps / equipos | `ronda-libre-scorer.ts` |
| "¿se puede finalizar?" (≥9 anotados o último hoyo) | `puedeFinalizar` (también en `useScoreboardCalc`) |
| Etiqueta de modalidad, vs par (`E/+n/-n`), color del vs par | `etiquetaDeModalidad`, `formatVsPar`, `getScoreColor` (BestBallTeamCard ya no recibe helpers por props) |
| Tee del jugador | `teeDelJugador` |
| Respaldo local del grupo (`ronda_grupo_<codigo>`) | `saveGroupScores` / `loadGroupScores` en `score-storage.ts` |

### Divergencias deliberadas respecto del código anterior (revisar en el PR)

1. **Deslizar en el scorer individual** usaba `currentHole ± 1` acotado por `holes`: en un back 9 no avanzaba (10 < 9) y hacia atrás iba al hoyo 9, fuera de la ronda. Ahora recorre `ordenHoyos` como los botones y como score-grupo. Test: `useHoleNavigation.test.ts`.
2. **`es_demo` en el SELECT del scorer individual**: la guarda "demo → sólo espectador" existía pero la columna no se pedía, así que nunca se cumplía. El SELECT canónico la trae; ahora /score de una ronda demo redirige al marcador (como ya hacía score-grupo).
3. **`tee_color` del historial** en el scorer individual se guardaba sin normalizar (`activePlayer.tees || ronda.tees`, podía ser `''`); ahora `teeDelJugador` (minúsculas, default azul), igual que el scorer de grupo y que la búsqueda de ratings (`ilike`, insensible a mayúsculas).
4. **Hoyos para el `match_result`** al cerrar un match play: antes `course_holes` crudo por `course_id` (0 filas en complejos de 27 hoyos); ahora `fetchHoyosDeLaRonda` (fuente única, respeta recorridos).
5. **Totales del mini ranking y de score-grupo** salen de `calcularScoreRonda` (sólo golpes > 0): un hoyo concedido (`CONCEDE = -1`) ya no resta un golpe al bruto mostrado. `useScoreboardCalc` conserva sus loops (`s != null`) — migrarlo a `totalesDeTarjeta` es follow-up (zona crítica, tests propios).
6. **Recálculo de índice en score-grupo**: antes `rpc(...).then(() => {})` sin mirar el error; ahora pasa por `recalcularIndiceGolfers` (un intento) que reporta a `captureError` si falla.

### Follow-ups

- [ ] `useScoreboardCalc` → `totalesDeTarjeta` (quitar el último loop de totales propio; afecta `holesPlayed`, que hoy cuenta TODAS las claves y no sólo los hoyos de la ronda).
- [ ] `loadRondaLibre` (vista en vivo) y `ronda-libre-scorer.ts` cargan lo mismo con dos diferencias: la vista normaliza el SI en la fuente y trata al invitado sin índice como 18 (los scorers: 0). Unificar al tocar la vista.
- [ ] score-grupo no guarda `team_name` en el historial (el individual sí); tiene los equipos en memoria, es un cambio chico pero de datos.
- [ ] Las pantallas aún tienen hexes de color (`#e2e8f0`, `#1a1a2e`, `#374151`) heredados — migrar a tokens en la próxima pasada de diseño (no era parte del refactor).
- [ ] `useGrupoScoreSave` sigue reintentando 3 veces ante `P0003` (sin permiso) en vez de cortar como `useScoreSave` (anotado en el PR de RLS). Se conservó para que el refactor sea puro; unificar el manejo de errcodes en un commit propio.

## Diferencial fuera de la fuente única (detectado en revisión de #502, 04-oct-2026)

`diferencialDeTarjeta` (src/lib/indice-golfers.ts) + `alcanzaMinimoDeHoyosJugados` (src/golf/core/ajuste-whs.ts) son la
fuente única del diferencial (bola compartida → null, WHS 2.2 hoyos jugados). Resuelto en #550 (13-oct-2026): fuera de
`indice-golfers.ts` nadie llama `calcularDiferencial` (verificado el 31-oct-2026).
- [x] `src/app/api/import/confirm/route.ts`: delega en `importRound` / `actualizacionGarmin` → `resolverTarjetaImportada` → `diferencialDeTarjeta`
- [x] `src/lib/import-round.ts`: `resolverTarjetaImportada`
- [x] `src/app/perfil/historial/hooks/useAddRoundForm.ts`: delega en `importRound`
- [x] `src/app/api/game/actions.ts` (torneos): ya no calcula diferencial
- [x] `src/golf/stats/cpi.ts`: lee el diferencial persistido (`fetchRondasCPI`)

### Concepto "SQL por la Management API de Supabase" → `sqlEn()` / `lit()` / `qi()` en `scripts/lib/management-sql.mjs` (08-oct-2026)

Canónico desde el PR de la base de pruebas (#515): recibe el ref explícito, reintenta sólo errores transitorios, rechaza cuerpos >2 MB (413) y **fuerza `read_only: true` cuando el ref es prod** (`PROD_REF` en `scripts/lib/supabase-ref.mjs`). Duplicados pendientes de migrar (cada uno arma su propio `fetch` al endpoint `database/query`):

- [x] `scripts/respaldo/respaldo-diario.mjs:48` (`sql()`) y `:61` (`lit()`) — resuelto: lee vía `exec_sql` en solo lectura (`scripts/lib/exec-sql.mjs`), sin token
- [ ] `scripts/respaldo/restaurar.mjs:54` (`sql()`) y `:65` (`lit()`) — escribe con `--aplicar`: migrar SIN read_only en ese camino (hoy sqlEn lo forzaría contra prod; restaurar en prod es justo el caso que debe escribir → necesita una salida explícita y revisada)
- [ ] `scripts/audit-handicap-calc.mjs:40` (endpoint propio)
- [x] `scripts/verify-db-schema.mjs:45` — resuelto: ya no lee ninguna base, compara contra `supabase/schema.sql`
- [x] `scripts/run-sql.mjs:59` — resuelto: lee vía `exec_sql` en solo lectura (`scripts/lib/exec-sql.mjs`); prod ya no se escribe por SQL directo

## Formato de score: dos nombres para "vs par" (detectado en revisión de #509, 09-oct-2026)

`formatOverUnder` (src/golf/core/rules.ts, 16 usos) y `formatVsPar` (src/golf/share/vs-par.ts) hacen lo mismo
("E" / "+3" / "-2"). En #509 `formatVsPar` pasó a delegar en `formatOverUnder` (una sola implementación), pero
conviven los dos nombres. Los puntos Stableford tienen su fuente única: `formatPuntosStableford` /
`formatScoreDelRanking` (src/golf/leaderboard/formato-score.ts), sin signo.
- [ ] Colapsar los dos nombres en uno y migrar los imports (cambio mecánico, ~25 archivos).
- [ ] `src/app/torneo/[slug]/en-vivo/formats/golf-format.ts` tiene su propio `formatVsPar` con el menos tipográfico
      (U+2212): decidir si esa es la convención de todos los boards y moverlo a la canónica.

### Iniciar torneo (`api/torneos/[slug]/start`) — 18-oct-2026
Ruta delgada; la materialización vive en `src/lib/data/tournaments/startTournament.ts` (todo o nada, rollback, relectura antes de `in_progress`).
- [ ] Bloqueo de inicio por torneo (migración: p. ej. `tournaments.start_lock_until` tomado con update condicional, o el inicio entero como RPC plpgsql en una transacción). Cierra la ventana entre la relectura y el cambio de estado y el caso "grupo completo enlazado en borrador" tras un conflicto.
- [ ] Barrido de rondas `T*` `en_curso` sin grupo con más de 1 h (si la función muere a mitad del loop no corre ningún rollback).

## fix/coach-ola1-juanjo · PR3 Ola 1 (17-nov-2026) — /coach: una espiral, una ventana

Ordenado: `src/app/coach/page.tsx` sin `supabase.from()` (lecturas en `src/lib/data/coach-home.ts`), sin
`par_per_hole` y sin par inventado; Mental Index, costo psicológico y curva salen de `resumenMentalDelCoach`
(`src/golf/coach/mental-index.ts`) sobre `fetchRondasNormalizadas`. Canario: `canary-coach-una-espiral.test.ts`.

Fuera de alcance (pendiente):
- Detector y Cerebro V3 siguen con par de respaldo (`parForHoleWithFallback`): `golf/coach/patterns.ts`,
  `golf/coach/metrics/post-bogey-avg.ts`, `golf/coach/context.ts`, `/api/taiger/intro`. Su semántica no se tocó
  (solo `patterns.ts` toma `TASA_ESPIRAL_UMBRAL` y `MIN_BOGEYS_ESPIRAL` del motor).
- La escritura de `taiger_sessions.next_focus` (`chat-engine.ts:543`, `substring(0, 200)` de markdown crudo):
  la home lo limpia con `textoPlano`, pero se sigue guardando con markdown.
- Barras decorativas fijas (`spark`) en `HighlightCard` y `PatternTile` de `coach/page.tsx`: no representan datos.
- ~~Copy con "esta semana" sin ventana semanal real~~ → resuelto en la vuelta 1 de revisión ("…en tus últimas
  rondas", "Highlights").
- Unificar el detector `post_bogey_spiral` (`golf/coach/patterns.ts`, tasa sobre par de respaldo) con
  `espiralesDeRonda` (`golf/coach/mental-index.ts`). Mientras convivan, el tile del patrón no muestra número
  (antes "47/100" competía con el Mental Index con sentido opuesto); queda nombre + "% conf".
- Rótulos posicionales en rondas de 9 jugadas del 10 al 18: la curva dice "Front 9" y las espirales "H1–H2"
  (deberían ser "Back 9" / "H10–H11"). Ya existía: `RondaNormalizada` no expone `metadata.hoyos`. Los números
  (índice, costo) son correctos; solo falla el rótulo. Fix: exponer los hoyos reales en `RondaNormalizada`.
- Ronda de 18 que sale por el 10: `historical_rounds.scores` va por NÚMERO de hoyo (convención de
  `golf/ronda-libre/tarjeta-historica.ts`), así que la espiral cruza 9→10 (último y primer hoyo jugados) y no
  cruza 18→1 (consecutivos en juego). Caso borde aceptado y documentado; corregirlo exige el orden de juego
  (hoyo de salida) en `RondaNormalizada`.
- `TaigerHero` (fuera del PR3): el degradado tiene un tramo oscuro fijo `rgba(7,13,24,0.8)`; en tema claro el título
  "tAIger+" (oscuro) queda con la mitad sobre esa banda. Y el carrusel avanza solo cada 5 s sin pausa ni
  `prefers-reduced-motion` (WCAG 2.2.2); tocar un punto no reinicia el intervalo. Se resuelve junto con sacar el
  tigre IA del coach (decisión de marca pendiente de Ola 2).
- ~~Copy con juicio en `PlanActivo` ("El resto son donde la cabeza paga el precio.")~~ — resuelto en ad5d5ddc.

## fix/torneos-ola2-juanjo · PR4 Ola 2 (17-nov-2026) — estado del torneo con una sola regla

- **Concepto unificado:** estado que se muestra → `estadoDelTorneo` (`src/golf/tournament-live-status.ts`), badge →
  `badgeDelTorneo`, jugadores → `contarInscritos` (`src/golf/tournament-status.ts`). Canario:
  `src/__tests__/canary-estado-del-torneo-fuente-unica.test.ts`.
- **Ordenados al tocar:** `src/app/organizador/page.tsx` (queries → `src/lib/data/tournaments/lista-organizador.ts`) y
  `src/app/torneo/[slug]/layout.tsx` (query → `src/lib/data/tournaments/metadata.ts`). Sin `supabase.from()` en `src/app/`.
- **Follow-ups:**
  - Panel operativo del organizador (`organizador/[slug]/jugadores`, `scoring`) sigue con `badgeDelStatusEscrito`
    (status escrito, a propósito). Con un torneo pasado de fecha sin cerrar, la lista dice "Por cerrar" y el panel
    "En curso": coherente, pero un aviso "Ciérralo para publicar los resultados" ahí sería mejor (copy: Juanjo).
  - (Resuelto en la vuelta 2: la inscripción usa `torneoInscribible`/`motivoNoInscribible`, status + fecha.)
  - `src/lib/data/tournaments/historial-torneo.ts` (`playedAt`): usa el día UTC
    (`new Date().toISOString()`); debe ser `fechaHoyChile` (de noche en Chile ya es mañana en UTC).
  - Posible duplicado en `historical_rounds`: la tarjeta de grupo de un torneo es un `rondas_libres` y el jugador
    puede finalizarla por `/ronda-libre/<codigo>/score` (`useFinalizeRonda` → `guardarTarjetaEnHistorial`), además
    del camino de torneo (`historial-torneo.ts`). Investigar si se insertan dos filas; `rondas_libres` no marca que
    es de torneo (el enlace vive en `tournament_groups.ronda_libre_id`).
  - RPC `enroll_player` sin gate de status/fecha: hoy solo la ejecuta service_role y el gate está en
    `enrollPlayer.ts`; endurecerla (defensa en profundidad) es migración → PR aparte.
  - Horas de salida: los `tee_time` de grupos creados antes de iniciar quedan en la fecha vieja cuando el inicio
    corre la fecha (`useGroups` usa `date_start` como base, con fallback UTC).
  - `src/app/torneo/[slug]/page.tsx` (`teeTime` de los grupos): `toLocaleTimeString` sin `timeZone`; en el
    servidor (UTC) la hora se muestra corrida. Usar `timeZone: 'America/Santiago'`.
  - Admin (`admin/golf-ops`) compara status a mano; herramienta interna, fuera del canario.

## PR #754 (17-nov-2026) — scorer del torneo: `torneo/[slug]/score/page.tsx` 737 → 506

- **"El que toca, ordena":** la carga de la tarjeta, el envío por hoyo, la cola local y el reenvío salen a
  `src/app/torneo/[slug]/score/hooks/useGuardadoTorneo.ts` (15 tests). La lectura de `/api/game` es
  fuente única en `hooks/acceso-guardado.ts` (`clasificarRespuestaScore` / `avisoSinAcceso`).
- **Bugs cerrados de paso:** un "ok" de un hoyo confirmaba la tarjeta entera (hoyos fallidos antes quedaban
  marcados como enviados sin llegar) → `marcarSincronizado(enviados)`; el reenvío corría en cada cambio de
  identidad del roster → una vez por tarjeta; `/api/game` respondía 401/403 con Auth o la base caídos →
  503 (`esFalloTransitorioDeAuth` en `src/lib/auth/`).
- **Tripwire** de "cargar no conserva los hoyos del jugador anterior" (`canary-scorer-jugador-handicap`):
  anclas movidas al hook + test de conducta en `useGuardadoTorneo.test.ts`. El follow-up
  `scoresParaMostrar` (arriba) queda cubierto por ese test.
- **Pendiente anotado:** `/api/game` responde 404 `round_not_in_tournament` (permanente) y el cliente lo trata
  como reintentable ("Reintentando" para siempre). Mismo patrón que el 401/403: falta clasificarlo.
- **Vuelta 2 (revisión Fable):** el reenvío manda sólo lo que el servidor no tiene (`confirmadosRef` +
  `enVueloRef`; antes cada "ok" reenviaba la tarjeta entera → decenas de POST/min y 429). Los 403 de
  `/api/game` traen `code` (`src/lib/api/codigos-game.ts`: `player_withdrawn`, `guest_not_owner`); el
  `round_closed` del 409 sigue como literal suelto — moverlo ahí es follow-up.
- **Hallazgo (sin arreglar, fuera de alcance):** `/torneo/[slug]/unirse` con el token de invitado roto
  (`useInscripcionTorneo`, 403 `guest_token_required`) borra la sesión e inscribe con un guestId NUEVO →
  jugador duplicado en el torneo. Por eso ningún aviso del scorer manda a `/unirse`. Falta: que la
  inscripción reconozca al invitado existente antes de crear otro.
- **Follow-up:** adoptar `src/lib/auth/aviso-sesion-cerrada.ts` (PR #789) en `avisoSinAcceso('sin_sesion')`.
- **Vuelta 3:** el 403 de invitado distingue `guest_token_invalid` (acceso roto) de `guest_not_owner`
  (tarjeta ajena → "no está a tu nombre"). `?jugador=` gana sobre la auto-selección del invitado
  (`hooks/jugador-del-link.ts`). Guardar antes de terminar la carga ya no pisa el respaldo pendiente.
- **Residual — cubierto en `fix/upserts-orden-hoyo-claude` (PR #832, 18-nov, falta aprobar la migración
  `20261121100000_orden_guardados_hole_scores`) dentro de una misma carga de la página:** secuencia por
  dispositivo y hoyo (`hole_scores_orden`) y función `guardar_hole_score`, que marca y upsertea en una
  transacción; fuente única del id y la secuencia en `src/lib/red/orden-guardado.ts` (la comparte la ronda
  libre). Sin la función, o con la migración a medias (42P01/42501, reportado), `/api/game` cae al upsert de
  antes. **Sigue abierto:** una recarga a mitad de ronda es un dispositivo nuevo, así que un POST en vuelo de
  antes de recargar que el servidor procesa después de un guardado de la página recargada gana por llegar
  último (requiere un request cruzando la recarga). **También abierto (stats, `fix/estado-hoyos-claude`, reemplaza #834):**
  la secuencia es por dispositivo, así que dos organizadores (o dos pestañas) sobre la MISMA tarjeta no se
  ordenan entre sí: en putts/fairway/GIR gana el último que llega al servidor. Cada uno manda sólo las stats que
  fijó a mano y que el servidor todavía no confirmó (lo leído de la base no se reenvía, y lo confirmado deja de
  viajar), así que no pisa lo que el otro cambió después, salvo la misma stat del mismo hoyo con un envío suyo
  todavía sin confirmar (fallido, en vuelo o descartado), que gana por llegar último. **Crecimiento:** `hole_scores_orden` suma una fila por
  (tarjeta, hoyo, carga de página), del orden de `hole_scores`, con CASCADE al borrar la ronda; no se borra
  al cerrar la tarjeta (una reabierta necesita la marca), mismo criterio que `ronda_libre_scores_orden`.
  Lo de abajo queda como contexto. `upsertScore` (`src/app/api/game/actions.ts`) es un
  `upsert` por `(round_id, hole_number)` sin versión: si el servidor procesa dos POST del mismo hoyo
  en desorden (el viejo después del nuevo) gana el viejo, y el cliente no lo puede ver porque los dos
  "ok" llegan en orden. El cliente cubre el caso visible (un reintento viejo que entra después de la
  corrección devuelve la cola a pendiente y reenvía el valor vigente). El arreglo de raíz es una
  columna de secuencia del cliente (o `updated_at` del cliente) en `hole_scores` y un upsert condicional
  (`where excluded.seq > hole_scores.seq`), vía migración.
- **Hallazgo (fuera de alcance):** en un torneo en curso, un jugador del roster SIN fila en `rounds`
  ve la tarjeta habilitada; lo que anota no se guarda ni se avisa (`guardarHoyo` sale sin `roundId`).
  Visto en `copa-cabros-mo7nce53` (4 de 5 jugadores sin ronda).

## Excepción de torneo inminente — un anotador por tarjeta de torneo, PR2 (30-nov-2026, LB Open 10-dic)

El PR2 de "un solo anotador por tarjeta de torneo" tocó dos archivos sucios del scorer de grupo sin refactorizarlos
primero (excepción de torneo inminente de `CLAUDE.md` → "El que toca, ordena"). La lógica nueva quedó fuera de ellos:
predicados en `src/golf/ronda-libre/permisos.ts`, sondeo en `score-grupo/hooks/useAnotadorVigente.ts`, lectura en
`src/lib/data/anotador-de-tarjeta.ts` y la pantalla en `score-grupo/components/TarjetaEnOtroTelefono.tsx`.

| # | Archivo | LOC | Qué se le agregó | Refactor pendiente |
|---|---|---|---|---|
| 1 | `src/app/ronda-libre/[codigo]/score-grupo/hooks/useGrupoScoreSave.ts` | 678 | Input `anotador` (corta toques, copia de pantalla y reenvíos; entrega la cola al pasar a 'entregando'), turno de la cola en cada envío y las dos ramas de rechazo por otro anotador. | Partir: cola/envío (`enviarCola`), clasificación de rechazos y efectos de sincronización en módulos propios con tests. Después del 10-dic. |
| 2 | `src/app/ronda-libre/[codigo]/score-grupo/page.tsx` | 626 | Llamada a `useAnotadorVigente`, relectura al devolverle la tarjeta y el retorno temprano a `TarjetaEnOtroTelefono`. | Sacar a hooks el armado de avisos/hojas de cierre y el render de tarjetas por formato. Después del 10-dic. |
