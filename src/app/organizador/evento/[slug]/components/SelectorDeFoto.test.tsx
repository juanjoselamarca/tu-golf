// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

const router = { refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }
vi.mock('next/navigation', () => ({ useRouter: () => router }))
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showError: vi.fn(), showSuccess: vi.fn(), showInfo: vi.fn(), showWarning: vi.fn() }) }))

import { SelectorDeFoto } from './SelectorDeFoto'
import { GALERIA_DE_PORTADA } from '@/lib/eventos/galeria-de-portada'

describe('SelectorDeFoto', () => {
  beforeEach(() => vi.clearAllMocks())

  it('sin foto: subir, «De cancha» elegida, la galería completa y Guardar apagado', () => {
    render(<SelectorDeFoto slug="lb" nombre="LB Open 2026" guardada={null} propia={false} />)
    expect(screen.getByTestId('selector-foto-subir')).toBeTruthy()
    const opciones = screen.getAllByRole('radio')
    expect(opciones).toHaveLength(1 + GALERIA_DE_PORTADA.length)
    expect(screen.getByRole('radio', { name: 'De cancha' }).getAttribute('aria-checked')).toBe('true')
    expect((screen.getByRole('button', { name: 'Guardar foto' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('JPG, PNG o WebP · hasta 25 MB · galería: Pexels')).toBeTruthy()
  })

  it('elegir una de la galería la muestra en la vista y habilita «Guardar foto»', () => {
    render(<SelectorDeFoto slug="lb" nombre="LB Open 2026" guardada={null} propia={false} />)
    fireEvent.click(screen.getByRole('radio', { name: GALERIA_DE_PORTADA[3].descripcion }))
    expect(screen.getByTestId('selector-foto-guardar')).toBeTruthy()
    const img = screen.getByTestId('selector-foto-vista').querySelector('img')!
    expect(img.getAttribute('src')).toBe(GALERIA_DE_PORTADA[3].src)
  })

  it('con su foto guardada: «Tu foto» elegida y «Quitar tu foto» con lo que pasa', () => {
    render(<SelectorDeFoto slug="lb" nombre="LB Open 2026" guardada="https://sb/eventos/e/1.jpg" propia />)
    expect(screen.getByRole('radio', { name: 'Tu foto' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByTestId('selector-foto-quitar')).toBeTruthy()
    expect(screen.getByText('Vuelve la foto de cancha.')).toBeTruthy()
    expect(screen.getByTestId('selector-foto-volver').getAttribute('href')).toBe('/organizador/evento/lb')
  })

  it('una foto de más de 25 MB: el aviso con su peso', async () => {
    render(<SelectorDeFoto slug="lb" nombre="LB Open 2026" guardada={null} propia={false} />)
    const f = new File(['x'], 'g.jpg', { type: 'image/jpeg' })
    Object.defineProperty(f, 'size', { value: 31.2 * 1024 * 1024 })
    fireEvent.change(screen.getByTestId('selector-foto-archivo'), { target: { files: [f] } })
    expect((await screen.findByTestId('selector-foto-error')).textContent).toBe('Esa foto pesa 31,2 MB. Elige una de hasta 25 MB.')
  })
})
