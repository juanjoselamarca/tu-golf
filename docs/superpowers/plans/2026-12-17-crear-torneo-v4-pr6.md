# PR 6 — Cancha con varios recorridos (pantalla 11) · plan detallado

> Sección «PR 6» de `2026-12-17-crear-torneo-v4.md`; mockup `docs/design-decisions/img/2026-12-17-crear-torneo-v4/v4-11.png`.

## Lo que hay en la base (verificado el 18-dic, solo lectura)

- Un club de varios recorridos aparece DOS veces en `courses`:
  1. **Fichas FedeGolf** (`fuente = 'fedegolf'`, mismo `fedegolf_club_id`), cada una una cancha de 18 hoyos completa,
     con hoyos y tees, partida en VARONES / DAMAS. En Rocas (club 17): «Antigua», «Nueva» y las 6 combinaciones
     ordenadas de los nueves Azul, Blanca y Roja («Azul - Blanca», «Blanca - Azul», …). En Brisas (club 16): las 6 de
     Este, Norte y Sur. En Marbella (club 20): solo 3 («Andes Pro - Pacifico Norte», «Pacifico Norte - Sur»,
     «Pacifico Sur - Andes Pro»), con el segundo nueve abreviado en una.
  2. **Modelo de recorridos** (`parent_id`, `loop_nombre`): padre manual de 27 h sin hoyos + hijos de 9 h sin tees
     (`golfcourseapi`). Es el que usa ronda libre (`rondas_libres.recorridos`, `tees-de-recorridos.ts`).
- `tournaments` y `tournament_rounds` **no tienen** columna de recorridos (`aptitud-torneo.ts`,
  `MENSAJE_ELEGIR_COMBINACION_ARMADA`). El motor del torneo (handicap, tarjeta, leaderboard) lee una `course_id` con
  sus 18 hoyos y tees: funciona entero con una ficha FedeGolf combinada (ya hubo un torneo en «Brisas - Norte - Sur»).

## Decisión

El torneo combina dos nueves eligiendo la **ficha FedeGolf de esa combinación** (Front = primer nueve del nombre,
Back = segundo). No se inventa modelo ni columna: el paso muestra solo combinaciones que existen como ficha; las que no
existen quedan deshabilitadas. La lógica de ronda libre (combinaciones no ordenadas + tees `<color>_<rec>_<rec>`) es
de OTRO modelo (hijos de 9 h sin tees) y el torneo no puede usarla: no se reutiliza ni se copia.

## Pasos

- [x] Ordenar `CourseSelector.tsx` (971 → 224) sin cambio de comportamiento, commit propio.
- [ ] `src/golf/courses/recorridos-del-club.ts` (puro, TDD): de las fichas del catálogo saca, para el club de la
      cancha elegida, las canchas de 18 («Antigua», «Nueva»), los nueves (si las combinaciones forman un conjunto
      limpio: cada nueve en ≥ 2 combinaciones) y las combinaciones ordenadas; resuelve la ficha de una elección y qué
      Back 9 existe para cada Front 9. Si el conjunto no es limpio (Marbella), las combinaciones se ofrecen como
      canchas sueltas con su nombre.
- [ ] `CourseOption` suma `fuente` y `fedegolfClubId` (`fetchDatosDelNuevoTorneo`).
- [ ] `PasoCancha`: tarjeta del club con «N recorridos»; «Cancha» (canchas de 18 + «Combinar»); con «Combinar»,
      «Front 9 · Out · recorrido» y «Back 9 · In · recorrido» con bandera; nota «… son nombres de recorrido, no de
      tee». Con 9 hoyos y «Combinar», una sola fila «Recorrido» (el nueve que se juega) y sin «¿Qué nueve?».
- [ ] `CourseSelector` con `elegirClub` (solo torneo): tocar un club de varios recorridos elige su primera ficha
      y el paso muestra las opciones (como el mockup: se elige el club, después la cancha). Ronda libre sin cambio.
- [ ] Tests de la lógica y de la UI; e2e de crear un torneo en Rocas con dos nueves combinados.
- [ ] Capturas 390 px claro/oscuro junto a `v4-11.png`; toques iguales o menores.
