import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

import { useIrAlResultadoSiCerrada } from '@/app/ronda-libre/[codigo]/score-grupo/hooks/useIrAlResultadoSiCerrada'

// PR #763: la ronda cerrada en otro dispositivo saca al marcador del grupo al resultado, pero NUNCA
// mientras Finalizar está en curso (Finalizar guarda el historial y el índice, y navega él).
describe('useIrAlResultadoSiCerrada', () => {
  beforeEach(() => push.mockClear())

  it('ronda abierta: no navega', () => {
    renderHook(() => useIrAlResultadoSiCerrada({ rondaCerrada: false, finalizing: false, codigo: 'ABC' }))
    expect(push).not.toHaveBeenCalled()
  })

  it('cerrada con Finalizar en curso: espera, no le corta el historial a Finalizar', () => {
    renderHook(() => useIrAlResultadoSiCerrada({ rondaCerrada: true, finalizing: true, codigo: 'ABC' }))
    expect(push).not.toHaveBeenCalled()
  })

  it('cerrada y Finalizar se detiene: entonces sí pasa al resultado', () => {
    const { rerender } = renderHook((p: { finalizing: boolean }) => useIrAlResultadoSiCerrada({ rondaCerrada: true, finalizing: p.finalizing, codigo: 'ABC' }), { initialProps: { finalizing: true } })
    expect(push).not.toHaveBeenCalled()
    rerender({ finalizing: false })
    expect(push).toHaveBeenCalledWith('/ronda-libre/ABC?finished=true')
  })

  it('tarjeta de un match de copa (LB-I): al match en la copa; de otro torneo, al resultado de siempre', () => {
    const copa = { slug: 'lb-open', nombre: 'LB Open', grupo: 'Match 3', grupoId: 'g-3', formato: 'match_play' }
    renderHook(() => useIrAlResultadoSiCerrada({ rondaCerrada: true, finalizing: false, codigo: 'ABC', torneo: copa }))
    expect(push).toHaveBeenCalledWith('/torneo/lb-open/en-vivo?match=g-3&tarjeta=ABC')
    push.mockClear()
    renderHook(() => useIrAlResultadoSiCerrada({ rondaCerrada: true, finalizing: false, codigo: 'ABC', torneo: { ...copa, formato: 'stroke_play' } }))
    expect(push).toHaveBeenCalledWith('/ronda-libre/ABC?finished=true')
  })

  it('match de copa con la tarjeta propia fuera del historial: a la ronda terminada, donde se reintenta (Fable P1-1)', () => {
    const copa = { slug: 'lb-open', nombre: 'LB Open', grupo: 'Match 3', grupoId: 'g-3', formato: 'match_play' }
    renderHook(() => useIrAlResultadoSiCerrada({ rondaCerrada: true, finalizing: false, codigo: 'ABC', torneo: copa, historialPendiente: true }))
    expect(push).toHaveBeenCalledWith('/ronda-libre/ABC?finished=true')
    expect(push).toHaveBeenCalledTimes(1)
  })

  it('navega UNA vez aunque el torneo pase de la copia local al del servidor (Fable P2-3)', () => {
    const copa = { slug: 'lb-open', nombre: 'LB Open', grupo: 'Match 3', grupoId: 'g-3', formato: 'match_play' }
    const { rerender } = renderHook((p: { torneo: typeof copa | undefined }) => useIrAlResultadoSiCerrada({ rondaCerrada: true, finalizing: false, codigo: 'ABC', torneo: p.torneo }), { initialProps: { torneo: undefined as typeof copa | undefined } })
    rerender({ torneo: copa })
    expect(push).toHaveBeenCalledTimes(1)
  })
})
