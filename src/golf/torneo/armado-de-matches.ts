/**
 * src/golf/torneo/armado-de-matches.ts
 *
 * «Armar matches» de una copa por equipos (Ryder Junior vs Senior): con un toque, cada equipo ordenado por índice y
 * cruzado contra el otro (el mejor índice de un equipo contra el mejor del otro, y así hacia abajo). Puro: sin
 * Supabase ni React; el panel escribe el plan (`useArmadoRapido`).
 *
 * Reglas (decisión de Juanjo, 08-dic):
 *  - Mejor índice = el más bajo. Los sin índice van al final del equipo. Empate: por nombre, y por id (estable).
 *  - Se usan primero los matches que ya existen: uno a medias (un solo equipo) se completa con el del otro equipo de
 *    índice más cercano; después los vacíos, en su orden; recién entonces se crean «Match N» nuevos.
 *  - Si un equipo tiene más jugadores, los que sobran quedan solos en un match (se avisa: falta su rival).
 *  - Anotador: UNO por salida (los matches que salen a la misma hora se anotan en un celular): un jugador de la salida
 *    con cuenta, el del primer match primero y, en él, el del primer equipo de la copa (lado A). Sin ninguno, la
 *    salida queda sin anotador (y se avisa). Lo calcula `anotadoresPorSalida`, después de poner las horas.
 */

import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import { agruparPorSalida, nombreDelSiguienteGrupo, ordenDelSiguienteGrupo, puedeAnotarElGrupo } from './salidas'

export interface JugadorParaArmar {
  id: string
  nombre: string
  lado: LadoDeCopa
  /** Índice (o el hándicap inscrito): solo ordena. null = sin índice → al final de su equipo. */
  indice: number | null
  /** Cuenta del jugador; null = invitado sin cuenta (no puede anotar). */
  userId: string | null
}

export interface MatchParaArmar {
  id: string
  nombre: string
  orden: number
  /** Todos los que están en el match (también los pendientes: un match con alguien no es «vacío»). */
  jugadores: ReadonlyArray<{ id: string; nombre: string; lado: LadoDeCopa | null; userId: string | null; aprobado: boolean; indice: number | null }>
}

export type DestinoDelMatch = { tipo: 'existente'; id: string } | { tipo: 'nuevo'; orden: number }

export interface MatchDelPlan {
  destino: DestinoDelMatch
  nombre: string
  /** Inscritos que entran a este match (los que ya estaban no se repiten). */
  agregar: string[]
}

export interface PlanDeMatches {
  matches: MatchDelPlan[]
  /** Jugadores que quedan solos en su match: su equipo tiene más inscritos que el otro. */
  sinRival: Array<{ nombre: string; match: string }>
}

const LADOS: readonly LadoDeCopa[] = ['A', 'B']
const otro = (l: LadoDeCopa): LadoDeCopa => (l === 'A' ? 'B' : 'A')

