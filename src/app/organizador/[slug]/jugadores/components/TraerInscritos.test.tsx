// @vitest-environment jsdom
import { useEffect } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { JugadorParaTraer, TorneoParaTraer } from '@/lib/data/tournaments/traer-inscritos'
import type { Category, Tournament } from '../types'
import type { LineaDeLaLista, ResultadoDeInscribir } from '../hooks/listaPegada'
import { EnLaPestana, ProveedorDelPanel, ProveedorDeTeesDelAlta, useContextoDelPanel } from '../hooks/contextoDelPanel'
import { useLoteDelAlta } from '../hooks/useLoteDelAlta'
import { TraerInscritos } from './TraerInscritos'
import { TAP_COOLDOWN_MS } from '@/hooks/useTapGuard'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'

type Alta = (e: LineaDeLaLista[], categoria: string) => Promise<ResultadoDeInscribir>
const jugador = (x: Partial<JugadorParaTraer>): JugadorParaTraer => ({ nombre: 'Ana Soto', userId: null, hcp: 12, teeId: 'az', pierdeHcp: false, categoria: 'Senior', ...x })
const torneo = (x: Partial<TorneoParaTraer> = {}): TorneoParaTraer =>
  ({ id: 'o', nombre: 'Copa Otoño', delEvento: false, jugadores: [jugador({}), jugador({ nombre: 'Beto', userId: 'u1', hcp: null, categoria: 'Junior' })], ...x })
const CATEGORIAS = [{ id: 'jr', name: 'Junior' }, { id: 'sr', name: 'Senior' }] as unknown as Category[]

function Interior({ alta, inscritos }: { alta: Alta; inscritos: string[] }) {
  const panel = useContextoDelPanel()
  const ref = panel?.altaDeLote
  const publicar = panel?.setInscritos
  useEffect(() => { if (ref) ref.current = alta }, [ref, alta])
  useEffect(() => { publicar?.(inscritos) }, [publicar, inscritos])
  const lote = useLoteDelAlta()
  return <><TraerInscritos lote={lote} /><output>{lote.resultado?.added ?? ''}</output></>
}
const NADIE: string[] = []
const TEES = { courseTees: [{ id: 'az', nombre: 'Azul', rating: 71.9, slope: 132 }, { id: 'ro', nombre: 'Rojo', rating: 67.1, slope: 118 }] as unknown as CourseTeeRow[], teeId: null }
function montar({ alta = vi.fn(), torneos = [torneo()], inscritos = NADIE, copa = false, pestana = true }: {
  alta?: Alta; torneos?: TorneoParaTraer[]; inscritos?: string[]; copa?: boolean; pestana?: boolean
} = {}) {
  render(
    <ProveedorDelPanel tournament={{ id: 't', format: copa ? 'match_play' : 'stroke_play' } as unknown as Tournament} categorias={CATEGORIAS} torneosParaTraer={torneos}>
      <EnLaPestana.Provider value={pestana}><ProveedorDeTeesDelAlta value={TEES}><Interior alta={alta} inscritos={inscritos} /></ProveedorDeTeesDelAlta></EnLaPestana.Provider>
    </ProveedorDelPanel>,
  )
}

describe('TraerInscritos', () => {
  it('un toque trae a todos con su cuenta, índice, tee y categoría', async () => {
    const alta = vi.fn<Alta>(async (e) => ({ agregados: e.length, fallidas: [] }))
    montar({ alta })
    fireEvent.click(screen.getByRole('button', { name: 'Traer los 2 de «Copa Otoño»' }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('2'))
    expect(alta.mock.calls[0][0]).toEqual([
      { name: 'Ana Soto', hcp: 12, teeId: 'az', categoriaId: 'sr' },
      { name: 'Beto', hcp: null, teeId: 'az', userId: 'u1', categoriaId: 'jr' },
    ])
  })

  it('los que ya están no se repiten, y con todos adentro no se ofrece', () => {
    montar({ inscritos: ['ana  soto'] })
    expect(screen.getByRole('button', { name: 'Traer a Beto de «Copa Otoño»' })).toBeTruthy()
  })

  it.each([true, false])('con equipos o categorías solo se ofrece si se sabe la de cada uno (copa: %s)', (copa) => {
    montar({ copa, torneos: [torneo(), torneo({ id: 'x', nombre: 'Otra', jugadores: [jugador({ categoria: 'General' })] })] })
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Traer los 2 de «Copa Otoño»'])
  })

  it('si alguno no trae tee, se elige uno para ellos antes de traer a nadie', async () => {
    const alta = vi.fn<Alta>(async (e) => ({ agregados: e.length, fallidas: [] }))
    montar({ alta, torneos: [torneo({ jugadores: [jugador({}), jugador({ nombre: 'Beto', teeId: null })] })] })
    fireEvent.click(screen.getByRole('button', { name: 'Traer los 2 de «Copa Otoño»' }))
    fireEvent.click(await screen.findByRole('radio', { name: 'Rojo' }))
    expect(alta).not.toHaveBeenCalled()
    await new Promise((r) => setTimeout(r, TAP_COOLDOWN_MS + 50))
    fireEvent.click(screen.getByRole('button', { name: 'Traer los 2 de «Copa Otoño»' }))
    await waitFor(() => expect(alta).toHaveBeenCalledTimes(1))
    expect(alta.mock.calls[0][0].map((l) => l.teeId)).toEqual(['az', 'ro'])
  })

  it('los que entraron no se vuelven a ofrecer aunque el panel no se haya releído', async () => {
    const alta = vi.fn<Alta>(async (e) => ({ agregados: 1, fallidas: [{ ...e[1], motivo: 'sin señal' }] as unknown as ResultadoDeInscribir['fallidas'] }))
    montar({ alta })
    fireEvent.click(screen.getByRole('button', { name: 'Traer los 2 de «Copa Otoño»' }))
    expect(await screen.findByRole('button', { name: 'Traer a Beto de «Copa Otoño»' })).toBeTruthy()
  })

  it('avisa cuántos llegan sin hándicap', () => {
    montar({ torneos: [torneo({ jugadores: [jugador({ hcp: null, pierdeHcp: true }), jugador({ nombre: 'Beto' })] })] })
    expect(screen.getByText(/Uno llega sin hándicap/)).toBeTruthy()
  })

  it('en la hoja solo queda el otro torneo del evento', () => {
    montar({ pestana: false, torneos: [torneo(), torneo({ id: 'e', nombre: 'Ryder', delEvento: true })] })
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Traer los 2 de «Ryder»'])
  })
})
