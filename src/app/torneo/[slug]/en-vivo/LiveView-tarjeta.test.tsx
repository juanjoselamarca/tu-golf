// Un torneo terminado no sondea: la tarjeta tiene que abrirse con lo que trajo la carga inicial.
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/torneo/t/en-vivo' }))
vi.mock('@/hooks/useEntitlement', () => ({ useEntitlement: () => ({ allowed: false, loading: false, tier: 'free', signedIn: true }) }))

import LiveView, { type LiveViewProps } from './LiveView'

it('torneo terminado: al tocar al jugador se abre su tarjeta sin esperar ningún sondeo', () => {
  const base = Array.from({ length: 18 }, (_, i) => ({ numero: i + 1, par: 4, stroke_index: i + 1 }))
  const tournament = {
    id: 't1', slug: 't', name: 'T', format: 'stroke_play', modo: 'neto', hole_count: 18, total_rounds: 1, status: 'closed', live: false,
  } as unknown as LiveViewProps['tournament']
  render(
    <LiveView tournament={tournament} teams={[]} categories={[]} groups={[]} hoyosDeLasTarjetas={{ base }} players={[{
      id: 'a', name: 'Ana Soto', scores_per_hole: Array(18).fill(5), gross_total: 90, net_total: 80, vs_par: 8, thru: 18,
      handicap_index: 10, tarjeta: { hcp: 10, ronda: 1 },
    }]} />,
  )
  fireEvent.click(screen.getByRole('button', { name: /Ana Soto/ }))
  expect(screen.getByTestId('tarjeta-abierta')).toBeTruthy()
  expect(screen.getAllByRole('img', { name: '1 palo' })).toHaveLength(10)
})
