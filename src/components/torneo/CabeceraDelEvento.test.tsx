// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('@/lib/push-notifications', () => ({ getPushSupportStatus: () => ({ supported: true }) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }), usePathname: () => '/' }))

import { CabeceraDelEvento, ALTO_DE_LA_FOTO_DEL_EN_VIVO_PX } from './CabeceraDelEvento'
import type { EventoDelEnVivo } from '@/golf/torneo/dos-formatos'

const evento = {
  nombre: 'LB Open 2026', slug: 'lb', portadaPublica: true, cancha: 'C.G. Los Leones', fecha: '2026-12-12',
  pestanas: [{ slug: 'ryder', etiqueta: 'Ryder Junior vs Senior', actual: true }, { slug: 'ph', etiqueta: 'Padre e Hijo', actual: false }],
} as unknown as EventoDelEnVivo
const torneo = { slug: 'ryder', name: 'LB Open 2026 Ryder Junior vs Senior', status: 'open', date_start: '2026-12-12', date_end: null } as never

describe('CabeceraDelEvento (variante B)', () => {
  it('antes de empezar: «Por empezar» sobre la foto, el torneo de título y «Sábado 12 dic · C.G. Los Leones»', () => {
    render(<CabeceraDelEvento evento={evento} torneo={torneo} estado="por_jugar" lastUpdate={Date.now()} />)
    expect(screen.getByTestId('cabecera-del-evento-por-empezar').textContent).toBe('Por empezar')
    expect(screen.queryByTestId('cabecera-del-evento-en-vivo')).toBeNull()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Ryder Junior vs Senior')
    expect(screen.getByTestId('cabecera-del-evento').textContent).toContain('Sábado 12 dic · C.G. Los Leones')
    expect(screen.getByTestId('cabecera-del-evento').style.minHeight).toBe(`${ALTO_DE_LA_FOTO_DEL_EN_VIVO_PX}px`)
  })
  it('volver y compartir: 44 px sobre la foto', () => {
    render(<CabeceraDelEvento evento={evento} torneo={torneo} estado="en_curso" lastUpdate={Date.now()} />)
    expect(screen.getByTestId('cabecera-del-evento-portada').style.height).toBe('44px')
    expect(screen.getByTestId('cabecera-del-evento-compartir').style.height).toBe('44px')
    expect(screen.getByTestId('cabecera-del-evento-en-vivo').textContent).toBe('En vivo')
  })
  it('«Seguir» on the photo only when the tournament can be followed now', () => {
    const { unmount } = render(<CabeceraDelEvento evento={evento} torneo={torneo} estado="en_curso" lastUpdate={Date.now()} followable />)
    expect(screen.getByRole('button', { name: 'Seguir' })).toBeTruthy()
    unmount()
    render(<CabeceraDelEvento evento={evento} torneo={torneo} estado="en_curso" lastUpdate={Date.now()} />)
    expect(screen.queryByRole('button', { name: 'Seguir' })).toBeNull()
  })
})
