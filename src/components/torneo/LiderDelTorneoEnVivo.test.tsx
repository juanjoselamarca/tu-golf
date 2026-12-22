import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

let respuesta: unknown = null
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }))
vi.mock('@/lib/data/tournaments/en-vivo-api', () => ({ loadTorneoEnVivo: async () => respuesta }))

import { LiderDelTorneoEnVivo, quienLidera } from './LiderDelTorneoEnVivo'
import { olvidarLoUltimoDelEnVivo } from '@/hooks/useEnVivoDeLaPortada'

const equipo = (name: string, vs_par: number, thru: number) => ({
  id: name, name, players: [], team_scores_per_hole: [], team_total: 0, vs_par, thru, modo: 'neto', clave_empate: thru > 0 ? `k${vs_par}` : null,
})
const enVivo = (teams: unknown[]) => ({ status: 'ok', edadSegundos: 0, data: { tournament: { modoReal: 'neto' }, teams } })

afterEach(() => { cleanup(); olvidarLoUltimoDelEnVivo() })

describe('LiderDelTorneoEnVivo (tarjeta del Padre-Hijo en la portada)', () => {
  it('dice quién lidera y su neto, el primero de la tabla del en vivo', async () => {
    respuesta = enVivo([equipo('P1 Lamarca', -3, 9), equipo('P2 Ross', -2, 9)])
    render(<LiderDelTorneoEnVivo slug="ph" />)
    expect((await screen.findByTestId('portada-lider')).textContent).toBe('Lidera P1 Lamarca−3')
  })

  it('sin hoyos jugados no dice nada', async () => {
    respuesta = enVivo([equipo('P1', 0, 0)])
    const { container } = render(<LiderDelTorneoEnVivo slug="ph" />)
    await new Promise((r) => setTimeout(r, 0))
    expect(container.innerHTML).toBe('')
  })

  it('los textos de empate', () => {
    expect(quienLidera({ ids: ['P1'], nombres: ['P1'], vsPar: -1 })).toBe('Lidera P1')
    expect(quienLidera({ ids: ['P1', 'P2'], nombres: ['P1', 'P2'], vsPar: -1 })).toBe('Empatan P1 y P2')
    expect(quienLidera({ ids: ['P1', 'P2', 'P3'], nombres: ['P1', 'P2', 'P3'], vsPar: -1 })).toBe('Empatan 3 en el primer lugar')
  })
})
