// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { useEffect, type ReactNode } from 'react'

const armarGrupos = vi.fn()
const deshacerArmado = vi.fn(async () => true)
vi.mock('../hooks/useArmadoRapido', () => ({ useArmadoRapido: () => ({ armarGrupos, deshacerArmado, armarMatches: vi.fn(), ocupado: null }) }))

import { ArmarGrupos } from './ArmarGrupos'
import { ProveedorDelPanel, useContextoDelPanel } from '../hooks/contextoDelPanel'

const torneo = (extra = {}) => ({ id: 't1', name: 'T', slug: 't', format: 'stroke_play', modo_juego: 'neto', hcp_calc_mode: 'whs', ...extra }) as never
const inscritos = (n: number, cat: (i: number) => string | null = () => null) =>
  Array.from({ length: n }, (_, i) => ({ id: `j${i}`, status: 'approved', player_name: `Jugador ${i}`, profiles: null, category_id: cat(i), handicap_at_registration: null, categories: null })) as never[]
const cats = [{ id: 'a', name: 'Junior' }, { id: 'b', name: 'Senior' }] as never[]
const Leidos = ({ children }: { children: ReactNode }) => { const c = useContextoDelPanel(); useEffect(() => c?.marcarGruposLeidos(), [c]); return <>{children}</> }
const pintar = (p: { t?: never; players: never[]; groups?: never[]; categories?: never[]; editable?: boolean; leidos?: boolean }) => {
  const hijo = <ArmarGrupos players={p.players} groups={p.groups ?? []} categories={p.categories ?? []} editable={p.editable ?? true} />
  return render(<ProveedorDelPanel tournament={p.t ?? torneo()}>{p.leidos === false ? hijo : <Leidos>{hijo}</Leidos>}</ProveedorDelPanel>)
}
const grupo = (id: string, ids: string[]) => ({ id, name: id, sort_order: 0, players: ids.map((i) => ({ id: i, player_id: i, playerName: i })) }) as never

beforeEach(() => { armarGrupos.mockReset(); armarGrupos.mockResolvedValue(null); deshacerArmado.mockClear() })

describe('ArmarGrupos', () => {
  it.each([[4, 'Armar 1 grupo'], [24, 'Armar 6 grupos'], [100, 'Armar 25 grupos']])('%i inscritos: %s, en un toque', (n, texto) => {
    pintar({ players: inscritos(n) })
    fireEvent.click(screen.getByRole('button', { name: texto }))
    expect(armarGrupos).toHaveBeenCalledWith({ tamano: 4, orden: 'lista', unidad: { uno: 'grupo', varios: 'grupos' }, equipos: false })
  })
  it('de a 3 y por índice, si el comité lo cambia', () => {
    pintar({ players: inscritos(24) })
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar' }))
    fireEvent.click(screen.getByRole('radio', { name: 'De a 3' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Por índice' }))
    fireEvent.click(screen.getByRole('button', { name: 'Armar 8 grupos' }))
    expect(armarGrupos).toHaveBeenCalledWith(expect.objectContaining({ tamano: 3, orden: 'indice' }))
  })
  it('después de armar ofrece deshacer', async () => {
    armarGrupos.mockResolvedValue({ grupos: 6, jugadores: 24, fuera: 0, creados: ['g'], agregados: [] })
    pintar({ players: inscritos(24) })
    fireEvent.click(screen.getByRole('button', { name: 'Armar 6 grupos' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Deshacer' }))
    await waitFor(() => expect(deshacerArmado).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByText(/6 grupos armados/)).toBeNull())
  })
  it('no aparece sin los grupos leídos, con los grupos fijos o con todos ya en grupo', () => {
    expect(pintar({ players: inscritos(8), leidos: false }).container.textContent).toBe('')
    expect(pintar({ players: inscritos(8), editable: false }).container.textContent).toBe('')
    expect(pintar({ players: inscritos(2), groups: [grupo('g', ['j0', 'j1'])] }).container.textContent).toBe('')
  })
  it('uno que llega tarde: lo pone en un grupo con espacio', () => {
    pintar({ players: inscritos(4), groups: [grupo('g', ['j0', 'j1', 'j2'])] })
    expect(screen.getByRole('button', { name: 'Poner a Jugador 3 en un grupo' })).toBeTruthy()
  })
  it('scramble de parejas: arma parejas; con uno solo no ofrece media pareja', () => {
    const t = torneo({ format: 'scramble', team_config: { size: 2 } })
    pintar({ t, players: inscritos(16) })
    fireEvent.click(screen.getByRole('button', { name: 'Armar 8 parejas' }))
    expect(armarGrupos).toHaveBeenCalledWith(expect.objectContaining({ tamano: 2, equipos: true }))
    expect(pintar({ t, players: inscritos(1) }).container.textContent).toBe('')
  })
  it('copa: «Armar matches» recién con los dos equipos inscritos', () => {
    const t = torneo({ format: 'match_play' })
    expect(pintar({ t, categories: cats, players: inscritos(8, () => 'a') }).container.textContent).toBe('')
    pintar({ t, categories: cats, players: inscritos(16, (i) => (i < 8 ? 'a' : 'b')) })
    expect(screen.getByRole('button', { name: 'Armar matches (16 jugadores)' })).toBeTruthy()
  })
})
