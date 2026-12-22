import { describe, it, expect } from 'vitest'
import {
  ajustesDeAnotadorPorSalida, anotadorQueNoJuega, candidatosAAnotar, cuentasDeLosAprobados, gruposQueTomanElAnotador, jugadoresSinCuenta, nombresPorCuenta, salidaDelAnotador, COPY_ANOTA_EL_ORGANIZADOR,
} from './anotador-antes-de-iniciar'
import { motivoAnotadores } from './motivo-para-no-iniciar'

const H8 = '2026-12-10T11:00:00.000Z'
const H810 = '2026-12-10T11:10:00.000Z'
const jugador = (id: string, cuenta = true, status = 'approved') => ({ id, user_id: cuenta ? `u-${id}` : null, status, player_name: id, profiles: null })
const grupo = (id: string, tee: string | null, ids: string[], anotador: string | null = null) => ({
  id, name: `Match ${id}`, tee_time: tee, anotador_user_id: anotador, ronda_libre_id: null,
  players: ids.map((player_id) => ({ player_id, playerName: `J ${player_id}` })),
})

/** Ryder: dos matches a las 8:00 y uno a las 8:10. */
const grupos = () => [grupo('1', H8, ['a', 'b']), grupo('2', H8, ['c', 'd']), grupo('3', H810, ['e', 'f'])]
const inscritos = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => jugador(id))

describe('candidatosAAnotar', () => {
  it('los del grupo primero, después los del otro match de la salida (con su grupo) y el organizador al final', () => {
    const c = candidatosAAnotar(grupos(), inscritos, 'org').get('1')
    expect(c).toEqual([
      { userId: 'u-a', nombre: 'J a', grupo: null },
      { userId: 'u-b', nombre: 'J b', grupo: null },
      { userId: 'u-c', nombre: 'J c', grupo: 'Match 2' },
      { userId: 'u-d', nombre: 'J d', grupo: 'Match 2' },
      { userId: 'org', nombre: COPY_ANOTA_EL_ORGANIZADOR, grupo: null },
    ])
  })

  it('otra salida no aporta candidatos; sin hora, solo el grupo', () => {
    expect(candidatosAAnotar(grupos(), inscritos, null).get('3')?.map((c) => c.userId)).toEqual(['u-e', 'u-f'])
    const sinHora = [grupo('1', null, ['a', 'b']), grupo('2', null, ['c', 'd'])]
    expect(candidatosAAnotar(sinHora, inscritos, null).get('1')?.map((c) => c.userId)).toEqual(['u-a', 'u-b'])
  })

  it('sin cuenta o sin aprobar no puede anotar; el organizador que juega aparece una vez, con su nombre', () => {
    const ins = [jugador('a', false), jugador('b', true, 'pending'), jugador('c'), jugador('d')]
    expect(candidatosAAnotar([grupo('1', null, ['a', 'b'])], ins, 'org').get('1')).toEqual([
      { userId: 'org', nombre: COPY_ANOTA_EL_ORGANIZADOR, grupo: null },
    ])
    expect(candidatosAAnotar([grupo('2', null, ['c', 'd'])], ins, 'u-c').get('2')?.map((c) => c.nombre)).toEqual(['J c', 'J d'])
  })

  it('todo candidato es un anotador que el inicio acepta (misma regla que `motivoAnotadores`)', () => {
    const gs = grupos()
    for (const [grupoId, lista] of candidatosAAnotar(gs, inscritos, 'org')) {
      for (const c of lista) {
        const conAnotador = gs.map((g) => ({ ...g, anotador_user_id: g.id === grupoId ? c.userId : 'org' }))
        expect(motivoAnotadores(inscritos, conAnotador, 'org')).toBeNull()
      }
    }
  })

  it('y el inicio NO acepta a quien no es candidato: un jugador de otra salida', () => {
    const gs = grupos().map((g) => ({ ...g, anotador_user_id: 'u-a' }))
    expect(motivoAnotadores(inscritos, gs, 'org')).toBe('El anotador de "Match 3" no sale con ese grupo. Elige a alguien de su salida.')
  })
})

