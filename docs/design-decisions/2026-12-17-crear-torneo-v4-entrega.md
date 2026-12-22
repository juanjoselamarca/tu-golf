# Crear y preparar un torneo v4: entrega

**Fecha:** 2026-12-19 · **Diseño aprobado:** `2026-12-17-crear-torneo-v4.md` · **Plan:**
`docs/superpowers/plans/2026-12-17-crear-torneo-v4.md` (PR 12, cierre) · **Patrones nuevos:** `DESIGN.md` §14

El rediseño v4 quedó implementado en 15 PRs del plan y 2 pedidos en la marcha, mergeados a `main` entre el 17 y el 19-dic. Este documento pone cada
pantalla al lado de su mockup, junta los toques antes y después, y deja escrito qué quedó fuera y por qué.

## Los PRs

Números verificados con `gh pr list --state merged` el 19-dic.

| PR del plan | PR | Qué |
|---|---|---|
| 0 · Plan y diseño | #1161 | Diseño v4 aprobado, plan por PRs y nocturnos solo revisores |
| 1 + 2 · «Para jugar» y panel (4, 8, 10) | #1163 | `para-jugar.ts` como fuente única y panel v4; `JugadoresPanel.tsx` partido por pestaña |
| 2b · % del hándicap | #1164 | Editar el % antes de iniciar; fila «Hándicap de juego» con flecha y «sugerido» |
| 3 · Revisar (9) | #1165 | «Falta N / Por confirmar / Listo»; sin tee en neto WHS bloquea el inicio |
| 4 · Crear en 3 pasos (1-3) | #1167 | Barra de 3 pasos y primera salida (`first_tee_time`, migración `20261218120000`) |
| 5 · Variantes y «Ver ejemplo» | #1174 | Variantes por formato; la hoja muestra el leaderboard real con datos de ejemplo |
| 6 · Varios recorridos (11) | #1175 | Paso Cancha con Antigua / Nueva / Combinar; `CourseSelector.tsx` de 971 a 224 LOC; migración `20261218183000` |
| 7 · Tee sugerido (6) | #1169 | Tee sugerido por equipo con borde punteado y confirmación en lote |
| 8 · Matches propuestos (7) | #1166 | Lo mostrado es lo escrito (`propuestaDelCruce`, huella antes de escribir) |
| 8b · Equipos propuestos (12) | #1179 | Equipos con su HCP, trío o esperar; «Repetir trae siempre» |
| 9 · Trío en Scramble (12) | #1171 | Un solo equipo de 3 con `puedeRecibirAlTercero`; `cambioQuienIntegraElEquipo` como única puerta |
| 10 · Invitación (5) | #1168 | Ficha de clave y valor; una sola fuente para el nueve (`nueve-del-torneo.ts`) |
| 11a · Hoja de cambios (13) | #1180 | `cambios-para-los-inscritos.ts`: qué se recalcula, qué no cambia, «Avisar a los N» |
| 11b · Editar en 3 pasos (13) | #1194 | Editar usa los pasos de crear, como pestañas |
| Pendientes de revisión | #1172 | Los 6 P2 de #1165, #1169 y #1171 (sin tee en gross = aviso gris, tope en juego, tees sin rating) |
| Fuera del plan, pedido en la marcha | #1173, #1198 | Traer de otro torneo al final (#1173); los puntos Stableford propios de punta a punta (#1198) |

También en esos días, sin ser del plan: #1178 arregla la columna THRU del en vivo que #1174 encontró cortada al armar
«Ver ejemplo».

## Pantalla por pantalla

Mockup a la izquierda; captura real a 390 px, en claro y en oscuro, a la derecha. Las capturas salen de los e2e de
captura de cada PR, contra la base de pruebas (no de prod). Cada fila dice de qué PR viene la captura: una captura
tomada antes de un PR posterior no muestra lo que ese PR cambió en la misma pantalla, y se dice.

### 1 · Lo básico

