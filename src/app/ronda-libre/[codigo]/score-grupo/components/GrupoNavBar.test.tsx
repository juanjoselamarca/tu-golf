import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, render, screen, fireEvent, cleanup } from '@testing-library/react'
import { GrupoNavBar } from './GrupoNavBar'
import { SCORER_THEME } from '@/components/ronda/scorer-theme'
import { TAP_COOLDOWN_MS } from '@/hooks/useTapGuard'

function renderBar(congelada: boolean) {
  const onFinalize = vi.fn()
  render(
    <GrupoNavBar
      currentHoleIdx={8} isLastHole canFinalize finalizing={false} congelada={congelada}
      onPrev={() => {}} onNext={() => {}} onFinalize={onFinalize} theme={SCORER_THEME}
    />,
  )
  return { onFinalize, boton: screen.getByRole('button', { name: /Finalizar ronda/ }) as HTMLButtonElement }
}

// Revisión P2-a (24-nov): con «Descartando…» (tarjeta congelada) Finalizar no daba señal; ahora se ve deshabilitado.
describe('GrupoNavBar', () => {
  it('con la tarjeta congelada Finalizar queda deshabilitado', () => {
    const { onFinalize, boton } = renderBar(true)
    expect(boton.disabled).toBe(true)
    fireEvent.click(boton)
    expect(onFinalize).not.toHaveBeenCalled()
  })

  it('inverso: sin congelar, Finalizar responde', () => {
    const { onFinalize, boton } = renderBar(false)
    fireEvent.click(boton)
    expect(onFinalize).toHaveBeenCalledTimes(1)
  })
})

// «Terminar mi equipo» (27-nov): un celular por equipo, todos (creador incluido) terminan su equipo; nadie «finaliza».
describe('GrupoNavBar — un celular por equipo', () => {
  const pintar = (idx: number, isLastHole: boolean, finalizing = false) => {
    const onFinalize = vi.fn()
    render(
      <GrupoNavBar
        currentHoleIdx={idx} isLastHole={isLastHole} canFinalize finalizing={finalizing} congelada={false} terminaEquipo
        onPrev={() => {}} onNext={() => {}} onFinalize={onFinalize} theme={SCORER_THEME}
      />,
    )
    return onFinalize
  }
  it('último hoyo: «Terminar mi equipo» en el lugar de Finalizar, primario y ≥44 px; nunca Finalizar ni «Guardar hoyo»', () => {
    const onFinalize = pintar(17, true)
    const boton = screen.getByRole('button', { name: 'Terminar mi equipo' })
    expect(boton.textContent).toBe('Terminar mi equipo')
    expect(parseInt(boton.style.minHeight)).toBeGreaterThanOrEqual(44)
    expect(screen.queryByRole('button', { name: /Finalizar/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Guardar hoyo/ })).toBeNull()
    fireEvent.click(boton)
    expect(onFinalize).toHaveBeenCalledTimes(1)
  })
  it('con tres botones, corto («Terminar») con el nombre completo; en curso, «Terminando…»', () => {
    pintar(9, false)
    expect(screen.getByRole('button', { name: 'Terminar mi equipo' }).textContent).toBe('Terminar')
  })
  it('terminando: deshabilitado', () => {
    pintar(17, true, true)
    const b = screen.getByRole('button', { name: 'Terminando…' }) as HTMLButtonElement
    expect(b.disabled).toBe(true)
  })
})

