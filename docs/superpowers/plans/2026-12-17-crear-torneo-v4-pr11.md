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

## PR 11b — el editor en los tres pasos de crear

### Archivos leídos (además de los de 11a)

- `EditTorneoForm.tsx` (365 LOC, ya con la hoja), `hooks/useEditarTorneo.ts` (269), `EditTorneoForm.test.tsx` (602, 47 casos).
- `nuevo/pasos/{pasos.ts, BarraDePasos, PasoBasico, PasoCancha}` y `nuevo/sections/ComoJueganSection.tsx` (+
  `HcpDeJuegoSection`): trabajan sobre `TournamentConfig` con `applyChange(partial)`; los errores llegan por
  `DraftFieldErrorsContext` con rutas del config (`name`, `date_start`, `rounds.0.course_id`).
- `lib/data/nuevo-torneo.ts` (catálogo de canchas con aptitud, el `CourseOption` que consume `PasoCancha`),
  `lib/data/tournaments/editar-torneo.ts`, `guardar-edicion-del-torneo.ts`, `api/torneos/[slug]/edicion/route.ts`.
- `golf/torneo/cambios-para-los-inscritos.ts` (la hoja), `golf/torneo/salidas.ts` (`primeraSalidaElegida/DelTorneo`).
- Prod (lectura, sin evento en vivo, 19-dic): `tournaments.first_tee_time` existe (text, CHECK HH:MM).

### Diseño

1. **Adaptador único** `editar/hooks/config-de-la-edicion.ts` (puro, con tests de ida y vuelta):
   `configDeLaEdicion(t)` arma el `TournamentConfig` que consumen los pasos (una ronda: fecha, cancha, hoyos, salida;
   formato, modo, % al abrir, primera salida, portada) y `edicionDelConfig(config)` lo lee de vuelta (nombre, cancha,
   hoyos, formato, modo, %, fecha, primera salida, portada). `aplicarCambioDeLaEdicion(config, partial)` es la única
   regla del merge: el % solo lo cambia el chip (un `hcp_pct` que viaja junto a un cambio de formato o modo es la
   corrección de crear a 100 y se ignora: gross no pisa el % guardado, como hoy).
2. **Hook** `useEditarTorneo`: el estado de lo que muestran los pasos pasa a ser ese `config` (nombre, portada y
   equipos siguen); los errores por ruta del config (`name`, `date_start`, `rounds.0.course_id`, `equipos`) y, si falla
   validar, se salta al primer paso con error (`pasoDelCampo`). Lo fijo no cambia: los mismos candados y motivos.
   Con la estructura fija, los hoyos que cuentan son los guardados (un cambio de recorrido no los mueve).
3. **Vista** `EditTorneoForm`: «← Preparar», título, aviso de tarjetas, `BarraDePasos` (etiqueta «para editar») y el
   paso; pie «Cancelar · Guardar cambios» en los tres pasos (todo viene completo: `botonPrincipal` daría «crear» en
   cualquiera). Paso 1: `PasoBasico` (primera salida fija con su motivo una vez empezado). Paso 2: `PasoCancha` o
   `FilaFija` de cancha; hoyos fijos con su `FilaFija`; sin «+ Agregar ronda»; fila del tee → Inscritos. Paso 3:
   `ComoJueganSection` con los formatos de `formatosParaElegirAlEditar` (o `FilaFija` de formato con «volver a
   borrador»), modalidad fija como `FilaFija`, equipos (children), `HcpDeJuegoSection` con «sugerido» bajo el ancla
   `ANCLA_HCP_DE_JUEGO` (el enlace con ese ancla abre el paso 3), y la portada. La hoja de 11a, igual.
4. **Componentes compartidos**: props opcionales, sin cambiar crear: `BarraDePasos.etiqueta`,
   `PasoBasico.conPrimeraSalida`, `PasoCancha.edicion` (hoyos fijos, fila del tee, sin agregar ronda),
   `ComoJueganSection.{formatos, formatoFijo, modoFijo, conservaNeto}`, `HcpDeJuegoSection.{conSugerido, conservaNeto}`.
5. **Canchas**: la página usa el mismo catálogo que crear (`fetchCanchasDelTorneo`, extraído de `nuevo-torneo.ts`):
   recorridos del club, escudo y avisos de aptitud. `leerCanchasParaEditar` se va.
6. **Primera salida editable** (la columna está en prod): `PATCH …/edicion` acepta `firstTeeTime` (HH:MM o null, la
   misma regla que el borrador), se escribe solo con el torneo sin empezar (en el UPDATE). La hoja suma
   `primera_salida` a `CAMBIOS_QUE_AFECTAN` («La primera salida pasa a las 09:30»; con salidas armadas, «Las salidas
   armadas mantienen su hora»).
7. **Tests**: adaptador (ida y vuelta), hoja (primera salida), ruta/fila (firstTeeTime), y `EditTorneoForm.test.tsx`
   reescrito para los pasos sin perder casos (lista antes/después en el estado). e2e: tramo de editar de
   `crear-torneo-de-punta-a-punta.spec.ts` y `editar-torneo-hoja-de-cambios.spec.ts`; capturas 390/320 claro/oscuro.
