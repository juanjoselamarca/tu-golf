import { describe, it, expect, vi } from 'vitest'
import type { ReactNode } from 'react'

vi.mock('next/og', () => ({ ImageResponse: class { constructor(public element: ReactNode, public opts: unknown) {} } }))
vi.mock('@/utils/supabase/server', () => ({ createClient: async () => ({}) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
const T = { date_start: '2026-12-10', courses: { nombre: 'C.G. Los Leones - Los Leones (VARONES)' }, course_name: null }
vi.mock('@/lib/data/torneos-dos-formatos', async (orig) => ({
  ...(await orig<object>()),
  fetchPortadaPorSlug: async () => ({ nombre: 'LB Open 2026', primero: T, segundo: T }),
}))

import { imagenDelEvento } from './imagen-del-evento'

/** Todo el texto del árbol JSX de la imagen. */
function texto(n: unknown): string {
  if (n == null || typeof n === 'boolean') return ''
  if (typeof n === 'string' || typeof n === 'number') return String(n)
  if (Array.isArray(n)) return n.map(texto).join(' ')
  const props = (n as { props?: { children?: unknown } }).props
  return props ? texto(props.children) : ''
}

describe('imagenDelEvento (vista previa de WhatsApp)', () => {
  it('nombre, cancha y día; sin «EN VIVO» (WhatsApp la guarda en caché y mentiría después del torneo)', async () => {
    const img = (await imagenDelEvento('lb-open')) as unknown as { element: ReactNode; opts: { width: number; height: number } }
    const t = texto(img.element)
    expect(t).toContain('LB Open 2026')
    expect(t).toMatch(/Jueves 10 dic · C.G. Los Leones/)
    expect(t.toLowerCase()).not.toContain('en vivo')
    expect(img.opts).toMatchObject({ width: 1200, height: 630 })
  })
})
