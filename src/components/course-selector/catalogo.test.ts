import { describe, expect, it } from 'vitest'
import {
  claveDelClub, clubesConRecorridosOrdenados, esClubFedegolf, favToMerged, idYParDelGenero, mergeCourses, ordenarPorPopularidad,
  type CourseRow,
} from './catalogo'

function fila(p: Partial<CourseRow> & Pick<CourseRow, 'id' | 'nombre'>): CourseRow {
  return {
    par_total: 72, fuente: 'fedegolf', datos_verificados: true, fedegolf_club_id: 17, parent_id: null, loop_nombre: null,
    ...p,
  }
}

const ROCAS: CourseRow[] = [
  fila({ id: 'av', nombre: 'C.G. Rocas De Santo Domingo - Azul - Blanca (VARONES)' }),
  fila({ id: 'ad', nombre: 'C.G. Rocas De Santo Domingo - Azul - Blanca (DAMAS)', par_total: 73 }),
  fila({ id: 'nv', nombre: 'C.G. Rocas De Santo Domingo - Nueva (VARONES)' }),
  fila({ id: 'antv', nombre: 'C.G. Rocas De Santo Domingo - Antigua (VARONES)' }),
]

describe('mergeCourses', () => {
  it('une VARONES y DAMAS de una misma cancha en una entrada con los dos ids', () => {
    const m = mergeCourses(ROCAS)
    expect(m).toHaveLength(3)
    const ab = m.find((c) => c.displayName === 'Azul - Blanca')!
    expect(ab).toMatchObject({ clubName: 'C.G. Rocas De Santo Domingo', varonesId: 'av', damasId: 'ad', varonesParTotal: 72, damasParTotal: 73, parTotal: 72 })
  })

  it('cuelga los recorridos hijos de su padre, ordenados', () => {
    const m = mergeCourses([
      fila({ id: 'p', nombre: 'Club de Golf Rocas de Santo Domingo', fuente: 'manual', fedegolf_club_id: null }),
      fila({ id: 'r', nombre: 'Club de Golf Rocas de Santo Domingo - Roja', parent_id: 'p', loop_nombre: 'Roja', par_total: 36 }),
      fila({ id: 'a', nombre: 'Club de Golf Rocas de Santo Domingo - Azul', parent_id: 'p', loop_nombre: 'Azul', par_total: 35 }),
    ])
    expect(m).toHaveLength(1)
    expect(m[0].loops).toEqual([{ name: 'Azul', id: 'a', par: 35 }, { name: 'Roja', id: 'r', par: 36 }])
  })
})

describe('clubes', () => {
  it('agrupa por club con los recorridos en orden alfabético', () => {
    const [g] = clubesConRecorridosOrdenados(mergeCourses(ROCAS))
    expect(g.clubName).toBe('C.G. Rocas De Santo Domingo')
    expect(g.courses.map((c) => c.displayName)).toEqual(['Antigua', 'Azul - Blanca', 'Nueva'])
    expect(claveDelClub(g)).toBe('17_C.G. Rocas De Santo Domingo')
    expect(esClubFedegolf(g)).toBe(true)
  })

  it('un club sin id FedeGolf o con fichas de otra fuente no es del catálogo FedeGolf (no se elige entero)', () => {
    const [manual] = clubesConRecorridosOrdenados(mergeCourses([
      fila({ id: 'n', nombre: 'Club X - Norte', fuente: 'manual', fedegolf_club_id: null }),
      fila({ id: 's', nombre: 'Club X - Sur', fuente: 'manual', fedegolf_club_id: null }),
    ]))
    expect(manual.courses).toHaveLength(2)
    expect(esClubFedegolf(manual)).toBe(false)
  })

  it('ordena por popularidad y después por nombre', () => {
    const grupos = clubesConRecorridosOrdenados(mergeCourses([
      fila({ id: 'z', nombre: 'Zeta - Zeta (VARONES)', fedegolf_club_id: 999 }),
      fila({ id: 'b', nombre: 'Beta - Beta (VARONES)', fedegolf_club_id: 998 }),
      fila({ id: 'l', nombre: 'C.G. Los Leones - Los Leones (VARONES)', fedegolf_club_id: 4 }),
      fila({ id: 'p', nombre: 'Prince - Prince (VARONES)', fedegolf_club_id: 5 }),
    ]))
    expect(ordenarPorPopularidad(grupos).map((g) => g.clubName)).toEqual(['Prince', 'C.G. Los Leones', 'Beta', 'Zeta'])
  })
})

describe('idYParDelGenero', () => {
  const [ab] = mergeCourses(ROCAS.slice(0, 2))
  it('da la ficha del género pedido', () => {
    expect(idYParDelGenero(ab, 'M')).toEqual({ id: 'av', par: 72 })
    expect(idYParDelGenero(ab, 'F')).toEqual({ id: 'ad', par: 73 })
  })
  it('sin ficha de ese género, la del otro', () => {
    const [soloV] = mergeCourses(ROCAS.slice(0, 1))
    expect(idYParDelGenero(soloV, 'F')).toEqual({ id: 'av', par: 72 })
  })
  it('una cancha guardada se elige como entrada del catálogo', () => {
    const m = favToMerged({ displayName: 'Nueva', clubName: 'X', clubId: 1, varonesId: 'v', damasId: null, varonesParTotal: 71, damasParTotal: null, fuente: 'fedegolf' })
    expect(m).toMatchObject({ parTotal: 71, verified: true, loops: [] })
  })
})
