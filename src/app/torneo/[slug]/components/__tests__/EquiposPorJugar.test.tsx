import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import type { Player } from '@/lib/golf-data'
import type { GroupData } from '@/components/TournamentTabs'
import { EquiposPorJugar, equiposPorJugar, muestraEquiposSinIniciar } from '../EquiposPorJugar'

const jugador = (name: string, hcp: number): Player => ({ name, hcp, total: 0, holes: 0, status: '' } as unknown as Player)
const grupo = (id: string, name: string, sortOrder: number, playerIds: string[], teeTime: string | null = null): GroupData =>
  ({ id, name, sortOrder, playerIds, teeTime })

// Copa Padre e Hijo (LB Open, 11-dic): parejas armadas, torneo sin iniciar.
const players = [jugador('Jota Correa', 16), jugador('Toño Ureta', 20), jugador('Cristian Ross', 22), jugador('Cristián Ross Sr.', 10), jugador('Suelto Pérez', 30)]
const playerIdToIndex = { tp1: 0, tp2: 1, tp3: 2, tp4: 3, tp5: 4 }
const groups = [
  grupo('g2', 'Team Ross', 2, ['tp3', 'tp4'], '08:10'),
  grupo('g1', 'Team Correa & Ureta', 1, ['tp1', 'tp2'], '08:00'),
  grupo('g3', 'Team Vacío', 3, []),
]

describe('equiposPorJugar', () => {
  it('arma cada equipo con sus jugadores, en el orden de salida, y deja fuera los grupos vacíos', () => {
    const { equipos, sinEquipo } = equiposPorJugar(groups, players, playerIdToIndex)
    expect(equipos.map((e) => [e.nombre, e.jugadores])).toEqual([
      ['Team Correa & Ureta', ['Jota Correa', 'Toño Ureta']],
      ['Team Ross', ['Cristian Ross', 'Cristián Ross Sr.']],
    ])
    expect(sinEquipo).toEqual(['Suelto Pérez'])
  })

  it('un id de grupo sin inscripción en la tabla no inventa un nombre', () => {
    const { equipos } = equiposPorJugar([grupo('g1', 'Team X', 1, ['tp1', 'fantasma'])], players, playerIdToIndex)
    expect(equipos[0].jugadores).toEqual(['Jota Correa'])
  })
})

describe('<EquiposPorJugar />', () => {
  it('muestra el nombre del equipo y sus jugadores, sin el HCP individual', () => {
    render(<EquiposPorJugar groups={groups} players={players} playerIdToIndex={playerIdToIndex} />)
    const equipos = screen.getAllByRole('heading', { level: 3 })
    expect(equipos.map((h) => h.textContent)).toEqual(['Team Correa & Ureta', 'Team Ross', 'Sin equipo asignado'])
    expect(screen.getByRole('heading', { level: 2, name: 'Equipos' })).toBeTruthy()
    const lista = screen.getByRole('region', { name: 'Equipos' })
    expect(within(lista).getByText('Jota Correa')).toBeTruthy()
    expect(within(lista).getByText('08:00')).toBeTruthy()
    expect(lista.textContent).not.toMatch(/\(16\)|\b16\b/)
  })

  it('sin equipos ni inscritos no dibuja nada', () => {
    const { container } = render(<EquiposPorJugar groups={[]} players={[]} playerIdToIndex={{}} />)
    expect(container.innerHTML).toBe('')
  })
})

describe('muestraEquiposSinIniciar', () => {
  const base = { formato: 'scramble', status: 'open', antesDeJugarse: true, hayEquipos: false, groups }
  it('por jugar, por equipos y con grupos armados: muestra los equipos', () => {
    expect(muestraEquiposSinIniciar(base)).toBe(true)
  })
  it('iniciado (aunque la fecha diga por jugar): nunca, manda la tabla de equipos', () => {
    expect(muestraEquiposSinIniciar({ ...base, status: 'in_progress' })).toBe(false)
    expect(muestraEquiposSinIniciar({ ...base, hayEquipos: true })).toBe(false)
  })
  it('formato individual o sin grupos con jugadores: la tabla de siempre', () => {
    expect(muestraEquiposSinIniciar({ ...base, formato: 'stroke_play' })).toBe(false)
    expect(muestraEquiposSinIniciar({ ...base, groups: [grupo('g', 'Team Vacío', 0, [])] })).toBe(false)
  })
  it('ya no por jugar (vencido o finalizado): no', () => {
    expect(muestraEquiposSinIniciar({ ...base, antesDeJugarse: false })).toBe(false)
  })
})
