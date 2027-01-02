import { describe, expect, it } from 'vitest'
import type { FormatoJuego } from '@/golf/core/rules'
import { juegaConHcp, problemaDelNetoSinTee, sinHcpPorTee } from './neto-sin-tee'

const SOLO_ROJO = [{ nombre: 'rojo' }]
const j = (nombre: string, genero: string | null, tees: string | null = 'blanco', conHandicap = true) => ({ nombre, genero, tees, conHandicap })

describe('neto en una cancha sin tee para el jugador', () => {
  it('un varón en una carta que solo publica el Rojo no tiene HCP; la dama y el género desconocido sí', () => {
    expect(sinHcpPorTee(SOLO_ROJO, j('Nico', 'M'))).toBe(true)
    expect(sinHcpPorTee(SOLO_ROJO, j('Ana', 'F', 'rojo'))).toBe(false)
    expect(sinHcpPorTee(SOLO_ROJO, j('Tomás', null, 'rojo'))).toBe(false)
  })
  it('con otro tee publicado, sin tees publicados o con el Rojo elegido a mano, sigue como siempre', () => {
    expect(sinHcpPorTee([{ nombre: 'blanco' }, ...SOLO_ROJO], j('Nico', 'M'))).toBe(false)
    expect(sinHcpPorTee([], j('Nico', 'M'))).toBe(false)
    expect(sinHcpPorTee(SOLO_ROJO, j('Nico', 'M', 'rojo'))).toBe(false)
  })
  it('nombra a todos los que no pueden, y al creador de tú', () => {
    expect(problemaDelNetoSinTee(SOLO_ROJO, [j('Ana', 'F', 'rojo'), j('Nico', 'M')])).toEqual({
      titulo: 'Carta de damas', detalle: 'Nico no tiene tee en esta carta. Vuelve a elegir la cancha o juega Gross.',
    })
    expect(problemaDelNetoSinTee(SOLO_ROJO, [j('Juan', 'M'), j('Nico', 'M'), j('Max', 'M')])?.detalle).toBe('Nico, Max y tú no tienen tee en esta carta. Vuelve a elegir la cancha o juega Gross.')
  })
  it('al creador solo no se le nombra; en una ronda ya creada solo se dice qué pasa', () => {
    expect(problemaDelNetoSinTee(SOLO_ROJO, [j('Juan', 'M')])?.detalle).toBe('Vuelve a elegir la cancha o juega Gross.')
    expect(problemaDelNetoSinTee(SOLO_ROJO, [j('Ana', 'F', 'rojo'), j('Nico', 'M'), j('Max', 'M')], true)?.detalle).toBe('Nico y Max no tienen tee en esta carta.')
    expect(problemaDelNetoSinTee(SOLO_ROJO, [j('Juan', 'M')], true)?.detalle).toBe('No tienes tee en esta carta.')
  })
  it('quien no tiene hándicap juega gross: no frena', () => {
    expect(problemaDelNetoSinTee(SOLO_ROJO, [j('Ana', 'F', 'rojo'), j('Nico', 'M', 'blanco', false)])).toBeNull()
  })
  it('si en esta carta nadie puede tener hándicap, frena aunque todavía falten los índices: escribirlos no lo arregla', () => {
    expect(problemaDelNetoSinTee(SOLO_ROJO, [j('Juan', 'M', 'blanco', false)])?.titulo).toBe('Carta de damas')
    expect(problemaDelNetoSinTee(SOLO_ROJO, [j('Juan', 'M', 'blanco', false), j('Nico', 'M')])?.detalle).toContain('Nico y tú no tienen tee')
    expect(problemaDelNetoSinTee(SOLO_ROJO, [j('Ana', 'F', 'rojo', false), j('Nico', 'M', 'blanco', false)])).toBeNull()
  })
})

describe('juegaConHcp', () => {
  it('con índice o HCP a mano, siempre; sin ellos, solo donde el juego lo exige de cada uno (match, equipos, Skins, Timba)', () => {
    const casos = [{ indice: 10, hcpAMano: null }, { indice: null, hcpAMano: 0 }, { indice: null, hcpAMano: undefined }]
    const con = (f: string) => casos.map(c => juegaConHcp(f as FormatoJuego, c))
    for (const f of ['stroke_play', 'stableford']) expect(con(f), f).toEqual([true, true, false])
    for (const f of ['match_play', 'scramble', 'skins', 'personalizado']) expect(con(f), f).toEqual([true, true, true])
  })
})
