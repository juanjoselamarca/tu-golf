// La ficha de inscripción trae formato_juego con y sin sesión. El camino sin sesión tenía su propio SELECT
// sin esa columna y mostraba "Stroke Play" en un Scramble viejo al que llegó el link por WhatsApp (19-oct-2026).
import { describe, it, expect } from 'vitest'
import { fetchJoinInfo, fetchJoinInfoPublica } from '../joinFlow'

function admin(fila: Record<string, unknown> | null) {
  const selects: string[] = []
  const b: Record<string, unknown> = {}
  b.select = (cols: string) => { selects.push(cols); return b }
  b.eq = () => b
  b.maybeSingle = () => Promise.resolve({ data: fila, error: null })
  return { client: { from: () => b } as never, selects }
}

const fila = { id: 't1', status: 'open', organizer_id: 'o', format: 'stroke_play', formato_juego: 'scramble' }

describe('ficha de inscripción · columnas', () => {
  it('sin sesión pide formato_juego y devuelve el torneo visible', async () => {
    const a = admin(fila)
    const t = await fetchJoinInfoPublica(a.client, 'copa')
    expect(a.selects[0].split(", ")).toContain("formato_juego")
    expect(t !== 'borrador' ? t?.formato_juego : t).toBe('scramble')
  })

  it('sin sesión no muestra un borrador', async () => {
    // Solo dice «borrador» (LB-13), sin la ficha.
    expect(await fetchJoinInfoPublica(admin({ ...fila, status: 'draft' }).client, 'copa')).toBe('borrador')
  })

  it('un error de la base no se disfraza de "torneo no existe"', async () => {
    const a = admin(null)
    const caida = { code: '57014', message: 'canceling statement due to statement timeout' }
    ;(a.client as unknown as { from: () => { maybeSingle: () => Promise<unknown> } }).from().maybeSingle = () =>
      Promise.resolve({ data: null, error: caida })
    await expect(fetchJoinInfoPublica(a.client, 'copa')).rejects.toBe(caida)
    await expect(fetchJoinInfo(a.client, 'copa', 'u1')).rejects.toBe(caida)
  })

  it('con y sin sesión piden exactamente las mismas columnas', async () => {
    const pub = admin(null)
    await fetchJoinInfoPublica(pub.client, 'copa')
    const auth = admin(null)
    await fetchJoinInfo(auth.client, 'copa', 'u1')
    expect(auth.selects[0]).toBe(pub.selects[0])
  })
})
