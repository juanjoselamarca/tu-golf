# Plan — Stableford con puntos propios que funcionan (18/19-dic-2026)

**Bug:** el editor deja configurar `stableford_config.points_table`, pero publicar no la guarda y el motor puntúa
siempre con la tabla oficial R&A. Juanjo decidió hacerla funcionar. Zona crítica (motor + migración).

## Un concepto, una fuente

| Concepto | Fuente única |
|---|---|
| Forma de la tabla + tabla oficial | `TablaStableford`, `TABLA_STABLEFORD_OFICIAL` (`src/golf/core/stableford-score.ts`) |
| ¿Es válida? (6 enteros 0..99, estrictamente creciente) | `esTablaStablefordValida` (mismo archivo; el validador del borrador y el CHECK SQL dicen lo mismo) |
| ¿Es la oficial? | `sonPuntosOficiales` (se muda de `pasos/variantes.ts` a `stableford-score.ts`) |
| Puntos de un resultado (neto − par) | `puntosDeLaTabla(diff, tabla)`; `puntosStablefordHoyo` de `stableford-score.ts` y de `scoring.ts` delegan ahí (hoy la tabla está escrita dos veces) |
| Tabla efectiva de un torneo | `tablaStablefordDelTorneo(torneo)` (`src/golf/formats/tabla-stableford.ts`): oficial salvo formato Stableford con `stableford_points` válida |
| Columna a guardar al publicar/duplicar | `tablaParaGuardar(config)`: null si es la oficial o el formato no es Stableford |

## Base de datos

`supabase/migrations/20261219120000_tournaments_stableford_points.sql`: `stableford_points jsonb null` + CHECK de forma
(objeto, las 6 claves enteras 0..99, estrictamente creciente). Null = oficial. Rollback en `rollback/`.
El código funciona sin la columna: lecturas con `*` (o reintento sin la columna) y la inserción reintenta sin ella
(`insertarTorneoTolerante`, igual que `first_tee_time`).

## Lugares que calculan puntos Stableford (grep `puntosStablefordHoyo|calcularStableford|points_table`)

Torneo (reciben la tabla del torneo):
1. `src/golf/core/hole-scoring.ts` `puntajeDeHoyo` — puntos que se MUESTRAN en los dos scorers y que el servidor FIRMA.
2. `src/app/api/game/actions.ts` — firma `hole_scores.points` (y `rounds.total_points` = suma) con `hcpCtx.tablaStableford`.
3. `src/app/organizador/[slug]/scoring/hooks/useScoreEntry.ts` — scorer del organizador.
4. `src/app/torneo/[slug]/score/page.tsx` + `hooks/useGuardadoTorneo.ts` — scorer del jugador.
5. `src/golf/leaderboard/build-from-legacy.ts` (3 cálculos) — leaderboard público, en vivo, Resumen del organizador,
   historial del torneo, GWI del torneo: todos arman el ctx con `fetchLegacyHcpContext`, que trae la tabla.
6. `src/components/Scorecard.tsx` vía `src/components/TournamentTabs.tsx` — tarjeta del torneo.
7. `src/golf/core/scoring.ts` `calcularResumenRonda` (parámetro opcional) — lo usan formatos/tests.

Fuera de alcance, con motivo (quedan con la oficial):
- Ronda libre (`useScoreboardCalc`, `PlayerScoreCard`, `MiniLeaderboard`, `build-from-ronda-libre`, `lib/ronda/*`):
  la ronda libre no tiene tabla configurable.
- Formatos de equipo (`best-ball`, `scramble`, `foursome`): la tabla solo se configura en el formato Stableford.
- GWI/coach/estadísticas personales (`src/golf/stats/gwi.ts`): índice de rendimiento comparable entre rondas; con tabla
  propia dejaría de ser comparable. Usa siempre la oficial.
- Historial personal (`perfil/historial`, `tarjeta/[id]`): muestran `total_points` persistido (ya firmado con la
  tabla del torneo por el punto 2); la tarjeta por hoyo recalcula con la oficial — ver «Sin probar».
- Simulador del borrador (`lib/draft/simulators/individual-stableford.ts`): ya usa la tabla del borrador.

