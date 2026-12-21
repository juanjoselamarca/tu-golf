// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { BotonSeRetiro, ESTILO_AREA_SE_RETIRO } from './RetiroEnLaTarjeta'
import { SharedBallTeamCard } from './SharedBallTeamCard'
import type { EquipoDelScorer } from '@/lib/data/ronda-libre-scorer'
import type { ScorerTheme } from '@/components/ronda/scorer-theme'

afterEach(cleanup)

describe('«⋯» de la tarjeta (retiro): no se lee como «ya se retiró» y tiene 44 px tocables (simulación LB 9-dic)', () => {
  it('es un «⋯» sin texto «Se retiró» a la vista; el área mide 44 × 44 y queda encima de lo que solapa', () => {
    render(<BotonSeRetiro nombre="P1 Lamarca" disabled={false} onClick={() => {}} />)
    const boton = screen.getByRole('button', { name: 'Más opciones de P1 Lamarca' }) as HTMLButtonElement
    expect(boton.textContent).toBe('')
    expect(screen.queryByText(/retir/i)).toBeNull()
    expect(boton.getAttribute('aria-haspopup')).toBe('dialog')
    expect(boton.style.minHeight).toBe('44px')
    expect(boton.style.minWidth).toBe('44px')
    // Sin posición propia, la franja que el margen negativo solapa es de la línea siguiente y el toque cae en ella.
    expect(boton.style.position).toBe('relative')
    expect(Number(boton.style.zIndex)).toBeGreaterThan(0)
    expect(ESTILO_AREA_SE_RETIRO.margin).toBe('-12px 0')
    expect(boton.style.flexShrink).toBe('0')
  })
  it('abre la hoja de confirmación (no retira solo): solo llama a onClick', () => {
    const onClick = vi.fn()
    render(<BotonSeRetiro nombre="P1 Lamarca" disabled={false} onClick={onClick} />)
    fireEvent.click(screen.getByRole('button', { name: 'Más opciones de P1 Lamarca' }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})

describe('equipo de bola compartida (salida y scorer de siempre): el «⋯» va en la esquina, no pegado al nombre', () => {
  it('el nombre de la pareja y el «⋯» no comparten línea', () => {
    const theme = new Proxy({}, { get: () => '#000' }) as ScorerTheme
    const equipo = { id: 'e1', nombre: 'P1 Lamarca', scores: {}, jugadorNombres: ['Tomás', 'Juan'], handicap_equipo: 3 } as unknown as EquipoDelScorer
    render(
      <SharedBallTeamCard
        equipo={equipo} formatoJuego="scramble" modoJuego="neto" currentHole={10} par={4} totales={null}
        foursomeInvertido={false} onToggleInvertido={() => {}} onChange={() => {}} theme={theme}
        accion={<BotonSeRetiro nombre="P1 Lamarca" disabled={false} onClick={() => {}} />}
      />,
    )
    const boton = screen.getByRole('button', { name: 'Más opciones de P1 Lamarca' })
    const lineaDelNombre = screen.getByText('P1 Lamarca').parentElement as HTMLElement
    expect(lineaDelNombre.contains(boton)).toBe(false)
  })
})
