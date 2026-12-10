import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { SCORER_THEME } from '@/components/ronda/scorer-theme'
import { DENSIDAD_SCORER } from '@/components/ronda/scorer-densidad'
import { ControlesDeGolpes } from './ControlesDeGolpes'
import { ChipGanaElHoyo } from './ChipGanaElHoyo'
import { EQUIPO_DE_COPA, TEXTO_SOBRE_LADO } from '@/lib/torneo/colores-de-copa'

afterEach(cleanup)

function controles(golpes: number | undefined, sinGolpesQueAnotar = false) {
  const onChange = vi.fn()
  render(
    <ControlesDeGolpes golpes={golpes} sinGolpesQueAnotar={sinGolpesQueAnotar} resaltado={false} pending={false} onChange={onChange} theme={SCORER_THEME}
      despues={<button type="button">X</button>}>
      <span>centro</span>
    </ControlesDeGolpes>,
  )
  return { onChange, menos: screen.getByRole('button', { name: '−' }), mas: screen.getByRole('button', { name: '+' }) }
}

describe('ControlesDeGolpes', () => {
  it('− / + mandan −1 / +1; el centro y la tecla extra se pintan entre y después', () => {
    const { onChange, menos, mas } = controles(4)
    fireEvent.click(menos)
    fireEvent.click(mas)
    expect(onChange.mock.calls).toEqual([[-1], [1]])
    expect(screen.getByText('centro')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'X' })).toBeTruthy()
  })

  it('sin golpes que anotar (hoyo dado o que no se juega): − y + deshabilitados', () => {
    const { menos, mas } = controles(undefined, true)
    expect((menos as HTMLButtonElement).disabled).toBe(true)
    expect((mas as HTMLButtonElement).disabled).toBe(true)
  })

  it('las teclas miden 52 px de ancho y el alto de la densidad del scorer (52 px; 48 en pantallas bajas)', () => {
    const { menos, mas } = controles(4)
    for (const b of [menos, mas]) {
      expect(b.style.width).toBe('52px')
      expect(b.style.height).toBe(DENSIDAD_SCORER.altoBoton)
    }
  })
})

describe('ChipGanaElHoyo', () => {
  it('ganado sin equipo: lleno con el color del texto (como siempre)', () => {
    render(<ChipGanaElHoyo gano porConfirmar={false} onTocar={() => {}} theme={SCORER_THEME} />)
    const pildora = screen.getByText('✓ Ganó')
    expect(pildora.style.background).toBe(SCORER_THEME.text)
  })

  it('ganado en la copa: el relleno del equipo con el texto de la copa encima', () => {
    render(<ChipGanaElHoyo gano porConfirmar={false} onTocar={() => {}} theme={SCORER_THEME} colorEquipo={EQUIPO_DE_COPA.A.relleno} />)
    const pildora = screen.getByText('✓ Ganó')
    expect(pildora.style.background).toBe(EQUIPO_DE_COPA.A.relleno)
    expect(pildora.style.color).toBe(TEXTO_SOBRE_LADO)
  })

  it('sin ganar, el color de equipo no se usa; el área de toque mide 44 px', () => {
    const onTocar = vi.fn()
    render(<ChipGanaElHoyo gano={false} porConfirmar={false} onTocar={onTocar} theme={SCORER_THEME} colorEquipo={EQUIPO_DE_COPA.B.relleno} />)
    const boton = screen.getByRole('button', { name: 'Gana el hoyo' })
    expect(boton.style.minHeight).toBe('44px')
    expect(screen.getByText('Gana el hoyo').style.background).toBe('transparent')
    fireEvent.click(boton)
    expect(onTocar).toHaveBeenCalledOnce()
  })
})
