import { formatearHandicap } from '@/golf/handicap-index-range'
import { indiceParaHcpEnElEquipo } from '@/golf/ronda-libre/hcp-del-equipo'
import type { ProblemaDeLaRonda } from '@/golf/ronda-libre/validar-nueva-ronda'
import { CARGANDO_LA_CANCHA } from './bloqueo-de-nueva-ronda'
import type { CanchaDeLosEquipos } from './useCanchaDeLosEquipos'
import type { IndiceParaHcp } from './useHandicapDeCancha'
import type { ModoJuego } from '@/golf/core/rules'

type InversaDelHcp = (hcp: number, tee: string | null | undefined) => IndiceParaHcp

/**
 * La inversa del HCP a mano cuando el equipo juega con un solo hándicap: se invierte con los datos de cancha con que se
 * calcula ese hándicap. En un solo nueve de una cancha de recorridos no son los del HCP individual, y la fila decía un
 * número y la cuenta del equipo otro. Sin esos datos no se inventa: se espera, o se ofrece reintentar.
 */
export function inversaParaElEquipo(individual: InversaDelHcp, { datosDe, fallo }: Pick<CanchaDeLosEquipos, 'datosDe' | 'fallo'>): InversaDelHcp {
  return (hcp, tee) => {
    const r = individual(hcp, tee)
    if (r.estado === 'cargando' || r.estado === 'sin-dato') return r
    const datos = datosDe(tee ?? null)
    if (datos === undefined) return { estado: fallo ? 'sin-dato' : 'cargando' }
    const indice = indiceParaHcpEnElEquipo(hcp, datos)
    return indice == null ? { estado: 'fuera-de-rango' } : { estado: 'listo', indice }
  }
}

/**
 * El HCP a mano que cuenta en la ronda: solo en neto. En gross no hay hándicap; lo escrito queda guardado en el
 * formulario por si vuelve a neto, pero no cambia el índice que se guarda ni lo que leen el match, Skins o la Timba.
 */
export function hcpManualDeLaRonda(modo: ModoJuego, hcpManualDe: (id: string) => number | null): (id: string) => number | null {
  return modo === 'neto' ? hcpManualDe : () => null
}

/** El HCP escrito que no existe con ese tee: de quién es y con qué título frena. */
export interface HcpPorRevisar { id: string; titulo: string }

/**
 * «HCP a mano» (solo esta ronda): el creador escribe el HCP de un jugador y la ronda juega con el índice que, con su
 * tee y en esta ronda, muestra exactamente ese HCP (`indiceParaHcp`, la inversa del motor).
 *
 * Es la ÚNICA puerta del índice efectivo: el payload, el validador, el match, Skins, la Timba y el hándicap de equipo
 * leen `jugadores[].indice` ya resuelto acá. El HCP escrito queda fijo: si cambia el tee o los hoyos, se vuelve a
 * derivar el índice y el cuadro sigue mostrando lo que se escribió.
 *
 * Mientras el dato de la cancha no llega, o si no llegó, o si ese HCP no existe con ese tee, el jugador queda sin
 * índice y la ronda no se crea: jugar con otro número que el escrito es justo lo que esto evita.
 */
export function conHcpAMano<J extends { id: string; nombre: string; indice: number | null; tees: string | null }>(
  jugadores: J[],
  hcpManualDe: (id: string) => number | null,
  indiceParaHcp: (hcp: number, tee: string | null) => IndiceParaHcp,
): { jugadores: (J & { hcpManual: number | null; indicePropio: number | null })[]; problema: ProblemaDeLaRonda | null; reintentable: boolean; porRevisar: HcpPorRevisar | null } {
  let problema: ProblemaDeLaRonda | null = null
  let porRevisar: HcpPorRevisar | null = null
  let reintentable = false
  const resueltos = jugadores.map(j => {
    const hcp = hcpManualDe(j.id)
    // `indicePropio`: el índice del jugador antes del HCP escrito. Se guarda aparte porque el HCP a mano vale solo
    // para esta ronda: repetirla, sugerirlo en otra y el tope WHS usan este (`indiceFueraDeLaRonda`).
    if (hcp == null) return { ...j, hcpManual: null, indicePropio: j.indice }
    const r = indiceParaHcp(hcp, j.tees)
    if (r.estado === 'listo') return { ...j, hcpManual: hcp, indicePropio: j.indice, indice: r.indice }
    if (!problema) {
      // Con su formateador en cada texto: un plus se lee «HCP +2», nunca «HCP -2».
      problema = r.estado === 'cargando'
        ? { ...CARGANDO_LA_CANCHA, detalle: `Para usar el HCP ${formatearHandicap(hcp)} de ${j.nombre}.` }
        : r.estado === 'sin-dato'
          ? { titulo: 'No pudimos cargar la cancha', detalle: `Sin ella no se puede usar el HCP ${formatearHandicap(hcp)} de ${j.nombre}.` }
          : { titulo: `HCP ${formatearHandicap(hcp)} no existe con ese tee`, detalle: `Revisa el HCP de ${j.nombre}.`, esError: true }
      reintentable = r.estado === 'sin-dato'
      if (r.estado === 'fuera-de-rango') porRevisar = { id: j.id, titulo: problema.titulo }
    }
    return { ...j, hcpManual: hcp, indicePropio: j.indice, indice: null }
  })
  return { jugadores: resueltos, problema, reintentable, porRevisar }
}
