# PR 11 — Editar con las mismas pantallas y hoja de cambios (pantalla 13)

Plan del PR 11 de `2026-12-17-crear-torneo-v4.md`. Mockup: `docs/design-decisions/img/2026-12-17-crear-torneo-v4/v4-13.png`.

## Archivos leídos

- `src/app/organizador/[slug]/editar/EditTorneoForm.tsx` (318 LOC, una sola página con tarjetas Datos / Cómo se juega /
  Portada; `FilaFija` con su motivo) y `hooks/useEditarTorneo.ts` (estado, validación, `PATCH …/edicion`).
- `src/golf/torneo/edicion-del-torneo.ts`: `formatosParaElegirAlEditar` (solo Stroke Play ↔ Stableford), motivos de lo
  fijo, `hcpPctEditable`.
- `src/lib/data/tournaments/editar-torneo.ts` (lectura) y `guardar-edicion-del-torneo.ts` (no toca grupos ni inscritos:
  los matches y las salidas quedan como están; la cancha remapea los tees).
- `src/app/organizador/nuevo/pasos/` (`PasoBasico`, `PasoCancha`, `BarraDePasos`, `pasos.ts`) y
  `sections/ComoJueganSection.tsx`: trabajan sobre el `TournamentConfig` del borrador (`applyChange`), con la lista de
  canchas de crear (`CourseOption` con club y recorridos) y los seis formatos.

## Por qué se parte en dos

Que «Editar» use los tres pasos de crear no es mover tarjetas: `PasoBasico`, `PasoCancha` y `ComoJueganSection`
editan un `TournamentConfig` de borrador. Editar guarda por otro contrato (`PATCH …/edicion`, que no conoce la primera
salida, los recorridos combinados ni las variantes), con candados por estado que crear no tiene. Reusarlos sin copiarlos
exige un adaptador `TorneoParaEditar ↔ TournamentConfig`, ampliar el contrato del servidor (primera salida: la columna
`first_tee_time` es de la migración `20261218120000`, aún no garantizada en prod) y reescribir los ~30 tests del editor
y el tramo de editar del e2e de punta a punta. Es un PR de zona crítica por sí solo (formato, % de hándicap, hoyos).

La hoja de cambios no depende de cómo se reparten los campos en la pantalla: se engancha al guardar. Por eso:

- **PR 11a (este):** la hoja de la pantalla 13 en el editor actual, completa (función pura, datos, hoja, aviso por
  WhatsApp, tests de zona crítica, e2e y capturas).
- **PR 11b (siguiente):** el editor en los tres pasos de crear, reusando `BarraDePasos`, `PasoBasico`, `PasoCancha` y
  `ComoJueganSection` mediante el adaptador; la primera salida editable cuando la columna esté en prod. La hoja de 11a
  sigue igual.

## PR 11a — tareas

1. **`src/golf/torneo/cambios-para-los-inscritos.ts`** (pura, TDD). La ÚNICA lista de lo que afecta a los inscritos:
   fecha, cancha, hoyos (cantidad o hoyo de salida), formato, modalidad y % de hándicap (el que juega,
   `hcpPctEfectivo`). Nombre, portada y nombres de los equipos no la abren. `hojaDeCambios(...)` devuelve título,
   contexto («Hay 12 inscritos y 6 matches armados.»), líneas «se recalcula» / «no cambia», texto del botón, si cambia
   el leaderboard y el texto del aviso; null sin inscritos o sin cambios que los afecten.
2. **Datos:** `leerTorneoParaEditar` suma `inscritos` (aprobados, `INSCRITO_APROBADO_STATUS`; null si no se pudo
   contar: la hoja se abre igual, con un contexto que lo dice). Los matches/salidas armados = `grupos.length`.
3. **Hook:** «Guardar cambios» valida; si hay hoja, la abre; «Cancelar» la cierra sin guardar; confirmar guarda.
   Con «Avisar a los N» encendido, al guardar se queda en la pantalla con «Cambios guardados» y el botón de WhatsApp
   (`whatsappShareUrl`, el mismo de «Invitar»): abrir WhatsApp después de un `await` lo bloquean los navegadores.
4. **Vista:** `HojaDeCambios.tsx` sobre `BottomSheet` (fuente única de hojas), como `v4-13.png`.
5. **Tests:** función pura por campo (sin inscritos no abre; con inscritos sí), componente de la hoja, hook/form
   (con inscritos abre la hoja y no guarda hasta confirmar; sin inscritos guarda directo).
6. **e2e:** `e2e/editar-torneo-hoja-de-cambios.spec.ts` — torneo con inscritos, cambiar el %, ver la hoja, guardar.
7. Capturas 390 px claro y oscuro junto a `v4-13.png` en `.claude/capturas-editar-tres-pasos/`.
