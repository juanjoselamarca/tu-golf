import { salidasConJugadores, type CandidatoAAnotar } from '@/lib/data/tournaments/anotador-antes-de-iniciar'
import { horaDeSalidaEnChile } from '@/lib/fecha-chile'
import type { TournamentGroup } from '../types'

/** Una salida a la que le falta quién anota (algunos grupos del torneo ya tienen anotador y esta no). */
export interface SalidaSinAnotador {
  /** Los grupos de la salida sin anotador, en orden. */
  grupos: string[]
  nombres: string[]
  /** «08:20»; null = sin hora (cada grupo es su propia salida). */
  hora: string | null
  /** Nadie de la salida tiene cuenta: solo puede anotar el organizador (o nadie). */
  sinCuenta: boolean
  /** El organizador está entre los que pueden anotar esta salida (siempre, salvo que falte su id). */
  organizadorPuede: boolean
}

const horaVisible = (t: string | null) => (t ? (t.includes('T') ? horaDeSalidaEnChile(t) : t) : null)

/**
 * Las salidas a las que les falta anotador, para nombrarlas en el aviso («Salida 08:20 · Match 5 y Match 6»). Solo
 * cuentan los grupos con jugadores (`conJugadores`, como el inicio). Vacío si todos o ninguno tienen anotador: el inicio
 * pide todo o nada (`motivoAnotadores`).
 */
export function salidasSinAnotador(
  conJugadores: ReadonlyArray<TournamentGroup>,
  candidatos: ReadonlyMap<string, ReadonlyArray<CandidatoAAnotar>>,
  organizerId: string | null | undefined,
  /** `salidaSinCuentas` (vía `AnotadorDeGrupos.sinCuentas`): la misma regla que el selector «Anota». */
  sinCuentas: (grupoId: string) => boolean,
): SalidaSinAnotador[] {
  const sin = conJugadores.filter((g) => !g.anotador_user_id)
  if (sin.length === 0 || sin.length === conJugadores.length) return []
  const salidas = salidasConJugadores(sin)
  return salidas.map((gs) => {
    const de = (g: TournamentGroup) => candidatos.get(g.id) ?? []
    return {
      grupos: gs.map((g) => g.id),
      nombres: gs.map((g) => g.name),
      hora: horaVisible(gs[0].tee_time),
      sinCuenta: sinCuentas(gs[0].id),
      organizadorPuede: !!organizerId && de(gs[0]).some((c) => c.userId === organizerId),
    }
  })
}
