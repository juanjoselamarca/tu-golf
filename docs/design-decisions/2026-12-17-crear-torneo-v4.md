# Crear y preparar un torneo: diseño v4 aprobado

**Fecha:** 2026-12-17 · **Aprobó:** Juanjo · **Plan de implementación:** `docs/superpowers/plans/2026-12-17-crear-torneo-v4.md`

Este documento manda sobre lo visual del flujo de crear, editar y preparar un torneo. **Los mockups aprobados son la
referencia y se respetan tal cual** (orden de Juanjo, 17-dic): estructura, orden, textos, forma de las marcas y simetría
de las filas. Lo que no esté en un mockup no se inventa con otro estilo: se arma con las piezas de estos mismos.

## Los mockups aprobados

En `img/2026-12-17-crear-torneo-v4/` (los HTML son la fuente; los PNG, recortes a 390 px):

| Pantalla | Archivo | Qué es |
|---|---|---|
| 1 | `v4-01.png` | Paso 1 de 3 · Lo básico: nombre, fecha, primera salida; «Copiar un torneo anterior» |
| 2 | `v4-02.png` | Paso 2 de 3 · Cancha: club, 18/9 hoyos, «¿Qué nueve?» Front 9 · Out / Back 9 · In |
| 3 | `v4-03.png` | Paso 3 de 3 · Cómo se juega: 6 formatos, Juegan, Hándicap, ¿Quién inscribe? |
| 4 | `v4-04.png` | Panel con inscripción abierta: «Para jugar · Obligatorio» y «Si lo necesitas · Opcional» |
| 5 | `v4-05.png` | Invitación pública: tabla de clave y valor, «Inscribirme» |
| 6 | `v4-06.png` | Jugadores por equipo, tee sugerido con borde punteado, «Confirmar los 9 sugeridos» |
| 7 | `v4-07.png` | Matches propuestos al cierre: salida, HCP, «recibe N», «Anota» |
| 8 | `v4-08.png` | Panel tras el cierre: 4 de 5, la fila que falta destacada |
| 9 | `v4-09.png` | Revisar: «Falta 1» con su botón y «Listo» |
| 10 | `v4-10.png` | El comité inscribe: «Lista del comité», Agregar / Pegar lista |
| 11 | `v4-11.png` | Club de varios recorridos: Antigua / Nueva / Combinar, recorrido por nueve |
| 12 | `v4-12.png` | Scramble con número impar: equipo de 3 o esperar |
| 13 | `v4-13.png` | Hoja de cambio después de inscritos: qué cambia, «Avisar a los 12» |
| — | `ver-ejemplo.png`, `ver-ejemplo-copa.png` | Formato elegido con «Cambiar», variantes y «Ver ejemplo» |

## Reglas del diseño (no se reabren)

1. **Íconos solo funcionales y siempre con texto:** ✓ listo, ! falta, círculo punteado = todavía no se puede, número
   dorado = por confirmar, WhatsApp, +, ojo en «Ver ejemplo», bandera de recorrido, candado del pie. Nada decorativo.
   (Juanjo rechazó el 17-dic la versión con íconos que reemplazaban texto.)
2. **Marcas que no se mezclan:** equipo = cuadrado de color (`--copa-a` / `--copa-b`, fuente `colores-de-copa.ts`);
   tee = círculo con el color del tee; recorrido = bandera. Un tee azul y un equipo azul nunca se confunden.
3. **Fila del panel:** 64 px, estado de 28 px, título, una línea de detalle y la flecha. Todas iguales.
4. **«sugerido»:** píldora gris junto al valor que la app propuso y el organizador no ha tocado.
5. **Borde punteado = propuesto por la app y sin confirmar** (tee sugerido por índice). Borde lleno = confirmado.
6. **El pie dice cuándo se inicia** («El torneo se inicia el sáb 12 dic, en la cancha») y el botón queda gris hasta
   que todo lo obligatorio está listo.
7. **«Para jugar» es la única lista de lo obligatorio.** Sale de la misma fuente que «Revisar» y que el bloqueo del
   servidor al iniciar (`motivoParaNoIniciar`). Lo que el panel dice que falta es exactamente lo que impide iniciar.
8. **Pasos de crear: 3** (Lo básico, Cancha, Cómo se juega). Editar usa las mismas pantallas; si ya hay inscritos, un
   cambio que los afecta abre la hoja de la pantalla 13.
9. Jerga de golf sin traducir. Español de Chile sin voseo. Escala tipográfica y colores de `DESIGN.md`. Táctil ≥ 44 px.

## «Ver ejemplo» es el leaderboard real

Pedido de Juanjo (17-dic), **fundamental**: lo que se despliega en «Ver ejemplo» es siempre igual a lo que muestran los
jugadores. Por eso la hoja **no dibuja una miniatura propia**: renderiza los mismos componentes del leaderboard público
(`CopaRyder`, `MatchPlayBracket`, `IndividualLeaderboard`, `TeamLeaderboard`…) con datos de muestra de 12 jugadores
(«Jugador N»), y un test falla si la hoja usa otro componente que el que elige la página pública para ese formato y
variante. Si el leaderboard cambia, el ejemplo cambia solo. El mockup muestra la forma de la hoja (título «Así lo verán
los jugadores», línea de lo elegido, etiqueta «ejemplo», botón «Listo»); el contenido es el componente real.

## Decisiones del 17-dic

- **Scramble con número impar:** se permite sumar al que sobra a un equipo de 3 en un torneo de parejas, con el HCP
  oficial de 3 (30 %, 20 % y 10 %) y el organizador puede fijar el HCP del equipo a mano, igual que en las otras
  modalidades. Toca `motivoTamanoDeEquipo` (zona crítica).
- **Herramientas (+)** se queda en el panel como está.
- **Timba libre y Skins** no entran en torneos por ahora.
- **Capitanes** son opcionales («Si lo necesitas»).
- **Lo que hoy existe y no aparece en el mockup** (evento de dos torneos, plantillas, asistente IA, premios,
  administradores, categorías) no se elimina: se pliega en «Copiar un torneo anterior» o en «Si lo necesitas», con la
  misma fila. Si algo no calza, se le pregunta a Juanjo antes de decidir.

## Pendiente de verificar con datos reales (antes de implementar esa parte)

- **Primera salida** (pantalla 1): hoy no es un campo del torneo; las horas viven en cada grupo. Se agrega al borrador
  y al torneo y se usa como inicio al armar las salidas.
- **Varios recorridos** (pantalla 11): confirmar con la base cómo está modelado un club de varios recorridos y si
  combinar dos nueves de recorridos distintos ya existe; si no, el paso muestra solo lo que el modelo soporta.
- **Índice automático de FedeGolf** («Se actualizan solos el vie 11 dic»): confirmar si FedeGolf permite consultar en lote.

**Ajuste tras la revisión del PR 4 (18-dic):** el link del paso 1 dice «Otras formas de empezar» y no «Copiar un torneo
anterior»: abre todas las formas (plantilla, repetir, retomar un borrador, evento de dos torneos), no solo copiar.
