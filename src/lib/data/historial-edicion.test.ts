import { describe, it, expect } from 'vitest'
import { calcularDiferencial } from '@/lib/indice-golfers'
import { actualizarScoresDeRonda, estimadosTrasEditar } from './historial-edicion'

type Cadena = Array<[string, unknown[]]>

/** Cliente falso: cada tabla responde lo indicado; registra las cadenas para afirmar sobre el UPDATE. */
function fake(porTabla: Record<string, (c: Cadena) => { data?: unknown; error?: unknown }>) {
  const llamadas: Array<{ tabla: string; cadena: Cadena }> = []
  return {
    llamadas,
    from(tabla: string) {
      const cadena: Cadena = []
      llamadas.push({ tabla, cadena })
      const proxy: Record<string, unknown> = new Proxy({}, {
        get(_t, prop) {
          if (prop === 'then') return (res: (v: unknown) => unknown) => Promise.resolve({ data: null, error: null, ...(porTabla[tabla]?.(cadena) ?? {}) }).then(res)
          return (...args: unknown[]) => { cadena.push([String(prop), args]); return proxy }
        },
      })
      return proxy
    },
  }
}

/** La fila que se edita; la ventana del índice del día (la lectura ordenada por fecha) sin rondas previas. */
const laFila = (f: unknown) => (c: Cadena) => (c.some(x => x[0] === 'order') ? { data: [] } : { data: f, error: null })

const TEE = { rating: 71.3, slope: 128, front_course_rating: 35.6, front_slope_rating: 126, back_course_rating: 35.7, back_slope_rating: 130 }
const update = (sb: ReturnType<typeof fake>) =>
  sb.llamadas.filter(l => l.tabla === 'historical_rounds').map(l => l.cadena.find(c => c[0] === 'update')).find(Boolean)?.[1][0] as Record<string, unknown>

describe('estimadosTrasEditar', () => {
  it('un hoyo corregido deja de ser estimado; los demás siguen', () => {
    const est = [{ hoyo: 2, motivo: 'concedido' }, { hoyo: 9, motivo: 'no_jugado' }]
    expect(estimadosTrasEditar(est, null, [4, 6, 4], [4, 5, 4])).toEqual([{ hoyo: 9, motivo: 'no_jugado' }])
  })
  it('usa metadata.hoyos: una ronda de 9 desde el 10 guarda el hoyo 11 en la posición 1', () => {
    const hoyos = [10, 11, 12, 13, 14, 15, 16, 17, 18]
    expect(estimadosTrasEditar([{ hoyo: 11, motivo: 'concedido' }], hoyos, [4, 6], [4, 5])).toEqual([])
    expect(estimadosTrasEditar([{ hoyo: 2, motivo: 'concedido' }], hoyos, [4, 6], [4, 5])).toEqual([{ hoyo: 2, motivo: 'concedido' }])
  })
})

