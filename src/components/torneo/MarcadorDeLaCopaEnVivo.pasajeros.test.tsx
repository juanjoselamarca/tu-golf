import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'

// El polling a mano: cada `ciclo()` es una vuelta del `/live`.
const poll = vi.hoisted(() => ({ fn: null as null | (() => Promise<void>), respuestas: [] as unknown[] }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }))
vi.mock('@/hooks/ronda/useLivePoll', () => ({ useLivePoll: (fn: () => Promise<void>) => { poll.fn = fn } }))
vi.mock('@/lib/data/tournaments/en-vivo-api', () => ({ loadTorneoEnVivo: async () => poll.respuestas.shift() }))
vi.mock('./MarcadorDeLaPortada', () => ({
  ALTO_TIRA_DE_LA_PORTADA_PX: 52,
  ALTO_DEL_MARCADOR_DE_LA_PORTADA_PX: 104,
  MarcadorDeLaPortada: () => <p>marcador</p>,
}))

import { FALLOS_PASAJEROS_HASTA_SOLTAR, MarcadorDeLaCopaEnVivo } from './MarcadorDeLaCopaEnVivo'
import { olvidarLoUltimoDelEnVivo } from '@/hooks/useEnVivoDeLaPortada'

const copa = { lados: { A: { nombre: 'Junior' }, B: { nombre: 'Senior' } }, marcador: { oficial: { A: 1, B: 0 } } }
afterEach(() => olvidarLoUltimoDelEnVivo())
const ciclo = (r: unknown) => act(async () => { poll.respuestas.push(r); await poll.fn?.() })

describe('MarcadorDeLaCopaEnVivo: un /live que falla siempre', () => {
  it(`tras ${FALLOS_PASAJEROS_HASTA_SOLTAR} fallos pasajeros seguidos suelta el hueco; si después llega la copa, la pinta`, async () => {
    const { container } = render(<MarcadorDeLaCopaEnVivo slug="ryder" />)
    for (let i = 1; i < FALLOS_PASAJEROS_HASTA_SOLTAR; i++) await ciclo({ status: 'transient' })
    expect(screen.getByTestId('portada-marcador-cargando')).toBeTruthy()
    await ciclo({ status: 'transient' })
    expect(container.innerHTML).toBe('')
    await ciclo({ status: 'ok', data: { copa } })
    expect(screen.getByTestId('portada-marcador-copa').textContent).toBe('marcador')
  })

  it('un fallo pasajero entre respuestas buenas no suma: la cuenta es de fallos SEGUIDOS', async () => {
    render(<MarcadorDeLaCopaEnVivo slug="ryder" />)
    await ciclo({ status: 'transient' })
    await ciclo({ status: 'transient' })
    expect(screen.getByTestId('portada-marcador-cargando')).toBeTruthy()
    await ciclo({ status: 'ok', data: { copa } })
    await ciclo({ status: 'transient' })
    // Conserva el último marcador bueno.
    expect(screen.getByTestId('portada-marcador-copa')).toBeTruthy()
  })
})
