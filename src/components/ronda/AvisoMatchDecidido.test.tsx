// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { AvisoMatchDecidido } from './AvisoMatchDecidido'

afterEach(cleanup)

describe('AvisoMatchDecidido', () => {
  it('dice que el match terminó y el resultado, como región de estado', () => {
    render(<AvisoMatchDecidido resultado="Benja gana 4&3" />)
    const aviso = screen.getByRole('status')
    expect(aviso.textContent).toContain('Match terminado')
    expect(aviso.textContent).toContain('Benja gana 4&3')
  })
})
