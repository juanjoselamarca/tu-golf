/**
 * El inicio de un torneo con llave: `motivoParaNoIniciar` y la lista de chequeo suman el motivo de la llave solo si el
 * torneo la juega (`torneo.llave`), y quien pasa con bye no necesita grupo. Sin llave, todo sigue como antes.
 */
import { describe, it, expect } from 'vitest'
import { armarLlave, filasDeLaLlave, MOTIVO_LLAVE_INCONSISTENTE, MOTIVO_LLAVE_SIN_ARMAR, type CruceConGrupo } from '@/golf/torneo/llave'
import { aprobadosQueSalen, motivoParaNoIniciar, type GrupoParaIniciar } from './motivo-para-no-iniciar'
import { listaDeChequeoDeInicio } from './lista-de-chequeo-de-inicio'

const FORMATO = 'match_play'
const ids = (n: number) => Array.from({ length: n }, (_, i) => `j${i + 1}`)
const aprobadosDe = (n: number) =>
  ids(n).map((id, i) => ({ id, handicap_at_registration: 10, profiles: null, player_name: `Jugador ${i + 1}`, status: 'approved' }))

/** La llave de `n` como la deja el armado: cada match de ronda 1 con su grupo `g<posicion>`, y esos grupos. */
function armada(n: number, sembrados = ids(n)): { cruces: CruceConGrupo[]; grupos: GrupoParaIniciar[] } {
  const grupos: GrupoParaIniciar[] = []
  const cruces = filasDeLaLlave(armarLlave(sembrados)).map((f) => {
    const juega = f.ronda === 1 && f.a != null && f.b != null
    if (juega) {
      grupos.push({ id: `g${f.posicion}`, name: `Match ${grupos.length + 1}`, ronda_libre_id: null, players: [{ player_id: f.a! }, { player_id: f.b! }] })
    }
    return { ...f, groupId: juega ? `g${f.posicion}` : null }
  })
  return { cruces, grupos }
}

describe('motivoParaNoIniciar con llave', () => {
  it('llave armada con sus grupos exactos: inicia, aunque los del bye no tengan grupo', () => {
    const { cruces, grupos } = armada(5) // 8 lugares: 3 byes, un solo match en ronda 1
    expect(grupos).toHaveLength(1)
    expect(motivoParaNoIniciar(FORMATO, aprobadosDe(5), grupos, undefined, { llave: { cruces } })).toBeNull()
  })

  it('sin armar: bloquea con «Falta armar la llave»', () => {
    expect(motivoParaNoIniciar(FORMATO, aprobadosDe(4), [], undefined, { llave: { cruces: [] } })).toBe(MOTIVO_LLAVE_SIN_ARMAR)
  })

  it('llave inconsistente (un cruce de ronda 2 con resultado): bloquea', () => {
    const { cruces, grupos } = armada(4)
    const alterada = cruces.map((c) => (c.ronda === 2 ? { ...c, ganador: 'j1', decision: 'walkover' as const } : c))
    expect(motivoParaNoIniciar(FORMATO, aprobadosDe(4), grupos, undefined, { llave: { cruces: alterada } })).toBe(MOTIVO_LLAVE_INCONSISTENTE)
  })

  it('un aprobado nuevo que no está en la llave: bloquea y lo nombra', () => {
    const { cruces, grupos } = armada(4)
    expect(motivoParaNoIniciar(FORMATO, aprobadosDe(5), grupos, undefined, { llave: { cruces } })).toBe('Jugador 5 no está en la llave. Vuelve a armarla.')
  })

  it('un match cuyo grupo no tiene a sus dos: bloquea', () => {
    const { cruces, grupos } = armada(4)
    const cambiados = grupos.map((g, i) => (i === 0 ? { ...g, players: [g.players[0]] } : g))
    expect(motivoParaNoIniciar(FORMATO, aprobadosDe(4), cambiados, undefined, { llave: { cruces } })).toMatch(/no tiene su grupo con los dos/)
  })

  it('con llave, un grupo sin id es un error de programación: lanza (nunca un id inventado)', () => {
    const { cruces, grupos } = armada(4)
    const sinId = grupos.map(({ id: _id, ...g }) => g)
    expect(() => motivoParaNoIniciar(FORMATO, aprobadosDe(4), sinId, undefined, { llave: { cruces } })).toThrow(/sin id/)
    // Sin llave, el id sigue siendo opcional.
    expect(motivoParaNoIniciar(FORMATO, aprobadosDe(4), sinId)).toBeNull()
  })

  it('un grupo con jugadores que no es match de la llave: bloquea', () => {
    const { cruces, grupos } = armada(5)
    const conBye = cruces.find((c) => c.decision === 'bye')!.ganador!
    const extra: GrupoParaIniciar = { id: 'gx', name: 'Grupo suelto', ronda_libre_id: null, players: [{ player_id: conBye }] }
    expect(motivoParaNoIniciar(FORMATO, aprobadosDe(5), [...grupos, extra], undefined, { llave: { cruces } })).toBe(
      '"Grupo suelto" no es un match de la llave. Vuelve a armar la llave.',
    )
  })
})

