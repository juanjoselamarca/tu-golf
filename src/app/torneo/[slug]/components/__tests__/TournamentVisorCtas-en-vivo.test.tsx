// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { TournamentVisorCtas } from '../TournamentVisorCtas'

afterEach(cleanup)

const base = { scoreHref: null, avisoSinGrupo: false, esOrganizador: false, canJoin: false, slug: 'lb-ryder', tournamentName: 'Ryder' }

describe('TournamentVisorCtas — «Ver en vivo» en la ficha (UX LB P1)', () => {
  it('torneo en juego, visor sin tarjeta: «Ver en vivo» al en vivo, como acción principal (dorado)', () => {
    render(<TournamentVisorCtas {...base} status="in_progress" />)
    const link = screen.getByRole('link', { name: 'Ver en vivo →' }) as HTMLAnchorElement
    expect(link.getAttribute('href')).toBe('/torneo/lb-ryder/en-vivo')
    expect(link.style.background).toBe('var(--brand-on-bg)')
    expect(link.style.minHeight).toBe('48px')
  })
  it('con «Anotar mi score» arriba, «Ver en vivo» va de contorno (secundaria)', () => {
    render(<TournamentVisorCtas {...base} scoreHref="/ronda-libre/ABC/score-grupo" status="in_progress" />)
    expect(screen.getByRole('link', { name: 'Anotar mi score →' })).toBeTruthy()
    expect((screen.getByRole('link', { name: 'Ver en vivo →' }) as HTMLElement).style.background).toBe('transparent')
  })
  it('cerrado: también; con inscripciones abiertas o en borrador: no', () => {
    render(<TournamentVisorCtas {...base} status="closed" />)
    expect(screen.getByRole('link', { name: 'Ver en vivo →' })).toBeTruthy()
    cleanup()
    render(<TournamentVisorCtas {...base} canJoin status="open" />)
    expect(screen.queryByRole('link', { name: 'Ver en vivo →' })).toBeNull()
    cleanup()
    render(<TournamentVisorCtas {...base} status="draft" />)
    expect(screen.queryByRole('link', { name: 'Ver en vivo →' })).toBeNull()
  })
})
