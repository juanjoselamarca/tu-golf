# Prueba 1° del LB Open — en la mesa, con guion

Ensayo completo del jueves 10-dic (Los Leones), en prod, con los celulares de 5 personas y unos 90 minutos.
Todos los golpes vienen de este guion y los resultados esperados están calculados de antemano por un oráculo
independiente (`e2e/helpers/simulacion-lb/oraculo.ts`, que no usa el código de la app). **Si un número de la
pantalla no cuadra con este guion, es un bug:** foto + anotarlo en `docs/BUGS_LB_OPEN.md`.

Antes de empezar: #994 en main y prod promovida (`npm run promover`, Max o Juanjo).
Al terminar: borrar los dos torneos de prueba desde el panel.

## Quién es quién

| Persona | Con su cuenta, juega como | Anota en el Ryder | Anota en el Padre-Hijo |
|---|---|---|---|
| **A (Juanjo)** | Organizador + Tomás (junior) | M1 | Salida 1 |
| **B** | Pedro (senior) | M2 | — |
| **C** | Cata (junior, dama) | M3 y M4 juntos | Salida 2 |
| **D** | Vicente (junior) | M5 | Salida 3 |
| **E** | Rodrigo (senior) | M6 | — |

Los demás jugadores los inscribe A como invitados. La Salida 4 del Padre-Hijo no tiene anotador en la mesa: la anota
A desde el panel (es la prueba del scoring del organizador). Cada persona inscribe **el índice y el tee de su
personaje**, no el suyo.

| Jugador | Índice | Tee | | Jugador | Índice | Tee |
|---|---|---|---|---|---|---|
| Tomás (J) | 2,1 | Azul | | Juan (S) | 5,5 | Azul |
| Benja (J) | 8,4 | Blanco | | Pedro (S) | 10,2 | Blanco |
| Cata (J, dama) | 12,0 | Rojo | | María (S, dama) | 15,3 | Rojo |
| Nico (J) | 0,0 | Negras | | Andrés (S) | 21,0 | Blanco |
| Vicente (J) | 18,7 | Blanco | | Felipe (S) | 3,0 | Azul |
| Martín (J) | 22,0 | Blanco | | Rodrigo (S) | 27,5 | Blanco |
| Diego (solo PH) | 24,0 | Blanco | | Ignacio (solo PH) | 19,0 | Azul |
| Sofía (solo PH, dama) | 30,0 | Rojo | | Cristián (solo PH) | 7,0 | Blanco |

## Etapa 0 — Crear el evento (A, en el PC)

Nuevo torneo → **«Evento de dos formatos»** → nombre «PRUEBA LB Open».
1. Torneo 1: «PRUEBA Ryder», 10-dic, Los Leones, **Hoyos 1-9**, Match Play, Neto, Por equipos (copa) Junior / Senior.
2. Al crearlo, el segundo arranca solo con cancha y fecha: «PRUEBA Padre-Hijo», Scramble, Neto, **Hoyos 10-18**.

En **cada** torneo: invita a Max en **Admins** del borrador antes de tocar **Crear torneo**. Si se te pasó, queda la
red de seguridad: en el panel del torneo, pestaña **Preparar** → **Administradores** → **Invitar administrador**.

✅ Pasa si: los dos quedan unidos (una sola portada), Mis Torneos muestra **una** tarjeta del evento y en Preparar →
Administradores de cada torneo aparecen Juanjo (Dueño) y Max.

## Etapa 1 — Inscripción

Como el jueves (decisión 4-dic): **A inscribe a todos** desde el panel, «Agregar jugador», con índice, tee y lado.
B, C, D y E van en la pestaña «Buscar» (su nombre); el resto en «A mano». No usar «Varios»: no pide tee ni lado.
Si la búsqueda no encuentra a alguien, la hoja lo dice («Nadie con cuenta se llama…») y se agrega en «A mano».
En el Padre-Hijo se vuelve a agregar a cada uno (no se traen del Ryder).
✅ Pasa si: cada inscrito muestra su tee (ninguno «Elegir tee», tampoco los con cuenta), el HCP se ve **de los 9 hoyos
que se juegan** (rótulo «HCP · 9 hoyos»; decisión 8-dic: nunca el de 18 ni el de 18 partido en 2) y las damas quedan
en «Rojo · Damas».

HCP esperado de cada uno (Ryder = ida 1-9 · Padre-Hijo = vuelta 10-18): Tomás 2·2 · Benja 5·4 · Cata 8·8 · Nico 2·1 ·
Vicente 11·10 · Martín 13·12 (con índice 22,0) · Juan 4·4 · Pedro 6·6 · María 10·10 · Andrés 12·12 · Felipe 3·2 ·
Rodrigo 16·16 · Diego 14·14 · Sofía 19·19 · Ignacio 12·12 · Cristián 4·4. Rojo (damas) no tiene rating publicado de
cada nueve: la app usa la mitad del de 18 (aproximación conocida, LB-26).

