# Crear un torneo — diseño (etapa 3 de 4): punto de partida

**Fecha:** 2026-12-16, 20:00 · **Misión:** `docs/superpowers/specs/2026-12-16-mision-crear-torneo.md` · **Flujo:**
`docs/design-decisions/2026-12-16-crear-torneo-minimo-toques.md`

**Estado: dirección sin elegir.** La corrida del 16-dic tuvo 35 minutos (de 19:53 a 20:30), así que no alcanzó para
variantes, revisión y CI. Este documento deja mapeado el terreno para la corrida del 17-dic. Cuando se elija la
dirección, reemplaza la sección «Dirección elegida» con la variante y el porqué.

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

Pendiente.
