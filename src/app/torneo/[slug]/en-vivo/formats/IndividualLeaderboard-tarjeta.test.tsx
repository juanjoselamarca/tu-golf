// Al tocar a un jugador de la tabla en vivo se abre su tarjeta (Juanjo, 1-ene-2027): en qué hoyos tenía palo, sin el
// neto hoyo a hoyo, y nunca con otra cuenta que la de su fila.
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import IndividualLeaderboard from './IndividualLeaderboard'
import { tarjetaDelEnVivo, type TarjetasDelEnVivo } from './tarjeta-en-vivo'
import type { LivePlayer } from '../types'

// Los Leones, azules.
const PAR = [4, 4, 3, 5, 4, 3, 4, 4, 5, 4, 3, 4, 4, 3, 4, 4, 5, 5]
const SI = [13, 5, 15, 3, 1, 17, 7, 11, 9, 14, 16, 6, 2, 18, 12, 4, 8, 10]
const base = PAR.map((par, i) => ({ numero: i + 1, par, stroke_index: SI[i] }))
const tarjetas: TarjetasDelEnVivo = { hoyos: { base }, formato: 'stroke_play', modo: 'neto', totalRondas: 1 }
const jugador = (id: string, name: string, extra: Partial<LivePlayer> = {}): LivePlayer => ({
  id, name, scores_per_hole: PAR.map((p) => p + 1), gross_total: 90, net_total: 84, vs_par: 12, thru: 18, clave_empate: id,
  handicap_index: 6, tarjeta: { hcp: 6, ronda: 1 }, ...extra,
})
const tabla = (players: LivePlayer[], t: TarjetasDelEnVivo | undefined = tarjetas) =>
  <IndividualLeaderboard players={players} format={t?.formato === 'stableford' ? 'stableford' : 'stroke_play'} modo="neto" tarjetas={t} />
const boton = (nombre: RegExp) => screen.getByRole('button', { name: nombre })

