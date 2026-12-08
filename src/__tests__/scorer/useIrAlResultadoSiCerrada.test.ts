import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
const porGuardar = vi.hoisted(() => ({ valor: false as unknown, ronda: null as unknown, equipos: null as unknown }))
vi.mock('@/lib/data/ronda-libre-finalizar', async (orig) => ({
  ...(await orig<typeof import('@/lib/data/ronda-libre-finalizar')>()),
  tengoTarjetaPorGuardar: async (_c: unknown, ronda: unknown, _u: unknown, equipos: unknown) => {
    porGuardar.ronda = ronda
    porGuardar.equipos = equipos
    if (porGuardar.valor === 'lanza') throw new Error('Failed to fetch')
    if (porGuardar.valor === 'cuelga') return new Promise(() => {})
    return porGuardar.valor
  },
}))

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

  const RONDA = { id: 'r1', formato_juego: 'match_play', ronda_libre_jugadores: [{ id: 'j1', user_id: 'u1', scores: { 1: 4 } }] }

  it('tarjeta de un match de copa (LB-I): al match en la copa; de otro torneo (Padre-Hijo), a su en vivo', async () => {
    porGuardar.valor = false
    const copa = { slug: 'lb-open', nombre: 'LB Open', grupo: 'Match 3', grupoId: 'g-3', formato: 'match_play' }
    renderHook(() => useIrAlResultadoSiCerrada({ rondaCerrada: true, finalizing: false, codigo: 'ABC', torneo: copa, ronda: RONDA, userId: 'u1' }))
    await waitFor(() => expect(push).toHaveBeenCalledWith('/torneo/lb-open/en-vivo?match=g-3&tarjeta=ABC'))
    push.mockClear()
    renderHook(() => useIrAlResultadoSiCerrada({ rondaCerrada: true, finalizing: false, codigo: 'ABC', torneo: { ...copa, formato: 'scramble' }, ronda: RONDA, userId: 'u1' }))
    await waitFor(() => expect(push).toHaveBeenCalledWith('/torneo/lb-open/en-vivo?tarjeta=ABC'))
  })

  it('torneo que no es copa (Padre-Hijo) cerrado por otro con la tarjeta propia por guardar: a la ronda terminada, no al en vivo (Fable #1000 P1-2)', async () => {
    porGuardar.valor = true
    const ph = { slug: 'lb-open', nombre: 'LB Open', grupo: 'Pareja 1', grupoId: 'g-ph', formato: 'scramble' }
    renderHook(() => useIrAlResultadoSiCerrada({ rondaCerrada: true, finalizing: false, codigo: 'ABC', torneo: ph, ronda: RONDA, userId: 'u1' }))
    await waitFor(() => expect(push).toHaveBeenCalledWith('/ronda-libre/ABC?finished=true'))
    expect(push).toHaveBeenCalledTimes(1)
    push.mockClear()
    // Sin la ronda cargada no se puede saber: lado seguro, la ronda terminada.
    porGuardar.valor = false
    renderHook(() => useIrAlResultadoSiCerrada({ rondaCerrada: true, finalizing: false, codigo: 'ABC', torneo: ph, ronda: null, userId: 'u1' }))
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

  describe('la cerró OTRO (panel, cierre automático) con el scorer abierto (Fable LB-I v2 P1-1)', () => {
    const copa = { slug: 'lb-open', nombre: 'LB Open', grupo: 'Match 3', grupoId: 'g-3', formato: 'match_play' }
    it('con su tarjeta por guardar: a la ronda terminada, y se pregunta con los golpes EN PANTALLA', async () => {
      porGuardar.valor = true
      const equipos = [{ id: 'e1', jugadorIds: ['j1'], scores: { 1: 5 } }]
      renderHook(() => useIrAlResultadoSiCerrada({
        rondaCerrada: true, finalizing: false, codigo: 'ABC', torneo: copa, ronda: RONDA, userId: 'u1', scores: { j1: { 2: 6 } }, equipos,
      }))
      await waitFor(() => expect(push).toHaveBeenCalledWith('/ronda-libre/ABC?finished=true'))
      expect((porGuardar.ronda as typeof RONDA).ronda_libre_jugadores[0].scores).toEqual({ 1: 4, 2: 6 })
      expect(porGuardar.equipos).toBe(equipos)
      expect(push).toHaveBeenCalledTimes(1)
    })
    it('sin poder saberlo (falla, o sin la ronda cargada): a la ronda terminada, nunca a la copa', async () => {
      porGuardar.valor = 'lanza'
      renderHook(() => useIrAlResultadoSiCerrada({ rondaCerrada: true, finalizing: false, codigo: 'ABC', torneo: copa, ronda: RONDA, userId: 'u1' }))
      await waitFor(() => expect(push).toHaveBeenCalledWith('/ronda-libre/ABC?finished=true'))
      push.mockClear()
      porGuardar.valor = false
      renderHook(() => useIrAlResultadoSiCerrada({ rondaCerrada: true, finalizing: false, codigo: 'ABC', torneo: copa, ronda: null, userId: 'u1' }))
      expect(push).toHaveBeenCalledWith('/ronda-libre/ABC?finished=true')
    })
    it('la lectura se cuelga: pasado el plazo, a la ronda terminada', async () => {
      porGuardar.valor = 'cuelga'
      const { PLAZO_CARGA_SCORER_MS } = await import('@/lib/data/ronda-libre-scorer')
      vi.useFakeTimers()
      try {
        renderHook(() => useIrAlResultadoSiCerrada({ rondaCerrada: true, finalizing: false, codigo: 'ABC', torneo: copa, ronda: RONDA, userId: 'u1' }))
        expect(push).not.toHaveBeenCalled()
        await vi.advanceTimersByTimeAsync(PLAZO_CARGA_SCORER_MS + 1)
        expect(push).toHaveBeenCalledWith('/ronda-libre/ABC?finished=true')
      } finally {
        vi.useRealTimers()
      }
    })

    // Fable LB-I v3 P2-2: la pregunta puede tardar hasta el plazo; en ese rato pueden pasar cosas.
    const diferido = () => {
      let soltar: (v: boolean) => void = () => {}
      const p = new Promise<boolean>(r => { soltar = r })
      return { p, soltar }
    }
    it('arranca un Finalizar mientras se pregunta: no navega encima de él; si se detiene, navega UNA vez', async () => {
      const d = diferido()
      porGuardar.valor = d.p
      const { rerender } = renderHook((p: { finalizing: boolean }) => useIrAlResultadoSiCerrada({
        rondaCerrada: true, finalizing: p.finalizing, codigo: 'ABC', torneo: copa, ronda: RONDA, userId: 'u1',
      }), { initialProps: { finalizing: false } })
      rerender({ finalizing: true })
      d.soltar(false)
      await new Promise(r => setTimeout(r, 0))
      expect(push).not.toHaveBeenCalled()
      porGuardar.valor = false
      rerender({ finalizing: false })
      await waitFor(() => expect(push).toHaveBeenCalledWith('/torneo/lb-open/en-vivo?match=g-3&tarjeta=ABC'))
      expect(push).toHaveBeenCalledTimes(1)
    })
    it('arranca un Finalizar que navega él (finalizing queda en true hasta desmontar): este hook no navega después', async () => {
      const d = diferido()
      porGuardar.valor = d.p
      const { rerender, unmount } = renderHook((p: { finalizing: boolean }) => useIrAlResultadoSiCerrada({
        rondaCerrada: true, finalizing: p.finalizing, codigo: 'ABC', torneo: copa, ronda: RONDA, userId: 'u1',
      }), { initialProps: { finalizing: false } })
      rerender({ finalizing: true })
      d.soltar(true)
      await new Promise(r => setTimeout(r, 0))
      unmount()
      await new Promise(r => setTimeout(r, 0))
      expect(push).not.toHaveBeenCalled()
    })
    it('la pantalla se fue mientras se preguntaba: no navega', async () => {
      const d = diferido()
      porGuardar.valor = d.p
      const { unmount } = renderHook(() => useIrAlResultadoSiCerrada({ rondaCerrada: true, finalizing: false, codigo: 'ABC', torneo: copa, ronda: RONDA, userId: 'u1' }))
      unmount()
      d.soltar(true)
      await new Promise(r => setTimeout(r, 0))
      expect(push).not.toHaveBeenCalled()
    })
  })
})
