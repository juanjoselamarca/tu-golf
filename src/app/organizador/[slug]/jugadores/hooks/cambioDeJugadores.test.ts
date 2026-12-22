import { describe, it, expect } from 'vitest'
import { candidatosAlCambio, planDelCambio } from './cambioDeJugadores'

const lados = { A: { id: 'cat-j', nombre: 'Junior' }, B: { id: 'cat-s', nombre: 'Senior' } }
const p = (id: string, cat: string | null, status = 'approved') => ({ id, status, category_id: cat, profiles: { name: id.toUpperCase(), indice: null }, player_name: null })
const inscritos = [p('j1', 'cat-j'), p('j2', 'cat-j'), p('j3', 'cat-j'), p('j4', 'cat-j', 'pending'), p('j5', 'cat-j'), p('s1', 'cat-s'), p('s2', 'cat-s'), p('x', null)]
const g = (id: string, ids: string[]) => ({ id, name: `Match ${id}`, tee_time: null, players: ids.map((pid) => ({ id: `f-${pid}`, player_id: pid, playerName: pid })) })
const grupos = [g('1', ['j1', 's1']), g('2', ['j2', 's2']), g('3', ['j3'])]

describe('candidatosAlCambio', () => {
  it('copa: solo su mismo equipo, en otros matches (con el match) y después los sin match; nunca pendientes', () => {
    expect(candidatosAlCambio('j1', grupos, inscritos, lados)).toEqual([
      { id: 'j2', nombre: 'J2', grupoId: '2', grupo: 'Match 2' },
      { id: 'j3', nombre: 'J3', grupoId: '3', grupo: 'Match 3' },
      { id: 'j5', nombre: 'J5', grupoId: null, grupo: null },
    ])
    expect(candidatosAlCambio('s1', grupos, inscritos, lados).map((c) => c.id)).toEqual(['s2'])
  })
  it('sin equipo en la copa: no se ofrece nadie; fuera de copa: cualquiera', () => {
    expect(candidatosAlCambio('x', grupos, inscritos, lados)).toEqual([])
    expect(candidatosAlCambio('j1', grupos, inscritos, null).map((c) => c.id)).toEqual(['j2', 's2', 'j3', 'j5', 'x'])
  })
})

describe('planDelCambio', () => {
  it('entre dos matches: cada fila conserva su match y cambia el jugador (un solo upsert)', () => {
    expect(planDelCambio(grupos, 'j1', 'j2', '2')).toEqual({
      ok: true,
      filas: [{ filaId: 'f-j1', groupId: '1', playerId: 'j2' }, { filaId: 'f-j2', groupId: '2', playerId: 'j1' }],
      grupos: ['1', '2'],
    })
  })
  it('con uno sin match: entra en el lugar del otro, que queda sin match', () => {
    expect(planDelCambio(grupos, 'j1', 'j5', null)).toEqual({ ok: true, filas: [{ filaId: 'f-j1', groupId: '1', playerId: 'j5' }], grupos: ['1'] })
  })
  it('si la lectura nueva no calza con lo que mostró la hoja, no escribe nada', () => {
    expect(planDelCambio(grupos, 'j1', 'j2', '3')).toEqual({ ok: false, motivo: 'cambio' })
    expect(planDelCambio(grupos, 'j5', 'j1', '1')).toEqual({ ok: false, motivo: 'cambio' })
    expect(planDelCambio(grupos, 'j1', 's1', '1')).toEqual({ ok: false, motivo: 'cambio' })
  })
})
