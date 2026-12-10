import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { PlayerScoreCard } from './PlayerScoreCard'
import { SCORER_THEME } from '@/components/ronda/scorer-theme'
import { CONCEDE } from '@/golf/formats/match-play'
import type { HoleData, Jugador } from '@/types/ronda'
import type { EstadoHoyoDado } from '@/golf/ronda-libre/hoyo-dado'

afterEach(cleanup)

const HOYO: HoleData = { numero: 7, par: 4, stroke_index: 1, yardaje: null }
const JUGADOR: Jugador = { id: 'a', nombre: 'Agustín Pérez', user_id: null, handicap_de_inscripcion: false, scores: {}, handicap: 10 }

function tarjeta(estado: EstadoHoyoDado, golpes?: number, extra: { porConfirmar?: boolean; golpesPorReemplazar?: boolean; noSeJuega?: boolean; sinHoyoDado?: boolean } = {}) {
  const onTocar = vi.fn()
  const onChange = vi.fn()
  render(
    <PlayerScoreCard
      jugador={JUGADOR} playerScores={golpes == null ? {} : { 7: golpes }} currentHole={7} par={4} holeData={HOYO}
      totals={{ gross: 0, vsPar: 0, out: 0, inn: 0, holesPlayed: 0, parJugado: 0 }} played={0} hcp={10} displayHcp={10} dotHcp={0}
      siAllocByHole={{ 7: 1 }} ordenHoyos={[7]} holeDataMap={{ 7: HOYO }} totalHoles={9} modoJuego="neto" formatoJuego="match_play"
      showNetStableford={false} muestraGolpes={false} pending={false} onChange={onChange} theme={SCORER_THEME}
      noSeJuega={extra.noSeJuega}
      hoyoDado={extra.sinHoyoDado ? undefined : { estado, onTocar, porConfirmar: extra.porConfirmar, golpesPorReemplazar: extra.golpesPorReemplazar }}
    />,
  )
  return { onTocar, onChange }
}

describe('PlayerScoreCard — «Gana el hoyo» (hoyo dado, Regla 3.2b)', () => {
  it('libre: chip «Gana el hoyo» de 44 px o más; tocarlo da el hoyo', () => {
    const { onTocar } = tarjeta('libre')
    const chip = screen.getByRole('button', { name: 'Gana el hoyo' })
    expect(chip.getAttribute('aria-pressed')).toBe('false')
    expect(parseInt(chip.style.minHeight, 10)).toBeGreaterThanOrEqual(44)
    fireEvent.click(chip)
    expect(onTocar).toHaveBeenCalledTimes(1)
  })
  it('ganó: «✓ Ganó» presionado; tocarlo de nuevo deshace', () => {
    const { onTocar } = tarjeta('gano')
    const chip = screen.getByRole('button', { name: /Ganó/ })
    expect(chip.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(chip)
    expect(onTocar).toHaveBeenCalledTimes(1)
    // El hoyo está completo: no invita a anotar (no hay número vacío «Anotar par»).
    expect(screen.queryByRole('button', { name: /Anotar par/ })).toBeNull()
  })
  it('perdió (dio el hoyo): «—», sin − ni +, nunca el -1 del CONCEDE', () => {
    tarjeta('perdio', CONCEDE)
    expect(screen.getByLabelText('Dio el hoyo')).toBeTruthy()
    expect(screen.queryByText('-1')).toBeNull()
    expect(screen.queryByRole('button', { name: '−' })).toBeNull()
    expect(screen.queryByRole('button', { name: '+' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Gana el hoyo/ })).toBeNull()
  })

  it('ganó sin golpes («—»): − y + deshabilitados (no se le anotan golpes a un hoyo ganado)', () => {
    const { onChange } = tarjeta('gano')
    const menos = screen.getByRole('button', { name: '−' }) as HTMLButtonElement
    const mas = screen.getByRole('button', { name: '+' }) as HTMLButtonElement
    expect(menos.disabled).toBe(true)
    expect(mas.disabled).toBe(true)
    fireEvent.click(mas)
    expect(onChange).not.toHaveBeenCalled()
  })
  it('ganó con golpes anotados: − y + siguen activos (sus golpes se pueden corregir)', () => {
    tarjeta('gano', 4)
    expect((screen.getByRole('button', { name: '+' }) as HTMLButtonElement).disabled).toBe(false)
  })
  it('«No se juega» (match decidido): lo dice bajo el nombre; − y + deshabilitados', () => {
    const { onChange } = tarjeta('libre', undefined, { noSeJuega: true, sinHoyoDado: true })
    expect(screen.getByText('No se juega')).toBeTruthy()
    const mas = screen.getByRole('button', { name: '+' }) as HTMLButtonElement
    expect(mas.disabled).toBe(true)
    expect((screen.getByRole('button', { name: '−' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(mas)
    expect(onChange).not.toHaveBeenCalled()
  })
  it('por confirmar (reemplazaría golpes del rival): «Toca otra vez», 44 px', () => {
    tarjeta('libre', undefined, { porConfirmar: true })
    const chip = screen.getByRole('button', { name: /toca otra vez para confirmar/ })
    expect(chip.textContent).toBe('Toca otra vez')
    expect(parseInt(chip.style.minHeight, 10)).toBeGreaterThanOrEqual(44)
  })
  it('golpes del rival por reemplazar (su chip espera el 2º toque): el número se resalta en dorado, sin el aviso de cambiar score', () => {
    tarjeta('libre', 5, { golpesPorReemplazar: true })
    const numero = screen.getByTestId('numero-de-la-fila')
    expect(numero.textContent).toBe('5')
    expect(numero.style.border).toContain('2px solid')
    expect(screen.queryByText(/Toca otra vez para cambiar el score/)).toBeNull()
  })
})