## Etapa 2 — Armado (A)

**Ryder** — matches (junior vs senior), salidas y anotador:

| Match | Junior | Senior | Vale | Salida | Anotador |
|---|---|---|---|---|---|
| M1 Capitanes | Tomás | Juan | **2** | 08:00 | A |
| M2 | Benja | Pedro | 1 | 08:10 | B |
| M3 | Cata | María | 1 | 08:20 | C |
| M4 | Nico | Andrés | 1 | 08:20 (con M3) | C |
| M5 | Vicente | Felipe | 1 | 08:30 | D |
| M6 | Martín | Rodrigo | 1 | 08:40 | E |

**Padre-Hijo** — parejas (HCP del comité donde dice, **ya a 9 hoyos**: se escribe en «HCP pareja · 9 hoyos» y se
juega tal cual; el resto lo calcula la app con 35/15 sobre la vuelta):

| Pareja | Hijo + padre | HCP comité | Salida | Anota |
|---|---|---|---|---|
| P1 | Tomás + Juan | **3** (calculado 1) | 1 | A |
| P2 | Benja + Pedro | calculado | 1 | A |
| P3 | Cata + María | **5** (calculado 4) | 2 | C |
| P4 | Nico + Andrés | calculado | 2 | C |
| P5 | Vicente + Felipe | calculado | 3 | D |
| P6 | Martín + Rodrigo | **6** (calculado 7) | 3 | D |
| P7 | Diego + Ignacio | calculado | 4 | A (panel) |
| P8 | Sofía + Cristián | **7** (calculado 4) | 4 | A (panel) |

✅ Pasa si: cada match tiene **un solo** anotador y M3+M4 se anotan en una misma pantalla.

## Etapa 3 — Ryder en juego (hoyos 1-9)

Cada anotador entra con «Soy anotador» y anota hoyo por hoyo. Antes de empezar, revisar los golpes que muestra la app:

| Match | Recibe | Golpes en los hoyos |
|---|---|---|
| M1 | Juan | 4 y 7 |
| M2 | Pedro | 4 |
| M3 | María | 4 y 7 |
| M4 | Andrés | todos (2 en el 4) |
| M5 | Vicente | todos menos el 6 |
| M6 | Rodrigo | 4, 7 y 9 |

Golpes gross a anotar (junior / senior). «Concede» = el hoyo se da, no se anota golpe.

| Hoyo | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | **Resultado** |
|---|---|---|---|---|---|---|---|---|---|---|
| M1 Tomás | 4 | 4 | 3 | 5 | 4 | 3 | 4 | 4 | 4 | **Junior 1 UP** (llega al 9) |
| M1 Juan | 4 | 5 | 3 | 5 | 5 | 3 | 4 | 4 | 5 | |
| M2 Benja | 3 | 3 | 2 | 4 | 4 | 3 | — | — | — | **Junior 4&3** (termina en el 6) |
| M2 Pedro | 5 | 5 | 4 | 6 | 4 | 3 | — | — | — | |
| M3 Cata | 5 | 4 | 4 | 6 | 4 | 3 | 5 | 4 | 6 | **AS** (empate) |
| M3 María | 5 | 5 | 4 | 6 | 5 | 3 | 5 | 4 | 6 | |
| M4 Nico | 4 | concede | 3 | 5 | 4 | 3 | — | — | — | **Senior 4&3** (termina en el 6) |
| M4 Andrés | 5 | gana | 3 | 6 | 5 | 3 | — | — | — | |
| M5 Vicente | 6 | 5 | 4 | 7 | 5 | 4 | 6 | — | — | **Senior 4&2** (termina en el 7) |
| M5 Felipe | 4 | 4 | 3 | 5 | 4 | 3 | 4 | — | — | |
| M6 Martín | 5 | 5 | 4 | 6 | 5 | 4 | 5 | — | — | **Junior 3&2** (termina en el 7) |
| M6 Rodrigo | 6 | 6 | 4 | 7 | 6 | 4 | 6 | — | — | |

**Copa final esperada: Junior 4½ — Senior 2½** (M1 vale 2; el AS de M3 da ½ a cada lado).

✅ Pasa si: cada match termina en el hoyo de la tabla con ese resultado, la copa da 4½–2½ y alguien **sin cuenta**
(link de la portada en incógnito) ve la copa en vivo mientras se juega.

### Si un match no se juega o alguien abandona

