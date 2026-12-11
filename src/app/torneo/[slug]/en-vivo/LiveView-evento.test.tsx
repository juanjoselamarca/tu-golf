import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }), usePathname: () => '/torneo/ryder/en-vivo' }))
vi.mock('@/lib/push-notifications', () => ({ getPushSupportStatus: () => ({ supported: true }) }))
vi.mock('@/hooks/useEntitlement', () => ({ useEntitlement: () => ({ allowed: true, loading: false, tier: 'pro', signedIn: true }) }))

// El sondeo real, salvo que el test fije lo que devuelve (`sondeo.tournament`): así se simula que el comité cerró.
const sondeo = vi.hoisted(() => ({ tournament: null as Record<string, unknown> | null }))
vi.mock('./use-live-scores', async (importOriginal) => {
  const real = await importOriginal<typeof import('./use-live-scores')>()
  return {
    ...real,
    useTorneoEnVivo: (...args: Parameters<typeof real.useTorneoEnVivo>) => {
      const r = real.useTorneoEnVivo(...args)
      return sondeo.tournament ? { ...r, data: { ...r.data, tournament: { ...r.data.tournament, ...sondeo.tournament } } } : r
    },
  }
})

import LiveView, { type LiveViewProps } from './LiveView'

const tournament = {
  id: 't1', slug: 'ryder', name: 'LB Open 2026 — Ryder', format: 'stroke_play', formato_juego: 'stroke_play', modo_juego: 'gross',
  hole_count: 9, total_rounds: 1, status: 'in_progress', live: false, caminoRondaLibre: true, course_name: 'C.G. Los Leones - Los Leones (VARONES)',
} as unknown as LiveViewProps['tournament']

const evento = {
  nombre: 'LB Open 2026',
  slug: 'lb-open-2026',
  portadaPublica: true,
  cancha: 'C.G. Los Leones', // ya resuelto por clubDelTorneo
  fecha: '2026-12-10',
  pestanas: [
    { slug: 'ryder', etiqueta: 'Ryder', actual: true },
    { slug: 'ph', etiqueta: 'Padre-Hijo', actual: false },
  ],
}

