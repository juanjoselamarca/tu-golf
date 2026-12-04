'use client'

// Índice y HCP del invitado que se agrega («escribes uno, sale el otro», decisión 30-nov): el comité escribe el que
// sepa y el otro se calcula con el tee del invitado. Lo que se envía es siempre el texto del índice (`indiceTexto`):
// el alta sigue siendo la misma (`inscribirGuest` con el índice). Si se escribió el HCP, el índice sale de
// `indiceDesdeHcpVisibleDelInscrito` y se avisa que es aproximado.

import { useState } from 'react'
import type { TournamentForCourseHcp } from '@/golf/core/compute-player-course-hcp'
import { hcpVisibleDelInscrito, indiceDesdeHcpVisibleDelInscrito, type InscritoParaHcp, type CatalogoDeHoyos } from '@/golf/core/hcp-visible-del-inscrito'
import { formatearHandicap, formatearIndice, leerCampoHandicap } from '@/golf/handicap-index-range'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'

export const MENSAJE_HCP_ENTERO = 'Escribe un HCP entero (14, o +2 si es plus).'
export const MENSAJE_HCP_SIN_INDICE = 'Con ese tee, ningún índice da ese HCP.'

interface Args {
  /** El torneo guarda índices (WHS): si no, no hay HCP que derivar y la casilla no aparece. */
  whs: boolean
  /** Tee, categoría y género con que va a jugar el invitado (el tee marcado en la hoja). */
  inscrito: InscritoParaHcp
  torneoHcp: TournamentForCourseHcp
  courseTees: CourseTeeRow[]
  /** Hoyos de la cancha: el par de 18 contra el que mide el motor. */
  catalogo: CatalogoDeHoyos
  /** Sin los tees leídos el HCP caería a los ratings de la cancha: se espera. */
  teesCargados: boolean
}

export function useIndiceOHcpDelAlta({ whs, inscrito, torneoHcp, courseTees, catalogo, teesCargados }: Args) {
  const [indiceEscrito, setIndiceEscrito] = useState('')
  const [hcpEscrito, setHcpEscrito] = useState('')
  const [origen, setOrigen] = useState<'indice' | 'hcp'>('indice')
  const activo = whs && teesCargados && torneoHcp.courses != null

  let indiceTexto = indiceEscrito
  let hcpTexto = hcpEscrito
  let aviso: string | null = null
  let derivado = false
  // A medio escribir («+») no se avisa, pero tampoco se envía: saldría sin índice.
  let incompleto = false
  if (activo && origen === 'indice') {
    // Se recalcula en cada render: cambiar el tee mueve el HCP a la vista.
    const l = leerCampoHandicap(indiceEscrito)
    const hcp = l.estado === 'ok' ? hcpVisibleDelInscrito(l.valor, inscrito, torneoHcp, courseTees, catalogo) : null
    hcpTexto = hcp == null ? '' : formatearHandicap(hcp)
  } else if (activo) {
    const l = leerCampoHandicap(hcpEscrito)
    indiceTexto = ''
    if (l.estado === 'ok' && Number.isInteger(l.valor)) {
      const indice = indiceDesdeHcpVisibleDelInscrito(l.valor, inscrito, torneoHcp, courseTees, catalogo)
      if (indice == null) aviso = MENSAJE_HCP_SIN_INDICE
      else { indiceTexto = formatearIndice(indice); derivado = true }
    } else if (l.estado === 'ok' || l.estado === 'invalido') {
      aviso = MENSAJE_HCP_ENTERO
    } else if (l.estado === 'incompleto') {
      incompleto = true
    }
  }

  return {
    /** null = el torneo no admite la casilla HCP (raw) o todavía no se puede calcular. */
    campoHcp: activo ? { texto: hcpTexto, onTexto: (v: string) => { setOrigen('hcp'); setHcpEscrito(v) }, aviso, derivado, bloquea: aviso != null || incompleto } : null,
    indiceTexto,
    setIndice: (v: string) => { setOrigen('indice'); setIndiceEscrito(v) },
    limpiar: () => { setOrigen('indice'); setIndiceEscrito(''); setHcpEscrito('') },
  }
}
