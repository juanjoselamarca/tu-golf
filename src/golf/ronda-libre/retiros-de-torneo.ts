// src/golf/ronda-libre/retiros-de-torneo.ts
//
// Jugador o pareja que se retira a mitad de ronda en una tarjeta de TORNEO (LB Open, frente D2). El retiro es el WD
// de la inscripción (#813, `players.status = 'withdrawn'`): sale del ranking y va al pie del en vivo con los golpes
// que ya tiene, sin inventar ninguno. Acá solo se decide QUÉ HOYOS de su tarjeta ya no se esperan.
//
// «Desde el hoyo N» no se guarda: N es el primer hoyo, en orden de juego, sin golpes en su tarjeta. Los anteriores
// están anotados por definición, y desde N la tarjeta queda como está. Así el retirado no frena «Siguiente» ni
// Finalizar, y el cierre no le rellena par. Es la misma forma `jugadorId → desde` de los retiros de la Timba
// (`personalizado/retiro.ts`), para que el paso de hoyo y el cierre los lean con la misma regla.
//
// Bola compartida (la pareja del Padre-Hijo): la pareja está retirada solo si TODOS sus miembros están fuera; con
// uno, el scramble sigue con el otro (decisión de Juanjo, 17-nov, `leaderboard/fuera-del-ranking.ts`).

import { scoreDelHoyo, type ScoresDeTarjeta } from './tarjeta-historica'

/** Primer hoyo sin golpes, en orden de juego; `null` si ya anotó todos (no queda nada que retirar). */
export function desdeDelRetiroEnTorneo(scores: ScoresDeTarjeta | undefined, ordenHoyos: readonly number[]): number | null {
  return ordenHoyos.find(h => scoreDelHoyo(scores ?? {}, h) === undefined) ?? null
}

export interface RetirosDeLaTarjeta {
  /** Jugadores (formatos individuales): id de la tarjeta → hoyo desde el que no juega. */
  jugadores: Record<string, number>
  /** Equipos de bola compartida con todos sus miembros fuera: id del equipo → hoyo desde el que no juega. */
  equipos: Record<string, number>
}

/** Retiros de la tarjeta a partir de quién está fuera del torneo (WD/DQ, por id de tarjeta). */
export function retirosDeLaTarjetaDeTorneo(input: {
  fuera: ReadonlySet<string>
  ordenHoyos: readonly number[]
  jugadores: ReadonlyArray<{ id: string }>
  scores: Readonly<Record<string, ScoresDeTarjeta | undefined>>
  equipos: ReadonlyArray<{ id: string; jugadorIds: readonly string[]; scores: ScoresDeTarjeta }>
}): RetirosDeLaTarjeta {
  const out: RetirosDeLaTarjeta = { jugadores: {}, equipos: {} }
  if (input.fuera.size === 0) return out
  for (const j of input.jugadores) {
    if (!input.fuera.has(j.id)) continue
    const desde = desdeDelRetiroEnTorneo(input.scores[j.id], input.ordenHoyos)
    if (desde != null) out.jugadores[j.id] = desde
  }
  for (const eq of input.equipos) {
    if (eq.jugadorIds.length === 0 || !eq.jugadorIds.every(id => input.fuera.has(id))) continue
    const desde = desdeDelRetiroEnTorneo(eq.scores, input.ordenHoyos)
    if (desde != null) out.equipos[eq.id] = desde
  }
  return out
}
