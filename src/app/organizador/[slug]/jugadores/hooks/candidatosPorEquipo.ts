import { inscritoAprobado } from '@/golf/tournament-status'
import { ladoDeLaCategoria, type ladosDeLaCopa } from '@/lib/data/tournaments/copa'
import { jugadoresSinGrupo, playerName, type GrupoParaIniciar } from '@/lib/data/tournaments/motivo-para-no-iniciar'
import type { Player } from '../types'

export interface CandidatoAGrupo {
  id: string
  nombre: string
}

/** Los candidatos de un equipo (o categoría). `equipo` null = el torneo no separa por equipo o el inscrito no tiene. */
export interface CandidatosDeUnEquipo {
  equipo: string | null
  jugadores: CandidatoAGrupo[]
}

/** Copa por equipos: sus dos lados (`ladosDeLaCopa`) y el match al que se agrega. */
export interface MatchDeLaCopa {
  lados: NonNullable<ReturnType<typeof ladosDeLaCopa>>
  grupo: Pick<GrupoParaIniciar, 'players'>
}

/**
 * Los inscritos aprobados que todavía no están en ningún grupo, juntos por su equipo (categoría) y por nombre:
 * lo que ofrece el «Agregar jugador» de cada match o grupo. Sin esto, la única forma de llenar un match era abrir
 * la fila de cada inscrito en la pestaña Inscritos (Juanjo no pudo armar los 6 matches de la Ryder, 07-dic).
 *
 * `copa` (solo en una copa por equipos, `esCopaPorEquipos`): un match es uno de cada equipo. Se ofrecen solo los que
 * tienen equipo y, si el match ya tiene a alguien, solo los del OTRO equipo: es la regla con la que el inicio rechaza
 * el match (`motivoEquiposDeLaCopa`), aplicada al armar en vez de al iniciar.
 */
export function candidatosPorEquipo(
  players: ReadonlyArray<Pick<Player, 'id' | 'status' | 'profiles' | 'player_name' | 'categories' | 'category_id'>>,
  grupos: GrupoParaIniciar[],
  copa?: MatchDeLaCopa | null,
): CandidatosDeUnEquipo[] {
  // Aprobados fuera de todo grupo: el mismo predicado que bloquea «Iniciar» (`jugadoresSinGrupo`).
  let sinGrupo = jugadoresSinGrupo(players.filter((p) => inscritoAprobado(p.status)), grupos)
  if (copa) {
    const porId = new Map(players.map((p) => [p.id, p]))
    const ladosDelMatch = new Set(copa.grupo.players.map((gp) => ladoDeLaCategoria(porId.get(gp.player_id)?.category_id, copa.lados)))
    sinGrupo = sinGrupo.filter((p) => {
      const lado = ladoDeLaCategoria(p.category_id, copa.lados)
      return lado != null && !ladosDelMatch.has(lado)
    })
  }
  const porEquipo = new Map<string | null, CandidatoAGrupo[]>()
  for (const p of sinGrupo) {
    const equipo = p.categories?.name ?? null
    const lista = porEquipo.get(equipo) ?? []
    lista.push({ id: p.id, nombre: playerName(p) })
    porEquipo.set(equipo, lista)
  }
  const orden = (a: string | null, b: string | null) => (a === b ? 0 : a == null ? 1 : b == null ? -1 : a.localeCompare(b, 'es'))
  return [...porEquipo.entries()]
    .sort(([a], [b]) => orden(a, b))
    .map(([equipo, jugadores]) => ({ equipo, jugadores: jugadores.sort((x, y) => x.nombre.localeCompare(y.nombre, 'es')) }))
}
