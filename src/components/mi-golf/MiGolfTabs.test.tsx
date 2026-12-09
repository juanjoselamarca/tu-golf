import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MiGolfTabs } from './MiGolfTabs'

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }))

const paneles = { resumen: <div>RESUMEN</div>, rondas: <div>RONDAS</div>, torneos: <div>TORNEOS</div> }
const visible = (texto: string) => !screen.getByText(texto).closest('[role="tabpanel"]')!.hasAttribute('hidden')

describe('MiGolfTabs', () => {
  beforeEach(() => window.history.replaceState(null, '', '/dashboard'))

  it('muestra las tres pestañas en orden y arranca en Resumen', () => {
    render(<MiGolfTabs {...paneles} />)
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Resumen', 'Rondas', 'Torneos'])
    expect(visible('RESUMEN')).toBe(true)
    expect(visible('RONDAS')).toBe(false)
  })

  it('respeta la pestaña inicial (la de ?tab=)', () => {
    // El servidor la saca del mismo ?tab= que lee el cliente; al montar, si difieren, manda la URL.
    window.history.replaceState(null, '', '/dashboard?tab=torneos')
    render(<MiGolfTabs {...paneles} inicial="torneos" />)
    expect(visible('TORNEOS')).toBe(true)
    expect(screen.getByRole('tab', { name: 'Torneos' }).getAttribute('aria-selected')).toBe('true')
  })

  it('al tocar una pestaña la muestra y la deja en la URL', () => {
    render(<MiGolfTabs {...paneles} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Rondas' }))
    expect(visible('RONDAS')).toBe(true)
    expect(visible('RESUMEN')).toBe(false)
    expect(window.location.search).toBe('?tab=rondas')
  })
})
