# Crear un torneo en el mínimo de toques — el flujo completo

**Fecha:** 2026-12-16 · **Misión:** `docs/superpowers/specs/2026-12-16-mision-crear-torneo.md` (etapa 1 de 4)

Este documento manda sobre el flujo: qué pantallas hay, qué se deduce, qué viene por defecto, qué se pliega y por qué
existe cada toque que queda. La etapa 3 (diseño) lo viste y la etapa 4 lo comprueba. Si un cambio agrega un toque, tiene
que agregar su razón en la tabla.

## Dónde quedamos

Contado por `e2e/crear-torneo-toques.spec.ts` en la app local. El techo del spec es el número de la última columna.

| Escenario | Partida | Tras inscritos y grupos | Ahora | Meta |
|---|---|---|---|---|
| A. Individual de 24, grupos armados (igual con 100) | 69 | 13 | **11** | 12 |
| B. Evento: Ryder de 16 + parejas de 16 | 59 | 30 | **26** | 30 |
| C. Repetir un torneo con los mismos 24 | 66 | 8 | **6** | 6 |

**Lo que el número no dice:** el nombre no cuenta porque el cursor ya está ahí. En iPhone el cursor puede quedar puesto
sin que suba el teclado; en ese caso hay que tocar el campo, A cuesta 12 y B hasta 3 más. No está probado en un iPhone.

## Las pantallas

```
Mis Torneos ──Crear torneo──▶ Editor ──Crear torneo──▶ Panel · Inscritos ──Armar──▶ Listo para iniciar
     │                          │  └─ Evento de dos torneos (en la misma página)
     │                          └─ Repetir o usar plantilla ──▶ otras formas ──▶ Editor
     └──Repetir (en cada torneo)──▶ Editor ya lleno, sin fecha
```

1. **Mis Torneos.** «Crear torneo» y, en cada torneo, «Repetir».
2. **Editor.** Abre directo, con el cursor en el nombre. No hay pantalla previa que pregunte cómo empezar.
3. **Panel, en Inscritos.** Se pega la lista o se traen los jugadores de otro torneo. El botón que arma los grupos está
   en la misma pestaña (etapa 2, #1143, #1145 y #1146).
4. **Evento de dos torneos.** El mismo editor dos veces; al crear el segundo se llega a la casa del evento.

## Cada toque que queda, con su razón

### A. Individual (11)

| # | Toque | Por qué no se puede sacar |
|---|---|---|
| 1 | Crear torneo | Es la intención. |
| – | Nombre | No cuenta: el cursor ya está ahí. |
| 2–3 | Fecha (abrir y elegir el día) | Solo la sabe el organizador. Adivinarla produce torneos con fecha equivocada. |
| 4 | Gross o Neto | Decisión de Juanjo: se elige siempre. |
| 5–6 | Buscar la cancha y elegirla | Con una cancha habitual se podría proponer (ver «Lo que falta»). |
| 7 | Crear torneo | Confirma. |
| 8 | Pegar la lista | Es el dato. |
| 9 | Tee de toda la lista | Cambia el hándicap de todos: no se adivina. |
| 10 | Agregar | Se ve lo entendido antes de guardar. |
| 11 | Armar los grupos | Un toque, con horas. |

### B. Evento (26)

| Tramo | Toques | Detalle |
|---|---|---|
| Abrir el evento | 4 | Crear torneo, Evento de dos torneos, nombre del evento, seguir |
| Ryder | 10 | fecha (2), Match Play, Neto, por equipos, los dos nombres, cancha (2), crear |
| Parejas | 3 | Scramble, Neto, crear. Cancha y fecha vienen del primero |
| Inscribir el Ryder | 5 | entrar, pegar, tee, agregar, armar matches |
| Inscribir las parejas | 4 | volver al evento, entrar, traer los 16, armar parejas |

### C. Repetir (6)

Repetir, fecha (2), crear, traer los 24, armar. Todo lo demás viene del torneo anterior.

## Qué se deduce

- **Al repetir:** nombre, formato, modo, cancha, categorías, tees, premios e inscripción. La fecha no: queda vacía y el
  editor la pide.
- **Segundo torneo de un evento:** cancha y fecha del primero.
- **Jugadores:** de otro torneo del mismo evento, del que se repitió o de los últimos.
- **El borrador:** si ya hay uno en blanco, «Crear torneo» lo reutiliza. Entrar a mirar no llena Mis Torneos de borradores.

## Qué viene por defecto, visible y editable

Stroke Play, una ronda de 18 hoyos, una categoría General, tee por jugador, inscripción con código, sin premios.

## Qué se pliega o se mueve (nada se elimina)

| Cosa | Antes | Ahora |
|---|---|---|
| «Empezar desde cero» | Pantalla previa obligatoria | El editor abre así |
| Plantillas, duplicar, retomar un borrador | Pantalla previa | «Repetir o usar plantilla», arriba del editor; con «Volver al torneo» |
| Evento de dos torneos | Pantalla previa | Fila arriba del editor; el nombre se escribe ahí mismo |
| Asistente IA | Lo primero del editor | Al final y cerrado |

## Casos que tienen que seguir funcionando

- Un borrador de antes abre con sus datos y sin las otras formas de empezar. Lo prueba el spec de toques.
- `?draft=<id>` sigue abriendo ese borrador; un torneo viejo se repite con `?repetir=<id>`.
- Si el arranque falla, aparece la pantalla de formas de empezar con el error. Nunca queda una carga eterna.
- Los borradores muestran su nombre en Mis Torneos. Antes todos decían «Borrador sin nombre».

## Lo que falta

| Qué | Ahorra | Por qué no está |
|---|---|---|
| Modo sin elegir al abrir | 0 (evita un Gross por descuido) | Hoy Gross viene marcado. Es decisión tomada y pendiente de construir |
| Orden: qué torneo, cancha, cómo juegan, «Más opciones» plegado | 0 toques, menos scroll | Siguiente PR |
| Proponer la cancha habitual del organizador | 2 en A | Tiene que verse que es una propuesta |
| Próximo sábado y domingo como opciones de un toque | 1 en A y en C | Vive en `QueTorneoSection`, con un PR de Max abierto |
| «Copa por equipos (Ryder)» como opción directa | 1 en B | Vive en `ComoJueganSection`, con un PR de Max abierto |