describe('motivoParaNoIniciar sin llave: idéntico a hoy', () => {
  const grupos: GrupoParaIniciar[] = [
    { id: 'g1', name: 'Match 1', ronda_libre_id: null, players: [{ player_id: 'j1' }, { player_id: 'j2' }] },
    { id: 'g2', name: 'Match 2', ronda_libre_id: null, players: [{ player_id: 'j3' }] },
  ]
  it('los mismos motivos con y sin la clave `llave` (undefined)', () => {
    for (const aprobados of [aprobadosDe(2), aprobadosDe(3), aprobadosDe(4)]) {
      const g = grupos.map((x) => ({ ...x, players: x.players.filter((p) => aprobados.some((a) => a.id === p.player_id)) }))
      expect(motivoParaNoIniciar(FORMATO, aprobados, g, undefined, { llave: undefined })).toBe(motivoParaNoIniciar(FORMATO, aprobados, g))
    }
  })
  it('sin llave, un aprobado sin grupo sigue bloqueando', () => {
    expect(motivoParaNoIniciar(FORMATO, aprobadosDe(4), grupos)).toMatch(/Jugadores sin grupo: Jugador 4/)
  })
  it('aprobadosQueSalen sin llave devuelve a todos', () => {
    const a = aprobadosDe(3)
    expect(aprobadosQueSalen(a, undefined)).toBe(a)
  })
})

describe('listaDeChequeoDeInicio con llave', () => {
  it('llave armada: ítem «Llave armada» y nadie sin salida (el del bye no cuenta)', () => {
    const { cruces, grupos } = armada(3)
    const lista = listaDeChequeoDeInicio({ format: FORMATO, players: aprobadosDe(3), groups: grupos, torneo: { llave: { cruces } } })
    const llave = lista.items.find((i) => i.clave === 'llave')!
    expect(llave).toMatchObject({ ok: true, bloquea: false, titulo: 'Llave armada', pestana: 'grupos' })
    expect(lista.items.find((i) => i.clave === 'todos_en_salida')!.ok).toBe(true)
  })

  it('sin armar: el ítem bloquea con «Falta armar la llave»', () => {
    const lista = listaDeChequeoDeInicio({ format: FORMATO, players: aprobadosDe(4), groups: [], torneo: { llave: { cruces: [] } } })
    expect(lista.items.find((i) => i.clave === 'llave')).toMatchObject({ ok: false, bloquea: true, titulo: 'Falta armar la llave' })
    expect(lista.motivo).toBe(MOTIVO_LLAVE_SIN_ARMAR)
  })

  it('inconsistente: «Revisa la llave»', () => {
    const { cruces, grupos } = armada(4)
    const lista = listaDeChequeoDeInicio({ format: FORMATO, players: aprobadosDe(5), groups: grupos, torneo: { llave: { cruces } } })
    expect(lista.items.find((i) => i.clave === 'llave')).toMatchObject({ bloquea: true, titulo: 'Revisa la llave' })
  })

  it('sin llave: no hay ítem «llave»', () => {
    const { grupos } = armada(4)
    const lista = listaDeChequeoDeInicio({ format: FORMATO, players: aprobadosDe(4), groups: grupos })
    expect(lista.items.some((i) => i.clave === 'llave')).toBe(false)
  })
})
