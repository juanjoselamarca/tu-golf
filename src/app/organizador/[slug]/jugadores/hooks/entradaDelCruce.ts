import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import { propuestaDeMatches, type JugadorParaArmar, type MatchExistente, type PropuestaDeMatches } from '@/golf/torneo/armado-de-matches'
import { inscritoAprobado } from '@/golf/tournament-status'
import { datoDeHandicapDelInscrito } from '@/golf/core/hcp-visible-del-inscrito'
import { horaDeSalidaEnChile, hoyEnChile } from '@/lib/fecha-chile'
import { cuentasDeLosAprobados } from '@/lib/data/tournaments/anotador-antes-de-iniciar'
import { diaDeLasSalidas } from '@/lib/data/tournaments/groups'
import { nombreDelInscrito } from '@/lib/data/tournaments/motivo-para-no-iniciar'
import type { Player, TournamentGroup } from '../types'

/** «08:30» de un `tee_time` de la base (ISO) o ya visible. */
export const horaVisibleDelGrupo = (t: string) => (t.includes('T') ? horaDeSalidaEnChile(t) : t.slice(0, 5))

/**
 * Lo que entra al cruce de la copa (`planDeMatches` / `propuestaDeMatches`): los aprobados sin match con su lado y
 * los matches que ya existen. UNA fuente para «Armar matches» (que escribe) y para la propuesta (que solo muestra).
 */
export function entradaDelCruce(
  players: readonly Player[],
  grupos: readonly TournamentGroup[],
  ladoDe: (playerId: string) => LadoDeCopa | null,
  hcpCalcMode: string | null | undefined,
): { libres: JugadorParaArmar[]; existentes: MatchExistente[] } {
  const aprobado = new Set(players.filter((p) => inscritoAprobado(p.status)).map((p) => p.id))
  const porId = new Map(players.map((p) => [p.id, p]))
  const enGrupo = new Set(grupos.flatMap((g) => g.players.map((gp) => gp.player_id)))
  const libres: JugadorParaArmar[] = players.flatMap((p) => {
    const lado = ladoDe(p.id)
    if (!aprobado.has(p.id) || enGrupo.has(p.id) || !lado) return []
    return [{ id: p.id, nombre: nombreDelInscrito(p), lado, indice: datoDeHandicapDelInscrito(p, hcpCalcMode), userId: p.user_id ?? null }]
  })
  const existentes: MatchExistente[] = grupos.map((g) => ({
    id: g.id, nombre: g.name, orden: g.sort_order,
    hora: g.tee_time ? horaVisibleDelGrupo(g.tee_time) : null,
    // El día como lo lee `diaDeLasSalidas` (hora de Chile); un tee_time sin fecha no dice su día.
    dia: g.tee_time?.includes('T') && Number.isFinite(Date.parse(g.tee_time)) ? hoyEnChile(new Date(g.tee_time)) : null,
    anotadorUserId: g.anotador_user_id ?? null,
    jugadores: g.players.map((gp) => {
      const p = porId.get(gp.player_id)
      return {
        id: gp.player_id, nombre: gp.playerName, lado: ladoDe(gp.player_id), userId: p?.user_id ?? null,
        aprobado: aprobado.has(gp.player_id), indice: p ? datoDeHandicapDelInscrito(p, hcpCalcMode) : null,
      }
    }),
  }))
  return { libres, existentes }
}

/**
 * La propuesta de la pantalla 7 sobre una lista de grupos: la que se muestra (con los grupos del panel) y la que se
 * recalcula al tocar «Usar estos matches» (con la lista recién leída). UNA cuenta para las dos: si no calzan, la lista
 * cambió entre medio. Las horas nuevas caen en el día que les daría `ponerHoraALosQueNoTienen` (`diaDeLasSalidas`).
 */
export function propuestaDelCruce(
  players: readonly Player[],
  grupos: readonly TournamentGroup[],
  ladoDe: (playerId: string) => LadoDeCopa | null,
  tournament: { organizer_id?: string | null; hcp_calc_mode?: string | null; date_start?: string | null },
  horario: { inicio: string; intervalo: number; porSalida: number },
): PropuestaDeMatches {
  const { libres, existentes } = entradaDelCruce(players, grupos, ladoDe, tournament.hcp_calc_mode)
  return propuestaDeMatches(libres, existentes, horario, tournament.organizer_id, cuentasDeLosAprobados(players),
    (hora) => diaDeLasSalidas(grupos, tournament.date_start, undefined, hora))
}
