import { describe, it, expect } from 'vitest'
import { courseIdParaRepetir } from './ronda-libre-nueva'
import type { CanchaCanonica, CanchaVigente } from './courses'

// «Repetir ronda» sobre una cancha archivada (LB-21): la manual de Los Leones redirige a la VARONES FedeGolf.
const ficha = (id: string, nombre: string): CanchaVigente => ({ id, nombre, par_total: 72, fuente: 'fedegolf', fedegolf_club_id: 30 })
const V = ficha('c-v', 'C.G. Los Leones - Los Leones (VARONES)')
const D = ficha('c-d', 'C.G. Los Leones - Los Leones (DAMAS)')
const vigentes = new Map<string, CanchaCanonica>([
  ['c-manual', { canonica: V, hermana: D, redirigida: true }],
  ['c-v', { canonica: V, hermana: D, redirigida: false }],
  ['c-d', { canonica: D, hermana: V, redirigida: false }],
  ['c-otra', { canonica: ficha('c-otra', 'Club de Golf Otra'), hermana: null, redirigida: false }],
])

describe('courseIdParaRepetir', () => {
  it('una cancha vigente se repite tal cual (también la DAMAS que eligió un varón: es su elección)', () => {
    expect(courseIdParaRepetir('c-v', vigentes, 'F')).toBe('c-v')
    expect(courseIdParaRepetir('c-d', vigentes, 'M')).toBe('c-d')
    expect(courseIdParaRepetir('c-otra', vigentes, null)).toBe('c-otra')
  })

  it('la manual archivada va a la VARONES; a la DAMAS si la creadora es mujer', () => {
    expect(courseIdParaRepetir('c-manual', vigentes, null)).toBe('c-v')
    expect(courseIdParaRepetir('c-manual', vigentes, 'M')).toBe('c-v')
    expect(courseIdParaRepetir('c-manual', vigentes, 'F')).toBe('c-d')
  })

  it('una ficha sin destino vigente deja la ronda por nombre (null)', () => {
    expect(courseIdParaRepetir('c-borrada', vigentes, 'M')).toBeNull()
  })

  it('sin cancha, o con la base caída, nada cambia', () => {
    expect(courseIdParaRepetir(null, vigentes, 'M')).toBeNull()
    expect(courseIdParaRepetir('c-manual', null, 'F')).toBe('c-manual')
  })
})
