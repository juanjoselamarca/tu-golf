// @vitest-environment jsdom
import { TAP_COOLDOWN_MS } from '@/hooks/useTapGuard'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { useEffect, type ReactNode } from 'react'

const armarGrupos = vi.fn()
const deshacerArmado = vi.fn(async () => true)
const sumarAlTrio = vi.fn(async () => 'g')
const horarioDelArmado = vi.fn()
vi.mock('../hooks/useArmadoRapido', () => ({
  useArmadoRapido: (o: { horario: unknown }) => { horarioDelArmado(o.horario); return { armarGrupos, deshacerArmado, sumarAlTrio, armarMatches: vi.fn(), ocupado: null } },
}))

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
  it('arma desde la primera salida elegida al crear el torneo; sin elegir, desde las 08:00', () => {
    pintar({ t: torneo({ first_tee_time: '08:30' }), players: inscritos(8) })
    expect(screen.getByText(/Desde las 08:30/)).toBeTruthy()
    expect(horarioDelArmado).toHaveBeenLastCalledWith(expect.objectContaining({ inicio: '08:30' }))
  })
  it('borrar la hora vuelve a la primera salida del torneo, no a la de siempre', () => {
    pintar({ t: torneo({ first_tee_time: '09:10' }), players: inscritos(8) })
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar' }))
    const hora = screen.getByLabelText('Primera salida') as HTMLInputElement
    fireEvent.change(hora, { target: { value: '10:00' } })
    fireEvent.change(hora, { target: { value: '' } })
    expect(hora.value).toBe('09:10')
  })
  it('un torneo sin primera salida (o sin la columna) arma desde las 08:00', () => {
    pintar({ players: inscritos(8) })
    expect(screen.getByText(/Desde las 08:00/)).toBeTruthy()
  })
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
    armarGrupos.mockResolvedValue({ grupos: 6, jugadores: 24, fuera: 0, creados: ['g'], asignados: [], incompleto: false })
    pintar({ players: inscritos(24) })
    fireEvent.click(screen.getByRole('button', { name: 'Armar 6 grupos' }))
    const deshacer = await screen.findByRole('button', { name: 'Deshacer' })
    // El segundo toque de un doble toque en «Armar» no deshace lo recién armado.
    fireEvent.click(deshacer)
    expect(deshacerArmado).not.toHaveBeenCalled()
    await new Promise((r) => setTimeout(r, TAP_COOLDOWN_MS + 50))
    fireEvent.click(deshacer)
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
  it('mejor bola en parejas: el que sobra se nombra', () => {
    const t = torneo({ format: 'best_ball', team_config: { size: 2 } })
    pintar({ t, players: inscritos(3), groups: [grupo('g', ['j0', 'j1'])] })
    expect(screen.getByText(/Sin pareja: Jugador 2/)).toBeTruthy()
    expect(screen.queryByTestId('trio-de-parejas')).toBeNull()
  })
  describe('scramble de parejas con número impar (pantalla 12, trío)', () => {
    const tres = [grupo('e1', ['j0', 'j1']), grupo('e2', ['j2', 'j3']), grupo('e3', ['j4', 'j5'])]
    it('7 inscritos: ofrece sumarlo a un equipo de 3 con el HCP oficial, o esperar', async () => {
      const t = torneo({ format: 'scramble', team_config: { size: 2 } })
      pintar({ t, players: inscritos(7), groups: tres })
      expect(screen.getByText('7 inscritos en un Scramble de parejas.')).toBeTruthy()
      expect(screen.getByRole('heading', { name: '¿Qué hacemos con Jugador 6?' })).toBeTruthy()
      expect(screen.getByText('HCP del equipo: 30 %, 20 % y 10 %. Lo puedes cambiar a mano.')).toBeTruthy()
      fireEvent.click(screen.getByTestId('trio-sumar'))
      await waitFor(() => expect(sumarAlTrio).toHaveBeenCalledWith('j6'))
    })
    it('esperar: queda nombrado, sin la pregunta', () => {
      pintar({ t: torneo({ format: 'scramble', team_config: { size: 2 } }), players: inscritos(7), groups: tres })
      fireEvent.click(screen.getByTestId('trio-esperar'))
      expect(screen.queryByRole('heading', { name: /Qué hacemos/ })).toBeNull()
      expect(screen.getByText(/Sin pareja: Jugador 6/)).toBeTruthy()
      // «Cambiar» vuelve a la pregunta.
      fireEvent.click(screen.getByRole('button', { name: 'Cambiar' }))
      expect(screen.getByRole('heading', { name: /Qué hacemos con Jugador 6/ })).toBeTruthy()
      expect(screen.getByTestId('trio-sumar')).toBeTruthy()
    })
    it('% personalizados de pareja: el HCP del trío va a mano', () => {
      const t = torneo({ format: 'scramble', team_config: { size: 2, handicap: { modo: 'personalizado', porcentajes: [40, 10] } } })
      pintar({ t, players: inscritos(7), groups: tres })
      expect(screen.getByText('Su HCP lo fijas a mano en la tarjeta del equipo.')).toBeTruthy()
    })
    it('con el trío ya armado o en foursome, no se ofrece', () => {
      const conTrio = [grupo('e1', ['j0', 'j1', 'j2']), grupo('e2', ['j3', 'j4'])]
      expect(pintar({ t: torneo({ format: 'scramble', team_config: { size: 2 } }), players: inscritos(6), groups: conTrio }).queryByTestId('trio-de-parejas')).toBeNull()
      expect(pintar({ t: torneo({ format: 'foursome', team_config: { size: 2 } }), players: inscritos(7), groups: tres }).queryByTestId('trio-de-parejas')).toBeNull()
    })
  })
  it('si faltó una hora, no dice que quedaron con hora de salida', async () => {
    armarGrupos.mockResolvedValue({ grupos: 2, jugadores: 8, fuera: 0, creados: ['g'], asignados: [], incompleto: true })
    pintar({ players: inscritos(8) })
    fireEvent.click(screen.getByRole('button', { name: 'Armar 2 grupos' }))
    expect(await screen.findByText('2 grupos armados. Falta alguna hora o quién anota.')).toBeTruthy()
    expect(screen.queryByText(/con hora de salida/)).toBeNull()
  })
  it('dos toques seguidos arman una sola vez', () => {
    armarGrupos.mockReturnValue(new Promise(() => {}))
    pintar({ players: inscritos(8) })
    const boton = screen.getByRole('button', { name: 'Armar 2 grupos' })
    fireEvent.click(boton)
    fireEvent.click(boton)
    expect(armarGrupos).toHaveBeenCalledTimes(1)
  })
  it('al armar, el foco pasa a «Ver grupos»', async () => {
    armarGrupos.mockResolvedValue({ grupos: 2, jugadores: 8, fuera: 0, creados: ['g'], asignados: [], incompleto: false })
    pintar({ players: inscritos(8) })
    fireEvent.click(screen.getByRole('button', { name: 'Armar 2 grupos' }))
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Ver grupos' })))
  })
  it('copa: «Armar matches» recién con los dos equipos inscritos', () => {
    const t = torneo({ format: 'match_play' })
    expect(pintar({ t, categories: cats, players: inscritos(8, () => 'a') }).container.textContent).toBe('')
    pintar({ t, categories: cats, players: inscritos(16, (i) => (i < 8 ? 'a' : 'b')) })
    expect(screen.getByRole('button', { name: 'Armar matches (16 jugadores)' })).toBeTruthy()
  })
})
