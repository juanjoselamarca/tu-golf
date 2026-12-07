import { inscritoAprobado } from '@/golf/tournament-status'
import type { Player, TournamentGroup } from '../types'

export interface CandidatoAGrupo {
  id: string
  nombre: string
}

/** Los candidatos de un equipo (o categoría). `equipo` null = el torneo no separa por equipo o el inscrito no tiene. */
export interface CandidatosDeUnEquipo {
  equipo: string | null
  jugadores: CandidatoAGrupo[]
}

const nombreDelInscrito = (p: Pick<Player, 'profiles' | 'player_name'>) => p.profiles?.name ?? p.player_name ?? 'Jugador'

/**
 * Los inscritos aprobados que todavía no están en ningún grupo, juntos por su equipo (categoría) y por nombre:
 * lo que ofrece el «Agregar jugador» de cada match o grupo. Sin esto, la única forma de llenar un match era abrir
 * la fila de cada inscrito en la pestaña Inscritos (Juanjo no pudo armar los 6 matches de la Ryder, 07-dic).
 */
export function jugadoresSinGrupo(
  players: ReadonlyArray<Pick<Player, 'id' | 'status' | 'profiles' | 'player_name' | 'categories'>>,
  grupos: ReadonlyArray<Pick<TournamentGroup, 'players'>>,
): CandidatosDeUnEquipo[] {
  const enAlgunGrupo = new Set(grupos.flatMap((g) => g.players.map((gp) => gp.player_id)))
  const porEquipo = new Map<string | null, CandidatoAGrupo[]>()
  for (const p of players) {
    if (!inscritoAprobado(p.status) || enAlgunGrupo.has(p.id)) continue
    const equipo = p.categories?.name ?? null
    const lista = porEquipo.get(equipo) ?? []
    lista.push({ id: p.id, nombre: nombreDelInscrito(p) })
    porEquipo.set(equipo, lista)
  }
  const orden = (a: string | null, b: string | null) => (a === b ? 0 : a == null ? 1 : b == null ? -1 : a.localeCompare(b, 'es'))
  return [...porEquipo.entries()]
    .sort(([a], [b]) => orden(a, b))
    .map(([equipo, jugadores]) => ({ equipo, jugadores: jugadores.sort((x, y) => x.nombre.localeCompare(y.nombre, 'es')) }))
}
