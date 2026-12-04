import { describe, it, expect } from 'vitest'
import { candidatosAAnotar, gruposQueTomanElAnotador, COPY_ANOTA_EL_ORGANIZADOR } from './anotador-antes-de-iniciar'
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
        const conAnotador = gs.map((g) => ({ ...g, anotador_user_id: g.id === grupoId ? c.userId : 'u-a' }))
        expect(motivoAnotadores(inscritos, conAnotador, 'org')).toBeNull()
      }
    }
  })
})

describe('gruposQueTomanElAnotador', () => {
  it('el elegido y los de su salida que no tienen anotador', () => {
    expect(gruposQueTomanElAnotador(grupos(), '1', 'u-a')).toEqual(['1', '2'])
  })
  it('no pisa al que ya tiene anotador ni toca otra salida ni un grupo vacío', () => {
    const gs = [grupo('1', H8, ['a', 'b']), grupo('2', H8, ['c', 'd'], 'u-c'), grupo('3', H810, ['e', 'f']), grupo('4', H8, [])]
    expect(gruposQueTomanElAnotador(gs, '1', 'u-a')).toEqual(['1'])
  })
  it('sin hora no hay salida: solo el elegido', () => {
    expect(gruposQueTomanElAnotador([grupo('1', null, ['a', 'b']), grupo('2', null, ['c', 'd'])], '1', 'u-a')).toEqual(['1'])
  })
  it('quitar el anotador toca solo ese grupo; un grupo que no existe, ninguno', () => {
    expect(gruposQueTomanElAnotador(grupos(), '1', null)).toEqual(['1'])
    expect(gruposQueTomanElAnotador(grupos(), 'x', 'u-a')).toEqual([])
  })
})
