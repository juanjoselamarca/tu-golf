/**
 * #1059 (2ª vuelta): un par PARCIAL nunca puebla el catálogo compartido. `resolveCourse`
 * real, con el RPC `resolve_and_link_course` simulado: se mira el `p_par_per_hole` que recibe.
 */
import { describe, it, expect, vi } from 'vitest'
import { resolverTarjetaImportada } from './import-tarjeta'

const PAR18 = [5, 4, 3, 4, 4, 3, 4, 4, 5, 3, 4, 4, 5, 3, 4, 4, 5, 4]
const del1 = (n: number) => Array.from({ length: n }, (_, i) => i + 1)
const parCompleto = (n: number) => Object.fromEntries(del1(n).map(h => [String(h), PAR18[h - 1]]))

function fakeConRpc() {
  const rpc = vi.fn(async () => ({ data: { course_id: 'c1', course_created: false, holes_populated: false, match_score: 0.9 }, error: null }))
  const sb = {
    rpc,
    from() {
      const proxy: Record<string, unknown> = new Proxy({}, {
        get(_t, prop) {
          if (prop === 'then') return (ok: (v: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(ok)
          return () => proxy
        },
      })
      return proxy
    },
  }
  return { sb, rpc }
}

const base = {
  userId: 'u1', courseName: 'C.G. Los Leones', courseId: null, teeColor: null,
  scores: del1(18).map(h => PAR18[h - 1] + 1), totalGross: 90, holesPlayed: 18,
  formatoJuego: 'stroke_play', source: 'photo_scan', playedAt: '2026-12-01', metadata: {},
}

describe('resolverTarjetaImportada → resolve_and_link_course: sólo un par completo puebla el catálogo', () => {
  it('par parcial (un hoyo descartado): p_par_per_hole null', async () => {
    const { sb, rpc } = fakeConRpc()
    const parcial = parCompleto(18)
    delete parcial['7']
    await resolverTarjetaImportada(sb as never, { ...base, parPerHole: parcial }, null)
    expect(rpc).toHaveBeenCalledWith('resolve_and_link_course', expect.objectContaining({ p_par_per_hole: null }))
  })

  it('par completo de los 18: se pasa tal cual', async () => {
    const { sb, rpc } = fakeConRpc()
    await resolverTarjetaImportada(sb as never, { ...base, parPerHole: parCompleto(18) }, null)
    expect(rpc).toHaveBeenCalledWith('resolve_and_link_course', expect.objectContaining({ p_par_per_hole: parCompleto(18) }))
  })

  it('sin par: null', async () => {
    const { sb, rpc } = fakeConRpc()
    await resolverTarjetaImportada(sb as never, { ...base, parPerHole: null }, null)
    expect(rpc).toHaveBeenCalledWith('resolve_and_link_course', expect.objectContaining({ p_par_per_hole: null }))
  })

  it('9 golpes con par de 17 claves: null', async () => {
    const { sb, rpc } = fakeConRpc()
    const par17 = parCompleto(18)
    delete par17['14']
    await resolverTarjetaImportada(sb as never, { ...base, scores: base.scores.slice(0, 9), holesPlayed: 9, totalGross: 45, parPerHole: par17 }, null)
    expect(rpc).toHaveBeenCalledWith('resolve_and_link_course', expect.objectContaining({ p_par_per_hole: null }))
  })

  it('9 golpes con par 1..18 completo: se pasa', async () => {
    const { sb, rpc } = fakeConRpc()
    await resolverTarjetaImportada(sb as never, { ...base, scores: base.scores.slice(0, 9), holesPlayed: 9, totalGross: 45, parPerHole: parCompleto(18) }, null)
    expect(rpc).toHaveBeenCalledWith('resolve_and_link_course', expect.objectContaining({ p_par_per_hole: parCompleto(18) }))
  })

  it('par con una clave "19": null', async () => {
    const { sb, rpc } = fakeConRpc()
    await resolverTarjetaImportada(sb as never, { ...base, parPerHole: { ...parCompleto(18), '19': 4 } }, null)
    expect(rpc).toHaveBeenCalledWith('resolve_and_link_course', expect.objectContaining({ p_par_per_hole: null }))
  })

  it('back 9 (metadata.hoyos 10..18) con par completo por posición: null (no escribe los hoyos 1..9)', async () => {
    const { sb, rpc } = fakeConRpc()
    await resolverTarjetaImportada(sb as never, {
      ...base, scores: base.scores.slice(9), holesPlayed: 9, totalGross: 45,
      parPerHole: parCompleto(9), metadata: { hoyos: del1(9).map(h => h + 9) },
    }, null)
    expect(rpc).toHaveBeenCalledWith('resolve_and_link_course', expect.objectContaining({ p_par_per_hole: null }))
  })
})