describe('actualizarScoresDeRonda', () => {
  const fila = (extra: Record<string, unknown> = {}) => ({
    user_id: 'u1', played_at: '2026-10-01', created_at: '2026-10-01T20:00:00Z', course_id: 'c1', tee_color: 'azul', slope_rating: 128, course_rating: 71.3, formato_juego: 'stroke_play',
    scores: Array(18).fill(5), metadata: { hoyos: Array.from({ length: 18 }, (_, i) => i + 1) }, ...extra,
  })

  it('recalcula el DIFERENCIAL con el total nuevo (antes quedaba el viejo y el índice no se movía)', async () => {
    const sb = fake({ historical_rounds: laFila(fila()), course_tees: () => ({ data: TEE }) })
    const nuevos = Array(18).fill(4)
    const r = await actualizarScoresDeRonda(sb as never, { id: 'h1', scores: nuevos })
    expect(r.ok).toBe(true)
    const u = update(sb)
    expect(u.total_gross).toBe(72)
    expect(u.holes_played).toBe(18)
    expect(Number(u.diferencial)).toBeCloseTo((72 - 71.3) * 113 / 128, 2)
  })

  it('borrar la ida de una tarjeta de 18 deja una de 9 que mide con la vuelta (#1274)', async () => {
    const sb = fake({ historical_rounds: laFila(fila({ metadata: null })), course_tees: () => ({ data: [{ nombre: 'azul', genero: 'M', ...TEE }] }) })
    await actualizarScoresDeRonda(sb as never, { id: 'h1', scores: [...Array(9).fill(null), ...Array(9).fill(5)] })
    const u = update(sb)
    expect(u.holes_played).toBe(9)
    expect(Number(u.diferencial)).toBeCloseTo(calcularDiferencial(45, 71.3, 128, 9, { cr9h: 35.7, slope9h: 130 })!, 2)
  })

  it('match de 9 decidido 5&4: completar los 4 hoyos no jugados con golpes reales habilita el diferencial', async () => {
    const est = [6, 7, 8, 9].map(h => ({ hoyo: h, motivo: 'no_jugado' }))
    const base = fila({ formato_juego: 'match_play', scores: [4, 4, 4, 4, 4, 4, 4, 4, 4], metadata: { hoyos: [1, 2, 3, 4, 5, 6, 7, 8, 9], estimados: est } })
    // Sin tocar los estimados: sigue sin diferencial (sólo 5 jugados).
    const sb1 = fake({ historical_rounds: laFila(base), course_tees: () => ({ data: TEE }) })
    await actualizarScoresDeRonda(sb1 as never, { id: 'h1', scores: [3, 4, 4, 4, 4, 4, 4, 4, 4] })
    expect(update(sb1).diferencial).toBeNull()
    // Corrigiendo los 4: ya no hay estimados y hay diferencial.
    const sb2 = fake({ historical_rounds: laFila(base), course_tees: () => ({ data: TEE }) })
    await actualizarScoresDeRonda(sb2 as never, { id: 'h1', scores: [4, 4, 4, 4, 4, 5, 5, 5, 5] })
    const u = update(sb2)
    expect(u.metadata).not.toHaveProperty('estimados')
    expect(u.diferencial).not.toBeNull()
  })

  it('bola compartida: sin diferencial aunque cambien los golpes', async () => {
    const sb = fake({ historical_rounds: laFila(fila({ formato_juego: 'scramble' })), course_tees: () => ({ data: TEE }) })
    await actualizarScoresDeRonda(sb as never, { id: 'h1', scores: Array(18).fill(4) })
    expect(update(sb).diferencial).toBeNull()
  })

  it('sin cancha: usa los ratings guardados en la fila', async () => {
    const sb = fake({ historical_rounds: laFila(fila({ course_id: null })) })
    await actualizarScoresDeRonda(sb as never, { id: 'h1', scores: Array(18).fill(4) })
    expect(Number(update(sb).diferencial)).toBeCloseTo((72 - 71.3) * 113 / 128, 2)
  })

  it('la fila no se pudo leer (RLS / no existe) → noop, sin UPDATE', async () => {
    const sb = fake({ historical_rounds: laFila(null) })
    const r = await actualizarScoresDeRonda(sb as never, { id: 'h1', scores: [4] })
    expect(r).toMatchObject({ ok: false, reason: 'noop' })
    expect(update(sb)).toBeUndefined()
  })

  it('tarjeta de FedeGolf (oficial, sin golpes por hoyo): no se edita ni se pisa su diferencial', async () => {
    const sb = fake({ historical_rounds: laFila(fila({ import_source: 'fedegolf', scores: null })) })
    const r = await actualizarScoresDeRonda(sb as never, { id: 'h1', scores: [4, 4, 4] })
    expect(r.ok).toBe(false)
    expect(update(sb)).toBeUndefined()
  })

  it('una ronda de 9 no crece a 10 hoyos por una casilla de más', async () => {
    const nueve = fila({ scores: Array(9).fill(4), metadata: { hoyos: [10, 11, 12, 13, 14, 15, 16, 17, 18] } })
    const sb = fake({ historical_rounds: laFila(nueve), course_tees: () => ({ data: TEE }) })
    await actualizarScoresDeRonda(sb as never, { id: 'h1', scores: [...Array(9).fill(4), 5] })
    const u = update(sb)
    expect(u.holes_played).toBe(9)
    expect((u.scores as unknown[]).length).toBe(9)
  })
})


