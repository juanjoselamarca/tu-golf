// Canario del catálogo: «FedeGolf manda» (regla de Juanjo, 1-dic-2026).
//
// Una ficha fedegolf nunca se redirige a otra, una ficha redirigida no se ofrece en el selector (`activa=false`) y
// no hay cadenas de canónicas. La base ya lo exige con dos CHECK (migración 20261202100000); este canario es el que
// avisa si alguien los quita o si la migración no se aplicó en prod.
//
// Además fija los 3 clubes que invirtió esa migración (Los Leones, La Dehesa, Lomas): sus fichas V/D activas y la
// manual archivada. Afirma que encontró las 9 filas: si no, pasaría en vacío.
//
// Solo lo corre `.github/workflows/prod-canarios.yml` (VITEST_PROD=1). Read-only.

import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY

/** manual archivada → [varones, damas] activas. */
const CLUBES_INVERTIDOS: Record<string, readonly [string, string]> = {
  '8f64cd3a-daed-4d97-98e9-7f8ef9552f2d': ['b1b6ba60-18f0-48a8-97c2-ef10e25fbe26', '348ce623-f548-4605-b050-5f8d1e02981b'],
  '8fb8c2ce-a8ec-4938-bc05-e77e2dcb2281': ['01a0ec3f-5ce9-4eb8-8c40-f4e481ec871a', '785378dc-ec4f-4252-8e99-3b6a70e7a001'],
  'dff847e1-34d9-4805-85a7-01ec3e554f65': ['b4bca060-49db-4a2a-924c-862754854a20', 'f076395b-0e08-453b-843e-ac1dbfa12af6'],
}

interface Ficha { id: string; nombre: string; fuente: string | null; activa: boolean | null; canonical_course_id: string | null }

describe('canario de catálogo — FedeGolf manda (canonicidad)', () => {
  if (!supabaseUrl || !supabaseKey) {
    it.skip('skipped: sin credenciales de Supabase', () => {})
    return
  }
  const supabase = createClient(supabaseUrl, supabaseKey)

  it('ninguna ficha fedegolf está redirigida, ninguna redirigida está activa y no hay cadenas', async () => {
    const { data, error } = await supabase
      .from('courses')
      .select('id, nombre, fuente, activa, canonical_course_id')
      .not('canonical_course_id', 'is', null)
    expect(error).toBeNull()
    const redirigidas = (data ?? []) as Ficha[]
    const ids = new Set(redirigidas.map(f => f.id))
    const mal = redirigidas.flatMap(f => [
      ...(f.fuente === 'fedegolf' ? [`${f.nombre} (${f.id}): fedegolf redirigida`] : []),
      ...(f.activa !== false ? [`${f.nombre} (${f.id}): redirigida y activa`] : []),
      ...(f.canonical_course_id && ids.has(f.canonical_course_id) ? [`${f.nombre} (${f.id}): cadena de canónicas`] : []),
    ])
    expect(mal).toEqual([])
  })

  it('los 3 clubes invertidos: V/D activas y la manual archivada apuntando a la VARONES', async () => {
    const todas = Object.entries(CLUBES_INVERTIDOS).flatMap(([m, vd]) => [m, ...vd])
    const { data, error } = await supabase
      .from('courses')
      .select('id, nombre, fuente, activa, canonical_course_id')
      .in('id', todas)
    expect(error).toBeNull()
    const porId = new Map(((data ?? []) as Ficha[]).map(f => [f.id, f]))
    expect(porId.size).toBe(9)
    for (const [manual, [varones, damas]] of Object.entries(CLUBES_INVERTIDOS)) {
      expect(porId.get(manual)).toMatchObject({ activa: false, canonical_course_id: varones })
      for (const id of [varones, damas]) {
        expect(porId.get(id)).toMatchObject({ fuente: 'fedegolf', activa: true, canonical_course_id: null })
      }
    }
  })
})
