// El catálogo sembrado en la base de pruebas (scripts/test-db/seed-data, exportado de prod el 19-oct-2026) pasa el
// mismo guard que el canario de prod: los e2e combinan nueves sobre estas fichas. Las correcciones de datos de prod
// por migración (ej. 20261218183000, Rocas y Brisas damas) NO llegan a la base de pruebas (el sync copia el esquema,
// no los datos; el seed sale de estos JSON): se corrigen también acá, y este test avisa si se olvida.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { combinacionesIncompletas, contraLaDeuda, nuevesQueNoCalzan } from '@/golf/courses/combinaciones-coherentes'

const leer = <T,>(tabla: string): T[] =>
  JSON.parse(readFileSync(path.resolve(process.cwd(), 'scripts', 'test-db', 'seed-data', `${tabla}.json`), 'utf8'))

describe('seed de la base de pruebas — combinaciones FedeGolf', () => {
  it('ningún nueve de otro lado, fuera de la deuda conocida de prod', () => {
    const fichas = leer<{ id: string; nombre: string; fuente: string; activa: boolean | null; parent_id: string | null; fedegolf_club_id: number | null }>('courses')
      .filter((f) => f.fuente === 'fedegolf' && f.activa !== false && f.parent_id == null && f.fedegolf_club_id != null)
    const hoyos = leer<{ course_id: string; numero: number; par: number; stroke_index: number | null }>('course_holes')
    expect(fichas.length).toBeGreaterThanOrEqual(100)
    const auditables = fichas.map((f) => ({
      id: f.id,
      nombre: f.nombre,
      fedegolfClubId: f.fedegolf_club_id!,
      hoyos: hoyos.filter((h) => h.course_id === f.id).map((h) => ({ numero: h.numero, par: h.par, strokeIndex: h.stroke_index })),
    }))
    expect(combinacionesIncompletas(auditables).map((f) => `${f.ficha}: ${f.motivo}`)).toEqual([])
    const hallazgos = nuevesQueNoCalzan(auditables)
    const { nuevos } = contraLaDeuda(hallazgos)
    expect(nuevos.map((h) => `${h.ficha}: ${h.nueve} ${h.que}`)).toEqual([])
  })
})
