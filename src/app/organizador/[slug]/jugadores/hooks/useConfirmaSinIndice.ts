'use client'

// Agregar a alguien sin índice (ni HCP) es válido —el comité lo escribe después en la lista— pero no puede pasar
// sin darse cuenta: en el ensayo del LB Open (7-dic) un toque que no llegó al campo dejó a un jugador inscrito con
// «--» y nadie lo vio hasta la fila. El primer «Agregar» sin el dato no inscribe: avisa y pide confirmarlo; el
// segundo, sobre el mismo jugador, sí. Qué cuenta como «falta» es la fuente única `sinIndiceEnNingunaParte` (la
// misma que marca «Falta índice o HCP» en la fila).

import { useState } from 'react'
import { sinIndiceEnNingunaParte } from '@/golf/core/compute-player-course-hcp'

interface Args {
  /** Lo que se inscribiría (`handicap_at_registration`) y el índice del perfil, si tiene cuenta. */
  inscrito: number | null
  indiceDelPerfil: number | null
  hcpCalcMode: string | null | undefined
  /** Quién se agrega (nombre del invitado o id del perfil): cambiar de jugador vuelve a pedir la confirmación. */
  jugador: string
}

export function useConfirmaSinIndice({ inscrito, indiceDelPerfil, hcpCalcMode, jugador }: Args) {
  const [confirmadoPara, setConfirmadoPara] = useState<string | null>(null)
  const falta = sinIndiceEnNingunaParte({ handicap_at_registration: inscrito, profiles: { indice: indiceDelPerfil } }, hcpCalcMode)
  const pidiendo = falta && confirmadoPara === jugador
  return {
    /** Ya se avisó: el botón dice «Agregar sin …» y el aviso queda a la vista. */
    pidiendo,
    /** Al tocar «Agregar»: true = inscribir. La primera vez sin el dato, false (y queda pidiendo). */
    alEnviar: (): boolean => {
      if (!falta || confirmadoPara === jugador) return true
      setConfirmadoPara(jugador)
      return false
    },
  }
}