| Mockup | Claro | Oscuro |
|---|---|---|
| <img src="img/2026-12-17-crear-torneo-v4/v4-01.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/01-claro.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/01-oscuro.png" width="220"> |

Captura de #1167. Diferencia: el link dice «Otras formas de empezar» y no «Copiar un torneo anterior», porque abre todas
las formas (plantilla, repetir, retomar un borrador, evento de dos torneos); ajuste anotado en el diseño el 18-dic.

### 2 · Cancha

| Mockup | Claro | Oscuro |
|---|---|---|
| <img src="img/2026-12-17-crear-torneo-v4/v4-02.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/02-claro.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/02-oscuro.png" width="220"> |

Captura de #1167. Back 9 solo se ofrece en los formatos de bola compartida (`SHARED_BALL_FORMAT_KEYS`); con otro
formato, la nota bajo la fila lo explica. La captura es anterior a #1175, que reescribió el selector de cancha para los
clubes de varios recorridos (pantalla 11).

### 3 · Cómo se juega

| Mockup | Claro | Oscuro |
|---|---|---|
| <img src="img/2026-12-17-crear-torneo-v4/v4-03.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/03-claro.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/03-oscuro.png" width="220"> |

Captura de #1167, antes de elegir formato. Al elegirlo, la pantalla pasa a la de «Ver ejemplo» (abajo).

### 4 · Panel con la inscripción abierta

| Mockup | Claro | Oscuro |
|---|---|---|
| <img src="img/2026-12-17-crear-torneo-v4/v4-04.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/04-claro.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/04-oscuro.png" width="220"> |

Captura de #1163 (rama de #1166). Diferencias por datos que no existen: sin «Cierra el …» ni índice máximo en la
tarjeta de inscripción (el torneo no tiene esos campos). La fila «Tees y HCP» de esta captura es anterior al tee
sugerido de #1169.

### 5 · Invitación pública

| Mockup | Claro | Oscuro |
|---|---|---|
| <img src="img/2026-12-17-crear-torneo-v4/v4-05.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/05-claro.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/05-oscuro.png" width="220"> |

Captura de #1168. Las filas del mockup sin dato real se omiten (índice, cierre de inscripción, hora) y se quitó
«Organiza». Los estados de hoy (cerrada, completa, ya inscrito, sin sesión) se mantienen, decididos por
`queVeElInvitado()`.

### 6 · Jugadores por equipo con tee sugerido

| Mockup | Claro | Oscuro |
|---|---|---|
| <img src="img/2026-12-17-crear-torneo-v4/v4-06.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/06-claro.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/06-oscuro.png" width="220"> |

Captura de #1169. Fuera a propósito: la tarjeta «Índices de FedeGolf» (no hay datos; ver «Lo que quedó fuera») y el
copy «sugerido por su índice», porque el tee se sugiere por equipo y categoría, no por índice.

### 7 · Matches propuestos

| Mockup | Claro | Oscuro |
|---|---|---|
| <img src="img/2026-12-17-crear-torneo-v4/v4-07.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/07-claro.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/07-oscuro.png" width="220"> |

Captura de #1166. Los golpes («Jugador X recibe N») son los del motor, no se recalculan en la vista.

### 8 · Panel tras el cierre

| Mockup | Claro | Oscuro |
|---|---|---|
| <img src="img/2026-12-17-crear-torneo-v4/v4-08.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/08-claro.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/08-oscuro.png" width="220"> |

Captura de #1163 (rama de #1166). La fila que falta va destacada de borde a borde (`--panel-fila-destacada`).

### 9 · Revisar

| Mockup | Claro | Oscuro |
|---|---|---|
| <img src="img/2026-12-17-crear-torneo-v4/v4-09.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/09-claro.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/09-oscuro.png" width="220"> |

Captura de #1165. Agrega la sección «Por confirmar · Se puede iniciar igual», que el mockup no tenía y que sale de la
misma fuente (`seccionesDeRevisar(filasParaJugar)`). Es pantalla completa (`BottomSheet` con `pantallaCompleta`).