describe('el anotador elegido que después deja de salir con el grupo', () => {
  const elegidos = () => [grupo('1', H8, ['a', 'b'], 'u-a'), grupo('2', H8, ['c', 'd'], 'u-a'), grupo('3', H810, ['e', 'f'], 'u-e')]

  it('elegido en su salida: inicia', () => {
    expect(motivoAnotadores(inscritos, elegidos(), 'org')).toBeNull()
  })

  it('al match le cambian la hora: su anotador quedó en otra salida y no inicia', () => {
    const gs = elegidos().map((g) => (g.id === '2' ? { ...g, tee_time: H810 } : g))
    expect(motivoAnotadores(inscritos, gs, 'org')).toBe('El anotador de "Match 2" no sale con ese grupo. Elige a alguien de su salida.')
  })

  it('al anotador lo mueven a otra salida: los grupos que anotaba no inician', () => {
    const gs = [grupo('1', H8, ['b']), grupo('2', H8, ['c', 'd']), grupo('3', H810, ['e', 'f', 'a'])]
      .map((g, k) => ({ ...g, anotador_user_id: k < 2 ? 'u-a' : 'u-e' }))
    expect(motivoAnotadores(inscritos, gs, 'org')).toBe('El anotador de "Match 1", "Match 2" no sale con ese grupo. Elige a alguien de su salida.')
  })

  it('una cuenta que no juega (elegida con el buscador) anota todas las salidas: inicia', () => {
    expect(motivoAnotadores(inscritos, elegidos().map((g) => ({ ...g, anotador_user_id: 'u-padre' })), 'org')).toBeNull()
    expect(motivoAnotadores(inscritos, [grupo('1', null, ['a', 'b'], 'u-padre'), grupo('2', null, ['c', 'd'], 'u-padre')], 'org')).toBeNull()
  })

  it('sin hora, anota solo alguien del mismo grupo (o el organizador)', () => {
    const gs = [grupo('1', null, ['a', 'b'], 'u-a'), grupo('2', null, ['c', 'd'], 'u-a')]
    expect(motivoAnotadores(inscritos, gs, 'org')).toMatch(/^El anotador de "Match 2" no sale con ese grupo/)
    expect(motivoAnotadores(inscritos, gs.map((g) => ({ ...g, anotador_user_id: 'org' })), 'org')).toBeNull()
  })

  it('sin la hora (campo ausente) la salida es el propio grupo: un jugador solo anota el suyo', () => {
    const gs = elegidos().map(({ tee_time: _t, ...g }) => ({ ...g, anotador_user_id: 'u-a' }))
    expect(motivoAnotadores(inscritos, gs, 'org')).toBe('El anotador de "Match 2", "Match 3" no sale con ese grupo. Elige a alguien de su salida.')
    // El organizador y una cuenta que no juega siguen sirviendo sin hora.
    expect(motivoAnotadores(inscritos, gs.map((g) => ({ ...g, anotador_user_id: 'org' })), 'org')).toBeNull()
    expect(motivoAnotadores(inscritos, gs.map((g) => ({ ...g, anotador_user_id: 'u-padre' })), 'org')).toBeNull()
  })
})

describe('nombresPorCuenta', () => {
  it('nombra a cada cuenta que juega en algún grupo y al organizador', () => {
    const n = nombresPorCuenta(grupos(), inscritos, 'org')
    expect(n.get('u-e')).toBe('J e')
    expect(n.get('org')).toBe(COPY_ANOTA_EL_ORGANIZADOR)
    expect(n.get('u-nadie')).toBeUndefined()
  })
})

describe('gruposQueTomanElAnotador', () => {
  it('el elegido y todos los de su salida', () => {
    expect(gruposQueTomanElAnotador(grupos(), '1')).toEqual(['1', '2'])
  })
  it('uno por salida: pisa al otro grupo de la salida (no queda mezclada); no toca otra salida ni un grupo vacío', () => {
    const gs = [grupo('1', H8, ['a', 'b']), grupo('2', H8, ['c', 'd'], 'u-c'), grupo('3', H810, ['e', 'f']), grupo('4', H8, [])]
    expect(gruposQueTomanElAnotador(gs, '1')).toEqual(['1', '2'])
  })
  it('sin hora no hay salida: solo el elegido', () => {
    expect(gruposQueTomanElAnotador([grupo('1', null, ['a', 'b']), grupo('2', null, ['c', 'd'])], '1')).toEqual(['1'])
  })
  it('quitar el anotador lo quita de toda la salida; un grupo que no existe, ninguno', () => {
    expect(gruposQueTomanElAnotador(grupos(), '1')).toEqual(['1', '2'])
    expect(gruposQueTomanElAnotador(grupos(), 'x')).toEqual([])
  })
})

