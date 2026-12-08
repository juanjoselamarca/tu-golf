import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }), usePathname: () => '/torneo/ryder/en-vivo' }))
vi.mock('@/hooks/useEntitlement', () => ({ useEntitlement: () => ({ allowed: true, loading: false, tier: 'pro', signedIn: true }) }))

import LiveView, { type LiveViewProps } from './LiveView'

const tournament = {
  id: 't1', slug: 'ryder', name: 'LB Open 2026 — Ryder', format: 'stroke_play', formato_juego: 'stroke_play', modo_juego: 'gross',
  hole_count: 9, total_rounds: 1, status: 'in_progress', live: false, caminoRondaLibre: true, course_name: 'C.G. Los Leones - Los Leones (VARONES)',
} as unknown as LiveViewProps['tournament']

const evento = {
  nombre: 'LB Open 2026',
  cancha: 'C.G. Los Leones - Los Leones (VARONES)',
  fecha: '2026-12-10',
  pestanas: [
    { slug: 'ryder', etiqueta: 'Ryder', actual: true },
    { slug: 'ph', etiqueta: 'Padre-Hijo', actual: false },
  ],
}

describe('/en-vivo de un torneo de evento (diseño v26)', () => {
  it('cabecera del evento y pestañas entre sus dos torneos; sin la tarjeta del torneo ni el Modo TV', () => {
    render(<LiveView tournament={tournament} players={[]} categories={[]} groups={[]} evento={evento} />)
    expect(screen.getByRole('heading', { name: 'LB Open 2026' })).toBeTruthy()
    expect(screen.getByTestId('cabecera-del-evento').textContent).toContain('Los Leones · 10 dic')
    expect(screen.getByTestId('cabecera-del-evento').textContent).not.toContain('VARONES')
    const ryder = screen.getByRole('link', { name: 'Ryder' })
    expect(ryder.getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Padre-Hijo' }).getAttribute('href')).toBe('/torneo/ph/en-vivo')
    expect(screen.queryByText('LB Open 2026 — Ryder')).toBeNull()
    expect(screen.queryByRole('button', { name: 'TV mode' })).toBeNull()
  })

  it('el anotador ve su siguiente tarjeta bajo la cabecera, como acción principal', () => {
    const paso = { tipo: 'anotar' as const, href: '/ronda-libre/PH3/score-grupo', etiqueta: 'Anotar P3 y P4' }
    render(<LiveView tournament={tournament} players={[]} categories={[]} groups={[]} evento={evento} siguientePaso={paso} />)
    const boton = screen.getByRole('link', { name: 'Anotar P3 y P4' })
    expect(boton.getAttribute('href')).toBe('/ronda-libre/PH3/score-grupo')
    expect(boton.getAttribute('data-tipo')).toBe('anotar')
  })

  it('sin evento no hay siguiente paso aunque llegue (el en vivo suelto no cambia)', () => {
    const paso = { tipo: 'volver' as const, href: '/evento/lb-open', etiqueta: 'Volver al evento' }
    render(<LiveView tournament={tournament} players={[]} categories={[]} groups={[]} siguientePaso={paso} />)
    expect(screen.queryByTestId('en-vivo-siguiente-paso')).toBeNull()
  })

  it('sin evento: el en vivo de siempre (tarjeta del torneo y Modo TV)', () => {
    render(<LiveView tournament={tournament} players={[]} categories={[]} groups={[]} />)
    expect(screen.queryByTestId('cabecera-del-evento')).toBeNull()
    expect(screen.getByText('LB Open 2026 — Ryder')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'TV mode' })).toBeTruthy()
  })
})