describe('tabla en vivo: la tarjeta del jugador', () => {
  it('abre al tocar el nombre o cualquier parte de la fila, una a la vez, y se cierra al repetir', () => {
    render(tabla([jugador('a', 'Ana Soto'), jugador('b', 'Luz Rojas')]))
    expect(screen.queryByTestId('tarjeta-abierta')).toBeNull()
    fireEvent.click(boton(/Ana Soto/))
    expect(boton(/Ana Soto/).getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(boton(/Luz Rojas/).closest('tr')!.lastElementChild!)
    expect(screen.getAllByTestId('tarjeta-abierta')).toHaveLength(1)
    expect(boton(/Ana Soto/).getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(boton(/Luz Rojas/))
    expect(screen.queryByTestId('tarjeta-abierta')).toBeNull()
  })

  it('muestra los palos del HCP 6 en los hoyos de SI 1 a 6, y ningún neto hoyo a hoyo', () => {
    render(tabla([jugador('a', 'Ana Soto')]))
    fireEvent.click(boton(/Ana Soto/))
    const t = within(screen.getByTestId('tarjeta-abierta'))
    expect(t.getAllByRole('img', { name: '1 palo' })).toHaveLength(6)
    expect(t.queryByText('Neto')).toBeNull()
  })

  it('Stroke Play Gross: la fila trae HCP y neto, así que la tarjeta también dice los palos', () => {
    render(tabla([jugador('a', 'Ana Soto')], { ...tarjetas, modo: 'gross' }))
    fireEvent.click(boton(/Ana Soto/))
    expect(within(screen.getByTestId('tarjeta-abierta')).getAllByRole('img', { name: '1 palo' })).toHaveLength(6)
  })

  it('Stableford Gross: sin palos, porque los puntos de cada hoyo van en bruto', () => {
    const t = { ...tarjetas, formato: 'stableford', modo: 'gross' } as const
    expect(tarjetaDelEnVivo(jugador('a', 'Ana Soto', { points_total: 18 }), t)?.modo).toBe('gross')
  })

  it('sin hándicap: la tarjeta va en gross, sin palos', () => {
    const p = jugador('a', 'Ana Soto', { sin_indice: true, net_total: undefined, tarjeta: { hcp: null, ronda: 1 } })
    expect(tarjetaDelEnVivo(p, tarjetas)).toMatchObject({ courseHandicap: 0, modo: 'gross', formato: 'stroke_play' })
  })

  it('hándicap plus: dice en qué hoyos devuelve', () => {
    render(tabla([jugador('a', 'Ana Soto', { net_total: 92, tarjeta: { hcp: -2, ronda: 1 } })]))
    fireEvent.click(boton(/Ana Soto/))
    expect(within(screen.getByTestId('tarjeta-abierta')).getAllByRole('img', { name: 'Devuelve 1 palo' })).toHaveLength(2)
  })

  it('con tres palos en un hoyo, la fila va en números (los puntos se tocaban a 320 px)', () => {
    render(tabla([jugador('a', 'Ana Soto', { net_total: 45, tarjeta: { hcp: 45, ronda: 1 } })]))
    fireEvent.click(boton(/Ana Soto/))
    const t = within(screen.getByTestId('tarjeta-abierta'))
    expect(t.getAllByRole('img', { name: '3 palos' }).map((e) => e.textContent)).toEqual(Array(9).fill('3'))
    expect(t.getAllByRole('img', { name: '2 palos' }).map((e) => e.textContent)).toEqual(Array(9).fill('2'))
  })

  it('tres palos en una sola vuelta: las dos vueltas van en números', () => {
    render(tabla([jugador('a', 'Ana Soto', { net_total: 53, tarjeta: { hcp: 37, ronda: 1 } })]))
    fireEvent.click(boton(/Ana Soto/))
    const t = within(screen.getByTestId('tarjeta-abierta'))
    expect(t.getAllByRole('img', { name: '3 palos' }).map((e) => e.textContent)).toEqual(['3'])
    expect(t.getAllByRole('img', { name: '2 palos' }).map((e) => e.textContent)).toEqual(Array(17).fill('2'))
  })

  it('sigue abierta la del mismo jugador cuando la tabla se reordena con el sondeo', () => {
    const a = jugador('a', 'Ana Soto'), b = jugador('b', 'Luz Rojas')
    const { rerender } = render(tabla([a, b]))
    fireEvent.click(boton(/Ana Soto/))
    rerender(tabla([b, { ...a, vs_par: 13 }]))
    expect(boton(/Ana Soto/).getAttribute('aria-expanded')).toBe('true')
    expect(boton(/Luz Rojas/).getAttribute('aria-expanded')).toBe('false')
  })

  it('no se abre sin golpes por hoyo, ni con una respuesta armada antes de que existiera', () => {
    render(tabla([
      jugador('a', 'Sin Salir', { scores_per_hole: Array(18).fill(0), thru: 0 }),
      jugador('b', 'Solo Total', { scores_per_hole: Array(18).fill(0) }),
      jugador('c', 'Respuesta Vieja', { tarjeta: undefined }),
    ]))
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  it('sin la prop (hoja «Ver ejemplo») las filas no se abren', () => {
    render(<IndividualLeaderboard players={[jugador('a', 'Ana Soto')]} format="stroke_play" modo="neto" />)
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  it('torneo de varias rondas: dice qué ronda es y usa la cancha de esa ronda', () => {
    const otra = base.map((h) => ({ ...h, par: 3 }))
    const p = jugador('a', 'Ana Soto', { tarjeta: { hcp: 4, ronda: 2 } })
    const t = { ...tarjetas, totalRondas: 2, hoyos: { base, porRonda: { 2: otra } } }
    expect(tarjetaDelEnVivo(p, t)?.holes).toBe(otra)
    expect(tarjetaDelEnVivo({ ...p, tarjeta: { hcp: 4, ronda: 1 } }, t)?.holes).toBe(base)
    render(tabla([p], t))
    fireEvent.click(boton(/Ana Soto/))
    expect(screen.getByText('Ronda 2')).toBeTruthy()
  })
})
