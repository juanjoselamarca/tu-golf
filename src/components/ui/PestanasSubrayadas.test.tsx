// Las pestañas del sistema (DESIGN §14.5): al cambiar de pestaña se desplaza SOLO la fila de pestañas, nunca la página
// (Fable, PR 5b: `scrollIntoView` movía la página en la llave, Editar torneo y Ver ejemplo).
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { PestanasSubrayadas } from './PestanasSubrayadas'

const PESTANAS = ['uno', 'dos', 'tres'].map((c) => ({ clave: c, titulo: c, idPestana: `t-${c}`, idPanel: `p-${c}` }))

afterEach(() => vi.restoreAllMocks())

describe('PestanasSubrayadas', () => {
  it('lleva la pestaña activa a la vista moviendo solo la fila (scrollLeft), sin scrollIntoView', () => {
    const intoView = vi.fn()
    HTMLElement.prototype.scrollIntoView = intoView
    vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
      return this.id === 't-tres' ? 300 : 0
    })
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(100)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(200)
    const { rerender } = render(<PestanasSubrayadas pestanas={PESTANAS} actual="uno" onIr={() => {}} etiqueta="P" />)
    rerender(<PestanasSubrayadas pestanas={PESTANAS} actual="tres" onIr={() => {}} etiqueta="P" />)
    expect(screen.getByRole('tablist').scrollLeft).toBe(200)
    rerender(<PestanasSubrayadas pestanas={PESTANAS} actual="uno" onIr={() => {}} etiqueta="P" />)
    expect(screen.getByRole('tablist').scrollLeft).toBe(0)
    expect(intoView).not.toHaveBeenCalled()
  })
})
