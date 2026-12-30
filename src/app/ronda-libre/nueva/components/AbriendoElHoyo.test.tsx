import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { AbriendoElHoyo } from './AbriendoElHoyo'

afterEach(cleanup)

describe('AbriendoElHoyo', () => {
  it('dice a qué hoyo va, toma el foco y el botón de respaldo lleva al mismo anotador', () => {
    render(<AbriendoElHoyo hoyo={10} destino="/ronda-libre/ABC123/score" />)
    const aviso = screen.getByRole('status')
    expect(aviso.textContent).toContain('Ronda creada')
    expect(aviso.textContent).toContain('Abriendo el hoyo 10…')
    expect(document.activeElement).toBe(aviso)
    expect(screen.getByRole('link', { name: 'Ir al hoyo 10' }).getAttribute('href')).toBe('/ronda-libre/ABC123/score')
  })
})
