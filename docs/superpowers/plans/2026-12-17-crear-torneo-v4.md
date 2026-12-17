# Crear y preparar un torneo v4 — plan maestro de implementación

> **For agentic workers:** cada PR de este plan tiene su propio plan detallado (`2026-12-17-crear-torneo-v4-prN.md`),
> escrito al empezarlo con los archivos ya leídos. Pasos con casillas (`- [ ]`).

**Goal:** que crear, editar y preparar un torneo se vea y funcione exactamente como los mockups aprobados el 17-dic
(`docs/design-decisions/2026-12-17-crear-torneo-v4.md`), sin perder nada de lo que el organizador hace hoy y sin subir
los toques medidos (11 / 26 / 6).

**Architecture:** el borrador, el store, las rutas y el motor no cambian de forma: se cambia la vista encima. Lo nuevo
de lógica vive en funciones puras con tests (estado «Para jugar», propuesta de matches, tee sugerido, componente del
leaderboard por formato) y las vistas solo las pintan. Una sola fuente para «qué falta para iniciar»:
`motivoParaNoIniciar` → `lista-de-chequeo-de-inicio` → filas del panel y de «Revisar».

**Tech Stack:** Next.js 16, TypeScript, Tailwind, Supabase, Zustand (store del borrador), Vitest, Playwright.

**Quién hace qué (orden de Juanjo, 17-dic):** Claude implementa todo, de día. Los nocturnos **solo revisan** lo
mergeado y reportan errores; no escriben código (`scripts/ceo-prompts/revision-crear-torneo.md`).

---

## Reglas para cada PR

1. **El mockup manda.** Captura a 390 px de cada pantalla tocada, en claro y en oscuro, puesta en el PR al lado del
   recorte aprobado (`docs/design-decisions/img/2026-12-17-crear-torneo-v4/`). Diferencia visible = no se mergea.
2. **Nada se elimina.** Lo que hoy existe y el mockup no muestra se pliega (ver la tabla de abajo).
3. «El que toca, ordena»: `JugadoresPanel.tsx` (600), `store.ts` (794) y `CourseSelector.tsx` (971) se ordenan antes
   de agregarles algo.
4. `npm run verify` en verde, `e2e/crear-torneo-toques.spec.ts` con los mismos techos o menos, y
   `e2e/crear-torneo-de-punta-a-punta.spec.ts` en verde. Specs y helpers que buscan textos se actualizan en el mismo PR.
5. Revisión: `revisor-fable` en cada PR con pantalla (lo exige CLAUDE.md); zona crítica con el label `fable-reviewed`.
6. Merge con checks en verde. No se promueve: eso lo hacen Juanjo o Max.

## Dónde queda lo que no está en el mockup

| Hoy | En v4 |
|---|---|
| Plantillas, duplicar, retomar borrador, repetir | «Copiar un torneo anterior» (pantalla 1) abre las formas de empezar que ya existen |
| Evento de dos torneos | En la misma hoja de «Copiar un torneo anterior», como opción aparte |
| Asistente IA (Pro) | Igual que hoy: al final, cerrado |
| Categorías, premios, administradores, portada | Filas de «Si lo necesitas» con la misma forma |
| Puntos Stableford propios | Variante «Propios» del paso 3 (mockup ver-ejemplo) |
| Valor por match de la copa | Dentro de «Matches y anotadores» |
| Inscripción por código, cupo, cierre, índice máximo | «Bases del torneo» |
| % de hándicap, HCP de equipo, HCP del comité | «Hándicap de juego» |

## Los PRs, en orden

Cada uno se mergea completo antes de empezar el siguiente. Estimación de líneas sin tests.

### PR 0 — Plan, diseño y nocturnos revisores (este)
- `docs/design-decisions/2026-12-17-crear-torneo-v4.md` + mockups en `img/`.
- Este plan.
- `config/foco-nocturno.json`: noches del 18 al 24-dic con un único agente `revision-crear-torneo`.
- `scripts/ceo-prompts/revision-crear-torneo.md`: revisa lo mergeado contra los mockups y el golf; reporta en issues.

### PR 1 — Estado único «Para jugar» (lógica pura)
- Crear `src/lib/data/tournaments/para-jugar.ts`: `filasParaJugar(entrada) → FilaParaJugar[]` con las 5 filas del
  mockup (Torneo · Equipos o Categorías · Salidas · Tees y HCP · Matches/Grupos y anotadores), cada una con
  `estado: 'listo' | 'falta' | 'por_confirmar' | 'todavia_no'`, `detalle` y `pestana`. Se arma desde
  `listaDeChequeoDeInicio` (no duplica reglas) más el estado de la inscripción (abierta → «Se arman al cerrar la
  inscripción»).
- Test: `para-jugar.test.ts` con los casos de las pantallas 4, 8 y 10 escritos como fixtures, y un test que falla si
  una fila dice «listo» mientras `motivoParaNoIniciar` devuelve un motivo de esa fila.

### PR 2 — Panel v4 (pantallas 4, 8, 10)
- Antes: partir `JugadoresPanel.tsx` (600) en `PestanaPreparar`, `PestanaInscritos`, etc.
- Crear `components/panel-v4/`: `CabezaDelTorneo`, `TarjetaDeInscripcion` (abierta, cerrada, del comité),
  `FilaDelPanel` (64 px, estado 28 px, flecha o +), `SeccionParaJugar`, `SeccionSiLoNecesitas`, `PieDeInicio`.