describe('actualizarScoresDeRonda — Adjusted Gross Score WHS 3.1 (#545)', () => {
  const PAR = [4, 4, 3, 5, 4, 3, 4, 4, 5, 4, 3, 4, 4, 3, 4, 4, 5, 5]
  const H18 = PAR.map((_, i) => i + 1)
  const base = {
    user_id: 'u1', played_at: '2026-10-01', created_at: '2026-10-01T20:00:00Z', import_source: null, course_id: 'c1', tee_color: 'azul', slope_rating: 128, course_rating: 71.3, formato_juego: 'stroke_play',
    scores: PAR.map(p => p + 1), par_per_hole: Object.fromEntries(PAR.map((p, i) => [String(i + 1), p])), metadata: { hoyos: H18 },
  }
  const tablas = () => fake({
    historical_rounds: laFila(base),
    course_tees: () => ({ data: TEE }),
    course_holes: () => ({ data: H18.map(n => ({ numero: n, par: PAR[n - 1], stroke_index: n, recorrido: null })) }),
    courses: () => ({ data: { slope_rating: 128, course_rating: 71.3, par_total: 72 } }),
    profiles: () => ({ data: { indice: 12 } }),
  })

  it('corregir a un 11 en el par 5 de SI 4 (índice 12 → CH 13): el diferencial sale del ajustado (tope 8)', async () => {
    const sb = tablas()
    const nuevos = PAR.map(p => p + 1); nuevos[3] = 11
    const bruto = nuevos.reduce((a, b) => a + b, 0)
    const r = await actualizarScoresDeRonda(sb as never, { id: 'h1', scores: nuevos })
    expect(r).toMatchObject({ ok: true, total_gross: bruto, adjusted_gross: bruto - 3 })
    const u = update(sb)
    expect(u.total_gross).toBe(bruto)
    expect(u.adjusted_gross).toBe(bruto - 3)
    expect(Number(u.diferencial)).toBeCloseTo(((bruto - 3) - 71.3) * 113 / 128, 2)
    expect((u.metadata as { ajuste_whs: { hoyos_topados: unknown } }).ajuste_whs.hoyos_topados).toEqual([{ hoyo: 4, gross: 11, tope: 8 }])
  })

  it('sin tee_color: el CH del tope sale de los ratings guardados (los del diferencial), no de un tee cualquiera de la cancha', async () => {
    const sb = fake({
      historical_rounds: laFila({ ...base, tee_color: null }),
      // Un tee bajo de la misma cancha: `ilike '%'` lo devolvería.
      course_tees: () => ({ data: { rating: 66, slope: 115 } }),
      course_holes: () => ({ data: H18.map(n => ({ numero: n, par: PAR[n - 1], stroke_index: n, recorrido: null })) }),
      courses: () => ({ data: { slope_rating: 128, course_rating: 71.3, par_total: 72 } }),
      profiles: () => ({ data: { indice: 12 } }),
    })
    const nuevos = PAR.map(p => p + 1); nuevos[3] = 11
    await actualizarScoresDeRonda(sb as never, { id: 'h1', scores: nuevos })
    const u = update(sb)
    // Guardados 71.3/128: round(12 × 128/113 + (71.3 − 72)) = 13 (con el tee bajo sería 6).
    expect((u.metadata as { ajuste_whs: { course_hcp: number } }).ajuste_whs.course_hcp).toBe(13)
    expect(Number(u.diferencial)).toBeCloseTo(((u.adjusted_gross as number) - 71.3) * 113 / 128, 2)
  })

  it('ronda sin ajuste guardado: el tope usa el índice del día de la ronda, no el de hoy del perfil', async () => {
    const sb = fake({
      historical_rounds: laFila(base),
      course_tees: () => ({ data: TEE }),
      course_holes: () => ({ data: H18.map(n => ({ numero: n, par: PAR[n - 1], stroke_index: n, recorrido: null })) }),
      courses: () => ({ data: { slope_rating: 128, course_rating: 71.3, par_total: 72 } }),
      indice_historial: () => ({ data: [{ indice: 10, fecha: '2026-09-20T12:00:00Z' }, { indice: 25, fecha: '2026-10-15T12:00:00Z' }] }),
      profiles: () => ({ data: { indice: 25 } }),
    })
    const nuevos = PAR.map(p => p + 1); nuevos[3] = 11
    await actualizarScoresDeRonda(sb as never, { id: 'h1', scores: nuevos })
    // Índice 10 → CH 11: un golpe en el SI 4, tope 8 (con el 25 de hoy serían dos, tope 9).
    expect((update(sb).metadata as { ajuste_whs: Record<string, unknown> }).ajuste_whs).toMatchObject({ indice: 10, course_hcp: 11, hoyos_topados: [{ hoyo: 4, gross: 11, tope: 8 }] })
  })

  const FICHAS = [
    { id: 'c1', nombre: 'C.G. Uno - Uno (VARONES)', par_total: 72, fuente: 'fedegolf', fedegolf_club_id: 9, activa: true, canonical_course_id: null },
    { id: 'c1d', nombre: 'C.G. Uno - Uno (DAMAS)', par_total: 72, fuente: 'fedegolf', fedegolf_club_id: 9, activa: true, canonical_course_id: null },
  ]
  // #1236: corregir un golpe de una jugadora en un tee que solo tiene rating de varones no le crea un diferencial.
  it.each([['F', true], ['M', false]] as const)('perfil %s en un tee solo de varones: diferencial nulo = %s', async (genero, nulo) => {
    const sb = fake({
      historical_rounds: laFila({ ...base, slope_rating: null, course_rating: null }),
      course_tees: c => {
        if (c.find(([m, a]) => m === 'eq' && a[0] === 'course_id')?.[1][1] === 'c1d') return { data: [] }
        return c.some(([m]) => m === 'ilike') ? { data: [{ nombre: 'azul', genero: 'M', ...TEE }] } : { data: [{ nombre: 'azul', genero: 'M' }] }
      },
      course_holes: () => ({ data: H18.map(n => ({ numero: n, par: PAR[n - 1], stroke_index: n, recorrido: null })) }),
      courses: c => (c.some(([m]) => m === 'maybeSingle' || m === 'single') ? { data: { slope_rating: 128, course_rating: 71.3, par_total: 72 } } : { data: FICHAS }),
      profiles: () => ({ data: { genero, indice: 12 } }),
    })
    await actualizarScoresDeRonda(sb as never, { id: 'h1', scores: PAR.map(p => p + 2) })
    expect(update(sb).diferencial == null).toBe(nulo)
  })

  // Una fila de antes del arreglo trae guardados los ratings de varones: editarla no se los vuelve a usar a ella.
  // c1 = la carta VARONES (azul solo M); c1d = su hermana DAMAS (con o sin azul de damas).
  const AZUL_F = { nombre: 'azul', genero: 'F', rating: 74.2, slope: 133, front_course_rating: null, front_slope_rating: null, back_course_rating: null, back_slope_rating: null }
  const filaDanada = (genero: string | null, perfilFalla = false, hermanaConAzul = false, fichasFallan = false) => fake({
    historical_rounds: laFila(base),
    course_tees: c => {
      const ficha = c.find(([m, a]) => m === 'eq' && a[0] === 'course_id')?.[1][1]
      if (ficha === 'c1d') return { data: hermanaConAzul ? [AZUL_F] : [] }
      return c.some(([m]) => m === 'ilike') ? { data: [{ nombre: 'azul', genero: 'M', ...TEE }] } : { data: [{ nombre: 'azul', genero: 'M' }] }
    },
    course_holes: () => ({ data: H18.map(n => ({ numero: n, par: PAR[n - 1], stroke_index: n, recorrido: null })) }),
    courses: c => (c.some(([m]) => m === 'maybeSingle' || m === 'single') ? { data: { slope_rating: 128, course_rating: 71.3, par_total: 72 } } : fichasFallan ? { error: { message: 'red' } } : { data: FICHAS }),
    profiles: () => (perfilFalla ? { error: { message: 'red' } } : { data: { genero, indice: 12 } }),
  })
  it('jugadora en un tee solo de varones, con el azul en su carta DAMAS: se mide con el de damas', async () => {
    const sb = filaDanada('F', false, true)
    const nuevos = PAR.map(p => p + 2)
    await actualizarScoresDeRonda(sb as never, { id: 'h1', scores: nuevos })
    const u = update(sb)
    expect(Number(u.diferencial)).toBeCloseTo(((u.adjusted_gross as number) - 74.2) * 113 / 133, 2)
  })
  it('fila con ratings de varones guardados: una jugadora queda sin diferencial al editarla', async () => {
    const sb = filaDanada('F')
    await actualizarScoresDeRonda(sb as never, { id: 'h1', scores: PAR.map(p => p + 2) })
    expect(update(sb).diferencial).toBeNull()
  })
  it('si ya se sabe que su tee es solo de varones y falla leer su carta: error reintentable, sin tocar la fila', async () => {
    const sb = filaDanada('F', false, false, true)
    const r = await actualizarScoresDeRonda(sb as never, { id: 'h1', scores: PAR.map(p => p + 2) })
    expect(r).toMatchObject({ ok: false, reason: 'error' })
    expect(update(sb)).toBeUndefined()
  })
  it('con su género leído, si falla saber de qué género es su tee: error reintentable, sin tocar la fila', async () => {
    const sb = fake({
      historical_rounds: laFila(base),
      course_tees: c => (c.some(([m]) => m === 'ilike') ? { data: [{ nombre: 'azul', genero: 'M', ...TEE }] } : { error: { message: 'red' } }),
      course_holes: () => ({ data: H18.map(n => ({ numero: n, par: PAR[n - 1], stroke_index: n, recorrido: null })) }),
      courses: c => (c.some(([m]) => m === 'maybeSingle' || m === 'single') ? { data: { slope_rating: 128, course_rating: 71.3, par_total: 72 } } : { data: FICHAS }),
      profiles: () => ({ data: { genero: 'F', indice: 12 } }),
    })
    const r = await actualizarScoresDeRonda(sb as never, { id: 'h1', scores: PAR.map(p => p + 2) })
    expect(r).toMatchObject({ ok: false, reason: 'error' })
    expect(update(sb)).toBeUndefined()
  })
  it('si el perfil no se puede leer, se usan los ratings guardados, como siempre', async () => {
    const sb = filaDanada('F', true)
    await actualizarScoresDeRonda(sb as never, { id: 'h1', scores: PAR.map(p => p + 2) })
    expect(update(sb).diferencial).not.toBeNull()
  })

  it('bola compartida: adjusted_gross null y sin detalle de ajuste', async () => {
    const sb = fake({ historical_rounds: laFila({ ...base, formato_juego: 'scramble', metadata: { hoyos: H18, ajuste_whs: { viejo: true } } }), course_tees: () => ({ data: TEE }) })
    await actualizarScoresDeRonda(sb as never, { id: 'h1', scores: Array(18).fill(4) })
    const u = update(sb)
    expect(u.adjusted_gross).toBeNull()
    expect(u.metadata).not.toHaveProperty('ajuste_whs')
  })
})
