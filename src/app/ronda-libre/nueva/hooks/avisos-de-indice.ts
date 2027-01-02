import { TITULO_REVISA_EL_JUEGO } from '@/golf/ronda-libre/juego-de-ronda-nueva'
import { TITULO_REVISA_EL_SKINS } from '@/golf/ronda-libre/skins-de-ronda-nueva'
import { INDICE_REQUERIDO, sinIndiceEnLaRonda, type RondaAValidar } from '@/golf/ronda-libre/validar-nueva-ronda'
import type { EstadoDelCta } from './texto-del-cta'

interface Jugador {
  id: string
  nombre: string
  esCreador: boolean
  indice: number | null
  hcpManual?: number | null
  /** En esta carta no tendría HCP ni con índice (`sinHcpPorTee`): no se le ofrece escribirlo. */
  sinHcp?: boolean
}

export interface AvisoDeIndice {
  /** A quién abre «Poner índice»: con varios, al primero; `null` = a nadie le sirve. */
  id: string | null
  texto: string
}

type Ronda<J> = Pick<RondaAValidar, 'formato' | 'modo'> & { jugadores: readonly J[] }

/** La misma respuesta del validador. Un HCP a mano que todavía no se convierte en índice (la cancha carga) no es un jugador sin índice. */
const sinIndice = <J extends Jugador>({ jugadores, ...ronda }: Ronda<J>) =>
  sinIndiceEnLaRonda({ ...ronda, jugadores: jugadores.map(j => ({ ...j, indice: j.indice ?? j.hcpManual ?? null })) })

/** Falta el índice de alguien en particular y sin él la ronda no se crea. */
export function frenaElIndice<J extends Jugador>(ronda: Ronda<J>): boolean {
  const sin = sinIndice(ronda)
  if (!sin || sin.consecuencia === 'juegan-gross') return false
  return sin.consecuencia !== 'falta-uno' || ronda.jugadores.length === 1
}

/**
 * Quién compite solo en gross por no tener índice, en un solo aviso. Cuando sin ese índice la ronda no se crea no hay aviso: ya
 * lo dicen el cuadro «Índice» de su fila, que es donde se toca, y el botón.
 */
export function avisosDeIndice<J extends Jugador>(ronda: Ronda<J>): AvisoDeIndice[] {
  const sin = sinIndice(ronda)
  if (sin?.consecuencia !== 'juegan-gross') return []
  const [j, ...otros] = sin.jugadores
  if (!j) return []
  const texto = otros.length ? `${otros.length + 1} juegan gross.` : j.esCreador ? 'Juegas gross.' : `${j.nombre} juega gross.`
  return [{ id: sin.jugadores.find(x => !x.sinHcp)?.id ?? null, texto }]
}

/** Timba y Skins dicen lo mismo con otra frase («Para jugar neto, Pía necesita hándicap.»). */
const DICEN_QUE_FALTA_UN_INDICE: readonly string[] = [INDICE_REQUERIDO, TITULO_REVISA_EL_JUEGO, TITULO_REVISA_EL_SKINS]

/**
 * El botón sin el detalle de lo que el cuadro «Índice» de cada fila ya pide: queda el problema, sin detalle a la vista, para que
 * el pie se lo diga al lector de pantalla. Con Timba o Skins va primero el índice; lo demás que tengan por revisar se dice cuando está puesto. `reintentable`: lo que frena es una lectura
 * que falló, y su texto acompaña a «Reintentar».
 */
export function ctaSinRepetir(cta: EstadoDelCta, frena: boolean, reintentable = false): EstadoDelCta {
  if (reintentable || !cta.problema || !DICEN_QUE_FALTA_UN_INDICE.includes(cta.problema.titulo)) return cta
  if (!frena && cta.problema.titulo !== INDICE_REQUERIDO) return cta
  return { ...cta, texto: INDICE_REQUERIDO, problema: { ...cta.problema, titulo: INDICE_REQUERIDO, detalle: '' } }
}
