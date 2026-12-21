# Crear un torneo — diseño (etapa 3 de 4): punto de partida

**Fecha:** 2026-12-16, 20:00 · **Misión:** `docs/superpowers/specs/2026-12-16-mision-crear-torneo.md` · **Flujo:**
`docs/design-decisions/2026-12-16-crear-torneo-minimo-toques.md`

**Estado: dirección elegida el 17-dic (A, «Programa del club»), ver al final.** El bloqueo de los PRs de tipografía
de Max quedó resuelto antes de la corrida: esos cuatro PRs ya no están abiertos.

## Bloqueo que decide Juanjo antes de implementar

La regla nocturna 6 prohíbe tocar archivos que estén en un PR abierto de Juanjo o Max. Hoy **35 archivos del recorrido**
están en cuatro PRs de tipografía de Max, abiertos desde noviembre:

| PR | Rama | Última actualización | Estado |
|---|---|---|---|
| #762 | `refactor/tipografia-login-max` | 10-nov | se puede mergear |
| #735 | `refactor/tipografia-tanda1-max` | 04-nov | con conflictos |
| #736 | `refactor/tipografia-datos-max` | 05-nov | — |
| #738 | `fix/inputs-sin-important-max` | 04-nov | — |

Quedan bloqueados: **todas las secciones del editor** (`sections/QueTorneoSection`, `ComoJueganSection`,
`RondasSection`, `CategoriasSection`, `TeesSection`, `PremiosSection`, `InscripcionSection`, `AdminsSection`,
`EquiposSection`, `MatchPlaySection`, `StablefordSection`), `DraftHeader`, `DraftFooter`, `DraftPreviewModal`,
`styles.ts`, `DraftEditorStyles`, `StartModal`, `CategoryTeeSelect`, y del panel `JugadoresPanel`, `GroupsSection`,
`PlayersTable`, `InscribirPlayerForm`, `TeesAssignmentSection`, `CupoSection`, `TournamentActionsBar`,
`TournamentInvitationCard` y `jugadores/styles.ts`.

Sin destrabarlo, el diseño solo puede tocar el marco: la entrada (`organizador/page.tsx`), `TournamentDraftEditor`,
`EventoNuevo`, `OtrasFormasDeEmpezar`, `FechaEnPalabras` y los componentes nuevos del panel de inscritos
(`ListaDeInscritos`, `AgregarVarios`, `TraerInscritos`, `ArmarGrupos`, `ArmadoRapido`, `TarjetaDelGrupo`,
`RevisarEIniciarSheet`, `EncabezadoDelPanel`, `PestanasDelPanel`, `ResumenDelTorneo`). Eso dejaría una pantalla nueva
al lado de una vieja, que la misión prohíbe.

**Opciones para Juanjo:** (a) Max mergea o cierra sus cuatro PRs antes de las 00:00 del 17-dic; (b) Juanjo autoriza que
`mision-diseno` pise esos archivos y Max rebasea después; (c) el diseño se limita al marco y las secciones quedan para
una sesión de día.

## Zona crítica

Importar sin modificar: `src/golf/torneo/`, `src/components/torneo/`, `src/app/torneo/[slug]/`. La pantalla
«torneo creado» pública vive en `src/app/torneo/[slug]/`; de noche solo se puede dejar en un PR abierto.

## Pantallas del recorrido y dónde viven

| Pantalla | Archivo de entrada |
|---|---|
| Entrada (Mis Torneos, «Crear torneo», «Repetir») | `src/app/organizador/page.tsx` |
| Creación (editor) | `src/app/organizador/nuevo/TournamentDraftEditor.tsx` + `sections/*` |
| Evento de dos torneos | `src/app/organizador/nuevo/components/EventoNuevo.tsx` |
| Inscritos (pegar, traer) | `src/app/organizador/[slug]/jugadores/components/{AgregarVarios,TraerInscritos,ListaDeInscritos}.tsx` |
| Grupos | `.../components/{ArmarGrupos,ArmadoRapido,TarjetaDelGrupo}.tsx` |
| Revisión antes de iniciar | `.../components/RevisarEIniciarSheet.tsx` |
| Torneo creado (casa del evento) | `.../components/{TarjetaDelEvento,TorreDeControl,ResumenDelTorneo}.tsx` |

## Bugs visuales ya vistos (bitácora de `mision-flujo`, en archivos de los PRs de Max)

- En oscuro, el ícono de la fecha sale negro, el avatar del colaborador no se ve y el botón deshabilitado queda claro.
- El pie nombra la fecha dos veces entre lo que falta.
- «Volver» desde /planes pierde el borrador de la URL. Recargar el segundo paso de un evento sin `?draft` crea otro
  borrador.

## Fotos disponibles