// Juanjo (26-nov): desde el hoyo 9 la barra partía en dos líneas (Anterior · Siguiente · Finalizar ronda ✓).
describe('GrupoNavBar — tres botones en una línea', () => {
  const pintar = (idx: number, isLastHole: boolean, canFinalize: boolean, hoyoAnterior?: number) => render(
    <GrupoNavBar
      currentHoleIdx={idx} hoyoAnterior={hoyoAnterior} isLastHole={isLastHole} canFinalize={canFinalize} finalizing={false} congelada={false}
      onPrev={() => {}} onNext={() => {}} onFinalize={() => {}} theme={SCORER_THEME}
    />,
  )
  it('con tres: Anterior dice el hoyo de destino («← 9», no una ← sola como la de salir) y Finalizar corto, con sus nombres completos; nada parte el texto', () => {
    pintar(9, false, true, 9)
    const anterior = screen.getByRole('button', { name: 'Hoyo anterior' })
    const finalizar = screen.getByRole('button', { name: 'Finalizar ronda' })
    expect(anterior.textContent).toBe('← 9')
    expect(finalizar.textContent).toBe('Finalizar')
    for (const b of screen.getAllByRole('button')) {
      expect(b.style.whiteSpace).toBe('nowrap')
      expect(parseInt(b.style.minHeight)).toBeGreaterThanOrEqual(44)
    }
  })
  it('con tres en el Padre-Hijo (sale del 10): el número es el del hoyo real, no el índice', () => {
    pintar(8, false, true, 17)
    expect(screen.getByRole('button', { name: 'Hoyo anterior' }).textContent).toBe('← 17')
  })
  it('con dos (antes del 9, o en el último hoyo): los textos de siempre', () => {
    pintar(4, false, false)
    expect(screen.getByRole('button', { name: /Anterior/ }).textContent).toBe('← Anterior')
  })
  it('último hoyo: «Finalizar ronda ✓» completo', () => {
    pintar(17, true, true)
    expect(screen.getByRole('button', { name: 'Finalizar ronda' }).textContent).toBe('Finalizar ronda ✓')
  })
})

// Revisión Fable PR2 2ª vuelta (P2-2): repintando una tarjeta de torneo que volvió, la tarjeta congelada lo dice.
describe('GrupoNavBar — actualizando la tarjeta', () => {
  const pintar = (p: { isLastHole: boolean; actualizando: boolean; finalizing?: boolean }) => {
    const onNext = vi.fn()
    render(
      <GrupoNavBar
        currentHoleIdx={3} isLastHole={p.isLastHole} canFinalize={p.isLastHole} finalizing={p.finalizing ?? false}
        congelada={p.actualizando} actualizando={p.actualizando}
        onPrev={() => {}} onNext={onNext} onFinalize={() => {}} theme={SCORER_THEME}
      />,
    )
    return { onNext }
  }

  it('Siguiente dice «Actualizando…», no responde y se anuncia', () => {
    const { onNext } = pintar({ isLastHole: false, actualizando: true })
    const boton = screen.getByRole('button', { name: 'Actualizando…' }) as HTMLButtonElement
    expect(boton.disabled).toBe(true)
    fireEvent.click(boton)
    expect(onNext).not.toHaveBeenCalled()
    expect(screen.getByRole('status').textContent).toBe('Actualizando la tarjeta')
  })

  it('último hoyo: lo dice el botón de Finalizar', () => {
    pintar({ isLastHole: true, actualizando: true })
    expect(screen.getByRole('button', { name: 'Finalizar ronda' }).textContent).toBe('Actualizando…')
  })

  it('inverso: sin actualizar, Siguiente normal y sin aviso', () => {
    pintar({ isLastHole: false, actualizando: false })
    expect(screen.getByRole('button', { name: /Siguiente/ })).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
  })
})

