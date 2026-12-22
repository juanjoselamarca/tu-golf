import { describe, it, expect } from 'vitest'
import { COLUMNA_SELLO_TARDIOS, leerAnotadorVigente } from './anotador-de-tarjeta'

/** Supabase mínimo: responde según las columnas pedidas y guarda cada SELECT. */
function fakeSupabase(responder: (columnas: string) => { data: unknown; error: unknown }) {
  const selects: string[] = []
  return {
    selects,
    from: () => ({
      select: (columnas: string) => {
        selects.push(columnas)
        const q = { eq: () => q, single: async () => responder(columnas) }
        return q
      },
    }),
  }
}

const fila = { admin_mode: true, admin_user_id: 'u1', anotador_turno: 2, anotadores_previos: ['u0'] }

describe('leerAnotadorVigente — sello de tardíos usados', () => {
  it('trae el sello con el anotador', async () => {
    const sb = fakeSupabase(() => ({ data: { ...fila, tardios_usados_at: '2026-12-04T15:00:00+00:00' }, error: null }))
    const v = await leerAnotadorVigente(sb as never, 'r1')
    expect(v).toEqual({ ...fila, tardios_usados_at: '2026-12-04T15:00:00+00:00' })
    expect(sb.selects[0]).toContain(COLUMNA_SELLO_TARDIOS)
  })

  for (const code of ['42703', 'PGRST204']) {
    it(`${code} (base sin la migración del sello): relee sin él y el anotador sigue andando`, async () => {
      const sb = fakeSupabase(c => c.includes(COLUMNA_SELLO_TARDIOS) ? { data: null, error: { code } } : { data: fila, error: null })
      const v = await leerAnotadorVigente(sb as never, 'r1')
      expect(v).toEqual({ ...fila, tardios_usados_at: null })
      expect(sb.selects).toHaveLength(2)
      expect(sb.selects[1]).not.toContain(COLUMNA_SELLO_TARDIOS)
    })
  }

  it('otro error: null (quien sondea conserva lo que sabía), sin releer', async () => {
    const sb = fakeSupabase(() => ({ data: null, error: { code: '57014' } }))
    expect(await leerAnotadorVigente(sb as never, 'r1')).toBeNull()
    expect(sb.selects).toHaveLength(1)
  })
})
