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
}

export interface AvisoDeIndice {
  /** A quién abre «Poner índice»: con varios, al primero. */
  id: string
  texto: string
  /** Sin ese índice la ronda no se crea; si no, el jugador compite solo en gross. */
  frena: boolean
}

/**
 * Qué decir de los jugadores sin índice, en un solo aviso (con varios, cuántos: cada fila ya dice a quién le falta), con la misma respuesta del validador (`sinIndiceEnLaRonda`) y el formato que viaja.
 * Cuando basta con el índice de uno cualquiera no se nombra a nadie, salvo que haya uno solo: lo dice el botón.
 */
export function avisosDeIndice<J extends Jugador>({ jugadores, ...ronda }: Pick<RondaAValidar, 'formato' | 'modo'> & { jugadores: readonly J[] }): AvisoDeIndice[] {
  // Un HCP a mano que todavía no se convierte en índice (la cancha carga) no es un jugador sin índice: lo avisa el botón.
  const sin = sinIndiceEnLaRonda({ ...ronda, jugadores: jugadores.map(j => ({ ...j, indice: j.indice ?? j.hcpManual ?? null })) })
  if (!sin || (sin.consecuencia === 'falta-uno' && jugadores.length > 1)) return []
  const frena = sin.consecuencia !== 'juegan-gross'
  const [j, ...otros] = sin.jugadores
  if (!j) return []
  const cuantos = otros.length + 1
  if (cuantos > 1) return [{ id: j.id, frena, texto: frena ? `Faltan ${cuantos} índices.` : `${cuantos} juegan gross.` }]
  return [{
    id: j.id,
    frena,
    texto: frena
      ? (j.esCreador ? 'Falta tu índice.' : `Falta el índice de ${j.nombre}.`)
      : (j.esCreador ? 'Juegas gross.' : `${j.nombre} juega gross.`),
  }]
}

/** Timba y Skins dicen lo mismo con otra frase («Para jugar neto, Pía necesita hándicap.»). */
const DICEN_QUE_FALTA_UN_INDICE: readonly string[] = [INDICE_REQUERIDO, TITULO_REVISA_EL_JUEGO, TITULO_REVISA_EL_SKINS]

/**
 * El botón sin el detalle que un aviso de la lista ya dice (y con «Poner índice» al lado): un problema, un mensaje. Con
 * Timba o Skins va primero el índice; lo demás que tengan por revisar se dice cuando está puesto. `reintentable`: lo que frena es una lectura
 * que falló, y su texto acompaña a «Reintentar».
 */
export function ctaSinRepetir(cta: EstadoDelCta, avisos: readonly AvisoDeIndice[], reintentable = false): EstadoDelCta {
  if (reintentable || !cta.problema || !DICEN_QUE_FALTA_UN_INDICE.includes(cta.problema.titulo)) return cta
  if (!avisos.some(a => a.frena)) {
    // Basta con el índice de uno cualquiera: cada fila ya muestra su cuadro «Índice» y el botón dice «Índice requerido». Queda el
    // problema, sin detalle a la vista, para que el pie se lo diga al lector de pantalla.
    return cta.problema.titulo === INDICE_REQUERIDO ? { ...cta, problema: { ...cta.problema, detalle: '' } } : cta
  }
  return { ...cta, texto: INDICE_REQUERIDO, problema: null }
}
