// src/lib/data/tournaments/recalculate-indices.ts
//
// Recalculates, outside the request, the Índice and level of the players who lost history cards when a tournament was
// deleted. Same steps as the closing (`historial-del-cierre`): each player retries on its own for minutes.

import { recalcularIndice, reportarFallaDelHistorial } from './historial-del-cierre-pasos'

/** Durable workflow (Vercel Workflows): if it gets cut midway, it resumes where it was. */
export async function recalculateIndicesWorkflow(tournamentId: string, userIds: string[]): Promise<void> {
  'use workflow'
  await recalculateIndices(tournamentId, userIds)
}

/** One player at a time; a failure is reported and does not stop the rest. Called directly, without retries, when the workflow does not start. */
export async function recalculateIndices(tournamentId: string, userIds: string[]): Promise<void> {
  for (const userId of userIds) {
    try {
      await recalcularIndice(userId)
    } catch (e) {
      await reportarFallaDelHistorial(String(e), { tournamentId, userId }, 'torneo.indice-tras-borrado')
    }
  }
}
