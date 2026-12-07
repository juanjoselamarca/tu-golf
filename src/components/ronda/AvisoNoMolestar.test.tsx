import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, render, screen, fireEvent } from '@testing-library/react'
import { AvisoNoMolestarEnLinea, HojaNoMolestar } from './AvisoNoMolestar'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36'
const ESCRITORIO = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36'

function abrir(ua: string) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua)
  const onClose = vi.fn()
  render(<HojaNoMolestar onClose={onClose} />)
  return onClose
}

describe('HojaNoMolestar', () => {
  afterEach(() => vi.restoreAllMocks())

  it('muestra el copy aprobado, como diálogo modal con título', () => {
    abrir(IPHONE)
    const dialogo = screen.getByRole('dialog', { name: 'Activa “No molestar” durante tu ronda' })
    expect(dialogo.getAttribute('aria-modal')).toBe('true')
    expect(screen.getByText('Muy recomendable')).toBeTruthy()
    expect(screen.getByText('Sin avisos entre golpe y golpe.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Activar' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Ahora no' })).toBeTruthy()
  })

  it('"Ahora no" cierra', () => {
    const onClose = abrir(IPHONE)
    fireEvent.click(screen.getByRole('button', { name: 'Ahora no' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('Escape cierra', () => {
    const onClose = abrir(ANDROID)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('iPhone: "Activar" no cierra, muestra los pasos de iPhone y "Listo" cierra', () => {
    const onClose = abrir(IPHONE)
    fireEvent.click(screen.getByRole('button', { name: 'Activar' }))
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByText('Abre el Centro de control.')).toBeTruthy()
    expect(screen.getByText('Toca Concentración → No molestar.')).toBeTruthy()
    expect(screen.queryByText('Desliza desde arriba hacia abajo.')).toBeNull()
    // Con un solo sistema no se rotula cuál es.
    expect(screen.queryByRole('heading', { name: 'iPhone' })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('group', { name: 'Cómo activar No molestar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Listo' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('Android: muestra sólo los pasos de Android', () => {
    abrir(ANDROID)
    fireEvent.click(screen.getByRole('button', { name: 'Activar' }))
    expect(screen.getByText('Desliza desde arriba hacia abajo.')).toBeTruthy()
    expect(screen.getByText('Toca No molestar.')).toBeTruthy()
    expect(screen.queryByText('Abre el Centro de control.')).toBeNull()
  })

  it('sistema desconocido: muestra ambos, rotulados', () => {
    abrir(ESCRITORIO)
    fireEvent.click(screen.getByRole('button', { name: 'Activar' }))
    expect(screen.getByRole('heading', { name: 'iPhone' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Android' })).toBeTruthy()
    expect(screen.getByText('Abre el Centro de control.')).toBeTruthy()
    expect(screen.getByText('Desliza desde arriba hacia abajo.')).toBeTruthy()
  })
})

describe('AvisoNoMolestarEnLinea (scorer de grupo y de la salida, UX LB A5)', () => {
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); localStorage.clear() })

  it('sale como tarjeta en el contenido, sin diálogo ni fondo que tape el hoyo; mismo copy; «Ahora no» la quita', async () => {
    vi.useFakeTimers()
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE)
    render(<AvisoNoMolestarEnLinea claveRonda="ronda-libre:EN-LINEA-1" />)
    await act(async () => { vi.advanceTimersByTime(500) })
    expect(screen.getByTestId('aviso-no-molestar-en-linea')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.querySelector('.fixed')).toBeNull()
    expect(screen.getByText('Sin avisos entre golpe y golpe.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Activar' }))
    expect(screen.getByRole('group', { name: 'Cómo activar No molestar' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Listo' }))
    expect(screen.queryByTestId('aviso-no-molestar-en-linea')).toBeNull()
  })

  it('una vez por ronda: la segunda vez no sale', async () => {
    vi.useFakeTimers()
    const { unmount } = render(<AvisoNoMolestarEnLinea claveRonda="ronda-libre:EN-LINEA-2" />)
    await act(async () => { vi.advanceTimersByTime(500) })
    fireEvent.click(screen.getByRole('button', { name: 'Ahora no' }))
    unmount()
    render(<AvisoNoMolestarEnLinea claveRonda="ronda-libre:EN-LINEA-2" />)
    await act(async () => { vi.advanceTimersByTime(500) })
    expect(screen.queryByTestId('aviso-no-molestar-en-linea')).toBeNull()
  })
})
