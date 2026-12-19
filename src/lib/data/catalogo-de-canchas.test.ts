// El selector de canchas (crear y «Editar torneo») no ofrece fichas archivadas: ni dadas de baja (`activa=false`) ni
// las que apuntan a su ficha vigente (`canonical_course_id`), como hacía `leerCanchasParaEditar` (LB-21). Revisión
// Fable 11b, P2: la marca de archivada no la garantiza ninguna restricción de la base, así que se filtran las dos.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const llamadas: unknown[][] = []
const respuestas: Array<{ data: unknown }> = []
function consulta() {
  const q: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'is', 'in', 'ilike', 'order', 'limit']) {
    q[m] = (...a: unknown[]) => { llamadas.push([m, ...a]); return q }
  }
  q.then = (ok: (v: unknown) => unknown) => Promise.resolve(respuestas.shift() ?? { data: [] }).then(ok)
  return q
}
vi.mock('@/lib/supabase', () => ({ createClient: () => ({ from: () => consulta() }) }))

import { buscarCanchasDelCatalogo, fetchCatalogoFedegolf } from './catalogo-de-canchas'

beforeEach(() => { llamadas.length = 0; respuestas.length = 0 })

describe('catálogo del selector de canchas', () => {
  it('el catálogo FedeGolf: solo activas y sin ficha vigente a la que apuntar', async () => {
    await fetchCatalogoFedegolf()
    expect(llamadas).toContainEqual(['eq', 'activa', true])
    expect(llamadas).toContainEqual(['is', 'canonical_course_id', null])
  })

  it('la búsqueda: padres e hijos, solo activas y no archivadas', async () => {
    respuestas.push({ data: [{ id: 'p1' }] }, { data: [] })
    await buscarCanchasDelCatalogo('leones')
    expect(llamadas.filter((l) => l[0] === 'eq' && l[1] === 'activa')).toHaveLength(2)
    expect(llamadas.filter((l) => l[0] === 'is' && l[1] === 'canonical_course_id')).toHaveLength(2)
  })
})
