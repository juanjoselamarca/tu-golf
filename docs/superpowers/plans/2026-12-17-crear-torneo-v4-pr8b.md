# PR 8b — Equipos propuestos con HCP (pantalla 12) · plan detallado

> Parte del plan maestro `2026-12-17-crear-torneo-v4.md` (PR 8 dejó fuera la pantalla 12). Mockup: `v4-12.png`.

## Qué hay hoy en main (formatos de equipo, al cerrar la inscripción)
- Copa (match play): pantalla 7 completa (PR 8, `MatchesPropuestos`).
- Scramble, foursome, mejor bola: NO hay pantalla de propuesta. La fila «Equipos y anotadores» lleva a la pestaña
  Grupos; en Inscritos, `ArmarGrupos` ofrece «Armar N parejas» (sin ver con quién ni con qué HCP) y, ya armadas, el
  trío del PR 9 (`TrioDeParejas`, escribe al tocar «Sumarlo a un equipo de 3»).
- El HCP de equipo existe solo para grupos ya creados (`handicapsDeLasParejas`, GET `/parejas/handicap`).

## Qué falta (diferencias con v4-12)
1. Pantalla «Equipos» a pantalla completa: aviso, columna HCP, cada equipo con sus jugadores y su HCP del motor.
2. Con número impar en Scramble de parejas: fila «Sin pareja» y la pregunta del trío dentro de la propuesta;
   «Usar estos equipos» queda gris hasta elegir.
3. «Usar estos equipos» escribe exactamente la propuesta (huella, relectura y comparación antes de escribir).

## Diseño
- [ ] `src/golf/torneo/armado-de-matches.ts`: se extrae `salidasDeLaPropuesta` (horas a los sin hora + un anotador por
      salida) de `propuestaDeMatches`; la usan matches y equipos (una cuenta para las dos pantallas).
- [ ] `hooks/propuestaDeEquipos.ts` (puro, TDD): `propuestaDeEquipos(players, grupos, tournament, horario, eleccion)`
      corre `planDeGrupos` (orden de lista, el mismo default de «Armar parejas») + el trío (`parejaParaElTrio` sobre
      las parejas propuestas, `puedeRecibirAlTercero`) + `salidasDeLaPropuesta`. Devuelve equipos, el sin pareja y si
      la pregunta del trío aplica. `huellaDeLosEquipos`.
- [ ] `useArmadoRapido.armarGrupos` recibe `propuesta?: { huella, trio }`: relee, recalcula con la misma función y,
      si la huella no calza, «La lista cambió» sin escribir. El plan que escribe es el de la propuesta (con el trío).
- [ ] HCP del equipo = motor: `handicapsDeEquiposPropuestos` en `handicap-de-parejas.ts` (mismo
      `handicapsDeEquipoDelGrupo` que el inicio) y POST `/api/torneos/[slug]/parejas/handicap/propuesta`
      `{ equipos: string[][] }`. Solo bola compartida (scramble, foursome…): en mejor bola cada uno juega con el suyo
      y la columna no va.
- [ ] Vista: `PantallaDePropuesta` (cáscara común extraída de `MatchesPropuestos`: cabecera, nota, pie) +
      `EquiposPropuestos`. El trío reusa `TrioDeParejas` partido en aviso y pregunta (sin duplicar copy ni lógica).
- [ ] Panel: `usePropuestaDeEquipos` alimenta `propuestos` de «Para jugar» y la fila abre la pantalla (mismo
      `useVerLaPropuesta`/`irALaFila`).
- [ ] Tests: unidad (propuesta, huella, trío, filas), datos (HCP de propuestos), componente, e2e de scramble de
      parejas con 8 y 7 inscritos (base de pruebas). Toques y punta a punta en verde.
