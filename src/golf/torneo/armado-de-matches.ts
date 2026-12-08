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
 *  - Anotador: un jugador del match con cuenta; si los dos tienen, el del primer equipo de la copa (lado A). Sin
 *    ninguno, el match queda sin anotador (y se avisa). Un match que ya tenía anotador no se toca.
 */

import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import { nombreDelSiguienteGrupo, ordenDelSiguienteGrupo } from './salidas'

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
  anotadorUserId: string | null
  /** Todos los que están en el match (también los pendientes: un match con alguien no es «vacío»). */
  jugadores: ReadonlyArray<{ id: string; nombre: string; lado: LadoDeCopa | null; userId: string | null; aprobado: boolean; indice: number | null }>
}

export type DestinoDelMatch = { tipo: 'existente'; id: string } | { tipo: 'nuevo'; orden: number }

export interface MatchDelPlan {
  destino: DestinoDelMatch
  nombre: string
  /** Inscritos que entran a este match (los que ya estaban no se repiten). */
  agregar: string[]
  /** Cuenta que anota; null = no se escribe (ya tenía, o nadie del match tiene cuenta). */
  anotadorUserId: string | null
}

export interface PlanDeMatches {
  matches: MatchDelPlan[]
  /** Jugadores que quedan solos en su match: su equipo tiene más inscritos que el otro. */
  sinRival: Array<{ nombre: string; match: string }>
  /** Matches tocados que quedan sin anotador: ninguno de sus jugadores tiene cuenta. */
  sinAnotador: string[]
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
  const plan: PlanDeMatches = { matches: [], sinRival: [], sinAnotador: [] }
  const anotar = (
    m: Omit<MatchDelPlan, 'anotadorUserId'>,
    todos: ReadonlyArray<{ lado: LadoDeCopa | null; userId: string | null }>,
    yaTiene: boolean,
  ) => {
    const anotadorUserId = yaTiene ? null : anotadorPropuesto(todos)
    if (!yaTiene && anotadorUserId == null) plan.sinAnotador.push(m.nombre)
    plan.matches.push({ ...m, anotadorUserId })
  }

  // 1. Matches a medias: tienen aprobados de un solo equipo (y menos de 2). Se completan con el más parecido.
  for (const m of matches) {
    const aprobados = m.jugadores.filter((j) => j.aprobado)
    if (aprobados.length !== 1 || !aprobados[0].lado) continue
    const falta = otro(aprobados[0].lado)
    if (cola[falta].length === 0) continue
    const elegido = masCercano(aprobados[0].indice, cola[falta])
    cola[falta] = cola[falta].filter((j) => j !== elegido)
    anotar(
      { destino: { tipo: 'existente', id: m.id }, nombre: m.nombre, agregar: [elegido.id] },
      [...aprobados, elegido],
      m.anotadorUserId != null,
    )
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
    anotar({ destino, nombre, agregar: jugadores.map((j) => j.id) }, jugadores, vacio?.anotadorUserId != null)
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
