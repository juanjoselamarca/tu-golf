# Entrega · Crear torneo en el mínimo de toques (misión 16-dic)

Etapa 4 de 4 (`mision-cierre`, 16-dic, 20:00–22:00). Recorrido de `main` (hasta #1153) en la app local contra la base de
pruebas. Solo hechos medidos o vistos en esta corrida; lo que no alcancé a comprobar lo digo.

## Toques: antes y ahora

Medidos por `e2e/crear-torneo-toques.spec.ts` (contador `e2e/helpers/contador-de-toques.ts`) el 16-dic a las ~20:30,
corrida sola con un worker: **5 de 5 en verde**.

| Escenario | Partida (mañana 16-dic) | Ahora | Meta de la spec | Techo del test |
|---|---:|---:|---:|---:|
| A · Stroke play neto, 24 jugadores pegados, grupos de 4 | 69 | **11** | ≤ 12 | 11 |
| A con 100 jugadores | — | **11** | — | 11 |
| B · Match play por equipos, 16 jugadores, 8 parejas | 59 | **26** | ≤ 30 | 26 |
| C · Repetir el torneo del mes pasado | 66 | **6** | ≤ 6 | 6 |
| Retomar un borrador viejo | — | pasa | — | — |

Los PRs que bajaron los toques: #1143, #1145, #1146, #1147 y #1152 (detalle por toque en
`2026-12-16-crear-torneo-minimo-toques.md`).

## Qué recorrí y qué pasó

**Nuevo test de punta a punta:** `e2e/crear-torneo-de-punta-a-punta.spec.ts`, en su propio proyecto `crear-torneo-punta`
(solo corre cuando se lo nombra, en un proceso aparte: el límite de 5 torneos por hora ya lo gasta `crear-torneo-toques`).
Al borrar, ahora también se borran las tarjetas que deja un torneo iniciado.
Comprueba en la app real, contra la base de pruebas:

| Caso | Resultado |
|---|---|
| Recargar el editor a mitad: nombre, fecha y Neto siguen ahí | ✅ |
| Doble toque en «Crear torneo» | ✅ un solo torneo |
| Volver atrás del navegador después de crear, y tocar «Crear torneo» otra vez | ✅ sigue habiendo uno solo |
| Pegar 24 jugadores y agregarlos **sin señal** | ✅ avisa «No se agregó ninguno», la lista pegada sigue escrita, no aparece nadie inscrito |
| Volver la señal y agregar | ✅ quedan exactamente 24 (ni duplicados ni faltantes). Ojo: sin señal el pedido no sale; el caso «el servidor guardó y la respuesta se perdió» no está cubierto |
| Armar 6 grupos | ✅ «6 grupos armados, con hora de salida.» |
| Editar el nombre del torneo ya creado | ✅ se guarda |
| Revisar e iniciar | ✅ el torneo pasa a «En curso» |
| El organizador toma la tarjeta del grupo 1 (Tarjetas → Cambiar → Tomar la tarjeta) y anota el hoyo 1 | ✅ |
| El hoyo llega al en vivo: `/api/torneo/<slug>/live` trae thru 1 (el test lo exige); `/torneo/<slug>` muestra THRU 1 en la captura | ✅ |

**Otras suites corridas sobre `main`** (logs locales de la corrida, no adjuntos):

- `organizar-campeonato-*` (asistente, dashboard, flow, formato-cambia, live, modal-duplicar): ✅ todas.
- `simulacion-lb-open`, `-inscripcion`, `-perfiles`, `-tanda1-panel`: ✅.
- `simulacion-lb-dia-dificil`: ❌ en la corrida con 2 workers, pero corrió en paralelo con `simulacion-lb-open` y las
  dos escribieron en la misma bitácora y usan las mismas cuentas: el resultado no sirve para concluir. **No alcancé a
  correrla sola** antes del corte. Queda pendiente.
- «A con 100» falló una vez en esa misma corrida paralela y pasó sola: lo trato como carga, no como bug, pero lo anoto.

## Capturas

En `img/2026-12-16-entrega/`, a 390 px en claro y oscuro (y dos de escritorio a 1280 px):

