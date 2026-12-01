// LB-13: ¿el slug es de un torneo que sigue en borrador? Lo usa join-info para decir «el organizador todavía
// no abre el torneo» en vez de «no existe». Solo lee el status: el borrador no se expone.
import { describe, it, expect } from 'vitest'
import { torneoEnBorradorPorSlug } from '../joinFlow'

function admin(resultado: { data: unknown; error: unknown }) {
  const selects: string[] = []
  const b: Record<string, unknown> = {}
  b.select = (cols: string) => { selects.push(cols); return b }
  b.eq = () => b
  b.maybeSingle = () => Promise.resolve(resultado)
  return { client: { from: () => b } as never, selects }
}

describe('torneoEnBorradorPorSlug', () => {
  it('true solo si el torneo existe y está en draft; lee solo el status', async () => {
    const a = admin({ data: { status: 'draft' }, error: null })
    expect(await torneoEnBorradorPorSlug(a.client, 'copa')).toBe(true)
    expect(a.selects).toEqual(['status'])
    expect(await torneoEnBorradorPorSlug(admin({ data: { status: 'open' }, error: null }).client, 'copa')).toBe(false)
    expect(await torneoEnBorradorPorSlug(admin({ data: null, error: null }).client, 'copa')).toBe(false)
  })

  it('un error de la base sube (no se disfraza de «no existe»)', async () => {
    const caida = { code: '57014' }
    await expect(torneoEnBorradorPorSlug(admin({ data: null, error: caida }).client, 'copa')).rejects.toBe(caida)
  })
})