`public/eventos/galeria/` ya tiene 7 fotos de cancha con créditos (`CREDITOS.md`) y están registradas en
`src/lib/eventos/galeria-de-portada.ts`. Faltan golfistas (de espaldas, lejos o en silueta), siempre de Pexels o
Unsplash, con la licencia verificada en la página de cada foto.

## Plan para la corrida del 17-dic

1. Capturas a 390 px, claro y oscuro, y en escritorio, del recorrido en `main` contra la base de pruebas.
2. Tres variantes del editor en HTML con tokens y datos reales, que se distingan de verdad: programa impreso de club,
   transmisión de torneo y hoja de salida. Las revisa un `revisor-fable` con `model: "opus"`.
3. Fotos de golfistas, con su fila de créditos.
4. Implementar el recorrido entero, si el bloqueo de arriba está resuelto, con `crear-torneo-toques.spec.ts` en verde
   con el mismo techo (11 / 26 / 6).
5. Pulir vacío, cargando, error, nombres largos, 100 jugadores, letra grande y movimiento reducido.

## Dirección elegida

**A — «Programa del club»** (17-dic-2026, corrida nocturna `mision-diseno`). Revisó un `revisor-fable` con
`model: "opus"`, que respondió **Veredicto: APROBADO A**.

Las tres variantes están en `docs/design-decisions/variantes/2026-12-17/` (HTML con los tokens de `globals.css`).
Las capturas a 390 px están en `img/2026-12-17-variantes/`:

| Variante | Claro | Oscuro |
|---|---|---|
| A · Programa del club | ![A claro](img/2026-12-17-variantes/a-programa-claro.png) | ![A oscuro](img/2026-12-17-variantes/a-programa-oscuro.png) |
| B · Transmisión | ![B claro](img/2026-12-17-variantes/b-transmision-claro.png) | ![B oscuro](img/2026-12-17-variantes/b-transmision-oscuro.png) |
| C · Hoja de salida | ![C claro](img/2026-12-17-variantes/c-hoja-de-salida-claro.png) | ![C oscuro](img/2026-12-17-variantes/c-hoja-de-salida-oscuro.png) |

**Qué es A.**
- Arriba va una lámina con la foto del torneo, o con una foto de cancha de la galería si el torneo no tiene. No lleva
  texto encima.
- Debajo, una línea de estado de 13 px: «Borrador · Sincronizado», con el estado real del guardado.
- Después, el nombre en Playfair.
- Las secciones no son tarjetas: son capítulos separados por un filete, como el programa impreso de un torneo de club.
- El pie dice qué falta en una línea y tiene un solo botón de oro.

**Por qué A.**
- Es la única de las tres que cabe en el sistema sin excepciones. Una sola cifra de Playfair; el oro solo enmarca o es
  el botón; la tarjeta queda solo para lo que se toca.
- Además le da al editor una identidad de golf (la foto, el título impreso) sin tapar el formulario.

**Por qué no B («Transmisión»).**
- La hoja de resumen tipo graphic de TV repite lo que el formulario ya muestra (P6).
- El filete de oro es decoración.
- La barra de progreso miente: avanza por campos, no por lo que de verdad falta para crear el torneo.

**Por qué no C («Hoja de salida»).** Es la dirección más ordenada, con filas de etiqueta y valor. Pero obliga a
reescribir las once secciones en otro patrón de interacción. Eso no se puede hacer bien en una noche sin arriesgar el
recorrido. Queda como siguiente paso posible para una sesión de día. De C se tomaron dos ideas:
- La línea corta del pie.
- Tocar el aviso del pie lleva al primer campo que falta.

**Correcciones que pidió el revisor y cómo quedaron.**
- P1 · La línea de estado usa los estados reales de `DraftSyncStatus` con sus tokens (sin conexión, pendiente, sesión
  vencida, sincronizando), no un punto verde fijo. El avatar del co-editor sigue ahí y ahora se ve en oscuro.
- P1 · «Falta: …» sale de la misma lista de bloqueos que habilita «Crear torneo» (`nuevo/lo-que-falta.ts`, con
  tests), nombra la fecha una sola vez y cabe en dos líneas a 360 px.
- P2 · Sin la numeración 01/02: queda el h2 con el filete.
- La foto quedó registrada en la galería y en `CREDITOS.md`, con su licencia de Pexels verificada.

**Cómo se traduce al resto del recorrido.**
- **Panel del torneo:** el mismo encabezado (lámina con la foto del torneo, la línea «● Borrador · C.G. Los Leones»
  y h1 de 28). «Invitar jugadores», mientras no hay link, es una sección y no una tarjeta.
- **Mis Torneos:** filas con divisor, el estado como texto con su punto de color y «Repetir» como link de oro.
- **Toques:** el spec sigue en el mismo techo (A 11 · B 26 · C 6 · A con 100 jugadores 11).
