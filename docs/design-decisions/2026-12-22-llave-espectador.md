# llave-espectador — Decisión de diseño (PR 5b, fase de diseño)

**Fecha:** 2026-12-22
**Origen:** plan `docs/superpowers/plans/2026-12-19-llaves-match-play.md`, PR 5b (vista del espectador de la llave)
**PR:** pendiente (este documento antecede a la implementación)
**Estado:** propuesta. Elige Juanjo.

---

## Problema (1 línea)

El payload `LlaveEnVivo` (PR 5a) ya existe, pero falta la pantalla donde un espectador lee la llave de match play en el
celular. La prueba es esta: ¿entiende en 2 segundos quién va ganando, por cuánto y qué falta?

## Datos usados (regla: solo datos reales)

- **Torneo:** la copa real «LB Ryder Cup 2026» (cerrada, 12 jugadores, 6 matches, 9 hoyos, neto, C.G. Los Leones), leída
  de prod en solo lectura con `scripts/run-sql.mjs` (SELECT) y `evento-en-vivo` en exit 0 antes de cada lectura.
- **Marcadores:** salen del motor real (`cargarRondaLibreEnVivo` → `matchDelGrupoDesdeLaTarjeta`) sobre las tarjetas
  reales, y **no se escribió ningún golpe**. La llave se armó con `armarLlave` (16 lugares con 12 jugadores, así que hay
  4 byes reales).
- **Cruces sin tarjeta real** van «sin empezar» o «por definir».
- **El cruce «en juego»** es un match real cortado en el hoyo 4 («2 UP tras 4»).
- **La siembra** es un orden manual (D2 permite el ajuste manual), porque los índices de la copa no se guardaron
  ordenados para esto.
- **Estados de forma:** en la copa real nadie terminó AS ni hubo walkover ni retiro. La pantalla `estados` los muestra
  con nombres reales, decisiones de forma y un aviso visible que lo dice. La «Final terminada» usa la tarjeta real del
  match 6 como Final de una llave de 2.
- Los datos crudos y los renders con nombres quedan **fuera del repo** (es público), en
  `~/.gstack/projects/juanjoselamarca-tu-golf/designs/llave-espectador-20261222/`.

### Campos que NO están en el payload (dato nuevo si se quieren)

| Campo | Situación |
|---|---|
| Índice del jugador | `LlaveEnVivo` trae solo `nombre` y `siembra`. Ninguna variante lo muestra. |
| Tira hoyo a hoyo de un cruce **decidido** | `decidido` no trae `match`, solo `resultado`. La tira se ve solo en cruces en juego o por cerrar. |
| Hora de salida de un cruce | No existe. El estado sin empezar dice «Sin empezar», sin hora. |
| Fecha por ronda | No existe. El encabezado del estado vacío usa la fecha de inicio del torneo. |

## Lenguaje común a las 3 variantes

- **Fila de cruce**, con el idioma de `MatchPlayCard` y `FilaDelMatchDeLaCopa`:
  - Nombres frente a frente, con la siembra en chico.
  - Estado grande en jerga en el centro: «2 UP», «4&2», «AS».
  - Bajo el estado, el detalle: «tras 4», «Terminado», «Decide el comité».
  - **Quién gana:** el líder o el ganador va en negrita, con un riel de 4 px y fondo `surface-soft`, y el perdedor va
    atenuado. No hay check en la fila (el riel ya lo dice). Los únicos checks son los de los walkover y retiro en la
    pantalla de estados.
- **Tira hoyo a hoyo:** se abre al tocar un cruce en juego y usa los colores canónicos del duelo (`COLORES_DEL_DUELO`).
- **AS al último hoyo (D1):** muestra «AS · Decide el comité» en `status-warn` y **nunca** «ganó».
- **Walkover y retiro:** muestran la palabra en jerga, «del comité», y quién pasa. No muestran marcador.
- **Bye:** «bye · Pasa a Cuartos».
- **Por definir:** lleva un chip punteado (DESIGN 14.4, lo propuesto) que dice «X o Y» si el cruce anterior ya tiene
  sus dos jugadores. Si no, dice «Ganador de Cuartos N».
- **Campeón:** cierra la página. Mientras falta, va como bloque punteado «Se define en la Final». Ya decidido, muestra
  nombre completo, trofeo Lucide y «Ganó la Final 3&2 a …».
- **Estado vacío (condición del PR 7):**
  - Título: «La llave está armada».
  - Detalle: fecha de inicio y «Los 4 mejores índices pasan directo a Cuartos».
  - Debajo, los cruces de la primera ronda en «Sin empezar» o «bye».
- **Nombres:** van con inicial (`nombreConInicial` o `nombresConInicialDelPar`), con espacio duro tras la inicial y a lo
  más 2 líneas.

## Variantes consideradas

### Variante A — Pestañas por ronda

