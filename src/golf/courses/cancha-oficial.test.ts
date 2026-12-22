import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { canchaDeLaFila, canchaOficial, nombreConRecorrido } from './club-oficial'

/**
 * La ficha del torneo y /unirse nombran la cancha con el club oficial FedeGolf, sin el género de la ficha (LB-49,
 * rescate de #1122). Casos: las cuatro canchas que hoy tienen torneos en prod (lectura 22-dic) y una fuera del catálogo.
 */
describe('canchaOficial', () => {
  it('las canchas con torneos en prod', () => {
    expect(canchaOficial('C.G. Los Leones - Los Leones (VARONES)', { clubIdFedegolf: 5 })).toBe('C.G. Los Leones')
    expect(canchaOficial('C.G. Las Brisas De Chicureo - El Valle (VARONES)', { clubIdFedegolf: 6 }))
      .toBe('C.G. Las Brisas De Chicureo (El Valle)')
    expect(canchaOficial('C.G. Las Brisas De Santo Domingo - Norte - Sur (VARONES)', { clubIdFedegolf: 16 }))
      .toBe('C.G. Las Brisas De Santo Domingo (Norte - Sur)')
  })
  it('nunca muestra el género ni recorta el nombre oficial, con id o sin él', () => {
    for (const [n, id] of [['C.G. Los Leones - Los Leones (VARONES)', 5], ['C.G. Las Brisas De Santo Domingo - Sur - Norte (DAMAS)', 16],
      ['C.G. Los Leones - Los Leones (VARONES)', null], ['C.G. Las Brisas De Santo Domingo - Sur - Norte (DAMAS)', null]] as const) {
      const r = canchaOficial(n, { clubIdFedegolf: id })
      expect(r).not.toMatch(/VARONES|DAMAS/)
      expect(r.startsWith('C.G. ')).toBe(true)
    }
  })
  it('fuera del catálogo: el nombre sin el género', () => {
    expect(canchaOficial('Cancha Inventada (DAMAS)')).toBe('Cancha Inventada')
  })
})

describe('nombreConRecorrido', () => {
  it('«Club (recorrido)», o solo el club', () => {
    expect(nombreConRecorrido('C.G. La Dehesa', 'Norte')).toBe('C.G. La Dehesa (Norte)')
    expect(nombreConRecorrido('C.G. Los Leones', null)).toBe('C.G. Los Leones')
  })
})

describe('canchaDeLaFila', () => {
  it('desde la fila courses del torneo, o null sin cancha', () => {
    expect(canchaDeLaFila({ nombre: 'C.G. Los Leones - Los Leones (VARONES)', fedegolf_club_id: 5 })).toBe('C.G. Los Leones')
    expect(canchaDeLaFila({ nombre: null })).toBeNull()
    expect(canchaDeLaFila(null)).toBeNull()
  })

  // La ficha, la vista previa del link y el en vivo muestran el mismo nombre: ninguna vuelve al nombre crudo.
  const SRC = join(__dirname, '..', '..')
  for (const archivo of ['app/torneo/[slug]/page.tsx', 'app/torneo/[slug]/layout.tsx', 'lib/data/tournaments/en-vivo.ts']) {
    it(`${archivo} nombra la cancha con canchaDeLaFila`, () => {
      const codigo = readFileSync(join(SRC, archivo), 'utf8')
      expect(codigo).toContain('canchaDeLaFila(')
      expect(codigo).not.toMatch(/courses\?\.nombre\s*\?\?/)
      expect(codigo).not.toMatch(/courseName=\{tournament\?\.courses\?\.nombre/)
    })
  }
})
