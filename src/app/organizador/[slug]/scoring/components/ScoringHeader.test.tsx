import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { PLAZO_CONFIRMAR_DESCARTE_MS, ScoringHeader } from './ScoringHeader'

const base = {
  name: 'Copa', slug: 'copa', status: 'in_progress', isMultiRound: false, activeRoundNum: 1, totalRounds: 1,
  avisoPendientes: null, hayRechazo: false, onReintentar: vi.fn(),
}
const accion = { id: 1, hole: 7, roundId: 'r1', playerId: 'p1', previo: null, nuevo: 5 }

describe('ScoringHeader · deshacer', () => {
  it('se puede deshacer con el guardado en vuelo (sale detrás) y el botón mide 44 px', () => {
    const onUndo = vi.fn()
    render(<ScoringHeader {...base} saving lastAction={accion} onUndo={onUndo} />)
    const boton = screen.getByRole('button', { name: 'Deshacer hoyo 7' })
    expect(parseInt(boton.style.minHeight)).toBeGreaterThanOrEqual(44)
    fireEvent.click(boton)
    expect(onUndo).toHaveBeenCalledTimes(1)
  })
})

describe('ScoringHeader · rechazos de otras tarjetas', () => {
  afterEach(() => { vi.useRealTimers() })
  const aviso = { ...base, avisoPendientes: '2 hoyos no se guardaron (Ana)', hayRechazo: true, saving: false, lastAction: null, onUndo: vi.fn() }

  it('nombra tarjetas y hoyos y pide dos toques: el primero sólo arma, el segundo descarta', () => {
    const onConfirmar = vi.fn()
    render(<ScoringHeader {...aviso} descartarOtras={{ detalle: 'Ana: hoyos 3, 4', onConfirmar }} />)
    const boton = screen.getByRole('button', { name: 'Descartar · Ana: hoyos 3, 4' })
    expect(parseInt(boton.style.minHeight)).toBeGreaterThanOrEqual(44)
    // Mutación anotada: descartar al primer toque → onConfirmar llamado acá y falla.
    fireEvent.click(boton)
    expect(onConfirmar).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Toca de nuevo para descartar' }))
    expect(onConfirmar).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Descartar · Ana: hoyos 3, 4' })).toBeTruthy()
  })

  it('el primer toque vence a los 4 s: un toque después vuelve a armar, no descarta', () => {
    vi.useFakeTimers()
    const onConfirmar = vi.fn()
    render(<ScoringHeader {...aviso} descartarOtras={{ detalle: 'Ana: hoyo 3', onConfirmar }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Descartar · Ana: hoyo 3' }))
    // Mutación anotada: sin el plazo, el botón queda armado y el toque de abajo descarta.
    act(() => { vi.advanceTimersByTime(PLAZO_CONFIRMAR_DESCARTE_MS) })
    fireEvent.click(screen.getByRole('button', { name: 'Descartar · Ana: hoyo 3' }))
    expect(onConfirmar).not.toHaveBeenCalled()
  })

  it('sin rechazos descartables en otras tarjetas no hay botón', () => {
    render(<ScoringHeader {...aviso} descartarOtras={null} />)
    expect(screen.queryByRole('button', { name: /Descartar/ })).toBeNull()
  })

  it("si la lista cambia con el botón armado, se desarma: no descarta lo que no se vio", () => {
    const onConfirmar = vi.fn()
    const { rerender } = render(<ScoringHeader {...aviso} descartarOtras={{ detalle: "Beto: hoyos 3, 4", onConfirmar }} />)
    fireEvent.click(screen.getByRole("button", { name: "Descartar · Beto: hoyos 3, 4" }))
    rerender(<ScoringHeader {...aviso} descartarOtras={{ detalle: "Beto: hoyos 3, 4 · Ana: hoyo 7", onConfirmar }} />)
    // Mutación anotada: sin key={detalle} el botón sigue armado y este toque descarta lo de Ana.
    fireEvent.click(screen.getByRole("button", { name: "Descartar · Beto: hoyos 3, 4 · Ana: hoyo 7" }))
    expect(onConfirmar).not.toHaveBeenCalled()
  })
})

// LB-31 (qa-design 5-dic, 390 px): «● En curso» se partía junto al título, los links iban en 12 px y < 44 px, y el
// leaderboard tenía dos accesos (cabecera + cuerpo).
describe('ScoringHeader · cabecera a 390 px (LB-31)', () => {
  const props = { ...base, saving: false, lastAction: accion, onUndo: vi.fn() }

  it('el h1 lleva solo el nombre: estado y deshacer van fuera del título', () => {
    render(<ScoringHeader {...props} />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Copa')
    const estado = screen.getByText(/En curso/)
    expect(estado.closest('h1')).toBeNull()
    expect(estado.style.whiteSpace).toBe('nowrap')
  })

  it('los links de navegación miden 44 px de alto y van en 13 px o más', () => {
    render(<ScoringHeader {...props} />)
    const nav = screen.getByRole('navigation', { name: 'Navegación del torneo' })
    const links = Array.from(nav.querySelectorAll('a'))
    // Volver va al panel de ESTE torneo (no al dashboard personal) y lo dice.
    expect(links.map((a) => a.textContent)).toEqual(['← Panel del torneo', 'Salida', 'Leaderboard ↗'])
    expect(links[0].getAttribute('href')).toMatch(/^\/organizador\/[^/]+\/jugadores$/)
    for (const a of links) {
      expect(parseInt(a.style.minHeight)).toBeGreaterThanOrEqual(44)
      expect(parseInt(a.style.fontSize)).toBeGreaterThanOrEqual(13)
    }
  })

  it('un solo acceso al leaderboard, al público del torneo y en pestaña nueva', () => {
    render(<ScoringHeader {...props} />)
    const links = screen.getAllByRole('link', { name: /leaderboard/i })
    expect(links).toHaveLength(1)
    expect(links[0].getAttribute('href')).toBe('/torneo/copa')
    expect(links[0].getAttribute('target')).toBe('_blank')
  })
})
