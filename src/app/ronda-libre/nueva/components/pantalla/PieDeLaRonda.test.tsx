import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { PieDeLaRonda } from './PieDeLaRonda'

afterEach(cleanup)

const pie = (detalle: string) => render(
  <PieDeLaRonda cta={{ texto: 'Índice requerido', habilitado: false, problema: { titulo: 'Índice requerido', detalle } }} creando={false} onCrear={vi.fn()} />,
)

describe('PieDeLaRonda: un problema sin detalle', () => {
  it('no dibuja nada sobre el botón ni le reserva alto, y el lector de pantalla oye qué falta', () => {
    pie('')
    const aviso = screen.getByRole('status')
    expect(aviso.parentElement!.style.minHeight).toBe('')
    expect([...aviso.children].filter(e => !e.classList.contains('sr-only')).map(e => e.textContent)).toEqual([''])
    expect(aviso.textContent).toBe('Índice requerido. ')
    expect(screen.getByRole('button').hasAttribute('aria-describedby')).toBe(false)
  })

  it('con dónde resolverlo, el botón se toca y abre eso; nunca crea', () => {
    const [onCrear, onResolver] = [vi.fn(), vi.fn()]
    render(<PieDeLaRonda cta={{ texto: 'Falta un tee', habilitado: false, problema: { titulo: 'Falta un tee', detalle: '' } }} creando={false} onCrear={onCrear} onResolver={onResolver} />)
    screen.getByRole('button').click()
    expect([onResolver.mock.calls.length, onCrear.mock.calls.length]).toEqual([1, 0])
  })

  it('con detalle, se ve y describe al botón', () => {
    pie('Falta el de Pía.')
    expect(screen.getByRole('button', { description: 'Falta el de Pía.' })).toBeTruthy()
  })
})
