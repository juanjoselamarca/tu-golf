// El toast del retiro (WD/DQ) en un torneo con llave (requisito del 4b para el PR 6 de las llaves): además de marcar al
// jugador, el retiro le dio el match al rival, o el rival pasa cuando exista, o lo decide el comité. Lo dice la
// respuesta de /api/game (`llave`, `efectoDelRetiroEnLaLlave`); sin ella, el toast de siempre.

import type { EfectoDelRetiroEnLaLlave } from '@/golf/torneo/llave'

export interface ToastDelRetiro {
  tipo: 'success' | 'warning'
  titulo: string
  texto: string
}

/** `nombreDe`: `players.id` → nombre (el del rival). `titulo`: «Jugador retirado (WD)» o «Jugador descalificado (DQ)». */
export function toastDelRetiro(
  titulo: string,
  textoDeSiempre: string,
  llave: EfectoDelRetiroEnLaLlave | null | undefined,
  nombreDe: (id: string) => string,
): ToastDelRetiro {
  if (!llave) return { tipo: 'success', titulo, texto: textoDeSiempre }
  switch (llave.efecto) {
    case 'adjudicado': return { tipo: 'success', titulo, texto: `${nombreDe(llave.rival)} pasa por ${llave.decision}.` }
    case 'espera_rival': return { tipo: 'success', titulo, texto: 'Su próximo rival pasa por walkover.' }
    case 'al_comite': return { tipo: 'warning', titulo, texto: 'Decide su match en la pestaña Llave.' }
  }
}
