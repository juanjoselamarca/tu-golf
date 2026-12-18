import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { RevisarEIniciarSheet } from './RevisarEIniciarSheet'
import type { FilaParaJugar } from '@/lib/data/tournaments/para-jugar'

const fila = (f: Partial<FilaParaJugar> & Pick<FilaParaJugar, 'clave' | 'titulo' | 'detalle'>): FilaParaJugar => ({
  estado: 'listo', bloquea: false, sugerido: false, pendientes: null, equipos: null, donde: 'inscritos', sinIndiceNombrados: [], ...f,
})

const TORNEO = fila({ clave: 'torneo', titulo: 'Torneo', detalle: 'Match Play · Neto · Front 9', donde: 'editar' })
const SALIDAS = fila({ clave: 'salidas', titulo: 'Salidas', detalle: '08:30 a 09:20', donde: 'grupos' })
const TEES = fila({ clave: 'tees_y_hcp', titulo: 'Tees y HCP', detalle: 'Todos con tee y HCP' })
const MATCHES = fila({ clave: 'matches_y_anotadores', titulo: 'Matches y anotadores', detalle: '6 matches, cada uno con anotador', donde: 'grupos' })
const MATCHES_FALTA = { ...MATCHES, estado: 'falta' as const, bloquea: true, detalle: 'Falta el match de Jugador 12' }
const SIN_TEE = { ...TEES, estado: 'falta' as const, detalle: 'Falta el tee de Jugador 9' }

const montar = (filas: FilaParaJugar[] | null, extra: Partial<Parameters<typeof RevisarEIniciarSheet>[0]> = {}) => {
  const props = { abierto: true, onCerrar: vi.fn(), filas, fecha: '2026-12-12', ocupado: false, onElegir: vi.fn(), onIniciar: vi.fn(), ...extra }
  render(<RevisarEIniciarSheet {...props} />)
  return props
}
const botonIniciar = () => screen.getByRole('button', { name: 'Iniciar torneo' }) as HTMLButtonElement

describe('RevisarEIniciarSheet (pantalla 9)', () => {
  it('todo listo: solo «Listo», sin botones por fila, y el botón inicia', () => {
    const p = montar([TORNEO, SALIDAS, TEES, MATCHES])
    expect(screen.getByRole('dialog', { name: 'Revisar' })).toBeTruthy()
    expect(screen.queryByTestId('revisar-falta')).toBeNull()
    expect(within(screen.getByTestId('revisar-listo')).getAllByRole('listitem')).toHaveLength(4)
    expect(screen.queryByRole('button', { name: /^Elegir/ })).toBeNull()
    fireEvent.click(botonIniciar())
    expect(p.onIniciar).toHaveBeenCalled()
  })

  it('con algo que bloquea: «Falta 1», su botón lleva adonde se arregla y el botón queda gris', () => {
    const p = montar([TORNEO, SALIDAS, TEES, MATCHES_FALTA])
    expect(screen.getByRole('heading', { name: 'Falta 1' })).toBeTruthy()
    expect(within(screen.getByTestId('revisar-falta')).getByText('Falta el match de Jugador 12')).toBeTruthy()
    expect(botonIniciar().disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Elegir: Matches y anotadores' }))
    expect(p.onElegir).toHaveBeenCalledWith('grupos')
  })

  it('sin tee no bloquea: va a «Por confirmar» con su botón y se puede iniciar', () => {
    const p = montar([TORNEO, SALIDAS, SIN_TEE, MATCHES])
    expect(screen.queryByTestId('revisar-falta')).toBeNull()
    expect(within(screen.getByTestId('revisar-por-confirmar')).getByText('Falta el tee de Jugador 9')).toBeTruthy()
    expect(screen.getByText('Se puede iniciar igual')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Elegir: Tees y HCP' }))
    expect(p.onElegir).toHaveBeenCalledWith('inscritos')
    expect(botonIniciar().disabled).toBe(false)
  })

  it('un motivo sin dónde arreglarlo no ofrece «Elegir» (no lleva a ninguna parte)', () => {
    montar([{ ...TORNEO, estado: 'falta', bloquea: true, detalle: 'Por ahora los torneos se juegan en una sola ronda.', donde: null }, SALIDAS, TEES, MATCHES])
    expect(screen.getByRole('heading', { name: 'Falta 1' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Elegir/ })).toBeNull()
    expect(botonIniciar().disabled).toBe(true)
  })

  it('el pie dice cuándo se inicia, con la frase del panel', () => {
    montar([TORNEO])
    expect(screen.getByText(/El torneo se inicia el .*12 dic, en la cancha/)).toBeTruthy()
  })

  it('sin las filas (grupos o tees sin leer) no deja iniciar', () => {
    montar(null)
    expect(screen.getByText('Revisando…')).toBeTruthy()
    expect(botonIniciar().disabled).toBe(true)
  })

  it('la lectura falló: se dice y se reintenta', () => {
    const onReintentar = vi.fn()
    montar(null, { errorDeLectura: { texto: 'No se pudieron leer los grupos.', onReintentar } })
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(onReintentar).toHaveBeenCalled()
  })

  it('mientras inicia no se puede tocar dos veces', () => {
    montar([TORNEO], { ocupado: true })
    expect((screen.getByRole('button', { name: 'Iniciando…' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('volver con la flecha', () => {
    const p = montar([TORNEO])
    fireEvent.click(screen.getByRole('button', { name: 'Volver' }))
    expect(p.onCerrar).toHaveBeenCalled()
  })
})