describe('/en-vivo de un torneo de evento (diseño v26)', () => {
  it('cabecera del evento y pestañas entre sus dos torneos; sin la tarjeta del torneo ni el Modo TV', () => {
    render(<LiveView tournament={tournament} players={[]} categories={[]} groups={[]} evento={evento} />)
    // Variante B: el título es el torneo que se mira; el evento va chico encima; «día · club oficial».
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Ryder')
    expect(screen.getByTestId('cabecera-del-evento-evento').textContent).toBe('LB Open 2026')
    expect(screen.getByTestId('cabecera-del-evento').textContent).toContain('Jueves 10 dic · C.G. Los Leones')
    expect(screen.getByTestId('cabecera-del-evento').textContent).not.toContain('VARONES')
    const ryder = screen.getByRole('link', { name: 'Ryder' })
    expect(ryder.getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Padre-Hijo' }).getAttribute('href')).toBe('/torneo/ph/en-vivo')
    expect(screen.queryByText('LB Open 2026 — Ryder')).toBeNull()
    expect(screen.queryByRole('button', { name: 'TV mode' })).toBeNull()
  })

  it('la foto del evento en la cabecera (sin el sello); sin foto, la de cancha de la marca', () => {
    render(<LiveView tournament={tournament} players={[]} categories={[]} groups={[]} evento={{ ...evento, foto: 'https://x.supabase.co/storage/v1/object/public/covers/lb.jpg' }} />)
    expect(screen.getByTestId('banda-del-evento-foto').getAttribute('src')).toBe('https://x.supabase.co/storage/v1/object/public/covers/lb.jpg')
    cleanup()
    render(<LiveView tournament={tournament} players={[]} categories={[]} groups={[]} evento={evento} />)
    expect(screen.getByTestId('banda-del-evento-foto').getAttribute('src')).toBe('/home/hero-2.webp')
  })

  it('una sola vuelta atrás, a la vista: «Volver a <evento>» de 44 px a la portada', () => {
    render(<LiveView tournament={tournament} players={[]} categories={[]} groups={[]} evento={evento} />)
    const volver = screen.getByRole('link', { name: 'Volver a LB Open 2026' })
    expect(volver.getAttribute('href')).toBe('/evento/lb-open-2026')
    expect(volver.style.width).toBe('44px')
  })

  it('la flecha vuelve a la portada; compartir es un ícono de 44 px con el link de la portada', () => {
    render(<LiveView tournament={tournament} players={[]} categories={[]} groups={[]} evento={evento} />)
    expect(screen.getByTestId('cabecera-del-evento-portada').getAttribute('href')).toBe('/evento/lb-open-2026')
    const compartir = screen.getByTestId('cabecera-del-evento-compartir')
    expect(compartir.getAttribute('aria-label')).toBe('Compartir')
    expect(compartir.style.width).toBe('44px')
    expect(compartir.style.height).toBe('44px')
    expect(compartir.querySelector('svg')).toBeTruthy()
    fireEvent.click(compartir)
    const abrir = vi.spyOn(window, 'open').mockReturnValue({} as Window)
    fireEvent.click(screen.getByRole('button', { name: 'WhatsApp' }))
    const url = decodeURIComponent(String(abrir.mock.calls[0]?.[0]))
    abrir.mockRestore()
    expect(url).toContain('LB Open 2026 en vivo en Golfers+. Sigue el torneo o anota tu tarjeta aquí:')
    expect(url).toContain('/evento/lb-open-2026')
  })

  it('con la portada aún no pública (un torneo en borrador): «‹» vuelve a la ficha del torneo, nunca sin salida', () => {
    render(<LiveView tournament={tournament} players={[]} categories={[]} groups={[]} evento={{ ...evento, portadaPublica: false }} />)
    const atras = screen.getByTestId('cabecera-del-evento-portada')
    expect(atras.getAttribute('href')).toBe('/torneo/ryder')
    expect(atras.getAttribute('aria-label')).toBe('Volver a LB Open 2026 — Ryder')
    expect(screen.queryByRole('link', { name: /Volver a LB Open 2026$/ })).toBeNull()
    expect(screen.getByTestId('cabecera-del-evento-compartir')).toBeTruthy()
  })

  it('el anotador ve su siguiente tarjeta bajo la cabecera, como acción principal', () => {
    const paso = { tipo: 'anotar' as const, href: '/ronda-libre/PH3/score-grupo', etiqueta: 'Anotar P3 y P4' }
    render(<LiveView tournament={tournament} players={[]} categories={[]} groups={[]} evento={evento} siguientePaso={paso} />)
    const boton = screen.getByRole('link', { name: 'Anotar P3 y P4' })
    expect(boton.getAttribute('href')).toBe('/ronda-libre/PH3/score-grupo')
    expect(boton.getAttribute('data-tipo')).toBe('anotar')
  })

  it('con varias tarjetas, el botón las despliega ahí mismo: una fila por tarjeta, sin ruta intermedia', () => {
    const paso = { tipo: 'varias' as const, etiqueta: 'Anotar (2 tarjetas)', opciones: [
      { href: '/ronda-libre/PH3/score-grupo', etiqueta: 'Anotar P3' },
      { href: '/ronda-libre/PH5/score-grupo', etiqueta: 'Anotar P5' },
    ] }
    render(<LiveView tournament={tournament} players={[]} categories={[]} groups={[]} evento={evento} siguientePaso={paso} />)
    const desplegable = screen.getByTestId('en-vivo-siguiente-paso')
    expect(desplegable.tagName).toBe('DETAILS')
    expect(desplegable.querySelector('summary')?.textContent).toBe('Anotar (2 tarjetas)')
    expect(screen.getByRole('link', { name: 'Anotar P5' }).getAttribute('href')).toBe('/ronda-libre/PH5/score-grupo')
  })

  it('al llegar desde Finalizar confirma «quedó registrada» antes del siguiente paso, con y sin evento', () => {
    const paso = { tipo: 'anotar' as const, href: '/ronda-libre/PH3/score-grupo', etiqueta: 'Anotar P3 y P4' }
    render(<LiveView tournament={tournament} players={[]} categories={[]} groups={[]} evento={evento} siguientePaso={paso} tarjetaRegistrada />)
    const aviso = screen.getByTestId('en-vivo-tarjeta-registrada')
    expect(aviso.getAttribute('role')).toBe('status')
    expect(aviso.textContent).toBe('Tarjeta registrada')
    expect(aviso.compareDocumentPosition(screen.getByTestId('en-vivo-siguiente-paso')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    cleanup()
    render(<LiveView tournament={tournament} players={[]} categories={[]} groups={[]} tarjetaRegistrada />)
    expect(screen.getByTestId('en-vivo-tarjeta-registrada')).toBeTruthy()
    cleanup()
    render(<LiveView tournament={tournament} players={[]} categories={[]} groups={[]} evento={evento} />)
    expect(screen.queryByTestId('en-vivo-tarjeta-registrada')).toBeNull()
  })

  it('sin evento no hay siguiente paso aunque llegue (el en vivo suelto no cambia)', () => {
    const paso = { tipo: 'anotar' as const, href: '/ronda-libre/PH3/score-grupo', etiqueta: 'Anotar P3 y P4' }
    render(<LiveView tournament={tournament} players={[]} categories={[]} groups={[]} siguientePaso={paso} />)
    expect(screen.queryByTestId('en-vivo-siguiente-paso')).toBeNull()
  })

  it('torneo cerrado: la cabecera dice «Finalizado» (pastilla neutra), sin «EN VIVO» ni frescura', () => {
    const cerrado = { ...tournament, status: 'closed', live: false, date_start: '2026-12-10', date_end: null } as unknown as LiveViewProps['tournament']
    render(<LiveView tournament={cerrado} players={[]} categories={[]} groups={[]} evento={evento} />)
    expect(screen.getByTestId('cabecera-del-evento-terminado').textContent).toBe('Finalizado')
    expect(screen.getByTestId('cabecera-del-evento').textContent).not.toContain('En vivo')
  })

  it('jugado y sin cerrar (fecha pasada): «Resultados provisorios», el label de la ficha', () => {
    const porCerrar = { ...tournament, status: 'in_progress', live: false, date_start: '2026-01-10', date_end: null } as unknown as LiveViewProps['tournament']
    render(<LiveView tournament={porCerrar} players={[]} categories={[]} groups={[]} evento={evento} />)
    expect(screen.getByTestId('cabecera-del-evento-terminado').textContent).toBe('Resultados provisorios')
  })

  it('abierto en vivo y el comité cierra: el sondeo trae closed y la cabecera pasa a «Finalizado», sin «EN VIVO»', () => {
    const vivo = { ...tournament, status: 'in_progress', live: true, date_start: '2026-12-10', date_end: null } as unknown as LiveViewProps['tournament']
    try {
      sondeo.tournament = { status: 'closed', live: false }
      render(<LiveView tournament={vivo} players={[]} categories={[]} groups={[]} evento={evento} />)
      expect(screen.getByTestId('cabecera-del-evento-terminado').textContent).toBe('Finalizado')
      expect(screen.getByTestId('cabecera-del-evento').textContent).not.toContain('En vivo')
    } finally {
      sondeo.tournament = null
    }
  })

  it('en vivo: «EN VIVO» y sin pastilla de terminado', () => {
    const vivo = { ...tournament, status: 'in_progress', live: true, date_start: '2026-12-10', date_end: null } as unknown as LiveViewProps['tournament']
    render(<LiveView tournament={vivo} players={[]} categories={[]} groups={[]} evento={evento} />)
    expect(screen.getByTestId('cabecera-del-evento').textContent).toContain('En vivo')
    expect(screen.queryByTestId('cabecera-del-evento-terminado')).toBeNull()
  })

  it('sin evento: el en vivo de siempre (tarjeta del torneo; sin Modo TV, que ya no existe)', () => {
    render(<LiveView tournament={tournament} players={[]} categories={[]} groups={[]} />)
    expect(screen.queryByTestId('cabecera-del-evento')).toBeNull()
    expect(screen.getByText('LB Open 2026 — Ryder')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'TV mode' })).toBeNull()
  })
  it('«Seguir» in the event header only while the tournament is live and can be followed', () => {
    render(<LiveView tournament={{ ...tournament, live: true, follow: ['tournament', 'player'] } as never} players={[]} categories={[]} groups={[]} evento={evento} />)
    expect(screen.getByRole('button', { name: 'Seguir' })).toBeTruthy()
    cleanup()
    render(<LiveView tournament={{ ...tournament, follow: ['tournament', 'player'] } as never} players={[]} categories={[]} groups={[]} evento={evento} />)
    expect(screen.queryByRole('button', { name: 'Seguir' })).toBeNull()
  })
})
