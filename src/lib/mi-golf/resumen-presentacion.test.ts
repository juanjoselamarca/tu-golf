import { describe, it, expect } from 'vitest'
import { getNivel } from '@/golf/stats/categoria'
import {
  rutaDeEnJuego, textosDeEnJuego, bandaDeCategoria, detalleDeRonda, textoVsPar, textoDelDiferencial, lugarYFecha,
  resumenConErrores,
} from './resumen-presentacion'
import { conDatos, todoConError } from '@/components/mi-golf/resumen/__fixtures__/resumen-vm'

const LEONES = { nombre: 'C.G. Los Leones', recorrido: null, esFederado: true, monograma: 'LL', logo: null }

describe('franja en juego', () => {
  const ronda = { estado: 'ok', tipo: 'ronda', id: 'r1', codigo: 'AB12', club: LEONES, formatoJuego: 'scramble', holes: 9, anoto: true, anotaSuFila: false } as const

  it('«Ir» según el rol: quien anota va a su scorer; quien no, a la vista de espectador', () => {
    expect(rutaDeEnJuego(ronda)).toBe('/ronda-libre/AB12/score-grupo')
    expect(rutaDeEnJuego({ ...ronda, anoto: false })).toBe('/ronda-libre/AB12')
    // Ronda libre común sin admin_mode: el jugador anota su fila desde /score (`anotaSuFilaDesdeScore`).
    expect(rutaDeEnJuego({ ...ronda, anoto: false, anotaSuFila: true })).toBe('/ronda-libre/AB12/score')
    const torneo = { estado: 'ok', tipo: 'torneo', id: 't', slug: 'lb-open', nombre: 'LB Open', tarjetaQueAnoto: null, tarjetaDeSuFila: null } as const
    expect(rutaDeEnJuego(torneo)).toBe('/torneo/lb-open/en-vivo')
    expect(rutaDeEnJuego({ ...torneo, tarjetaQueAnoto: 'QW34' })).toBe('/ronda-libre/QW34/score-grupo')
    expect(rutaDeEnJuego({ ...torneo, tarjetaDeSuFila: 'AB12' })).toBe('/ronda-libre/AB12/score')
    expect(rutaDeEnJuego({ ...torneo, tarjetaQueAnoto: 'QW34', tarjetaDeSuFila: 'AB12' })).toBe('/ronda-libre/QW34/score-grupo')
  })

  it('dice el formato, el club oficial y los hoyos', () => {
    expect(textosDeEnJuego(ronda)).toEqual({ titulo: 'Scramble en juego', detalle: 'C.G. Los Leones, 9 hoyos' })
    expect(textosDeEnJuego({ ...ronda, formatoJuego: null, holes: null })).toEqual({ titulo: 'Ronda en juego', detalle: 'C.G. Los Leones' })
    expect(textosDeEnJuego({ estado: 'ok', tipo: 'torneo', id: 't', slug: 's', nombre: 'LB Open', tarjetaQueAnoto: null, tarjetaDeSuFila: null })).toEqual({ titulo: 'Torneo en juego', detalle: 'LB Open' })
  })
})

describe('bandaDeCategoria', () => {
  it('índice 8.5 (Avanzado): 5.5 golpes para Scratch, extremos rotulados con la categoría vecina', () => {
    const b = bandaDeCategoria(getNivel(8.5))
    expect(b.golpes).toBe('5.5 golpes para Scratch')
    expect(b.izquierda).toBe('Intermedio 10')
    expect(b.derecha).toBe('Scratch 3')
    expect(b.relleno).toBeCloseTo(1 - 5.5 / 7, 5)
  })

  it('Scratch: sin categoría mejor', () => {
    const b = bandaDeCategoria(getNivel(1.2))
    expect(b.derecha).toBeNull()
    expect(b.golpes).toBe('La categoría más alta')
  })

  it('Novato: sin categoría peor; el relleno nunca sale de 0..1', () => {
    const b = bandaDeCategoria(getNivel(36))
    expect(b.izquierda).toBeNull()
    expect(b.relleno).toBeGreaterThanOrEqual(0)
    expect(b.relleno).toBeLessThanOrEqual(1)
  })
})

describe('textos de la última ronda', () => {
  it('detalle: recorrido, tee, nueve hoyos y fecha', () => {
    const club = { ...LEONES, nombre: 'C.G. Las Brisas De Santo Domingo', recorrido: 'Sur - Norte' }
    expect(detalleDeRonda({ club, tee: 'Rojo', fecha: '2026-12-06', hoyos: 18 })).toBe('Sur - Norte, tee rojo, domingo 6 dic')
    expect(detalleDeRonda({ club: LEONES, tee: null, fecha: '2026-11-13', hoyos: 9 })).toBe('9 hoyos, viernes 13 nov')
  })

  it('vs par y diferencial: sin dato no se inventa', () => {
    expect(textoVsPar(17)).toBe('+17')
    expect(textoVsPar(0)).toBe('E')
    expect(textoVsPar(null)).toBeNull()
    expect(textoDelDiferencial(14.17)).toBe('Diferencial 14.2')
    expect(textoDelDiferencial(null)).toBe('No cuenta para tu índice')
  })

  it('lugar y fecha del torneo', () => {
    expect(lugarYFecha(LEONES, '2026-12-10')).toBe('C.G. Los Leones, jueves 10 dic')
    expect(lugarYFecha(null, '2026-12-10')).toBe('jueves 10 dic')
    expect(lugarYFecha(LEONES, null)).toBe('C.G. Los Leones')
  })
})

describe('resumenConErrores', () => {
  it('sin bloques caídos, sin «Reintentar»; con alguno, sí', () => {
    expect(resumenConErrores(conDatos)).toBe(false)
    expect(resumenConErrores(todoConError)).toBe(true)
  })
  it('las tarjetas FedeGolf caídas con el vínculo leído también piden «Reintentar» (su «No cargó» no queda sin arreglo)', () => {
    if (conDatos.fedegolf.estado !== 'ok') throw new Error('fixture')
    expect(resumenConErrores({ ...conDatos, fedegolf: { ...conDatos.fedegolf, tarjetas: { estado: 'error' } } })).toBe(true)
  })
})
