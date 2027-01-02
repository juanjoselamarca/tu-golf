import { describe, expect, it } from 'vitest'
import type { CourseData } from '@/golf/core/course-handicap'
import { hcpDelEquipoParaMostrar } from './hcp-del-equipo'

const azul = { slope: 128, courseRating: 71.2, par: 72 } as CourseData
const rojo = { slope: 120, courseRating: 73.5, par: 72 } as CourseData
const ch = (i: number, d: { slope: number; courseRating: number; par: number }) => (i * d.slope) / 113 + d.courseRating - d.par

describe('hcpDelEquipoParaMostrar', () => {
  it('Scramble de dos: 35 % del más bajo y 15 % del más alto, sin redondear antes, y dice a quién le toca cada uno', () => {
    const r = hcpDelEquipoParaMostrar('scramble', [{ indice: 24.3, datos: rojo }, { indice: 8.1, datos: azul }], 18)
    expect(r).toEqual({ hcp: Math.round(ch(8.1, azul) * 0.35 + ch(24.3, rojo) * 0.15), porcentajes: [15, 35], hcps: [27, 8] })
  })

  it.each([
    { miembros: [20, 5, 12], porcentajes: [10, 30, 20] },
    { miembros: [18, 25, 4, 11], porcentajes: [15, 10, 25, 20] },
    { miembros: [9, 14, 9], porcentajes: [30, 10, 20] },
    { miembros: [10, 10, 10, 10], porcentajes: [25, 20, 15, 10] },
  ])('Scramble con $miembros: a cada uno el suyo ($porcentajes), y con ellos sale el HCP', ({ miembros, porcentajes }) => {
    const r = hcpDelEquipoParaMostrar('scramble', miembros.map(indice => ({ indice, datos: azul })), 18)
    expect(r?.porcentajes).toEqual(porcentajes)
    expect(r?.hcp).toBe(Math.round(miembros.reduce((s, i, j) => s + (ch(i, azul) * porcentajes[j]) / 100, 0)))
  })

  it('el orden lo da el HCP con el tee de cada uno, no el índice: una dama en Rojo y un varón en Azul', () => {
    // 10 en Rojo es 12,1; 11 en Azul es 11,7: el más bajo es el de índice más alto.
    const r = hcpDelEquipoParaMostrar('scramble', [{ indice: 10, datos: rojo }, { indice: 11, datos: azul }], 18)
    expect(r).toEqual({ hcp: Math.round(ch(11, azul) * 0.35 + ch(10, rojo) * 0.15), porcentajes: [15, 35], hcps: [12, 12] })
  })

  it('Foursome: la mitad de la suma', () => {
    const r = hcpDelEquipoParaMostrar('foursome', [{ indice: 12.4, datos: azul }, { indice: 20, datos: azul }], 18)
    expect(r).toEqual({ hcp: Math.round((ch(12.4, azul) + ch(20, azul)) / 2), porcentajes: [50, 50], hcps: [13, 22] })
  })

  it('sin índice, sin datos del tee, en Best Ball o con un equipo incompleto no hay número', () => {
    const ok = { indice: 10, datos: azul }
    expect(hcpDelEquipoParaMostrar('scramble', [ok, { indice: null, datos: azul }], 18)).toBeNull()
    expect(hcpDelEquipoParaMostrar('scramble', [ok, { indice: 10, datos: null }], 18)).toBeNull()
    expect(hcpDelEquipoParaMostrar('best_ball', [ok, ok], 18)).toBeNull()
    expect(hcpDelEquipoParaMostrar('scramble', [ok], 18)).toBeNull()
  })
})
