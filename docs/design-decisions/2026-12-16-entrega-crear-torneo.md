# Entrega · Crear torneo en el mínimo de toques y con diseño PRO (misión 16 y 17-dic)

Cierre final (`mision-cierre`, noche del 17-dic). Recorrí `main` hasta #1158 (flujo, inscritos, diseño y pulido ya
mergeados) en la app local contra la base de pruebas. Solo pongo lo que medí o vi en esta corrida; lo que no comprobé lo
digo. La entrega anterior (16-dic, antes del diseño) queda en el historial de git y sus capturas en `img/2026-12-16-entrega/`.

## Toques: antes y ahora

Medidos por `e2e/crear-torneo-toques.spec.ts` (contador único `e2e/helpers/contador-de-toques.ts`) el 17-dic, dos
corridas seguidas sobre `main`, un worker: **5 de 5 en verde las dos veces**.

| Escenario | Partida (mañana 16-dic) | Ahora | Meta de la spec | Techo del test |
|---|---:|---:|---:|---:|
| A · Stroke play neto, 24 jugadores pegados, grupos de 4 | 69 | **11** | ≤ 12 | 11 |
| A con 100 jugadores | — | **11** | igual que con 24 | 11 |
| B · Evento de dos torneos (Ryder y parejas), 16 jugadores | 59 | **26** | ≤ 30 | 26 |
| C · Repetir el torneo anterior con otra fecha y los mismos jugadores | 66 | **6** | ≤ 6 | 6 |
| Retomar un borrador viejo | — | pasa | — | — |

El mismo spec comprueba además la lista pegada con basura (numeración, emojis, teléfonos, «Apellido, Nombre», un
duplicado en minúsculas): cada duda se muestra y se arregla en un toque. Retomar un borrador viejo abre con lo suyo, y
asomarse a «Crear torneo» no deja borradores en blanco.

