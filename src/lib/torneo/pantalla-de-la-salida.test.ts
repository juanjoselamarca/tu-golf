import { describe, expect, it } from 'vitest'
import { abreLaPantallaDeLaSalida, formatoConPantallaDeSalida, pantallasDeLasTarjetas, tipoDeSalidaDeLaTarjeta } from './pantalla-de-la-salida'

const COPA = { slug: 'lb', grupoId: 'g3', formato: 'match_play' }

describe('pantalla de la salida (fuente única: scorer y portada del evento)', () => {
  it('match play de una copa: copa; match play suelto o sin grupo: ninguna', () => {
    expect(tipoDeSalidaDeLaTarjeta('match_play', COPA)).toBe('copa')
    expect(tipoDeSalidaDeLaTarjeta('match_play', { slug: 'lb' })).toBeNull()
    expect(tipoDeSalidaDeLaTarjeta('match_play', null)).toBeNull()
  })
  it('scramble o foursome de un torneo: parejas; de una ronda libre suelta: ninguna', () => {
    expect(tipoDeSalidaDeLaTarjeta('scramble', { slug: 'ph', grupoId: 'g1', formato: 'scramble' })).toBe('parejas')
    expect(tipoDeSalidaDeLaTarjeta('foursome', { slug: 'ph' })).toBe('parejas')
    expect(tipoDeSalidaDeLaTarjeta('scramble', null)).toBeNull()
    expect(tipoDeSalidaDeLaTarjeta('scramble', undefined)).toBeNull()
  })
  it('stroke play y best ball: nunca (cada tarjeta en su scorer)', () => {
    expect(tipoDeSalidaDeLaTarjeta('stroke_play', { slug: 't' })).toBeNull()
    expect(tipoDeSalidaDeLaTarjeta('best_ball', { slug: 't' })).toBeNull()
    expect(formatoConPantallaDeSalida('stroke_play')).toBe(false)
    expect(formatoConPantallaDeSalida('scramble')).toBe(true)
    expect(formatoConPantallaDeSalida('match_play')).toBe(true)
  })
  it('la copa abre desde una tarjeta; las parejas desde dos (una pareja sola: el scorer de siempre)', () => {
    expect(abreLaPantallaDeLaSalida('copa', 1)).toBe(true)
    expect(abreLaPantallaDeLaSalida('parejas', 1)).toBe(false)
    expect(abreLaPantallaDeLaSalida('parejas', 2)).toBe(true)
    expect(abreLaPantallaDeLaSalida(null, 3)).toBe(false)
  })
})

describe('pantallasDeLasTarjetas (la portada: un botón por pantalla del scorer)', () => {
  type Opc = { slug?: string; tee?: string | null; orden?: number | null; formato?: string; formatoTorneo?: string; inicio?: number; holes?: number }
  const t = (codigo: string, o: Opc = {}) => ({
    codigo,
    torneo: { slug: o.slug ?? 'ryder' },
    salida: {
      grupoId: `g-${codigo}`, teeTime: o.tee === undefined ? '08:10' : o.tee, orden: o.orden ?? null,
      hoyoInicio: o.inicio ?? 1, holes: o.holes ?? 9,
      formatoDeLaRonda: o.formato ?? 'match_play', formatoDelTorneo: o.formatoTorneo ?? 'match_play',
    },
  })
  const codigos = (g: Array<Array<{ codigo: string }>>) => g.map(x => x.map(y => y.codigo))

  it('copa: los matches de la misma salida van juntos, en orden de salida (aunque lleguen al revés)', () => {
    expect(codigos(pantallasDeLasTarjetas([t('M4', { orden: 4 }), t('M3', { orden: 3 }), t('M7', { tee: '09:00', orden: 7 })])))
      .toEqual([['M3', 'M4'], ['M7']])
  })
  it('parejas del Padre-Hijo: las dos de la salida en una; otra hora, aparte', () => {
    const ph = { slug: 'ph', formato: 'scramble', formatoTorneo: 'scramble', inicio: 10 }
    expect(codigos(pantallasDeLasTarjetas([t('P1', { ...ph, orden: 1 }), t('P2', { ...ph, orden: 2 }), t('P3', { ...ph, tee: '08:20', orden: 3 })])))
      .toEqual([['P1', 'P2'], ['P3']])
  })
  it('nunca se unen: sin hora, otros hoyos, otro torneo, stroke play o ronda libre suelta', () => {
    expect(codigos(pantallasDeLasTarjetas([t('A', { tee: null }), t('B', { tee: null })]))).toEqual([['A'], ['B']])
    expect(codigos(pantallasDeLasTarjetas([t('A'), t('B', { inicio: 10 })]))).toEqual([['A'], ['B']])
    expect(codigos(pantallasDeLasTarjetas([t('A'), t('B', { slug: 'otro' })]))).toEqual([['A'], ['B']])
    const sp = { formato: 'stroke_play', formatoTorneo: 'stroke_play' }
    expect(codigos(pantallasDeLasTarjetas([t('A', sp), t('B', sp)]))).toEqual([['A'], ['B']])
    expect(codigos(pantallasDeLasTarjetas([{ codigo: 'L', torneo: null, salida: null }, t('A')]))).toEqual([['L'], ['A']])
  })
  it('sin el orden de salida, desempata por grupo (como fetchTarjetasDeMiSalida)', () => {
    expect(codigos(pantallasDeLasTarjetas([t('B'), t('A')]))).toEqual([['A', 'B']])
  })
})
