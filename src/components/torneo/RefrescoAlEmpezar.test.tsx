// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, waitFor } from '@testing-library/react'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))
let status = 'open'
const load = vi.fn(async (_slug: string) => ({ status: 'ok', data: { tournament: { status } }, edadSegundos: 0 }))
vi.mock('@/lib/data/tournaments/en-vivo-api', () => ({ loadTorneoEnVivo: (slug: string) => load(slug) }))

import { RefrescoAlEmpezar } from './RefrescoAlEmpezar'
import { olvidarLoUltimoDelEnVivo } from '@/hooks/useEnVivoDeLaPortada'

describe('RefrescoAlEmpezar (Padre-Hijo por jugar)', () => {
  beforeEach(() => { vi.clearAllMocks(); olvidarLoUltimoDelEnVivo() })

  it('el torneo sigue sin empezar: consulta su en vivo y no recarga', async () => {
    status = 'open'
    const { container } = render(<RefrescoAlEmpezar slug="lb-padre-hijo" />)
    await waitFor(() => expect(load).toHaveBeenCalledWith('lb-padre-hijo'))
    expect(refresh).not.toHaveBeenCalled()
    expect(container.innerHTML).toBe('')
  })

  it('el torneo empezó: recarga la portada una vez (la tarjeta pasa a «en juego»)', async () => {
    status = 'in_progress'
    render(<RefrescoAlEmpezar slug="lb-padre-hijo" />)
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1))
  })
})