- Cada fila lleva a la pantalla que ya existe para eso; Herramientas queda como está, detrás del +.

### PR 3 — Revisar (pantalla 9)
- Rehacer `RevisarEIniciarSheet` con «Falta N» (fila con su botón) y «Listo», desde `filasParaJugar`.
- Pie con la frase de cuándo se inicia y el botón gris mientras falte algo.

### PR 4 — Crear en 3 pasos (pantallas 1, 2, 3 sin variantes)
- `nuevo/pasos/PasoBasico`, `PasoCancha`, `PasoComoSeJuega`, con barra de 3 segmentos y «Siguiente».
- Reusa `applyChange` y el store; el pie «Falta: …» se reparte por paso.
- **Primera salida:** campo nuevo `first_tee_time` en el borrador (`types.ts`, `schema.ts`) y en `tournaments`
  (migración, zona crítica) usado por `handleGenerateTeeTimes` como hora inicial.
- «Copiar un torneo anterior» abre las formas de empezar de hoy.
- Techos de toques: iguales o menores; si un paso agrega un toque, se justifica en
  `2026-12-16-crear-torneo-minimo-toques.md`.

### PR 5 — Variantes y «Ver ejemplo» (mockup ver-ejemplo)
- Al elegir formato queda la tarjeta «Match Play · Cambiar» y aparecen sus variantes reales: Match Play (Dos equipos,
  Llaves, Todos contra todos, Uno contra uno), Stableford (Oficiales, Propios), Juegan (Individual, Por categorías,
  Dos equipos).
- Crear `src/lib/torneo/componente-del-leaderboard.ts`: `componenteDelLeaderboard(format, variante)`, que la página
  pública `torneo/[slug]/page.tsx` y `LiveView.tsx` pasan a usar (zona crítica).
- Crear `src/lib/torneo/datos-de-ejemplo.ts` con 12 «Jugador N» por formato, en los tipos reales (`CopaEnVivo`,
  `LiveMatch`, `LivePlayer`, `LiveTeam`).
- `HojaVerEjemplo` renderiza el componente real que devuelve `componenteDelLeaderboard` con esos datos.
- Test de igualdad: para cada formato y variante, la hoja y la página pública eligen el mismo componente; y un render
  de cada componente con los datos de ejemplo sin errores.

### PR 6 — Cancha con varios recorridos (pantalla 11)
- Antes: verificar en la base cómo están los clubes de varios recorridos (Rocas De Santo Domingo) y si combinar dos
  nueves de recorridos distintos existe en el modelo. Si no existe, el paso muestra solo lo que el modelo soporta y se
  le dice a Juanjo.
- Ordenar `CourseSelector.tsx` (971) antes de tocarlo.

### PR 7 — Jugadores por equipo con tee sugerido (pantalla 6)
- Crear `src/golf/courses/tee-sugerido.ts`: tee por defecto del jugador según su categoría, género y el tee del torneo
  (usa `resolvePlayerTee`, no lo duplica). Zona crítica (`src/golf/`).
- Lista agrupada por equipo (cuadrado), columnas Tee (círculo, borde punteado si es sugerido) · Índice · HCP;
  «Confirmar los N sugeridos» en un toque; «Elegir tee» en rojo cuando no hay.

### PR 8 — Matches y equipos propuestos al cierre (pantallas 7 y 12 sin el trío)
- Al cerrar la inscripción, propuesta con salida, HCP, «Jugador X recibe N» (golpes del motor, no recalculados),
  «Anota: Jugador N»; «Cambiar» y «Usar estos matches». Reusa `useArmadoRapido` y `useAnotadorDeGrupos`.

### PR 9 — Trío en Scramble de parejas (pantalla 12, zona crítica)
- `motivoTamanoDeEquipo` y `maxJugadoresDelGrupo`: un equipo de 3 en Scramble de 2 es válido solo con el HCP de 3
  (30/20/10, `SCRAMBLE_ASIGNACION_OFICIAL[3]`) o con HCP del equipo fijado a mano.
- Tests de motor y de `motivoParaNoIniciar`; e2e del caso de 7 inscritos.

### PR 10 — Invitación pública (pantalla 5, zona crítica)
- `torneo/[slug]/unirse`: cabeza con logo y nombre, frase del formato, tabla Cuándo · Dónde · Formato · Equipos ·
  Índice · Inscripción · Organiza · Cupos, nota del RUT y «Inscribirme». Los estados de hoy (cerrada, completa, ya
  inscrito, sin sesión) se mantienen.

### PR 11 — Editar con las mismas pantallas y hoja de cambios (pantalla 13)
- `editar` usa los 3 pasos. Si hay inscritos, un cambio que los afecta abre la hoja: qué se recalcula, qué no cambia
  y «Avisar a los N» por WhatsApp con el cambio. Cambiar de formato avisa que cambia el leaderboard.
- Lo que hoy no se puede cambiar sigue igual (`FilaFija` con su motivo).

### PR 12 — Cierre
- Enmienda de `DESIGN.md` (marcas cuadrado/círculo/bandera, fila de 64 px, «sugerido», borde punteado).
- Entrega con capturas al lado de los mockups, toques antes y después y lo que quedó fuera.

## Fuera de este plan
- Índice automático en lote de FedeGolf: se verifica si la API lo permite; si no, se queda como hoy.
- Sesiones de fourball, foursome y singles dentro de una copa: idea futura.
- Timba libre y Skins en torneos: Juanjo dijo «por ahora no».
