// LB-13: la ficha de un torneo en borrador no es visible para quien abre el link, pero join-info debe poder
// decir «el organizador todavía no abre el torneo» en vez de «no existe». Sale de la MISMA lectura (Fable E v1).
import { describe, it, expect, vi } from 'vitest'
import { fetchJoinInfo, fetchJoinInfoPublica, FICHA_EN_BORRADOR } from '../joinFlow'

vi.mock('@/lib/data/tournaments/access', async (orig) =>
  (await import('@/lib/data/tournaments/__fixtures__/tournament-access')).withOwnerOnlyAccess(await orig()))

function admin(fila: unknown) {
  let lecturas = 0
  const b: Record<string, unknown> = {}
  b.select = () => { lecturas++; return b }
  b.eq = () => b
  b.maybeSingle = () => Promise.resolve({ data: fila, error: null })
  return { client: { from: () => b } as never, lecturas: () => lecturas }
}

describe('ficha en borrador', () => {
  it('pública: borrador → FICHA_EN_BORRADOR con UNA sola lectura; inexistente → null', async () => {
    const a = admin({ id: 't1', status: 'draft', organizer_id: 'o1' })
    expect(await fetchJoinInfoPublica(a.client, 'copa')).toBe(FICHA_EN_BORRADOR)
    expect(a.lecturas()).toBe(1)
    expect(await fetchJoinInfoPublica(admin(null).client, 'copa')).toBeNull()
  })

  it('con sesión ajena: borrador → FICHA_EN_BORRADOR (sin datos del torneo)', async () => {
    expect(await fetchJoinInfo(admin({ id: 't1', status: 'draft', organizer_id: 'o1' }).client, 'copa', 'u2')).toBe(FICHA_EN_BORRADOR)
  })

  it('un status desconocido no visible no se disfraza de borrador: null (404)', async () => {
    expect(await fetchJoinInfoPublica(admin({ id: 't1', status: 'raro', organizer_id: 'o1' }).client, 'copa')).toBeNull()
  })
})