| Pantalla | Archivo |
|---|---|
| Editor recién abierto | `editor-recien-abierto-{claro,oscuro}.png`, `editor-recien-abierto-escritorio-claro.png` |
| 24 jugadores pegados | `lista-24-{claro,oscuro}.png`, `lista-24-escritorio-oscuro.png` |
| Lista con dudas (nombres raros) | `lista-dudas-{claro,oscuro}.png` |
| Grupos armados | `armar-despues-Armar-6-grupos-{claro,oscuro}.png` |
| Repetir desde Mis torneos | `mis-torneos-repetir-{claro,oscuro}.png` |
| Evento en el editor | `evento-en-el-editor-{claro,oscuro}.png` |
| Editor tras recargar | `punta-editor-tras-recargar-{claro,oscuro}.png` |
| Volver atrás y tocar «Crear torneo» otra vez: lleva al mismo torneo | `punta-volver-atras-y-crear-claro.png` |
| Agregar sin señal | `punta-sin-senal-{claro,oscuro}.png` |
| Editar torneo creado | `punta-editar-{claro,oscuro}.png` |
| Revisar e iniciar | `punta-revisar-e-iniciar-{claro,oscuro}.png` |
| Anotar el hoyo 1 (organizador con la tarjeta del grupo) | `punta-anotar-{claro,oscuro}.png` |
| Leaderboard público con el hoyo 1 | `punta-leaderboard-{claro,oscuro}.png` |

El resto (escenario B, 100 jugadores, escritorio de todas) quedó fuera del repo por peso; se regeneran con
`TOQUES_CAPTURAS=<carpeta>` al correr `crear-torneo-toques.spec.ts`.

## Hallazgos

1. **Torneo de invitados: nadie queda anotando.** Si los jugadores se pegan como lista (sin cuenta en Golfers+), al
   iniciar cada grupo dice «Anota cada jugador», pero ningún jugador tiene cómo entrar. El organizador tiene que ir a
   Tarjetas → «Cambiar» → «Tomar la tarjeta» grupo por grupo. La spec ya lo tenía como pendiente («organizador como
   anotador cuando nadie tiene cuenta»). Es el caso del escenario A: 24 pegados, 6 grupos = 6 vueltas de ese camino
   antes del primer golpe.
2. **Aviso de sin señal equivocado en el panel.** Mientras se agregan jugadores sin señal, la franja global dice
   «Sin conexión — Los scores se guardarán cuando vuelvas a tener internet». Los jugadores no se guardan solos: hay que
   volver a tocar «Agregar». El aviso de la pantalla («No se agregó ninguno») sí es correcto. No lo cambié: la franja
   es común a toda la app.
3. Sin señal, el botón queda ~7 s en «Agregando 24 de 24…» antes de avisar. Funciona, pero se siente pegado.
4. En las capturas oscuras la barra superior (logo y avatar) y la barra inferior salen claras sobre un cuerpo oscuro, y
   el ícono de la fecha del editor sale negro. Lo segundo ya estaba anotado por la etapa 2; lo primero puede venir de
   cómo la captura fuerza el tema: no lo verifiqué en un teléfono.

## Lo que quedó fuera y por qué

- **Diseño PRO (etapa 3):** no se hizo. 35 archivos del recorrido están en PRs abiertos de Max (#735, #736, #738,
  #762) y la regla nocturna impide tocarlos (detalle en `2026-12-16-crear-torneo-diseno.md`).
- **Toques que faltan** (de `2026-12-16-crear-torneo-minimo-toques.md`): cancha habitual (2 en A), «próximo
  sábado/domingo» (1 en A y C) y Ryder como opción directa (1 en B). Los tres viven en secciones con PR de Max.
- **Pendientes del flujo vistos por la etapa 2**, en archivos de Max: en oscuro el ícono de la fecha sale negro, el
  avatar del colaborador no se ve y el botón deshabilitado queda claro; el pie nombra la fecha dos veces; «Volver»
  desde /planes pierde el borrador; recargar el segundo paso de un evento sin `?draft` crea otro borrador.
- Hallazgos 1 a 4: no los arreglé esta noche. El 1 es una decisión de producto; el 2 toca un componente global.

## Decisiones para Juanjo

1. **PRs de Max (#735, #736, #738, #762):** que Max los mergee o los cierre, o autorizar que el diseño los pise. Sin
   eso el diseño PRO no puede partir.
2. **¿El organizador anota por defecto cuando ningún jugador del grupo tiene cuenta?** Recomiendo que sí: hoy un torneo
   de invitados arranca sin nadie anotando.
3. **Texto de la franja sin señal** fuera de la cancha (por ejemplo en el panel): ¿se cambia a algo neutro como «Sin
   conexión»? Es copy, por eso lo pregunto.
