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
  ({ id: 'o', nombre: 'Copa Otoño', delEvento: false, repetido: false, jugadores: [jugador({}), jugador({ nombre: 'Beto', userId: 'u1', hcp: null, categoria: 'Junior' })], ...x })
const CATEGORIAS = [{ id: 'jr', name: 'Junior' }, { id: 'sr', name: 'Senior' }] as unknown as Category[]
const CON_TEE_SENIOR = [{ id: 'jr', name: 'Junior' }, { id: 'sr', name: 'Senior', default_tee_color: 'azul' }] as unknown as Category[]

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
const TEES = {
  courseTees: [{ id: 'az', nombre: 'Azul', rating: 71, slope: 128, yardaje_total: 6400 }, { id: 'ro', nombre: 'Rojo', rating: 69, slope: 120, yardaje_total: 5600 }] as unknown as CourseTeeRow[],
  // El heredado del FORMULARIO (su categoría elegida): traer no lo usa, cada traído hereda el de la suya.
  teeId: 'az',
}
function montar({ alta = vi.fn(), torneos = [torneo()], inscritos = NADIE, copa = false, pestana = true, categorias = CATEGORIAS, abrir = true }: {
  alta?: Alta; torneos?: TorneoParaTraer[]; inscritos?: string[]; copa?: boolean; pestana?: boolean; categorias?: Category[]; abrir?: boolean
} = {}) {
  render(
    <ProveedorDelPanel tournament={{ id: 't', format: copa ? 'match_play' : 'stroke_play' } as unknown as Tournament} categorias={categorias} torneosParaTraer={torneos}>
      <EnLaPestana.Provider value={pestana}><ProveedorDeTeesDelAlta value={TEES}><Interior alta={alta} inscritos={inscritos} /></ProveedorDeTeesDelAlta></EnLaPestana.Provider>
    </ProveedorDelPanel>,
  )
  // Es la alternativa: viene plegada.
  if (abrir) fireEvent.click(screen.getByText('Traer jugadores de otro torneo'))
}
const esperarTapGuard = () => new Promise((r) => setTimeout(r, TAP_COOLDOWN_MS + 50))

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

  it('si alguno no trae tee, se elige debajo de ese torneo y se confirma ahí mismo', async () => {
    const alta = vi.fn<Alta>(async (e) => ({ agregados: e.length, fallidas: [] }))
    montar({ alta, torneos: [torneo({ jugadores: [jugador({}), jugador({ nombre: 'Beto', teeId: null })] })] })
    fireEvent.click(screen.getByRole('button', { name: 'Traer los 2 de «Copa Otoño»' }))
    expect(screen.getByText('Beto no trae tee. ¿Con cuál juega?')).toBeTruthy()
    fireEvent.click(await screen.findByRole('radio', { name: 'Rojo' }))
    expect(alta).not.toHaveBeenCalled()
    await esperarTapGuard()
    fireEvent.click(screen.getByRole('button', { name: 'Traer 2 con tee Rojo' }))
    await waitFor(() => expect(alta).toHaveBeenCalledTimes(1))
    expect(alta.mock.calls[0][0].map((l) => l.teeId)).toEqual(['az', 'ro'])
  })

  // Revisión Fable: con el selector abierto, el botón del torneo inscribía sin pasar por «Traer N con tee X».
  it('abierto, el botón del torneo pliega el selector y no inscribe; solo inscribe el de abajo', async () => {
    const alta = vi.fn<Alta>(async (e) => ({ agregados: e.length, fallidas: [] }))
    montar({ alta, torneos: [torneo({ jugadores: [jugador({ nombre: 'Ana', teeId: null }), jugador({ nombre: 'Beto', teeId: null })] })] })
    const delTorneo = screen.getByRole('button', { name: 'Traer los 2 de «Copa Otoño»' })
    fireEvent.click(delTorneo)
    expect(delTorneo.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('No traen tee. ¿Con cuál juegan?')).toBeTruthy()
    expect(screen.getByText('Después puedes cambiar el de cada uno.')).toBeTruthy()
    fireEvent.click(await screen.findByRole('radio', { name: 'Rojo' }))
    await esperarTapGuard()
    fireEvent.click(delTorneo)
    expect(delTorneo.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('radio', { name: 'Rojo' })).toBeNull()
    await esperarTapGuard()
    expect(alta).not.toHaveBeenCalled()
  })

  // Revisión Fable 2: el aviso «Elige el tee de salida.» sobrevivía al plegar y reabría el selector en error.
  it('plegar y reabrir no deja el aviso de tee de antes', async () => {
    const alta = vi.fn<Alta>(async (e) => ({ agregados: e.length, fallidas: [] }))
    montar({ alta, torneos: [torneo({ jugadores: [jugador({ nombre: 'Ana', teeId: null }), jugador({ nombre: 'Beto', teeId: null })] })] })
    const delTorneo = screen.getByRole('button', { name: 'Traer los 2 de «Copa Otoño»' })
    fireEvent.click(delTorneo)
    await esperarTapGuard()
    fireEvent.click(screen.getByRole('button', { name: 'Traer 2' }))
    expect(await screen.findByText('Elige el tee de salida.')).toBeTruthy()
    await esperarTapGuard()
    fireEvent.click(delTorneo)
    await esperarTapGuard()
    fireEvent.click(delTorneo)
    expect(delTorneo.getAttribute('aria-expanded')).toBe('true')
    expect(screen.queryByText('Elige el tee de salida.')).toBeNull()
    expect(alta).not.toHaveBeenCalled()
  })

  it('la nota del tee no promete que todos conservan el suyo', () => {
    montar({ torneos: [torneo()] })
    expect(screen.getByText('Si fue en esta cancha, conservan el tee que tenían asignado. Los demás toman el de este torneo, o lo eliges tú.')).toBeTruthy()
  })

  it('el tee elegido para un torneo no se arrastra a otro', async () => {
    const alta = vi.fn<Alta>(async (e) => ({ agregados: e.length, fallidas: [] }))
    const sinTee = (id: string, nombre: string) => torneo({ id, nombre, jugadores: [jugador({ teeId: null }), jugador({ nombre: 'Beto', teeId: null })] })
    montar({ alta, torneos: [sinTee('a', 'Copa A'), sinTee('b', 'Copa B')] })
    fireEvent.click(screen.getByRole('button', { name: 'Traer los 2 de «Copa A»' }))
    fireEvent.click(await screen.findByRole('radio', { name: 'Rojo' }))
    await esperarTapGuard()
    fireEvent.click(screen.getByRole('button', { name: 'Traer los 2 de «Copa B»' }))
    // Un solo selector, el de Copa B, sin nada marcado; confirmar sin elegir avisa y no trae a nadie.
    expect(screen.getAllByRole('radiogroup')).toHaveLength(1)
    expect(screen.getAllByRole('radio').some((r) => r.getAttribute('aria-checked') === 'true')).toBe(false)
    await esperarTapGuard()
    fireEvent.click(screen.getByRole('button', { name: 'Traer 2' }))
    expect(await screen.findByText('Elige el tee de salida.')).toBeTruthy()
    expect(alta).not.toHaveBeenCalled()
  })

  it('el tee heredado es el de la categoría de cada traído, no el de la elegida en el formulario', async () => {
    const alta = vi.fn<Alta>(async (e) => ({ agregados: e.length, fallidas: [] }))
    // Ana (Senior, tee azul por categoría) no pregunta; Beto (Junior, sin tee de categoría ni del torneo) sí.
    montar({ alta, categorias: CON_TEE_SENIOR, torneos: [torneo({ jugadores: [jugador({ teeId: null }), jugador({ nombre: 'Beto', teeId: null, categoria: 'Junior' })] })] })
    fireEvent.click(screen.getByRole('button', { name: 'Traer los 2 de «Copa Otoño»' }))
    expect(screen.getByText('Beto no trae tee. ¿Con cuál juega?')).toBeTruthy()
    expect(alta).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('radio', { name: 'Rojo' }))
    await esperarTapGuard()
    fireEvent.click(screen.getByRole('button', { name: 'Traer 2 con tee Rojo' }))
    await waitFor(() => expect(alta).toHaveBeenCalledTimes(1))
    expect(alta.mock.calls[0][0].map((l) => [l.name, l.teeId])).toEqual([['Ana Soto', undefined], ['Beto', 'ro']])
  })

  it('si todos heredan un tee de su categoría, un toque los trae sin preguntar', async () => {
    const alta = vi.fn<Alta>(async (e) => ({ agregados: e.length, fallidas: [] }))
    montar({ alta, categorias: CON_TEE_SENIOR, torneos: [torneo({ jugadores: [jugador({ teeId: null })] })] })
    fireEvent.click(screen.getByRole('button', { name: 'Traer a Ana Soto de «Copa Otoño»' }))
    await waitFor(() => expect(alta).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('radiogroup')).toBeNull()
  })

  it('los que entraron no se vuelven a ofrecer aunque el panel no se haya releído', async () => {
    const alta = vi.fn<Alta>(async (e) => ({ agregados: 1, fallidas: [{ ...e[1], motivo: 'sin señal' }] as unknown as ResultadoDeInscribir['fallidas'] }))
    montar({ alta })
    fireEvent.click(screen.getByRole('button', { name: 'Traer los 2 de «Copa Otoño»' }))
    expect(await screen.findByRole('button', { name: 'Traer a Beto de «Copa Otoño»' })).toBeTruthy()
  })

  it('avisa cuántos llegan sin hándicap', () => {
    montar({ torneos: [torneo({ jugadores: [jugador({ hcp: null, pierdeHcp: true }), jugador({ nombre: 'Beto' })] })] })
    expect(screen.getByText(/Uno llega sin HCP: el de ese torneo no sirve para este/)).toBeTruthy()
  })

  it('sin «Repetir»: parte plegado', () => {
    montar({ abrir: false, torneos: [torneo(), torneo({ id: 'r', nombre: 'Reciente' })] })
    expect(screen.getByText('Traer jugadores de otro torneo').closest('details')!.open).toBe(false)
  })

  it('con «Repetir» (Juanjo, 18-dic): parte abierto y ofrece solo el torneo que se repite', () => {
    montar({ abrir: false, torneos: [torneo({ id: 'r', nombre: 'Individual', repetido: true }), torneo({ id: 'x', nombre: 'Reciente' })] })
    expect(screen.getByText('Traer jugadores de otro torneo').closest('details')!.open).toBe(true)
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Traer los 2 de «Individual»'])
    // Es la acción que vino a hacer: el borde de la marca. Los demás llevan el de siempre.
    expect(screen.getByRole('button', { name: 'Traer los 2 de «Individual»' }).style.border).toBe('2px solid var(--brand-on-bg)')
  })

  it('con «Repetir», en la hoja «Agregar jugador» solo queda el otro torneo del evento, plegado como siempre', () => {
    montar({ pestana: false, abrir: false, torneos: [torneo({ id: 'r', nombre: 'Individual', repetido: true }), torneo({ id: 'e', nombre: 'Ryder', delEvento: true })] })
    expect(screen.getByText('Traer jugadores de otro torneo').closest('details')!.open).toBe(false)
    fireEvent.click(screen.getByText('Traer jugadores de otro torneo'))
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Traer los 2 de «Ryder»'])
    expect(screen.getByRole('button', { name: 'Traer los 2 de «Ryder»' }).style.border).toBe('1px solid var(--border)')
  })

  it('con «Repetir» pero las categorías no calzan: vuelve a los recientes, plegado (nunca un bloque vacío)', () => {
    const sinCategoria = torneo({ id: 'r', nombre: 'Individual', repetido: true, jugadores: [jugador({ categoria: 'Damas' })] })
    montar({ abrir: false, torneos: [sinCategoria, torneo({ id: 'x', nombre: 'Reciente' })] })
    expect(screen.getByText('Traer jugadores de otro torneo').closest('details')!.open).toBe(false)
    fireEvent.click(screen.getByText('Traer jugadores de otro torneo'))
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Traer los 2 de «Reciente»'])
  })

  it('con «Repetir» y todos ya inscritos, sin otro reciente: no queda un bloque vacío', () => {
    montar({ abrir: false, inscritos: ['Ana Soto', 'Beto'], torneos: [torneo({ id: 'r', nombre: 'Individual', repetido: true })] })
    expect(screen.queryByText('Traer jugadores de otro torneo')).toBeNull()
  })

  it('en la hoja solo queda el otro torneo del evento', () => {
    montar({ pestana: false, torneos: [torneo(), torneo({ id: 'e', nombre: 'Ryder', delEvento: true })] })
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Traer los 2 de «Ryder»'])
  })
})
