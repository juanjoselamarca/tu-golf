import { inscritoAprobado } from '@/golf/tournament-status'
import { maxJugadoresDelGrupo, tamanoDeEquipoConfigurado } from '@/golf/torneo/gestion-en-juego'
import { esTrioSinHandicap, hayOtroTrio, JUGADORES_DEL_TRIO, puedeSerElTrio, type PosibleTrio } from '@/golf/torneo/trio-de-parejas'
import { leerHandicapDeEquipo } from '@/lib/draft/team-config-legacy'
import { ladoDeLaCategoria, ladosOcupadosDelMatch, type ladosDeLaCopa } from '@/lib/data/tournaments/copa'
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

/** Lo que ofrece la tarjeta de un grupo. */
export interface CandidatosDelGrupo {
  candidatos: CandidatosDeUnEquipo[]
  /** Copa: aprobados sin grupo que no se ofrecen porque no tienen equipo (hay que elegírselo en Inscritos). */
  sinEquipo: number
}

/** Copa por equipos: sus dos lados (`ladosDeLaCopa`) y el match al que se agrega. */
export interface MatchDeLaCopa {
  lados: NonNullable<ReturnType<typeof ladosDeLaCopa>>
  grupo: Pick<GrupoParaIniciar, 'players'>
}

type InscritoCandidato = Pick<Player, 'id' | 'status' | 'profiles' | 'player_name' | 'categories' | 'category_id'>

/**
 * Los inscritos aprobados que todavía no están en ningún grupo, juntos por su equipo (categoría) y por nombre:
 * lo que ofrece el «Agregar jugador» de cada match o grupo. Sin esto, la única forma de llenar un match era abrir
 * la fila de cada inscrito en la pestaña Inscritos (Juanjo no pudo armar los 6 matches de la Ryder, 07-dic).
 *
 * `copa` (solo en una copa por equipos, `esCopaPorEquipos`): un match es uno de cada equipo. Se ofrecen solo los que
 * tienen equipo y, si el match ya tiene a alguien, solo los del OTRO equipo: es la regla con la que el inicio rechaza
 * el match (`motivoEquiposDeLaCopa`), aplicada al armar en vez de al iniciar. Los sin equipo se cuentan en `sinEquipo`.
 */
