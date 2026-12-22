import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))

import UnirmePage from './page'

describe('/torneo/unirme', () => {
  it('la ayuda «¿No tienes código?» respeta el piso de 13 px (DESIGN.md: se lee al sol)', () => {
    render(<UnirmePage />)
    const ayuda = screen.getByText(/No tienes código/)
    expect(parseFloat(ayuda.style.fontSize)).toBeGreaterThanOrEqual(13)
    expect(ayuda.style.fontSize).toMatch(/px$/)
  })
})
