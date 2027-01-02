/** Regresión: /planes ponía «Plan actual» fijo en Gratis, también a quien ya era PRO (y le ofrecía probarlo). */
import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import type { EntitlementResult } from '@/hooks/useEntitlement'

let acceso: EntitlementResult
vi.mock('@/hooks/useEntitlement', () => ({ useEntitlement: () => acceso }))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }))

import PlanesPage from './page'

const tarjeta = (plan: 'Gratis' | 'Pro') =>
  within(screen.getByRole('heading', { level: 2, name: plan }).closest('section') as HTMLElement)
const actual = { name: 'Plan actual' }
const probar = { name: 'Probar 14 días gratis' }

describe('/planes · «Plan actual»', () => {
  it.each(['pro', 'pro_plus'] as const)('%s: va en Pro y no se le ofrece probarlo', (tier) => {
    acceso = { tier, allowed: true, loading: false, signedIn: true }
    render(<PlanesPage />)
    expect(tarjeta('Pro').getByRole('button', actual)).toHaveProperty('disabled', true)
    expect(tarjeta('Gratis').queryByRole('button', actual)).toBeNull()
    expect(screen.queryByRole('button', probar)).toBeNull()
  })

  it.each([
    ['gratis', 'free'],
    ['PRO cancelado (sin acceso)', 'pro'],
  ] as const)('%s: va en Gratis y Pro se puede probar', (_n, tier) => {
    acceso = { tier, allowed: false, loading: false, signedIn: true }
    render(<PlanesPage />)
    expect(tarjeta('Gratis').getByRole('button', actual)).toHaveProperty('disabled', true)
    expect(tarjeta('Pro').queryByRole('button', actual)).toBeNull()
    expect(tarjeta('Pro').getByRole('button', probar)).toHaveProperty('disabled', false)
  })

  it.each([
    ['cargando', { tier: null, allowed: false, loading: true }],
    ['sin poder leer el plan', { tier: null, allowed: false, loading: false, planDesconocido: true, signedIn: true }],
    ['sin sesión (o sin señal: getUser responde sin usuario)', { tier: 'free' as const, allowed: false, loading: false, signedIn: false }],
  ])('%s: ninguna tarjeta lo afirma', (_n, estado) => {
    acceso = estado
    render(<PlanesPage />)
    expect(screen.queryByRole('button', actual)).toBeNull()
  })

  it('mientras carga no ofrece probar Pro (podría ser PRO)', () => {
    acceso = { tier: null, allowed: false, loading: true }
    render(<PlanesPage />)
    expect(screen.queryByRole('button', probar)).toBeNull()
  })
})

/**
 * Regresión (2-ene-2027): la perilla mensual/anual era un botón hecho a mano que la regla global
 * `button { min-height: 44px }` deformaba en una caja de 52×44, con la pista apagada al 8 % de alpha
 * (invisible en claro). Ahora es el `Toggle` compartido (DESIGN.md §6), que ya tiene su test de contraste.
 */
describe('/planes · mensual / anual', () => {
  it('es el interruptor compartido y cambia el precio de Pro', () => {
    acceso = { tier: 'free', allowed: false, loading: false, signedIn: true }
    render(<PlanesPage />)
    const perilla = screen.getByRole('switch', { name: 'Plan anual' })
    expect(perilla.getAttribute('aria-checked')).toBe('true')
    expect(tarjeta('Pro').getByText('$34.990')).toBeTruthy()
    fireEvent.click(perilla)
    expect(perilla.getAttribute('aria-checked')).toBe('false')
    expect(perilla.getAttribute('aria-label')).toBe('Plan anual')
    expect(tarjeta('Pro').getByText('$4.990')).toBeTruthy()
  })
})