El diseño (#1157, #1158) no movió los toques: 11 / 11 / 26 / 6 antes y después. Los PRs que los bajaron: #1143, #1145,
#1146, #1147 y #1152 (detalle toque por toque en `2026-12-16-crear-torneo-minimo-toques.md`).

## Qué recorrí y qué pasó

`e2e/crear-torneo-de-punta-a-punta.spec.ts` (proyecto `crear-torneo-punta`), dos corridas sobre `main`: **4 de 4 en
verde las dos veces**.

| Caso | Resultado |
|---|---|
| Recargar el editor a mitad: nombre, fecha y Neto siguen ahí | ✅ |
| Doble toque en «Crear torneo» | ✅ un solo torneo |
| Volver atrás del navegador después de crear y tocar «Crear torneo» otra vez | ✅ sigue habiendo uno solo |
| Pegar 24 jugadores y agregarlos **sin señal** | ✅ avisa «No se agregó ninguno», la lista sigue escrita, nadie queda inscrito |
| Volver la señal y agregar | ✅ exactamente 24. El caso «el servidor guardó y la respuesta se perdió» no está cubierto |
| Armar 6 grupos | ✅ en un toque, con hora de salida |
| Editar el nombre del torneo ya creado | ✅ se guarda |
| Revisar e iniciar | ✅ el torneo pasa a «En curso» |
| El organizador toma la tarjeta del grupo 1 y anota el hoyo 1 | ✅ |
| El hoyo llega al leaderboard público (`/torneo/<slug>`, THRU 1) y al en vivo | ✅ |

**Otras suites sobre `main`** (una a la vez, un worker):

- `organizar-campeonato-*`: 12 en verde, 1 saltado y **1 roto por la misión**: `organizar-campeonato-flow` buscaba el
  texto viejo del pie («Falta elegir Gross o Neto»), que #1157 cambió por «Falta: nombre, fecha, cancha y Gross o
  Neto». La app está bien; el spec quedó atrás. No lo cazó el CI del PR porque los e2e con sesión corren una vez por
  semana. Arreglado en este PR (el spec lee la línea «Falta: …» nueva); después del arreglo pasa.
- `simulacion-lb-*`: ver la sección siguiente.

## Simulaciones del LB Open sobre `main`

Corridas locales contra la base de pruebas, una a la vez, un worker, con el build de `main` (b4fc5caf8). Las tres
que dependen del evento armado se corrieron en el orden que piden sus specs.

| Spec | Resultado |
|---|---|
| `simulacion-lb-open` (completa) | ✅ 10,9 min |
| `simulacion-lb-inscripcion` | ✅ 2,5 min |
| `simulacion-lb-open` con `SIM_LB_HASTA=armado` → `simulacion-lb-perfiles` | ✅ 7,2 min → ✅ 2 de 2 (1,1 + 2,7 min) |
| `simulacion-lb-tanda1-panel` (justo después) | ✅ 32 s |
| `simulacion-lb-dia-dificil` | ❌ **anterior a la misión**, ver abajo |

- **perfiles y tanda1-panel** fallaron en la primera pasada («sin Anotar Match 2» y el panel sin grupo «por
  finalizar»). Se habían corrido después de la simulación completa, que deja el evento jugado y cerrado. perfiles pide
  el evento recién armado (`SIM_LB_HASTA=armado`). Corridas en ese orden pasan las dos: no las rompió la misión.
- **dia-dificil** inscribe a los jugadores con «Inscribirme» en `/torneo/<slug>/unirse`. Desde el 08-dic los torneos
  de un evento dicen «Te inscribe el comité» (20fca7490), y desde el 10-dic se crean así (ec5466e3b). Por eso nadie
  queda inscrito y el spec cae al armar los grupos. El spec no se actualizó entonces. Arreglarlo es cambiar esa parte
  para que inscriba con `alta()` de `e2e/helpers/simulacion-lb/inscripcion.ts` («Agregar jugador» del comité). No
  entró esta noche: queda pendiente.

## Capturas

En `img/2026-12-17-entrega/`, tomadas por los specs sobre `main` con los datos de prueba que ellos mismos crean, a
393 px (Pixel 5) en claro y oscuro; tres pantallas también a 1280 px, en claro y oscuro:

| Pantalla | Archivo |
|---|---|
| Crear: el editor recién abierto | `editor-recien-abierto-{claro,oscuro}.webp`, `…-escritorio-{claro,oscuro}.webp` |
| Editor tras recargar a mitad | `punta-editor-tras-recargar-{claro,oscuro}.webp` |
| Inscritos: 24 pegados | `lista-24-{claro,oscuro}.webp`, `…-escritorio-{claro,oscuro}.webp` |
| Inscritos: lista con dudas | `lista-dudas-{claro,oscuro}.webp` |
| Grupos armados | `armar-despues-Armar-6-grupos-{claro,oscuro}.webp` |
| Editar el torneo creado | `punta-editar-{claro,oscuro}.webp` |
| Revisar e iniciar | `punta-revisar-e-iniciar-{claro,oscuro}.webp` |
| Anotar el hoyo 1 | `punta-anotar-{claro,oscuro}.webp` |
| Leaderboard con el hoyo 1 | `punta-leaderboard-{claro,oscuro}.webp`, `…-escritorio-{claro,oscuro}.webp` |
| Repetir desde Mis Torneos | `mis-torneos-repetir-{claro,oscuro}.webp` |
| El torneo repetido | `repetido-{claro,oscuro}.webp` |

**Las capturas oscuras anteriores estaban mal tomadas.** Las del 16 y 17-dic (también las de `2026-12-17-implementado`)
ponían `data-theme` a mano: la barra superior y la inferior, que siguen el tema de la app y no el atributo, salían
claras sobre un cuerpo oscuro. No era un bug de la app. Ahora el helper cambia el tema con el selector «Claro / Oscuro»
del menú, como el usuario, y `e2e/capturas-tema-oscuro.spec.ts` comprueba que las dos barras quedan oscuras.

## Hallazgos

1. **Torneo de invitados: la hoja de inicio promete algo que no pasa.** Con los 24 pegados como lista (sin cuenta), la
   hoja «Iniciar torneo» dice «Sin anotador. Puedes iniciar así: cada jugador anota su tarjeta». Ninguno puede: no
   tienen cuenta. Hay dos caminos, los dos grupo por grupo (6 veces en el escenario A): antes de iniciar, «Elegir» lleva
   a Grupos para poner un anotador en cada uno (la regla acepta al organizador; no probé ese camino en la pantalla); ya
   iniciado, Tarjetas → «Cambiar» → «Tomar la tarjeta», que es lo que hace el test. El texto vive en
   `src/lib/data/tournaments/lista-de-chequeo-de-inicio.ts` (no es zona crítica).
2. **La franja sin señal dice «Los scores se guardarán cuando vuelvas a tener internet»** mientras se agregan
   jugadores en el panel. Los jugadores no se guardan solos: hay que volver a tocar «Agregar». El aviso propio de la
   pantalla («No se agregó ninguno») sí es correcto. Además, sin señal aparece un segundo aviso, «No se pudo
   actualizar · Recarga la página», que sobra.
3. **El aviso «Torneo creado» tapa la lista pegada** al abrir Inscritos (se ve en `lista-dudas-claro.webp`: tapa el
   botón «No, usar lo de antes de la coma»). Se va solo en unos segundos.
4. Ya corregidos por el diseño (vistos en las capturas de hoy): el ícono de la fecha en oscuro se ve; el pie nombra
   la fecha una sola vez («Falta: fecha»); el avatar del colaborador se ve en oscuro.
5. No volví a comprobar: «Volver» desde /planes que pierde el borrador, recargar el segundo paso de un evento sin
   `?draft`, y los ~7 s en «Agregando 24 de 24…» sin señal.

## Lo que quedó fuera y por qué

- **`simulacion-lb-dia-dificil`** sigue rojo por la inscripción del comité (sección Simulaciones). Viene de antes de la misión.
- **Toques que faltan** (de `2026-12-16-crear-torneo-minimo-toques.md`): cancha habitual (2 en A), «próximo
  sábado/domingo» (1 en A y C) y Ryder como opción directa (1 en B). Las metas ya se cumplen; no alcanzaba a hacerlos
  y revisarlos esta noche.
- **Subpantallas del panel** (armar grupos, revisar e iniciar) sin el pulido del diseño; viven en zona crítica.
- Hallazgos 1 a 3: el texto del 1 depende de lo que decida Juanjo (decisión 1: si el organizador anota por defecto,
  el texto cambia con eso); el 2 y el 3 son copy y comportamiento de avisos globales.

## Decisiones para Juanjo

1. **¿El organizador anota por defecto cuando ningún jugador del grupo tiene cuenta?** Recomiendo que sí: hoy un
   torneo de invitados arranca sin nadie anotando y la hoja dice lo contrario.
2. **Texto de la franja sin señal** fuera de la cancha (en el panel): ¿algo neutro como «Sin conexión»?
3. **Copy de «Borrador»** en Mis Torneos (lo dejó la etapa de diseño): la fila «● Borrador» y el rótulo «Borradores
   sin publicar» usan la palabra en dos sentidos en la misma vista.
