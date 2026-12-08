import { inscritoAprobado } from '@/golf/tournament-status'
import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import { ladoDeLaCategoria, type LadoDeLaCopa } from '@/lib/data/tournaments/copa'
import { playerName } from '@/lib/data/tournaments/motivo-para-no-iniciar'
import type { Player, TournamentGroup } from '../types'

type Inscrito = Pick<Player, 'id' | 'status' | 'category_id' | 'profiles' | 'player_name'>
type Lados = Record<LadoDeCopa, LadoDeLaCopa> | null

/** A quién se puede cambiar por otro: su grupo (match o pareja) y su nombre. `grupoId` null = sin grupo. */
export interface CandidatoAlCambio {
  id: string
  nombre: string
  grupoId: string | null
  grupo: string | null
}

/**
 * Con quién se puede intercambiar a `playerId` (la hoja «Cambiar a X por…»): los aprobados de su MISMO equipo de la
 * copa (fuera de una copa, cualquiera) que juegan en otro grupo, en el orden de los grupos, y después los que no tienen
 * grupo, por nombre. Un intercambio dentro del mismo equipo nunca deja un match con dos del mismo lado.
 */
export function candidatosAlCambio(
  playerId: string,
  grupos: ReadonlyArray<Pick<TournamentGroup, 'id' | 'name' | 'players'>>,
  inscritos: ReadonlyArray<Inscrito>,
  lados: Lados,
): CandidatoAlCambio[] {
  const porId = new Map(inscritos.map((p) => [p.id, p]))
  const yo = porId.get(playerId)
  if (!yo) return []
  const miGrupo = grupos.find((g) => g.players.some((gp) => gp.player_id === playerId))
  const miLado = lados ? ladoDeLaCategoria(yo.category_id, lados) : null
  if (lados && !miLado) return []
  const sirve = (p: Inscrito | undefined): p is Inscrito =>
    !!p && p.id !== playerId && inscritoAprobado(p.status) && (!lados || ladoDeLaCategoria(p.category_id, lados) === miLado)
  const enOtros: CandidatoAlCambio[] = grupos
    .filter((g) => g.id !== miGrupo?.id)
    .flatMap((g) => g.players.map((gp) => porId.get(gp.player_id)).filter(sirve).map((p) => ({ id: p.id, nombre: playerName(p), grupoId: g.id, grupo: g.name })))
  const conGrupo = new Set(grupos.flatMap((g) => g.players.map((gp) => gp.player_id)))
  const sinGrupo: CandidatoAlCambio[] = inscritos
    .filter((p) => sirve(p) && !conGrupo.has(p.id))
    .map((p) => ({ id: p.id, nombre: playerName(p), grupoId: null, grupo: null }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  return [...enOtros, ...sinGrupo]
}

/** Lo que se escribe para intercambiar (`reemplazarJugadoresEnGrupos`): cada fila conserva su grupo y cambia el jugador. */
export type PlanDelCambio =
  | { ok: true; filas: Array<{ filaId: string; groupId: string; playerId: string }>; grupos: string[] }
  | { ok: false; motivo: 'cambio' }

/**
 * El intercambio de `a` (en un grupo) con `b` (en otro grupo o sin grupo), sobre una lectura RECIÉN hecha de los grupos.
 * `bGrupoId` es donde la hoja mostró a `b`: si la lectura ya no calza (otra pestaña lo movió), no se escribe nada.
 */
export function planDelCambio(
  grupos: ReadonlyArray<Pick<TournamentGroup, 'id' | 'players'>>,
  a: string,
  b: string,
  bGrupoId: string | null,
): PlanDelCambio {
  const filaDe = (playerId: string) => {
    for (const g of grupos) {
      const gp = g.players.find((x) => x.player_id === playerId)
      if (gp) return { filaId: gp.id, groupId: g.id }
    }
    return null
  }
  const fa = filaDe(a)
  const fb = filaDe(b)
  if (!fa || (fb?.groupId ?? null) !== bGrupoId || fa.groupId === fb?.groupId) return { ok: false, motivo: 'cambio' }
  const filas = [{ filaId: fa.filaId, groupId: fa.groupId, playerId: b }]
  if (fb) filas.push({ filaId: fb.filaId, groupId: fb.groupId, playerId: a })
  return { ok: true, filas, grupos: filas.map((f) => f.groupId) }
}
