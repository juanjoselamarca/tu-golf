// @vitest-environment jsdom
// Portada del «Torneo dos formatos» renderizada por la página real con la capa de datos real y un cliente de
// Supabase falso que imita la RLS: el anónimo no recibe la fila si uno de los dos torneos no es público.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

type Torneo = Record<string, unknown> & { id: string; status: string }
let fila: Record<string, unknown> | null = null
let torneos: Torneo[] = []
let esOrganizador = false

const PUBLICOS = ['open', 'in_progress', 'closed', 'published']

vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({
    from: (tabla: string) => {
      const b: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'in']) b[m] = () => b
      // RLS: tournaments → públicos o del organizador; la fila del evento → solo si se leen los dos torneos.
      const visibles = () => torneos.filter(t => esOrganizador || PUBLICOS.includes(t.status))
      b.maybeSingle = async () => {
        if (tabla !== 'torneos_dos_formatos' || !fila) return { data: null, error: null }
        const v = visibles().map(t => t.id)
        const ok = v.includes(fila.torneo_primero as string) && v.includes(fila.torneo_segundo as string)
        return { data: ok ? fila : null, error: null }
      }
      b.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: visibles(), error: null }).then(res)
      return b
    },
  }),
}))
const notFound = vi.fn(() => { throw new Error('NEXT_NOT_FOUND') })
vi.mock('next/navigation', () => ({ notFound: () => notFound() }))

import EventoPage, { generateMetadata } from './page'

const RYDER: Torneo = {
  id: 't1', slug: 'lb-ryder', name: 'Ryder Junior vs Senior', status: 'open', formato_juego: 'match_play', modo_juego: 'neto',
  hole_count: 9, hoyo_inicio: 1, total_rounds: 1, date_start: '2026-12-10', course_name: null, organizer_id: 'u1',
  courses: { nombre: 'Los Leones' },
}
const PH: Torneo = { ...RYDER, id: 't2', slug: 'lb-padre-hijo', name: 'Padre-Hijo', formato_juego: 'scramble', hoyo_inicio: 10 }

async function renderPortada(slug = 'lb-open-x') {
  const ui = await EventoPage({ params: Promise.resolve({ slug }) })
  return render(ui)
}

beforeEach(() => {
  fila = { id: 'e1', slug: 'lb-open-x', nombre: 'LB Open', organizer_id: 'u1', torneo_primero: 't1', torneo_segundo: 't2' }
  torneos = [PH, RYDER]
  esOrganizador = false
  notFound.mockClear()
})

describe('/evento/[slug]', () => {
  it('anónimo con los dos públicos: nombre, fecha, cancha y dos botones en el orden guardado', async () => {
    await renderPortada()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('LB Open')
    expect(screen.getByText('10 de diciembre de 2026 · Los Leones')).toBeTruthy()
    const botones = screen.getAllByTestId('portada-boton')
    expect(botones).toHaveLength(2)
    expect(botones[0].getAttribute('href')).toBe('/torneo/lb-ryder')
    expect(botones[0].textContent).toContain('Match Play · Hoyos 1-9')
    expect(botones[1].getAttribute('href')).toBe('/torneo/lb-padre-hijo')
    expect(botones[1].textContent).toContain('Scramble Neto · Hoyos 10-18')
    expect(botones[0].style.minHeight).toBe('88px')
  })

  it('el orden guardado manda aunque se invierta', async () => {
    fila = { ...fila!, torneo_primero: 't2', torneo_segundo: 't1' }
    await renderPortada()
    expect(screen.getAllByTestId('portada-boton')[0].getAttribute('href')).toBe('/torneo/lb-padre-hijo')
  })

  it('anónimo con un torneo en borrador: 404 (la portada no se abre hasta que los dos sean públicos)', async () => {
    torneos = [RYDER, { ...PH, status: 'draft' }]
    await expect(renderPortada()).rejects.toThrow('NEXT_NOT_FOUND')
  })

  it('organizador con un torneo en borrador: ve la portada con ese botón deshabilitado «Todavía no abre»', async () => {
    esOrganizador = true
    torneos = [RYDER, { ...PH, status: 'draft' }]
    await renderPortada()
    expect(screen.getAllByTestId('portada-boton')).toHaveLength(1)
    const cerrado = screen.getByTestId('portada-boton-cerrado')
    expect(cerrado.getAttribute('aria-disabled')).toBe('true')
    expect(cerrado.getAttribute('href')).toBeNull()
    expect(cerrado.textContent).toContain('Todavía no abre')
  })

  it('desvinculado (sin fila) o slug inexistente: 404', async () => {
    fila = null
    await expect(renderPortada()).rejects.toThrow('NEXT_NOT_FOUND')
    expect(await generateMetadata({ params: Promise.resolve({ slug: 'nada' }) })).toEqual({ title: 'Golfers+' })
  })

  it('metadata para el preview de WhatsApp', async () => {
    const m = await generateMetadata({ params: Promise.resolve({ slug: 'lb-open-x' }) })
    expect(m.title).toBe('LB Open — Golfers+')
    expect(m.description).toBe('Ryder Junior vs Senior y Padre-Hijo. Inscríbete en cada torneo que juegues.')
  })
})
