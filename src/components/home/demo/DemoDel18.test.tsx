/** La demo del hero, de punta a punta: la tabla, el anotador, el cierre, las tarjetas y la imagen. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'

const capture = vi.fn()
const generarImagen = vi.hoisted(() => vi.fn())
vi.mock('posthog-js/react', () => ({ usePostHog: () => ({ capture }) }))
vi.mock('@/lib/share-card/generar', () => ({ generarImagen }))
vi.mock('@/lib/share-card/foto', () => ({ cargarFotoDeLaGaleria: async () => ({}) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { captureError } from '@/lib/error-tracking'
import DemoDel18 from './DemoDel18'
import { JugarEl18 } from './JugarEl18'
import { CIERRE_MS, ESPERA_IMAGEN_MS, TIGER_TERMINA_MS } from './usePartidaDel18'

const pasa = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const voz = () => document.querySelector('.demo-voz')!.textContent
const activa = () => within(document.querySelector<HTMLElement>('.pantalla.activa')!)
const boton = (name: string | RegExp) => activa().getByRole('button', { name })
const anotar = (name: 'Sumar' | 'Restar', veces: number) => {
  const signo = name === 'Sumar' ? '+' : '−'
  for (let i = 0; i < veces; i++) fireEvent.click(activa().getAllByRole('button').find((b) => b.textContent?.trim() === signo)!)
}

beforeEach(() => {
  vi.useFakeTimers()
  capture.mockClear()
  vi.mocked(captureError).mockClear()
  generarImagen.mockReset().mockResolvedValue(new Blob(['x']))
  URL.createObjectURL = vi.fn(() => 'blob:imagen')
  URL.revokeObjectURL = vi.fn()
  Element.prototype.scrollTo = vi.fn()
  Element.prototype.scrollIntoView = vi.fn()
  vi.stubGlobal('IntersectionObserver', undefined)
  window.location.hash = ''
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('la demo del 18', () => {
  it('Tiger termina y te alcanza; birdie, finalizar y ganas', async () => {
    render(<DemoDel18 />)
    expect(voz()).toBe('Vas primero, con un hoyo por jugar.')
    await pasa(TIGER_TERMINA_MS)
    expect(voz()).toBe('Tiger hizo birdie en el 18 y te alcanzó.')
    fireEvent.click(boton('Anotar el 18'))
    anotar('Restar', 1)
    expect(voz()).toBe('Birdie en el 18: ganas el torneo.')
    fireEvent.click(boton(/finalizar/i))
    await pasa(CIERRE_MS)
    expect(voz()).toBe('Ganaste. Abre cualquier tarjeta.')
    const filas = screen.getAllByTestId('fila-del-resultado')
    expect(filas).toHaveLength(4)
    expect(filas[0].textContent).toContain('Tú')
    fireEvent.click(boton('Ver la imagen del resultado'))
    expect(activa().getByRole('img', { name: /imagen del resultado/i }).getAttribute('src')).toBe('blob:imagen')
    expect(activa().getByText('Crear cuenta').getAttribute('href')).toBe('/register')
  })

  it('salir con el 18 anotado no lo borra; jugar de nuevo sí, y suelta la imagen', async () => {
    render(<DemoDel18 />)
    fireEvent.click(boton('Anotar el 18'))
    anotar('Restar', 1)
    fireEvent.click(boton('Salir de la ronda'))
    fireEvent.click(boton('Volver a tu tarjeta'))
    expect(voz()).toBe('Birdie en el 18: ganas el torneo.')
    fireEvent.click(boton(/finalizar/i))
    await pasa(CIERRE_MS)
    fireEvent.click(boton('Ver la imagen del resultado'))
    fireEvent.click(boton('Jugar de nuevo'))
    expect(voz()).toBe('Par 5 de 511 yardas. Con birdie ganas.')
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:imagen')
  })

  it('abre la tarjeta de un jugador en la tabla final', async () => {
    render(<DemoDel18 />)
    fireEvent.click(boton('Anotar el 18'))
    fireEvent.click(boton(/finalizar/i))
    await pasa(CIERRE_MS)
    const tiger = screen.getAllByTestId('fila-del-resultado').find((f) => f.textContent?.includes('Tiger'))!
    fireEvent.click(within(tiger).getByRole('button'))
    expect(within(tiger).getByRole('button', { expanded: true })).toBeTruthy()
  })

  it('si la imagen no se puede armar, lo dice y queda registrado', async () => {
    generarImagen.mockRejectedValue(new Error('sin canvas'))
    render(<DemoDel18 />)
    fireEvent.click(boton('Anotar el 18'))
    fireEvent.click(boton(/finalizar/i))
    await pasa(CIERRE_MS)
    fireEvent.click(boton('Ver la imagen del resultado'))
    expect(activa().getByRole('status').textContent).toBe('No se pudo armar la imagen.')
    expect(captureError).toHaveBeenCalledTimes(1)
  })

  it('mientras se arma la imagen lo dice; si se demora demasiado avisa, y si llega tarde igual la muestra', async () => {
    let llega!: (b: Blob) => void
    generarImagen.mockReturnValue(new Promise<Blob>((r) => { llega = r }))
    render(<DemoDel18 />)
    fireEvent.click(boton('Anotar el 18'))
    fireEvent.click(boton(/finalizar/i))
    await pasa(CIERRE_MS)
    fireEvent.click(boton('Ver la imagen del resultado'))
    expect(activa().getByRole('status').textContent).toBe('Armando la imagen…')
    await pasa(ESPERA_IMAGEN_MS)
    expect(activa().getByRole('status').textContent).toBe('La imagen se está demorando.')
    expect(captureError).toHaveBeenCalledTimes(1)
    await act(async () => { llega(new Blob(['x'])) })
    expect(activa().getByRole('img', { name: /imagen del resultado/i })).toBeTruthy()
  })

  it('«Jugar el 18» del hero abre el anotador y trae el teléfono a la vista', () => {
    render(<><JugarEl18 className="commit">Jugar el 18</JugarEl18><DemoDel18 /></>)
    fireEvent.click(screen.getByText('Jugar el 18'))
    expect(voz()).toBe('Par 5 de 511 yardas. Con birdie ganas.')
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
    expect(capture).toHaveBeenCalledWith('home_cta_click', { location: 'hero', target: 'jugar_18' })
  })

  it('si tocaron el link antes de hidratar, parte jugando', () => {
    window.location.hash = '#demo'
    render(<DemoDel18 />)
    expect(voz()).toBe('Par 5 de 511 yardas. Con birdie ganas.')
  })
})