// LB Open (2-dic): un 4&3 a 9 hoyos terminaba en el 6 y había que pasar por el 7, 8 y 9 para encontrar Finalizar.
describe('GrupoNavBar — match play decidido', () => {
  const pintar = (p: { idx: number; isLastHole?: boolean; siguienteSeJuega: boolean; matchDecidido?: boolean }) => {
    const onFinalize = vi.fn()
    render(
      <GrupoNavBar
        currentHoleIdx={p.idx} isLastHole={p.isLastHole ?? false} canFinalize finalizing={false} congelada={false}
        matchDecidido={p.matchDecidido ?? true} siguienteSeJuega={p.siguienteSeJuega}
        onPrev={() => {}} onNext={() => {}} onFinalize={onFinalize} theme={SCORER_THEME}
      />,
    )
    return { onFinalize }
  }
  afterEach(cleanup)

  it('en el hoyo que lo decidió: «Finalizar match» es el botón principal y no hay «Siguiente» hacia hoyos que no se juegan', () => {
    const { onFinalize } = pintar({ idx: 5, siguienteSeJuega: false })
    const finalizar = screen.getByRole('button', { name: 'Finalizar match' })
    expect(finalizar.textContent).toBe('Finalizar match')
    expect(finalizar.style.flex).toContain('2')
    expect(screen.queryByRole('button', { name: /Siguiente/ })).toBeNull()
    fireEvent.click(finalizar)
    expect(onFinalize).toHaveBeenCalledTimes(1)
  })

  it('corrigiendo un hoyo anterior: «Siguiente» sigue (secundario) y «Finalizar match» a mano', () => {
    pintar({ idx: 2, siguienteSeJuega: true })
    expect(screen.getByRole('button', { name: /Siguiente/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Finalizar match' }).style.flex).toContain('2')
  })

  it('inverso: sin match decidido, el pie de siempre (Siguiente principal, Finalizar secundario)', () => {
    pintar({ idx: 5, siguienteSeJuega: false, matchDecidido: false })
    expect(screen.getByRole('button', { name: /Siguiente/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Finalizar match' })).toBeNull()
  })
})

// Simulación LB Open (4-dic): en una salida de dos matches, mientras uno dice «Finalizando…» el pie se tragaba el toque
// en «Siguiente» con cara de botón activo.
describe('GrupoNavBar — Siguiente con la tarjeta congelada', () => {
  afterEach(cleanup)

  function pintar(congelada: boolean) {
    const onNext = vi.fn()
    render(
      <GrupoNavBar
        currentHoleIdx={5} isLastHole={false} canFinalize={false} finalizing={congelada} congelada={congelada}
        onPrev={() => {}} onNext={onNext} onFinalize={() => {}} theme={SCORER_THEME}
      />,
    )
    return { onNext, boton: screen.getByRole('button', { name: /Siguiente/ }) as HTMLButtonElement }
  }

  it('congelada: Siguiente se ve inactivo y no responde', () => {
    const { onNext, boton } = pintar(true)
    expect(boton.disabled).toBe(true)
    expect(boton.getAttribute('aria-busy')).toBe('true')
    fireEvent.click(boton)
    expect(onNext).not.toHaveBeenCalled()
  })

  it('inverso: sin congelar, Siguiente responde', () => {
    const { onNext, boton } = pintar(false)
    expect(boton.disabled).toBe(false)
    fireEvent.click(boton)
    expect(onNext).toHaveBeenCalledTimes(1)
  })
})

// The second tap of a double tap on «Siguiente» lands on the next hole (it would confirm it with par and skip it) or on
// the button that appears under the finger.
describe('GrupoNavBar — Siguiente double tap', () => {
  afterEach(() => { cleanup(); vi.useRealTimers() })

  it('advances once while the advance runs and within the cooldown after it lands; a later tap advances again', async () => {
    vi.useFakeTimers()
    let land = () => {}
    const onNext = vi.fn(() => new Promise<void>(resolve => { land = resolve }))
    render(
      <GrupoNavBar
        currentHoleIdx={5} isLastHole={false} canFinalize={false} finalizing={false} congelada={false}
        onPrev={() => {}} onNext={onNext} onFinalize={() => {}} theme={SCORER_THEME}
      />,
    )
    const boton = screen.getByRole('button', { name: /Siguiente/ })
    fireEvent.click(boton)
    fireEvent.click(boton)
    expect(onNext).toHaveBeenCalledTimes(1)
    await act(async () => { land() })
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
      <GrupoNavBar
        currentHoleIdx={currentHoleIdx} isLastHole={isLastHole} canFinalize={isLastHole} finalizing={false} congelada={false}
        onPrev={onPrev} onNext={onNext} onFinalize={onFinalize} theme={SCORER_THEME}
      />
    )
    const { rerender } = render(bar(0, false))
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/ }))
    await act(async () => {})
    rerender(bar(1, false))
    fireEvent.click(screen.getByRole('button', { name: /Anterior/ }))
    expect(onPrev).not.toHaveBeenCalled()

    rerender(bar(16, false))
    await act(async () => { vi.advanceTimersByTime(TAP_COOLDOWN_MS) })
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/ }))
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