### 10 · El comité inscribe

| Mockup | Claro | Oscuro |
|---|---|---|
| <img src="img/2026-12-17-crear-torneo-v4/v4-10.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/10-claro.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/10-oscuro.png" width="220"> |

Captura de #1163 (rama de #1166). Sin cupo, la lista del comité dice «12 inscritos» sin barra.

### 11 · Club de varios recorridos

| Mockup | Claro | Oscuro |
|---|---|---|
| <img src="img/2026-12-17-crear-torneo-v4/v4-11.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/11-claro.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/11-oscuro.png" width="220"> |

Captura de #1175, con la página desplazada (la barra de pasos queda arriba, fuera del encuadre). El mockup junta todo
en una nota; la app da tres, cada una bajo lo suyo: por qué el nueve está apagado («Azul ya es el Front 9: no se
repite.»), que Azul, Blanca y Roja son recorridos y no tees, y de dónde sale el tee.

### 12 · Scramble con número impar

| Mockup | Claro | Oscuro |
|---|---|---|
| <img src="img/2026-12-17-crear-torneo-v4/v4-12.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/12-claro.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/12-oscuro.png" width="220"> |

Captura de #1179 (equipos propuestos con 7 inscritos). El HCP del trío es el oficial de 3 (30/20/10,
`SCRAMBLE_ASIGNACION_OFICIAL[3]`) o el que fije el comité.

### 13 · Hoja de cambios y editar en 3 pasos

| Mockup | Claro | Oscuro |
|---|---|---|
| <img src="img/2026-12-17-crear-torneo-v4/v4-13.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/13-claro.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/13-oscuro.png" width="220"> |
| Editar (sin mockup propio: usa los pasos de crear) | <img src="img/2026-12-17-crear-torneo-v4/entrega/13-editar-pasos-claro.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/13-editar-pasos-oscuro.png" width="220"> |

Capturas de #1194 (e2e de punta a punta). El caso del e2e cambia el % de hándicap y no los hoyos, así que el texto es
otro con la misma forma: título con la pregunta, contexto, «se recalcula» / «no cambia», «Avisar a los N» y los dos
botones en el pie pegado de la hoja. Al editar, los pasos son pestañas tocables (`DESIGN.md` §14.5).

### Variantes y «Ver ejemplo»

| Mockup | Paso 3 con formato elegido | La hoja (copa) |
|---|---|---|
| <img src="img/2026-12-17-crear-torneo-v4/ver-ejemplo-copa.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/ver-ejemplo-paso3-claro.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/ver-ejemplo-copa-claro.png" width="220"> |
| Oscuro | <img src="img/2026-12-17-crear-torneo-v4/entrega/ver-ejemplo-paso3-oscuro.png" width="220"> | <img src="img/2026-12-17-crear-torneo-v4/entrega/ver-ejemplo-copa-oscuro.png" width="220"> |

Capturas de #1174. La hoja no dibuja una miniatura: renderiza el componente real que elige la página pública
(`componenteDelLeaderboard`) con 12 «Jugador N», y un test de igualdad falla si difieren. Diferencia: de las variantes
de Match Play, Llaves y Todos contra todos aparecen apagadas (ver «Lo que quedó fuera»). El mockup general está en
`ver-ejemplo.png`.

## Los toques, antes y después

Contados por `e2e/crear-torneo-toques.spec.ts` en la app local contra la base de pruebas. El techo del spec solo baja;
si sube, el cambio se justifica en `2026-12-16-crear-torneo-minimo-toques.md`.