export function candidatosDelGrupo(
  players: ReadonlyArray<InscritoCandidato>,
  grupos: GrupoParaIniciar[],
  copa?: MatchDeLaCopa | null,
): CandidatosDelGrupo {
  // Aprobados fuera de todo grupo: el mismo predicado que bloquea «Iniciar» (`jugadoresSinGrupo`).
  let sinGrupo = jugadoresSinGrupo(players.filter((p) => inscritoAprobado(p.status)), grupos)
  let sinEquipo = 0
  if (copa) {
    const ocupados = ladosOcupadosDelMatch(copa.grupo, players, copa.lados)
    sinGrupo = sinGrupo.filter((p) => {
      const lado = ladoDeLaCategoria(p.category_id, copa.lados)
      if (lado == null) sinEquipo++
      return lado != null && !ocupados.has(lado)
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
  const candidatos = [...porEquipo.entries()]
    .sort(([a], [b]) => orden(a, b))
    .map(([equipo, jugadores]) => ({ equipo, jugadores: jugadores.sort((x, y) => x.nombre.localeCompare(y.nombre, 'es')) }))
  return { candidatos, sinEquipo }
}

/** Copa: el aviso de los aprobados sin equipo, que ni el «Agregar jugador» ni «Armar matches» pueden ubicar. */
export function textoSinEquipo(n: number): string {
  return `Hay ${n} ${n === 1 ? 'inscrito' : 'inscritos'} sin equipo: elige su equipo en Inscritos.`
}

/** Solo la lista de candidatos (`candidatosDelGrupo`). */
export function candidatosPorEquipo(
  players: ReadonlyArray<InscritoCandidato>,
  grupos: GrupoParaIniciar[],
  copa?: MatchDeLaCopa | null,
): CandidatosDeUnEquipo[] {
  return candidatosDelGrupo(players, grupos, copa).candidatos
}

/** Cuántos del grupo cuentan, como en el inicio: solo los aprobados (un pendiente no juega ni ocupa cupo). */
export function aprobadosEnElGrupo(grupo: Pick<GrupoParaIniciar, 'players'>, esAprobado: (playerId: string) => boolean): number {
  return grupo.players.filter((gp) => esAprobado(gp.player_id)).length
}

/** El grupo ya tiene su cupo de aprobados (`maxJugadoresDelGrupo`); capacidad null = sin tope. Lo usan la tarjeta y la fila. */
export function grupoLleno(
  grupo: Pick<GrupoParaIniciar, 'players'>,
  esAprobado: (playerId: string) => boolean,
  capacidad: number | null,
): boolean {
  return capacidad != null && aprobadosEnElGrupo(grupo, esAprobado) >= capacidad
}

/**
 * Por qué el select «Grupo» de la fila de un inscrito no le ofrece este grupo: «lleno» (ya tiene su cupo de aprobados,
 * `maxJugadoresDelGrupo`) o, en una copa, «ya tiene <Equipo>» (su lado ya está en el match, `ladosOcupadosDelMatch`).
 * null = se puede elegir. El grupo en el que ya está siempre se puede (es el valor del select).
 */
export function motivoGrupoNoDisponible(
  inscrito: Pick<Player, 'id' | 'category_id'>,
  grupo: Pick<GrupoParaIniciar, 'players'>,
  inscritos: ReadonlyArray<Pick<Player, 'id' | 'status' | 'category_id'>>,
  capacidad: number | null,
  lados: MatchDeLaCopa['lados'] | null,
): string | null {
  if (grupo.players.some((gp) => gp.player_id === inscrito.id)) return null
  const aprobados = new Set(inscritos.filter((p) => inscritoAprobado(p.status)).map((p) => p.id))
  if (grupoLleno(grupo, (id) => aprobados.has(id), capacidad)) return 'lleno'
  if (lados) {
    const lado = ladoDeLaCategoria(inscrito.category_id, lados)
    if (lado && ladosOcupadosDelMatch(grupo, inscritos, lados).has(lado)) return `ya tiene ${lados[lado].nombre}`
  }
  return null
}

type GrupoDelTrio = Pick<GrupoParaIniciar, 'handicap_comite'> & { id: string }

/** Lo que comparten el tope de cada grupo y el trío: la config del torneo y qué grupos ya se pasan del tamaño. */
function contextoDelTrio(
  format: string | null | undefined,
  teamConfig: unknown,
  grupos: ReadonlyArray<Pick<GrupoParaIniciar, 'players' | 'handicap_comite'> & { id: string }>,
  esAprobado: (playerId: string) => boolean,
  aprobados: number,
) {
  const tamano = tamanoDeEquipoConfigurado(teamConfig)
  const handicap = leerHandicapDeEquipo(teamConfig)
  const base = maxJugadoresDelGrupo(format, tamano)
  const posible = (grupo: GrupoDelTrio): PosibleTrio => ({
    handicap,
    handicapComite: grupo.handicap_comite ?? null,
    aprobados,
    // Solo pesa en scramble de parejas (`puedeRecibirAlTercero` lo exige antes): la misma regla que el armado.
    hayOtroTrio: base != null && hayOtroTrio(grupos.filter((g) => g.id !== grupo.id).map((g) => aprobadosEnElGrupo(g, esAprobado))),
  })
  return { tamano, posible }
}

/**
 * El tope de cada grupo del panel (`maxJugadoresDelGrupo`): en equipos, el tamaño del torneo (`team_config.size`), no
 * el máximo del formato; en un scramble de parejas con número impar de inscritos, un grupo puede ser el trío
 * (`puedeSerElTrio`, trio-de-parejas.ts) mientras ningún OTRO grupo lo sea.
 */
export function capacidadDeLosGrupos(
  format: string | null | undefined,
  teamConfig: unknown,
  grupos: ReadonlyArray<Pick<GrupoParaIniciar, 'players' | 'handicap_comite'> & { id: string }>,
  esAprobado: (playerId: string) => boolean,
  aprobados: number,
): (grupo: GrupoDelTrio) => number | null {
  const { tamano, posible } = contextoDelTrio(format, teamConfig, grupos, esAprobado, aprobados)
  return (grupo) => maxJugadoresDelGrupo(format, tamano, posible(grupo))
}

/** El trío de un scramble de parejas: con hándicap con que jugar, sin él (personalizado sin HCP a mano), o no es. */
export type TrioDelGrupo = 'con_hcp' | 'sin_hcp' | null

/**
 * ¿Este grupo es el trío del scramble de parejas? `sin_hcp`: es de 3 y le cabe serlo, pero con un personalizado de
 * parejas le falta su HCP a mano (`esTrioSinHandicap`): su tarjeta lo dice en vez de «debería tener 2».
 */
export function trioDeLosGrupos(
  format: string | null | undefined,
  teamConfig: unknown,
  grupos: ReadonlyArray<Pick<GrupoParaIniciar, 'players' | 'handicap_comite'> & { id: string }>,
  esAprobado: (playerId: string) => boolean,
  aprobados: number,
): (grupo: GrupoDelTrio & Pick<GrupoParaIniciar, 'players'>) => TrioDelGrupo {
  const { tamano, posible } = contextoDelTrio(format, teamConfig, grupos, esAprobado, aprobados)
  return (grupo) => {
    const enElGrupo = aprobadosEnElGrupo(grupo, esAprobado)
    if (enElGrupo !== JUGADORES_DEL_TRIO) return null
    if (puedeSerElTrio(format, tamano, posible(grupo))) return 'con_hcp'
    return esTrioSinHandicap(format, tamano, enElGrupo, posible(grupo)) ? 'sin_hcp' : null
  }
}
