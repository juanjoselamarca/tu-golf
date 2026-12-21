# PR 5 — Variantes y «Ver ejemplo» (plan detallado)

Parte del plan maestro `2026-12-17-crear-torneo-v4.md`. Mockups: `ver-ejemplo.png`, `ver-ejemplo-copa.png`.

## Lo que el código dice hoy (leído el 18-dic)

- El leaderboard en vivo (`LiveView.tsx`, `body`) elige: stroke/stableford → `IndividualLeaderboard`; formato de
  equipos → `PadreHijoEnVivo` (que cae a `TeamLeaderboard` fuera del Padre-Hijo); match play → `CopaRyder` si hay
  `data.copa`, si no `MatchPlayHeadToHead` (bracket `one_vs_one` o ausente) o `MatchPlayBracket`.
- `data.copa` existe para **todo** match play que se juega con tarjetas de grupo (`seJuegaComoCopa`) o que aún no
  empieza (`copaPorIniciar`): los torneos nuevos van siempre por ahí. Sin dos categorías, `CopaRyder` muestra los
  matches sin marcador de equipos.
- `match_play_config.bracket_mode` vive solo en el borrador: **no se guarda en `tournaments`** y el en vivo lee
  `tournament.bracket_mode`, que nunca llega. «Llaves» y «Todos contra todos» no existen en el torneo real (nadie
  avanza de ronda ni hay tabla de todos contra todos): **no se muestran como variantes** (regla del brief).
- `stableford_config.points_table` tampoco se guarda en el torneo: el motor puntúa siempre 5/4/3/2/1/0. «Propios» se
  pliega igual (pedido del plan), pero queda reportado como bug previo.

## Casillas

- [ ] `src/lib/torneo/componente-del-leaderboard.ts`: `componenteDelLeaderboard(format, { copa, bracketMode })` →
      `'individual' | 'equipos' | 'copa' | 'uno_contra_uno' | 'llaves'`, el mismo árbol de `LiveView`; y
      `varianteDelBorrador(config)` (lo que el torneo real va a leer). Test que fija la elección actual ANTES de tocar
      `LiveView`.
- [ ] `LiveView.tsx` usa la función (comportamiento idéntico). `torneo/[slug]/page.tsx` la usa para decidir equipos
      (`isTeamFormat(formatoJuego)` → `componente === 'equipos'`, equivalente).
- [ ] `src/lib/torneo/datos-de-ejemplo.ts`: 12 «Jugador N», cancha de ejemplo de 18 hoyos, todo calculado con el
      motor (`calcularMatchPlay`, `calcularCopaMatchPlay`, `calcularStableford`): individual (stroke/stableford, gross y
      neto), equipos de 2 (6 parejas) y copa (6 matches, 3½–2½ como el mockup) o matches sueltos.
- [ ] `HojaVerEjemplo`: hoja inferior «Así lo verán los jugadores», línea de lo elegido, etiqueta «ejemplo», «Listo»;
      adentro el componente real de `COMPONENTES_DEL_LEADERBOARD`. Sin fetch ni escrituras.
- [ ] Paso 3: tarjeta «<Formato> · Cambiar» una vez elegido; botón «Ver ejemplo» junto a la pregunta de la variante.
      Match Play «¿Cómo se juega?»: Dos equipos / Uno contra uno (escriben lo mismo que «Juegan» y el select de hoy).
      Stableford «Puntos por hoyo»: Oficiales / Propios (Propios abre la tabla de hoy; Oficiales vuelve a la tabla
      oficial). Stroke y Stableford «Juegan»: Individual / Por categorías (Por categorías lleva a «Más opciones →
      Categorías», donde ya se crean).
- [ ] «Más opciones → Match Play» queda solo con el desempate (el select de llaves sale: no hace nada en el torneo).
- [ ] Tests: igualdad hoja ↔ en vivo por formato y variante; render de cada componente con los datos de ejemplo;
      variantes del paso 3. e2e de toques sin subir techos. Capturas 390 claro/oscuro.
