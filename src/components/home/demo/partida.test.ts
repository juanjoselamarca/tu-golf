import { describe, it, expect } from 'vitest'
import { cuenta, imagenDelResultado, misGolpes, posiciones, tabla, voz, MI_HCP, TARJETAS, TU, type Golpes } from './partida'
import { copaDeLaPortada, type FaseDeLaCopa } from './copa'
import { tarjetaDelEnVivo } from '@/app/torneo/[slug]/en-vivo/formats/tarjeta-en-vivo'

const resumen = (golpes: Golpes, tiger = true) => {
  const t = tabla(golpes, tiger)
  const p = posiciones(t)
  return t.map((f, i) => `${p[i]} ${f.name} ${f.gross_total} ${f.net_total} ${f.vs_par} ${f.thru}`)
}
const diceAl = (anotados: Golpes, extra: Partial<Parameters<typeof voz>[0]> = {}) =>
  voz({ pantalla: 'anotar', hoyo: 18, anotados, tigerTermino: true, cerrada: false, ...extra })

describe('la partida de la portada', () => {
  it('con 17 jugados vas primero; cuando Tiger cierra con birdie, empatan', () => {
    expect(resumen(misGolpes({}), false)).toEqual(['1 Tú 72 64 -3 17', 'T2 Tiger Muñoz 71 65 -2 17', 'T2 Bryson Soto 91 70 -2 18', '4 Phil Rojas 85 72 0 18'])
    expect(resumen(misGolpes({})).slice(0, 2)).toEqual(['T1 Tú 72 64 -3 17', 'T1 Tiger Muñoz 75 69 -3 18'])
  })

  it('birdie gana solo, par empata, bogey empata el segundo y doble queda tercero', () => {
    const puesto = (g: number) => { const t = tabla(misGolpes({ 18: g }), true); return posiciones(t)[t.findIndex((f) => f.id === TU)] }
    expect([3, 4, 5, 6, 7, 8].map(puesto)).toEqual(['1', '1', 'T1', 'T2', '3', 'T3'])
  })

  it('el renglón dice lo que va a pasar, y coincide con la tabla', () => {
    expect(diceAl({})).toBe('Par 5 de 511 yardas. Con birdie ganas.')
    expect(diceAl({ 18: 4 })).toBe('Birdie en el 18: ganas el torneo.')
    expect(diceAl({ 18: 5 })).toBe('Par en el 18: empatas el primer lugar.')
    expect(diceAl({ 18: 6 })).toBe('Bogey en el 18: empatas el 2° lugar.')
    expect(diceAl({ 18: 7 })).toBe('Doble en el 18: quedas en el 3° lugar.')
    expect(diceAl({ 18: 8 })).toBe('+3 en el 18: empatas el 3° lugar.')
    expect(diceAl({ 18: 2 })).toBe('Albatros en el 18: ganas el torneo.')
  })

  it('no promete que con birdie ganas si se empeoró un hoyo anterior', () => {
    expect(diceAl({ 17: 9 })).toBe('Par 5 de 511 yardas.')
  })

  it('al final cuenta cómo te fue', () => {
    const final = (g: number, pantalla: 'tabla' | 'imagen') => diceAl({ 18: g }, { pantalla, cerrada: true })
    expect(final(4, 'tabla')).toBe('Ganaste. Abre cualquier tarjeta.')
    expect(final(5, 'tabla')).toBe('Empataste el primer lugar.')
    expect(final(6, 'tabla')).toBe('Quedaste T2. Abre cualquier tarjeta.')
    expect(final(7, 'tabla')).toBe('Quedaste 3°. Abre cualquier tarjeta.')
    expect(final(6, 'imagen')).toBe('Esta vez ganó Tiger.')
  })

  it('el renglón siempre cabe en una línea del celular: dos empujan el teléfono y cortan su botón', () => {
    const dichos = [3, 4, 5, 6, 7, 8, 9].flatMap((g) => [
      diceAl({ 18: g }), ...(['tabla', 'imagen'] as const).map((pantalla) => diceAl({ 18: g }, { pantalla, cerrada: true })),
    ]).concat(diceAl({}), diceAl({ 17: 9 }), ...[true, false].map((tigerTermino) => diceAl({}, { pantalla: 'tabla', tigerTermino })))
    expect(dichos.filter((d) => d.length > 40)).toEqual([])
  })

  it('la imagen lleva los números de la tabla, y el hándicap siempre entero', () => {
    const img = imagenDelResultado(misGolpes({ 18: 4 }))
    expect(img.filas.map((f) => [f.posicion, f.nombres[0], ...f.valores])).toEqual([
      ['1', 'Tú', '8', '76', '68'], ['2', 'Tiger Muñoz', '6', '75', '69'], ['3', 'Bryson Soto', '21', '91', '70'], ['4', 'Phil Rojas', '13', '85', '72'],
    ])
    expect(img.filas.filter((f) => f.gana).map((f) => f.id)).toEqual([TU])
  })

  it('cada fila abre su tarjeta, también con la ronda en juego, y suma lo que dice la tabla', () => {
    for (const p of tabla(misGolpes({}), true)) {
      const t = tarjetaDelEnVivo(p, TARJETAS)
      expect(Object.values(t!.scores).reduce((a, b) => a + b, 0)).toBe(p.gross_total)
      expect(t!.courseHandicap).toBe(p.handicap_index)
    }
  })

  it('la cuenta del anotador es la de la tabla', () => {
    expect(cuenta(misGolpes({ 18: 4 }), MI_HCP)).toEqual({ gross: 76, neto: 68, vsPar: -4, jugados: 18 })
  })
})

describe('la copa de la portada', () => {
  const copa = (f: FaseDeLaCopa) => copaDeLaPortada(f, ['Team Jr.', 'Team Sr.'])
  it('1 a 1, después 2 a 1, y el último match la decide 3 a 1', () => {
    expect(([0, 1, 2] as const).map((f) => copa(f).marcador!.oficial)).toEqual([{ A: 1, B: 1 }, { A: 2, B: 1 }, { A: 3, B: 1 }])
    expect(([0, 1, 2] as const).map((f) => copa(f).marcador!.decidida)).toEqual([null, null, 'A'])
    expect(copa(2).matches.map((m) => m.estado)).toEqual(['cerrado', 'cerrado', 'cerrado', 'cerrado'])
  })
  it('todo match trae su hoyo a hoyo: al abrirlo no aparece vacío', () => {
    for (const m of copa(2).matches) expect(m.hoyos.filter((h) => h.golpesA != null && h.golpesB != null).length).toBe(m.jugados)
  })
})
