// src/lib/data/tournaments/historial-del-cierre.ts
//
// Lleva al historial las rondas que cerró el cierre del torneo, y las que un invitado ya tenía cerradas al reclamar su
// jugador, fuera de la petición que cierra o reclama.

import { guardarRonda, recalcularIndice, rondasCerradasDelJugador, rondasPorGuardar, reportarFallaDelHistorial } from './historial-del-cierre-pasos'

/** Workflow durable (Vercel Workflows): si se corta a mitad, sigue donde quedó. */
export async function historialDelCierre(tournamentId: string, cerradas: string[]): Promise<void> {
  'use workflow'
  await guardarRondasDelCierre(tournamentId, cerradas)
}

/**
 * Las tarjetas que se cerraron cuando el jugador era invitado: no había cuenta a la que guardárselas. Workflow durable,
 * igual que el del cierre: el reclamo no se repite, así que esta es la única oportunidad.
 */
export async function historialDelReclamo(playerId: string): Promise<void> {
  'use workflow'
  await guardarRondasDelReclamo(playerId)
}

/**
 * Una tarjeta que se finalizó pero no llegó al historial. Workflow durable: el cierre del torneo no la recoge (solo
 * toma las que nadie finalizó), así que sin esto la ronda y su diferencial se perdían.
 */
export async function historialDeLaTarjeta(roundId: string): Promise<void> {
  'use workflow'
  await guardarHistorialDeLaTarjeta(roundId)
}

/** Finalizar la llama directo, después de responder y sin reintentos, cuando el workflow no arranca. */
export async function guardarHistorialDeLaTarjeta(roundId: string): Promise<void> {
  await guardarRondas([roundId])
}

/** El reclamo la llama directo, después de responder y sin reintentos, cuando el workflow no arranca. */
export async function guardarRondasDelReclamo(playerId: string): Promise<void> {
  let cerradas: string[]
  try {
    cerradas = await rondasCerradasDelJugador(playerId)
  } catch (e) {
    await reportarFallaDelHistorial(String(e), { playerId }, 'guest-claim.historial')
    return
  }
  await guardarRondas(cerradas)
}

/**
 * Las que cerró el cierre más las que dejó pendientes uno anterior. Si la lectura de las pendientes falla, guarda las
 * que cerró el cierre. El cierre la llama directo, después de responder y sin reintentos, cuando el workflow no arranca.
 */
export async function guardarRondasDelCierre(tournamentId: string, cerradas: string[]): Promise<void> {
  let pendientes = cerradas
  try {
    pendientes = await rondasPorGuardar(tournamentId, cerradas)
  } catch (e) {
    await reportarFallaDelHistorial(String(e), { tournamentId })
  }
  await guardarRondas(pendientes)
}

/**
 * Guarda una ronda a la vez, con la regla de `guardarRondaDeTorneoEnHistorial` para las que el
 * jugador nunca finalizó, y recalcula el índice de sus cuentas antes de pasar a la siguiente. Una
 * ronda que falla se reporta y no corta el resto.
 */
async function guardarRondas(roundIds: string[]): Promise<void> {
  for (const roundId of roundIds) {
    let cuentas: string[]
    try {
      cuentas = await guardarRonda(roundId)
    } catch (e) {
      await reportarFallaDelHistorial(String(e), { roundId })
      continue
    }
    for (const userId of cuentas) {
      try {
        await recalcularIndice(userId)
      } catch (e) {
        await reportarFallaDelHistorial(String(e), { roundId, userId })
      }
    }
  }
}