| Escenario | Partida (16-dic) | Tras la misión (16-dic, #1154) | Con v4 (19-dic) | Meta |
|---|---|---|---|---|
| A. Individual de 24, grupos armados | 69 | 11 | **11** | 12 |
| B. Evento: Ryder de 16 + parejas de 16 | 59 | 26 | **27** | 30 |
| C. Repetir un torneo con los mismos 24 | 66 | 6 | **6** | 6 |

- **Los 3 pasos no subieron ningún techo** (#1167): ningún paso obliga a recorrer los otros, la cancha se propone y la
  barra salta a cualquier paso.
- **B sube 1** en #1179: «Traer jugadores de otro torneo» va plegado al final por decisión de Juanjo del 18-dic (traer
  de otro torneo es la alternativa última), y abrirlo es un toque. Justificado en el spec y en la tabla de B.
- **C sigue en 6** con «Repetir trae siempre» (#1179): el torneo repetido se ofrece aunque esté en borrador y el bloque
  parte abierto con solo ese torneo. El escenario recorre el camino real del usuario.
- Los PRs que tocan crear, el panel o editar corrieron el spec de toques o `crear-torneo-de-punta-a-punta` en verde
  antes del merge, y ninguno superó el techo vigente.

## Lo que quedó fuera, y por qué

| Qué | Por qué | Dónde se anotó |
|---|---|---|
| **Llaves y Todos contra todos** en Match Play | Se ven apagadas en un solo lugar (`modos-de-match-play.ts`: paso 3, vista previa y asistente). Juanjo decidió construirlas de verdad en PRs propios: no se ofrece un formato que el motor no juega. | #1174 |
| **Índice FedeGolf en lote** («Se actualizan solos el vie 11 dic») | No hay datos ni consulta en lote; el plan lo dejó fuera hasta verificar si FedeGolf lo permite. Sin él no hay tarjeta «Índices de FedeGolf» en la pantalla 6. | Plan («Fuera de este plan»), #1163, #1169 |
| **HCP de 9 hoyos por el 10 sin el rating del back nine** | Si a la ficha le falta el rating del Back 9, el course handicap de 9 hoyos por el 10 no tiene con qué calcularse bien. Ya existía en el motor; hoy ningún torneo de prod está afectado. Va en su propio PR de zona crítica. | #1194 |
| **La sigma del GWI** | Sigue en escala de golpes aunque el torneo sea Stableford con puntos propios. | #1198 |
| **Ronda legacy con solo totales** | Una ronda cargada solo con totales usa `total_points` en las dos vistas, sin la tabla propia. Hoy nadie escribe rondas así. | #1198 |
| **«HCP 0» con índice nulo** | `build-from-legacy` muestra un índice nulo como «HCP 0» en el en vivo. Defecto previo, encontrado al arreglar THRU. | #1178 |
| **`thead` sticky del THRU** | La cabecera sticky de la tabla del en vivo nunca funcionó; #1178 hizo que THRU quepa sin deslizar y dejó la cabecera para aparte. | #1178 |
| **Índice frente a HCP de cancha en el en vivo** | La columna HCP muestra el índice en unos torneos y el HCP de cancha en otros. Hay que decidir una sola regla. | #1178 |
| Escritura de horas y anotadores sin transacción | Se escriben tras dos relecturas con huella; la ventana es de milisegundos y ya existía. Cerrarla requiere un RPC. | #1166 |
| Sesiones de fourball, foursome y singles dentro de una copa | Idea futura. | Plan |
| Timba libre y Skins en torneos | Juanjo: «por ahora no». | Plan, diseño |

## Migraciones que trae el v4

Las cuatro van por el workflow `migraciones-prod` al promover. El código no se rompe si una columna todavía no existe
(#1167 y #1198 lo prueban con la columna ausente); la de #1175 corrige datos de cancha:

- `20261218120000_tournaments_first_tee_time.sql` (#1167): primera salida.
- `20261218183000_rocas_y_brisas_nueves_de_damas.sql` (#1175): par y SI de los nueves de damas de Rocas y Brisas.
- `20261219120000_tournaments_stableford_points.sql` y `20261219130000_rondas_libres_stableford_points.sql` (#1198):
  puntos Stableford propios.