- **Navegación:** pestañas Octavos / Cuartos / Semifinal / Final (DESIGN 14.5: 44 px, activa en `--brand-on-bg` con
  subrayado de 2 px).
- **Pestaña inicial:** la ronda con partidos en juego, marcada con un punto verde.
- **Resumen de la ronda:** «6 de 8 definidos · 1 en juego».
- **Orden:** en juego, luego terminados, luego sin empezar y al final los byes.
- **Bajo cada cruce:** una fila de enlace de 44 px que dice «X pasa a Cuartos · vs Y — Ver», que es el camino al título
  sin árbol.
- **Renders:** `A-octavos-oscuro.png`, `A-cuartos-oscuro.png`, `A-octavos-claro.png`, `A-cuartos-claro.png`.

### Variante B — Lista continua con anclas

- **Navegación:** las rondas van en una sola página, con chips-ancla pegajosos arriba.
- **Fila:** los dos jugadores apilados (estilo cuadro de lista) y el estado a la derecha.
- **Orden:** el de la llave («Octavos 1…8»), así que se lee el cuadro tal cual.
- **Renders:** `B-octavos-oscuro.png`, `B-cuartos-oscuro.png`.

### Variante C — Sigue a un jugador

- **Arriba:** un selector «Sigues a …».
- **Su camino al título**, como línea de tiempo vertical:
  - Rondas jugadas: «Ganó 4&2».
  - Siguiente ronda: «vs [rival] · Sin empezar».
  - Rondas futuras: «vs el ganador de …», con la etiqueta «Si sigue ganando».
- **Debajo:** «Ahora · Octavos», con los cruces de la ronda actual.
- **Renders:** `C-jugador-oscuro.png` y `C-elegir-oscuro.png` (el selector abierto).

Los estados especiales y el vacío son comunes: `estados-{oscuro,claro}.png` y `antes-{oscuro,claro}.png`.

## Evaluación objetiva

| Criterio | A | B | C |
|---|---|---|---|
| Escala tipográfica DESIGN (40/28/24/18/16/14/13), ≤3 tamaños por bloque | ✅ | ✅ | ✅ |
| Touch ≥44 px (medido en el render: 0 bajo 44) | ✅ | ✅ | ✅ |
| WCAG AA compositado (claro: text-3 4.62, oro 4.83, warn 4.80; oscuro ≥5.6) | ✅ | ✅ | ✅ |
| Lenguaje de `MatchPlayCard` y `FilaDelMatchDeLaCopa` (frente a frente, estado grande) | ✅ | ⚠️ apilado | ✅ |
| «Quién gana, por cuánto, qué falta» en 2 s | ✅ | ✅ | ⚠️ solo para un jugador |
| Escala a 32 o 64 jugadores | ✅ (una ronda a la vez) | ❌ (página muy larga) | ✅ |
| Camino al título sin árbol horizontal | ✅ fila de enlace | ⚠️ implícito en el orden | ✅ explícito |
| Costo de implementación sobre el payload actual | bajo | bajo | medio (selector y persistencia) |

## Recomendación

**Variante A (pestañas por ronda)** como vista base, y C («sigue a un jugador») como agregado posterior. Las razones:

1. **Es la única que escala.** Una copa de 32 o 64 jugadores en B es un scroll interminable. En A sigue siendo una
   ronda por pantalla.
2. **Contesta la prueba de 2 segundos para la ronda viva.**
   - Abre en la ronda en juego.
   - Pone arriba los cruces en juego.
   - El resumen dice cuántos faltan.
3. **Reutiliza el idioma ya validado** de `MatchPlayCard` y de la vista espectador del match play (la referencia del
   producto). B rompe el frente a frente.
4. **C es el mejor gancho para familiares y amigos de un jugador, pero no sirve como vista general.** Cabe después como
   «Seguir a…» dentro de A, sin cambiar el payload: `siguienteCruce` y `filasDeLaLlave` alcanzan.

## Pendientes para la implementación (PR 5b)

- Pestaña inicial: la de la ronda con `en_juego` o `por_cerrar`. Si no hay ninguna, la primera ronda no decidida.
- La tira de un cruce decidido no se muestra (dato nuevo). Si se quiere, `decidido` debe traer `match`.
- AS cerrado sin decisión (`sin_terminar`) y AS al último hoyo (`por_cerrar`, con `lider: null`) muestran «Decide el
  comité», nunca «ganó».
- Revisión visual con `revisor-fable` (pantalla nueva de espectador).

## Lecciones / patrón reutilizable

- En las filas frente a frente a 390 px, el centro va a 72 px y los nombres con inicial y espacio duro, para que la
  inicial no quede sola en una línea.
- «Por definir» se muestra como «X o Y» cuando ya se conocen los dos. Es más concreto que «Ganador de Octavos 2» y no
  inventa nada.