## Crear / duplicar / editar
- Publicar: `mapTournamentForInsert` escribe `stableford_points = tablaParaGuardar(config)`.
- Duplicar: `duplicate-config.ts` lee `stableford_points` y lo vuelve a `stableford_config.points_table`.
- Editar: `config-de-la-edicion.ts` trae la tabla al paso 3; `editar-torneo.ts` la guarda. Con golpes cargados la
  tabla queda fija (`FilaFija` + motivo), como el formato.

## UI
- `PUNTOS_STABLEFORD_VISIBLES = true` (`variantes.ts`): «Puntos por hoyo: Oficiales / Propios» en el paso 3.
- Ficha/invitación: donde se nombra el formato, «Stableford · puntos propios» cuando la tabla no es la oficial.

## Tests que discriminan
- Tabla propia (birdie 4, par 2, bogey 0 …) da puntos distintos a la oficial en `puntajeDeHoyo`, `build-from-legacy`
  y `Scorecard`; sin tabla, idéntico a hoy (regresión).
- e2e: crear torneo Stableford con puntos propios, anotar un hoyo, ver los puntos propios en el leaderboard.

## Hallazgo (19-dic): el camino de ronda libre — el encargo se parte

Al iniciar un torneo con grupos, `startTournament` crea una `rondas_libres` por grupo (`tournament_groups.ronda_libre_id`)
y desde ahí se anota y se mira con el código de la ronda libre, que no conoce al torneo. Ese es el camino de casi todo
torneo nuevo, así que la tabla tiene que llegar también ahí. Es un segundo frente del mismo tamaño que el primero:

**Parte A (hecha en esta rama):** fuente única, migración de `tournaments`, contexto `hcp.tablaStableford`,
`build-from-legacy`, `build-from-ronda-libre` (lee `ctx.hcp`), `puntajeDeHoyo` y la firma del servidor (`/api/game`).

**Parte A' (pendiente, mismo PR):** scorers del camino legacy (`fetchScoringTournament` con `*` → `useScoreEntry`,
`torneo/[slug]/score/page.tsx`, `useGuardadoTorneo` pasan `tablaStablefordDelTorneo(tournament)` a `puntajeDeHoyo`);
`Scorecard` con prop `tablaStableford` ← `TournamentTabs`; publicar (`mapTournamentForInsert` + `insertarTorneoTolerante`
generalizado a columnas opcionales), duplicar (`duplicate-config.ts`), editar (`config-de-la-edicion.ts`,
`editar-torneo.ts` con lectura tolerante, `FilaFija` con golpes); ficha «Stableford · puntos propios»
(`juegaConPuntosPropios`); `supabase/schema.sql` regenerado.

**Parte B (otro PR, antes de mostrar «Propios»):** la tabla en el camino de ronda libre de un torneo.
- Columna `rondas_libres.stableford_points` (misma forma y CHECK) que `startTournament` copia del torneo al crear la
  tarjeta de cada grupo (`rondaDeLaTarjetaDelGrupo`); null en rondas libres sueltas. Alternativa descartada: resolver
  el torneo desde cada vista de ronda libre por `tournament_groups` (N lecturas más y N lugares que olvidarlo).
- Consumidores: `ronda-libre/[codigo]/score/hooks/useScoreboardCalc.ts`, `score-grupo/components/PlayerScoreCard.tsx`,
  `components/MiniLeaderboard.tsx`, `components/Scorecard.tsx` (IndividualLeaderboard de ronda libre, `tarjeta/[id]`),
  `lib/ronda/leaderboard.ts`, `lib/ronda/share.ts`, `/api/en-vivo` y `torneo/[slug]/page.tsx` (rama de grupos: el ctx de
  `boardPublicoRondaLibre` tiene que llevar `hcp.tablaStableford`), `lib/data/tournaments/en-vivo.ts` (rama de grupos).
- e2e: crear Stableford con puntos propios → iniciar → anotar por la tarjeta del grupo → leaderboard.

Hasta que A' y B estén, `PUNTOS_STABLEFORD_VISIBLES` NO puede llegar a main en `true`.
