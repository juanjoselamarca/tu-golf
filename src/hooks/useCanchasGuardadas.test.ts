import { describe, it, expect, vi } from 'vitest'
import { revalidarCanchasGuardadas, type CanchaGuardada } from './useCanchasGuardadas'
import type { CanchaCanonica, CanchaVigente } from '@/lib/data/courses'

vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))

// Favoritos/recientes del selector tras «FedeGolf manda» (LB-21): la manual de Los Leones quedó archivada.
const ficha = (id: string, nombre: string, par: number): CanchaVigente =>
  ({ id, nombre, par_total: par, fuente: 'fedegolf', fedegolf_club_id: 30 })
const V = ficha('c-v', 'C.G. Los Leones - Los Leones (VARONES)', 72)
const D = ficha('c-d', 'C.G. Los Leones - Los Leones (DAMAS)', 74)
const vigentes = new Map<string, CanchaCanonica>([
  ['c-manual', { canonica: V, hermana: D, redirigida: true }],
  ['c-v', { canonica: V, hermana: D, redirigida: false }],
  ['c-d', { canonica: D, hermana: V, redirigida: false }],
])

const guardada = (over: Partial<CanchaGuardada>): CanchaGuardada => ({
  displayName: 'Club de Golf Los Leones', clubName: '', clubId: null, varonesId: 'c-manual', damasId: null,
  varonesParTotal: 72, damasParTotal: null, fuente: 'manual', ...over,
})
const leonesFede = guardada({
  displayName: 'Los Leones', clubName: 'C.G. Los Leones', clubId: 30, varonesId: 'c-v', damasId: 'c-d',
  varonesParTotal: 72, damasParTotal: 74, fuente: 'fedegolf',
})
const idsDe = (l: CanchaGuardada[]) =>
  new Set(l.flatMap(g => [g.varonesId, g.damasId].filter((x): x is string => !!x)))

describe('revalidarCanchasGuardadas', () => {
  it('el favorito de la manual archivada pasa a la ficha FedeGolf con sus dos variantes (misma clave que el catálogo)', () => {
    const lista = [guardada({})]
    expect(revalidarCanchasGuardadas(lista, vigentes, idsDe(lista))).toEqual([leonesFede])
  })

  it('una lista ya vigente no cambia (null: no se reescribe localStorage)', () => {
    const lista = [leonesFede]
    expect(revalidarCanchasGuardadas(lista, vigentes, idsDe(lista))).toBeNull()
  })

  it('si estaban la manual y la FedeGolf, queda una sola, en el lugar de la primera', () => {
    const libre = guardada({ displayName: 'Otra', varonesId: null, damasId: null })
    const lista = [guardada({}), libre, leonesFede]
    expect(revalidarCanchasGuardadas(lista, vigentes, idsDe(lista))).toEqual([leonesFede, libre])
  })

  it('una entrada sin ficha vigente sale; una cancha libre (sin ids) queda', () => {
    const libre = guardada({ displayName: 'Cancha del campo', varonesId: null, damasId: null })
    const lista = [guardada({ varonesId: 'c-borrada' }), libre]
    expect(revalidarCanchasGuardadas(lista, vigentes, idsDe(lista))).toEqual([libre])
  })

  it('una entrada agregada mientras la consulta viajaba (id no consultado) queda intacta', () => {
    const nueva = guardada({ varonesId: 'c-recien' })
    expect(revalidarCanchasGuardadas([nueva], vigentes, new Set(['c-manual']))).toBeNull()
  })
})