describe('salidaDelAnotador (un selector por salida)', () => {
  it('el primer match de la salida lleva el selector; el otro sabe quién la lleva; solo y sin hora, cada uno el suyo', () => {
    const gs = [...grupos(), grupo('4', null, ['g']), grupo('5', H8, [])]
    const de = salidaDelAnotador(gs)
    expect(de.get('1')).toEqual({ primero: { id: '1', nombre: 'Match 1', anotadorUserId: null }, otros: ['Match 2'] })
    expect(de.get('2')).toEqual({ primero: { id: '1', nombre: 'Match 1', anotadorUserId: null }, otros: ['Match 1'] })
    expect(de.get('3')).toEqual({ primero: { id: '3', nombre: 'Match 3', anotadorUserId: null }, otros: [] })
    expect(de.get('4')?.primero.id).toBe('4')
    expect(de.has('5')).toBe(false)
  })
  it('lleva el anotador del primero: el match que llegó después sin él se distingue (LB Ryder, 11-dic)', () => {
    const de = salidaDelAnotador([grupo('1', H8, ['a', 'b'], 'u-a'), grupo('2', H8, ['c', 'd'])])
    expect(de.get('2')?.primero.anotadorUserId).toBe('u-a')
  })
})

describe('ajustesDeAnotadorPorSalida (cambio de hora a mano)', () => {
  it('salida pareja (o todas sin anotador): nada que ajustar', () => {
    const gs = [grupo('1', H8, ['a', 'b'], 'u-a'), grupo('2', H8, ['c', 'd'], 'u-a'), grupo('3', H810, ['e', 'f'])]
    expect(ajustesDeAnotadorPorSalida(gs, cuentasDeLosAprobados(inscritos), 'org')).toEqual([])
  })
  it('un match llega a una salida con otro anotador: queda el primero válido para los dos', () => {
    const gs = [grupo('1', H8, ['a', 'b'], 'u-a'), grupo('3', H8, ['e', 'f'], 'u-e')]
    expect(ajustesDeAnotadorPorSalida(gs, cuentasDeLosAprobados(inscritos), 'org')).toEqual([{ grupos: ['1', '3'], nombres: ['Match 1', 'Match 3'], userId: 'u-a' }])
  })
  it('el match que se fue se llevó al anotador: la salida que queda lo pierde y hay que elegir; el que se fue lo conserva', () => {
    const gs = [grupo('1', H8, ['a', 'b'], 'u-e'), grupo('2', H8, ['c', 'd'], 'u-e'), grupo('3', H810, ['e', 'f'], 'u-e')]
    expect(ajustesDeAnotadorPorSalida(gs, cuentasDeLosAprobados(inscritos), 'org')).toEqual([{ grupos: ['1', '2'], nombres: ['Match 1', 'Match 2'], userId: null }])
  })
  it('el organizador sirve en cualquier salida y se extiende al que llega sin anotador', () => {
    const gs = [grupo('1', H8, ['a', 'b'], 'org'), grupo('3', H8, ['e', 'f'])]
    expect(ajustesDeAnotadorPorSalida(gs, cuentasDeLosAprobados(inscritos), 'org')).toEqual([{ grupos: ['1', '3'], nombres: ['Match 1', 'Match 3'], userId: 'org' }])
  })
  it('una cuenta que no juega (elegida con el buscador) sirve en cualquier salida y se extiende al que llega', () => {
    const gs = [grupo('1', H8, ['a', 'b'], 'u-padre'), grupo('3', H8, ['e', 'f'])]
    expect(ajustesDeAnotadorPorSalida(gs, cuentasDeLosAprobados(inscritos), 'org')).toEqual([{ grupos: ['1', '3'], nombres: ['Match 1', 'Match 3'], userId: 'u-padre' }])
  })
})

describe('anotadorQueNoJuega', () => {
  it('una cuenta que no es de ningún aprobado ni el organizador, sí; un jugador, el organizador o nadie, no', () => {
    expect(anotadorQueNoJuega(inscritos, 'org', 'u-padre')).toBe(true)
    expect(anotadorQueNoJuega(inscritos, 'org', 'u-a')).toBe(false)
    expect(anotadorQueNoJuega(inscritos, 'org', 'org')).toBe(false)
    expect(anotadorQueNoJuega(inscritos, 'org', null)).toBe(false)
  })
})

describe('jugadoresSinCuenta', () => {
  it('los aprobados sin cuenta con su grupo (o sin grupo); los con cuenta y los pendientes no', () => {
    const gs = grupos()
    const r = jugadoresSinCuenta(gs, [jugador('a', false), jugador('z', false), jugador('b'), jugador('c', false, 'pending')])
    expect(r).toEqual([{ nombre: 'a', grupo: gs[0] }, { nombre: 'z', grupo: null }])
  })
})
