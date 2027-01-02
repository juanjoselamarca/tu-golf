// @vitest-environment jsdom
// «Más reglas» de la Timba: el hándicap solo existe en neto. En gross no se nombra ni se ofrece.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { timbaDePlantilla } from '../../hooks/timba-del-formulario'
import { PLANTILLAS_DEL_CATALOGO } from './catalogo'
import { ElegirJuegoTimba } from './ElegirJuegoTimba'

afterEach(cleanup)

const abrirMasReglas = () => fireEvent.click(screen.getByRole('button', { name: /^Más reglas/ }))

const timba = timbaDePlantilla(PLANTILLAS_DEL_CATALOGO[0])

describe('ElegirJuegoTimba — la frase', () => {
  const veces = (compacta: boolean) => {
    const { container } = render(<ElegirJuegoTimba timba={timba} onTimba={vi.fn()} modo="neto" holes={18} compacta={compacta} />)
    return container.textContent?.split('Parejas que rotan cada 6 hoyos').length
  }

  it('compacta no repite la bajada; en la pantalla clásica queda como estaba', () => {
    expect(veces(true)).toBe(2) // una vez: la frase
    expect(screen.getByText('Toca lo subrayado para cambiarlo')).toBeTruthy()
    cleanup()
    expect(veces(false)).toBe(3)
  })
})

describe('ElegirJuegoTimba — hándicap según el modo', () => {
  it('neto: el resumen nombra el hándicap y se puede elegir cómo se da', () => {
    const { container } = render(<ElegirJuegoTimba timba={timba} onTimba={vi.fn()} modo="neto" holes={18} />)
    expect(container.textContent).toContain('hándicap')
    abrirMasReglas()
    expect(screen.getByText('Hándicap en neto')).toBeTruthy()
  })

  it('gross: ni el resumen ni las reglas hablan de hándicap', () => {
    const { container } = render(<ElegirJuegoTimba timba={timba} onTimba={vi.fn()} modo="gross" holes={18} />)
    abrirMasReglas()
    expect(container.textContent).not.toMatch(/hándicap/i)
    expect(screen.queryByText('Hándicap en neto')).toBeNull()
  })
})
