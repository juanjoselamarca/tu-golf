import { sinIndiceEnLaRonda, type RondaAValidar } from '@/golf/ronda-libre/validar-nueva-ronda'

interface Jugador {
  id: string
  nombre: string
  esCreador: boolean
  indice: number | null
  hcpManual?: number | null
}

export interface AvisoDeIndice {
  id: string
  texto: string
  /** Sin ese índice la ronda no se crea; si no, el jugador compite solo en gross. */
  frena: boolean
}

/**
 * Qué decir de cada jugador sin índice, con la misma respuesta del validador (`sinIndiceEnLaRonda`) y el formato que viaja.
 * Cuando basta con el índice de uno cualquiera no se nombra a nadie, salvo que haya uno solo: lo dice el botón.
 */
export function avisosDeIndice<J extends Jugador>({ jugadores, ...ronda }: Pick<RondaAValidar, 'formato' | 'modo'> & { jugadores: readonly J[] }): AvisoDeIndice[] {
  // Un HCP a mano que todavía no se convierte en índice (la cancha carga) no es un jugador sin índice: lo avisa el botón.
  const sin = sinIndiceEnLaRonda({ ...ronda, jugadores: jugadores.map(j => ({ ...j, indice: j.indice ?? j.hcpManual ?? null })) })
  if (!sin || (sin.consecuencia === 'falta-uno' && jugadores.length > 1)) return []
  const frena = sin.consecuencia !== 'juegan-gross'
  return sin.jugadores.map(j => ({
    id: j.id,
    frena,
    texto: frena
      ? (j.esCreador ? 'Falta tu índice.' : `Falta el índice de ${j.nombre}.`)
      : (j.esCreador ? 'Juegas gross: no tienes índice.' : `${j.nombre} juega gross: no tiene índice.`),
  }))
}
