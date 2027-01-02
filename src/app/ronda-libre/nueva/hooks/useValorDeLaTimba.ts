'use client'

import { fraseDelJuego } from '../components/timba/frase-del-juego'
import { useEstadoAlDia } from './useEstadoAlDia'
import type { NuevaRonda } from './useNuevaRonda'

/** Qué valor de la frase de la Timba está abierto en su hoja, por su título: sus alternativas se arman con la Timba de ahora. */
export function useValorDeLaTimba({ timba: { timba }, forma }: Pick<NuevaRonda, 'timba' | 'forma'>) {
  const [titulo, elegir, leer] = useEstadoAlDia<string | null>(null)
  return {
    titulo, elegir,
    /** Para la navegación: con «adelante» la frase puede haber cambiado y ya no tener ese valor. */
    hay: () => timba !== null && fraseDelJuego(timba.config, forma.holes).some(t => t.tipo === 'valor' && t.titulo === leer()),
  }
}

export type ValorDeLaTimba = ReturnType<typeof useValorDeLaTimba>
