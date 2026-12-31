// src/lib/data/tournaments/reintentar-historial.ts
//
// La tarjeta se finalizó, pero sus totales o su historial no se pudieron guardar: se reintenta aparte, sin que el
// jugador espere ni tenga que hacer nada.

import { after } from 'next/server'
import { start } from 'workflow/api'
import { captureError } from '@/lib/error-tracking'
import { guardarHistorialDeLaTarjeta, historialDeLaTarjeta } from './historial-del-cierre'

/** No lanza: la tarjeta ya está cerrada. Repetirlo es seguro, la fila del historial se corrige en vez de duplicarse. */
export async function reintentarHistorialDeLaTarjeta(roundId: string): Promise<void> {
  await start(historialDeLaTarjeta, [roundId]).catch((e: unknown) => {
    void captureError(e, { context: 'torneo.historial-tarjeta', meta: { roundId } })
    try {
      after(() => guardarHistorialDeLaTarjeta(roundId))
    } catch (err) {
      void captureError(err, { context: 'torneo.historial-tarjeta', meta: { roundId } })
    }
  })
}
