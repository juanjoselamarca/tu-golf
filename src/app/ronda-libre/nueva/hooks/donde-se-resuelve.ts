import type { FormatoJuego } from '@/golf/core/rules'
import { EQUIPOS_INCOMPLETOS, INDICE_FUERA_DE_RANGO, INDICE_REQUERIDO, requiereDosJugadores } from '@/golf/ronda-libre/validar-nueva-ronda'
import type { EstadoDelCta } from './texto-del-cta'
import { FALTA_UN_TEE } from './useFormularioDeRonda'
import { tieneMalElIndice, type JugadorDelPaso2 } from './usePasoDeJugadores'

/** Qué abre el botón del paso 2 cuando nombra una falta: la ficha de quien la tiene, agregar jugadores o los equipos. */
export type DondeSeResuelve = { abre: 'ficha'; id: string } | { abre: 'agregar' } | { abre: 'equipos' }

/**
 * Un botón que dice «Índice requerido» y no hace nada parece roto: si lo que falta se arregla abriendo algo, tocarlo lo abre.
 * `null`: se puede crear, hay que esperar o reintentar, o lo que falta se elige en la misma pantalla.
 */
export function dondeSeResuelve({ cta, neto, formato, lista, faltaGente, cupo, hcpPorRevisar }: {
  cta: EstadoDelCta
  neto: boolean
  formato: FormatoJuego
  lista: readonly JugadorDelPaso2[]
  /** A un equipo le faltan jugadores (`ctaConHuecos`). */
  faltaGente: boolean
  /** Cuántos más se pueden agregar. */
  cupo: number
  /** De quién es el HCP a mano que no existe con su tee (`conHcpAMano`). */
  hcpPorRevisar: { id: string; titulo: string } | null
}): DondeSeResuelve | null {
  const { problema } = cta
  if (!problema) return null
  const { titulo } = problema
  const ficha = (j: { id: string } | null | undefined): DondeSeResuelve | null => (j ? { abre: 'ficha', id: j.id } : null)

  if (titulo === INDICE_REQUERIDO) return ficha(lista.find(j => j.indice == null && j.hcpManual == null && !j.sinHcp))
  if (titulo === FALTA_UN_TEE) return ficha(lista.find(j => j.tee == null))
  if (titulo === INDICE_FUERA_DE_RANGO) return ficha(lista.find(j => tieneMalElIndice(j, neto)))
  if (hcpPorRevisar && titulo === hcpPorRevisar.titulo) return ficha(hcpPorRevisar)
  if (faltaGente || (titulo === requiereDosJugadores(formato) && lista.length < 2)) return cupo > 0 ? { abre: 'agregar' } : null
  if (titulo === EQUIPOS_INCOMPLETOS) return { abre: 'equipos' }
  return null
}