/** El orden del cruce: índice más bajo primero, sin índice al final; empate por nombre y por id. */
export function compararParaElCruce(
  a: Pick<JugadorParaArmar, 'id' | 'nombre' | 'indice'>,
  b: Pick<JugadorParaArmar, 'id' | 'nombre' | 'indice'>,
): number {
  if (a.indice != null && b.indice != null && a.indice !== b.indice) return a.indice - b.indice
  if (a.indice == null && b.indice != null) return 1
  if (a.indice != null && b.indice == null) return -1
  return a.nombre.localeCompare(b.nombre, 'es') || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

/**
 * Quién anota un match (o una pareja): el primero con cuenta, los del lado A antes que los del B y, fuera de una
 * copa (lado null), en el orden dado. null = nadie tiene cuenta.
 */
export function anotadorPropuesto(jugadores: ReadonlyArray<{ lado: LadoDeCopa | null; userId: string | null }>): string | null {
  const rango = (l: LadoDeCopa | null) => (l === 'A' ? 0 : l === 'B' ? 1 : 2)
  const conCuenta = jugadores.filter((j) => j.userId).map((j, i) => ({ j, i }))
  conCuenta.sort((x, y) => rango(x.j.lado) - rango(y.j.lado) || x.i - y.i)
  return conCuenta[0]?.j.userId ?? null
}

/** El plan de «Armar matches»: a qué match va cada inscrito libre, qué matches se crean y quién anota cada uno. */
export function planDeMatches(libres: ReadonlyArray<JugadorParaArmar>, matches: ReadonlyArray<MatchParaArmar>): PlanDeMatches {
  const cola: Record<LadoDeCopa, JugadorParaArmar[]> = {
    A: libres.filter((j) => j.lado === 'A').sort(compararParaElCruce),
    B: libres.filter((j) => j.lado === 'B').sort(compararParaElCruce),
  }
  const plan: PlanDeMatches = { matches: [], sinRival: [] }

  // 1. Matches a medias: tienen aprobados de un solo equipo (y menos de 2). Se completan con el más parecido.
  for (const m of matches) {
    const aprobados = m.jugadores.filter((j) => j.aprobado)
    if (aprobados.length !== 1 || !aprobados[0].lado) continue
    const falta = otro(aprobados[0].lado)
    if (cola[falta].length === 0) continue
    const elegido = masCercano(aprobados[0].indice, cola[falta])
    cola[falta] = cola[falta].filter((j) => j !== elegido)
    plan.matches.push({ destino: { tipo: 'existente', id: m.id }, nombre: m.nombre, agregar: [elegido.id] })
  }

  // 2. Cruce por orden: el i-ésimo de A contra el i-ésimo de B; el equipo más largo deja jugadores solos.
  const cruces: JugadorParaArmar[][] = []
  for (let i = 0; i < Math.max(cola.A.length, cola.B.length); i++) {
    cruces.push(LADOS.map((l) => cola[l][i]).filter((j): j is JugadorParaArmar => j != null))
  }

  // 3. Destinos: los matches vacíos en su orden, después nuevos al final.
  const vacios = matches.filter((m) => m.jugadores.length === 0)
  const nombres = matches.map((m) => m.nombre)
  const ordenes = matches.map((m) => m.orden)
  cruces.forEach((jugadores, i) => {
    const vacio = vacios[i]
    let destino: DestinoDelMatch
    let nombre: string
    if (vacio) {
      destino = { tipo: 'existente', id: vacio.id }
      nombre = vacio.nombre
    } else {
      nombre = nombreDelSiguienteGrupo(nombres, 'match')
      const orden = ordenDelSiguienteGrupo(ordenes)
      nombres.push(nombre)
      ordenes.push(orden)
      destino = { tipo: 'nuevo', orden }
    }
    if (jugadores.length === 1) plan.sinRival.push({ nombre: jugadores[0].nombre, match: nombre })
    plan.matches.push({ destino, nombre, agregar: jugadores.map((j) => j.id) })
  })
  return plan
}

/**
 * El de la cola (ya ordenada) con el índice más cercano; empate: el primero en el orden del cruce. Contra un jugador
 * sin índice, el último de la cola (los sin índice van al final; no se le quita el mejor a otro match).
 */
function masCercano(indice: number | null, cola: readonly JugadorParaArmar[]): JugadorParaArmar {
  if (indice == null) return cola[cola.length - 1]
  let mejor = cola[0]
  let distancia = Infinity
  for (const j of cola) {
    if (j.indice == null) continue
    const d = Math.abs(j.indice - indice)
    if (d < distancia) { mejor = j; distancia = d }
  }
  return mejor
}

/** Un grupo, en el orden del panel, con su hora ya puesta y el lado/cuenta de cada jugador aprobado. */
export interface GrupoDeLaSalida {
  id: string
  nombre: string
  tee_time: string | null
  anotadorUserId: string | null
  jugadores: ReadonlyArray<{ lado: LadoDeCopa | null; userId: string | null }>
}

export interface AnotadorDeLaSalida {
  /** Los grupos con jugadores de la salida, en orden. */
  grupos: string[]
  nombres: string[]
  /** La cuenta que anota toda la salida; null = nadie de la salida tiene cuenta. */
  userId: string | null
  /** Ya tenía un anotador en todos sus grupos: no se escribe. */
  yaTiene: boolean
}

/**
 * UN anotador por salida (los grupos con la misma hora, `mismaSalida`; un grupo sin hora es su propia salida): un
 * jugador de la salida con cuenta (`anotadorPropuesto`, el primer grupo primero). Si algún grupo de la salida ya
 * tiene un anotador válido (`puedeAnotarElGrupo`: juega en la salida, es el organizador o una cuenta que no juega
 * el torneo), se extiende a los demás: no se pisa lo que
 * eligió el comité. Uno que ya no sale con el grupo (cambió de match) se reemplaza.
 * Los grupos sin jugadores no cuentan.
 */
export function anotadoresPorSalida(
  grupos: ReadonlyArray<GrupoDeLaSalida>,
  organizerId: string | null | undefined,
  /** Inscrito aprobado → su cuenta (`cuentasDeLosAprobados`): reconoce al anotador que no juega (vale en cualquier salida). */
  cuentaDe: ReadonlyMap<string, string | null>,
): AnotadorDeLaSalida[] {
  // `puedeAnotarElGrupo` mira a los jugadores por `player_id` y su cuenta en `cuentaDe`; acá cada jugador ya trae su
  // cuenta: se le da un `player_id` propio («cuenta:<id>») y se suma a `cuentaDe` (ya estaba como inscrito aprobado).
  const comoGrupo = new Map(grupos.map((g) => [g.id, {
    tee_time: g.tee_time,
    players: g.jugadores.flatMap((j) => (j.userId ? [{ player_id: `cuenta:${j.userId}` }] : [])),
  }]))
  const todosLosGrupos = [...comoGrupo.values()]
  const cuentas = new Map(cuentaDe)
  for (const g of todosLosGrupos) for (const p of g.players) cuentas.set(p.player_id, p.player_id.slice('cuenta:'.length))
  const salidas = agruparPorSalida(grupos, (g) => g.jugadores.length > 0)
  return salidas.map((s) => {
    const salida = comoGrupo.get(s[0].id)
    const valido = (u: string | null): u is string =>
      u != null && salida != null && puedeAnotarElGrupo(salida, todosLosGrupos, cuentas, u, organizerId)
    const elegido = s.find((g) => valido(g.anotadorUserId))?.anotadorUserId ?? null
    return {
      grupos: s.map((g) => g.id),
      nombres: s.map((g) => g.nombre),
      // El primer grupo con alguien con cuenta; dentro de él, el lado A primero.
      userId: elegido ?? s.map((g) => anotadorPropuesto(g.jugadores)).find((u) => u != null) ?? null,
      yaTiene: s.every((g) => g.anotadorUserId != null && g.anotadorUserId === elegido),
    }
  })
}
