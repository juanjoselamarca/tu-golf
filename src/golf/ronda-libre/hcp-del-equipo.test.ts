import { describe, expect, it } from 'vitest'
import type { CourseData } from '@/golf/core/course-handicap'
import { hcpDelEquipoParaMostrar } from './hcp-del-equipo'

const azul = { slope: 128, courseRating: 71.2, par: 72 } as CourseData
const rojo = { slope: 120, courseRating: 73.5, par: 72 } as CourseData
const ch = (i: number, d: { slope: number; courseRating: number; par: number }) => (i * d.slope) / 113 + d.courseRating - d.par

describe('hcpDelEquipoParaMostrar', () => {
  it('Scramble de dos: 35 % del más bajo y 15 % del más alto, sin redondear antes, y dice a quién le toca cada uno', () => {
    const r = hcpDelEquipoParaMostrar('scramble', [{ indice: 24.3, datos: rojo }, { indice: 8.1, datos: azul }])
    expect(r).toEqual({ hcp: Math.round(ch(8.1, azul) * 0.35 + ch(24.3, rojo) * 0.15), porcentajes: [15, 35] })
  })

  it('Foursome: la mitad de la suma', () => {
    const r = hcpDelEquipoParaMostrar('foursome', [{ indice: 12.4, datos: azul }, { indice: 20, datos: azul }])
    expect(r).toEqual({ hcp: Math.round((ch(12.4, azul) + ch(20, azul)) / 2), porcentajes: [50, 50] })
  })

  it('sin índice, sin datos del tee, en Best Ball o con un equipo incompleto no hay número', () => {
    const ok = { indice: 10, datos: azul }
    expect(hcpDelEquipoParaMostrar('scramble', [ok, { indice: null, datos: azul }])).toBeNull()
    expect(hcpDelEquipoParaMostrar('scramble', [ok, { indice: 10, datos: null }])).toBeNull()
    expect(hcpDelEquipoParaMostrar('best_ball', [ok, ok])).toBeNull()
    expect(hcpDelEquipoParaMostrar('scramble', [ok])).toBeNull()
  })
})
