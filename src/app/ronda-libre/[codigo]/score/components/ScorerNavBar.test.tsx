import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, cleanup, render, screen, fireEvent } from '@testing-library/react'
import { ScorerNavBar } from './ScorerNavBar'
import { SCORER_THEME } from '@/components/ronda/scorer-theme'
import { TAP_COOLDOWN_MS } from '@/hooks/useTapGuard'

function renderBar(finalizando: boolean, descartando = false) {
  const onPrev = vi.fn()
  const onNext = vi.fn()
  const onFinalize = vi.fn()
  render(
    <ScorerNavBar
      currentHoleIdx={9} isLastHole={false} canFinalize finalizando={finalizando} descartando={descartando}
      onPrev={onPrev} onNext={onNext} onFinalize={onFinalize} theme={SCORER_THEME}
    />,
  )
  return { onPrev, onNext, onFinalize }
}

describe('ScorerNavBar', () => {
  // Revisión del PR #588: desde el hoyo 9 Finalizar es secundario y Siguiente sigue a la vista. Siguiente auto-llena el
  // par del hoyo vacío y lo guarda; tocado durante "Finalizando..." ese guardado salía después de leer la tarjeta.
  it('con Finalizar en curso, Siguiente y Anterior no responden', () => {
    const { onPrev, onNext } = renderBar(true)
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente hoyo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Hoyo anterior' }))
    expect(onNext).not.toHaveBeenCalled()
    expect(onPrev).not.toHaveBeenCalled()
  })

  // Revisión P2-a (24-nov): con «Descartando…» Finalizar no daba señal; ahora se ve deshabilitado.
  it('descartando, Finalizar queda deshabilitado', () => {
    const { onFinalize } = renderBar(false, true)
    const boton = screen.getByRole('button', { name: 'Finalizar ronda' }) as HTMLButtonElement
    expect(boton.disabled).toBe(true)
    fireEvent.click(boton)
    expect(onFinalize).not.toHaveBeenCalled()
  })

  it('inverso: sin descartar, Finalizar responde', () => {
    const { onFinalize } = renderBar(false, false)
    fireEvent.click(screen.getByRole('button', { name: 'Finalizar ronda' }))
    expect(onFinalize).toHaveBeenCalledTimes(1)
  })

  it('sin Finalizar en curso, navegan', () => {
    const { onNext } = renderBar(false)
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente hoyo' }))
    cleanup()
    const { onPrev } = renderBar(false)
    fireEvent.click(screen.getByRole('button', { name: 'Hoyo anterior' }))
    expect(onNext).toHaveBeenCalledTimes(1)
    expect(onPrev).toHaveBeenCalledTimes(1)
  })

  describe('match play decidido (4&3): igual que la tarjeta de grupo', () => {
    const bar = (over: { currentHoleIdx?: number; siguienteSeJuega?: boolean; isLastHole?: boolean }) => render(
      <ScorerNavBar
        currentHoleIdx={over.currentHoleIdx ?? 5} isLastHole={over.isLastHole ?? false} canFinalize finalizando={false} descartando={false}
        onPrev={vi.fn()} onNext={vi.fn()} onFinalize={vi.fn()} matchDecidido siguienteSeJuega={over.siguienteSeJuega ?? false} theme={SCORER_THEME}
      />,
    )

    it('en el hoyo del cierre: «Finalizar match» principal y sin «Siguiente» hacia hoyos que no se juegan', () => {
      bar({})
      expect(screen.getByRole('button', { name: 'Finalizar match' }).textContent).toBe('Finalizar match')
      expect(screen.queryByRole('button', { name: 'Siguiente hoyo' })).toBeNull()
    })

    it('corrigiendo un hoyo anterior: «Siguiente» sigue (secundario) hacia hoyos que el match jugó', () => {
      bar({ currentHoleIdx: 3, siguienteSeJuega: true })
      expect(screen.getByRole('button', { name: 'Siguiente hoyo' }).textContent).toBe('Siguiente')
      expect(screen.getByRole('button', { name: 'Finalizar match' })).toBeTruthy()
      // Tres botones en 390 px: Anterior solo con la flecha (nombre accesible completo).
      expect(screen.getByRole('button', { name: 'Hoyo anterior' }).textContent).toBe('←')
    })
  })
})

// The second tap of a double tap on «Siguiente» lands on the next hole (it would fill it with par and skip it) or on the
// button that appears under the finger.
describe('ScorerNavBar — Siguiente double tap', () => {
  afterEach(() => { vi.useRealTimers() })

  it('a second tap within the cooldown is ignored; one after it advances', async () => {
    vi.useFakeTimers()
    const { onNext } = renderBar(false)
    const boton = screen.getByRole('button', { name: 'Siguiente hoyo' })
    fireEvent.click(boton)
    fireEvent.click(boton)
    await act(async () => {})
    await act(async () => { vi.advanceTimersByTime(TAP_COOLDOWN_MS - 1) })
    fireEvent.click(boton)
    expect(onNext).toHaveBeenCalledTimes(1)
    await act(async () => { vi.advanceTimersByTime(1) })
    fireEvent.click(boton)
    expect(onNext).toHaveBeenCalledTimes(2)
  })

  it('ignores the second tap on the button that appears under the finger: Anterior on hole 2, Finalizar on the last', async () => {
    vi.useFakeTimers()
    const onPrev = vi.fn()
    const onNext = vi.fn()
    const onFinalize = vi.fn()
    const bar = (currentHoleIdx: number, isLastHole: boolean) => (
      <ScorerNavBar
        currentHoleIdx={currentHoleIdx} isLastHole={isLastHole} canFinalize={isLastHole} finalizando={false} descartando={false}
        onPrev={onPrev} onNext={onNext} onFinalize={onFinalize} theme={SCORER_THEME}
      />
    )
    const { rerender } = render(bar(0, false))
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente hoyo' }))
    await act(async () => {})
    rerender(bar(1, false))
    fireEvent.click(screen.getByRole('button', { name: 'Hoyo anterior' }))
    expect(onPrev).not.toHaveBeenCalled()

    rerender(bar(16, false))
    await act(async () => { vi.advanceTimersByTime(TAP_COOLDOWN_MS) })
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente hoyo' }))
    await act(async () => {})
    rerender(bar(17, true))
    fireEvent.click(screen.getByRole('button', { name: 'Finalizar ronda' }))
    expect(onFinalize).not.toHaveBeenCalled()
    await act(async () => { vi.advanceTimersByTime(TAP_COOLDOWN_MS) })
    fireEvent.click(screen.getByRole('button', { name: 'Finalizar ronda' }))
    expect(onNext).toHaveBeenCalledTimes(2)
    expect(onFinalize).toHaveBeenCalledTimes(1)
  })
})