Se resuelve en la tarjeta, sin botón especial:

1. El anotador del match toca **«Gana el hoyo»** al lado que sigue y confirma con el segundo toque («Toca otra vez»),
   en cada hoyo que falta.
2. Sigue hasta que el match quede decidido: se cierra solo.
3. Si no se jugó ningún hoyo, son 5 hoyos, dos toques cada uno: queda **5&4**.
4. Si el anotador no está, lo hace el organizador: en la torre de **En juego**, **«Tomar la tarjeta»** y después
   **«Anotar»**. Mismos pasos 1 a 3.
5. Al final, **«Finalizar»**.

El comité no tiene botón de WD (retiro): no lo ofrezcas.

## Etapa 4 — Paso al Padre-Hijo

✅ Pasa si: al terminar el Ryder la portada lleva sola al Padre-Hijo, con la misma gente y sin volver a inscribirse.

## Etapa 5 — Padre-Hijo en juego (hoyos 10-18)

Un score por pareja (gross del scramble):

| Hoyo | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | Gross | HCP juego (9 h) | **Neto** |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| P1 | 4 | 3 | 4 | 4 | 3 | 4 | 4 | 5 | 5 | 36 | 3 | **33** |
| P2 | 4 | 3 | 4 | 4 | 3 | 4 | 4 | 5 | 5 | 36 | 2 | **34** |
| P3 | 5 | 3 | 4 | 5 | 3 | 4 | 4 | 5 | 5 | 38 | 5 | **33** |
| P4 | 4 | 3 | 4 | 4 | 3 | 4 | 5 | 5 | 6 | 38 | 2 | **36** |
| P5 | 5 | 4 | 4 | 4 | 3 | 5 | 4 | 5 | 5 | 39 | 2 | **37** |
| P6 | 5 | 4 | 5 | 5 | 3 | 4 | 5 | 6 | 5 | 42 | 6 | **36** |
| P7 | 5 | 4 | 5 | 5 | 4 | 5 | 5 | 6 | 6 | 45 | 6 | **39** |
| P8 | 6 | 4 | 5 | 5 | 4 | 5 | 5 | 6 | 6 | 46 | 7 | **39** |

HCP de la pareja visible (9 hoyos, el mismo que se juega): P1 3 · P2 2 · P3 5 · P4 2 · P5 2 · P6 6 · P7 6 · P8 7.
En vivo, el neto de cada pareja descuenta cada golpe al jugar el hoyo donde lo recibe (desde el 28-dic-2026; el día del evento descontaba el HCP completo desde el hoyo 10, #1028); el resultado final es el de la tabla.

**Leaderboard esperado:** 1° P3 (33) · 2° P1 (33) · 3° P2 (34) · 4° P6 (36) · 5° P4 (36) · 6° P5 (37) · 7° P8 (39) ·
8° P7 (39). Los empates se rompen por los últimos 6 hoyos: P3 sobre P1, P6 sobre P4 y P8 sobre P7.

✅ Pasa si: el leaderboard queda exactamente en ese orden, con esos netos.

## Etapa 6 — Día difícil (durante las etapas 3 y 5)

| Qué se hace | Quién | Pasa si |
|---|---|---|
| En M5 hoyo 2, anotar **9** a Vicente y corregirlo a 5 | D | El match vuelve a su estado y termina Senior 4&2 |
| Modo avión en los hoyos 3 a 5 de M6; quitarlo en el 6 | E | Los hoyos se guardan solos al volver la señal, sin perder ninguno |
| Cerrar la app a mitad de M2 y volver a abrirla | B | Vuelve a la misma tarjeta con lo anotado |
| En M3 hoyo 9, anotar **7** a María y finalizar (da Junior 1 UP). A **reabre solo esa tarjeta** desde el panel y C corrige a 6 | A y C | M3 vuelve a AS, la copa vuelve a 4½–2½ y los otros matches no se tocan |
| Alguien que no es anotador entra a «Soy anotador» | B | La app le dice que no tiene tarjeta, no lo devuelve a la portada en silencio |

## Etapa 7 — Cierre (A)

Cerrar los dos torneos desde el panel.
✅ Pasa si: los resultados finales coinciden con este guion, el link para WhatsApp abre la portada con la copa y el
leaderboard, y la portada ya no ofrece anotar.

## Resultado de la prueba

| Etapa | ¿Pasó? | Bugs (LB-…) |
|---|---|---|
| 0 Crear el evento | | |
| 1 Inscripción | | |
| 2 Armado | | |
| 3 Ryder | | |
| 4 Paso al Padre-Hijo | | |
| 5 Padre-Hijo | | |
| 6 Día difícil | | |
| 7 Cierre | | |
