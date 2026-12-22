import { describe, expect, it } from 'vitest'
import { getTeesElegiblesDelTorneo } from './course-tees'

describe('getTeesElegiblesDelTorneo · orden', () => {
  it('pide del más largo al más corto, con los tees sin yardaje al final (Los Leones: «Dorado» no encabeza)', async () => {
    const ordenes: unknown[] = []
    const consulta = {
      order: (col: string, op: unknown) => { ordenes.push([col, op]); return consulta },
      then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
    }
    const supabase = { from: () => ({ select: () => ({ eq: () => consulta }) }) }
    await getTeesElegiblesDelTorneo(supabase as never, 'c1')
    expect(ordenes).toEqual([
      ['yardaje_total', { ascending: false, nullsFirst: false }],
      ['rating', { ascending: false, nullsFirst: false }],
    ])
  })
})
