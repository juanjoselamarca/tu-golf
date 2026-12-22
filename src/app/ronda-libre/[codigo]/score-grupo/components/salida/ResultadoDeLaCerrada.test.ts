import { describe, it, expect } from 'vitest'
import { lineasDelResultado } from './ResultadoDeLaCerrada'
import type { MotorDeTarjeta } from '../../hooks/useMotorDeTarjeta'

type M = Pick<MotorDeTarjeta, 'teamEquipos' | 'modoJuego' | 'totalesDeEquipo'>
const equipo = (id: string, extra: Record<string, unknown> = {}) => ({ id, nombre: id.toUpperCase(), jugadorNombres: ['A', 'B'], jugadorIds: [], scores: {}, handicap_equipo: 4, ...extra })
const tot = (holesPlayed: number) => ({ holesPlayed, overUnderNeto: -2, overUnderGross: 3, totalGross: 30 })

describe('lineasDelResultado (tarjeta de pareja ya finalizada)', () => {
  it('en neto: el neto contra el par y los hoyos jugados', () => {
    const m = { teamEquipos: [equipo('p1')], modoJuego: 'neto', totalesDeEquipo: () => tot(9) } as unknown as M
    expect(lineasDelResultado(m)).toEqual([{ id: 'p1', nombre: 'P1', etiqueta: 'Neto', valor: '-2', hoyos: 9 }])
  })
  it('en gross, o en neto sin hándicap de club: gross, y lo dice', () => {
    const gross = { teamEquipos: [equipo('p1')], modoJuego: 'gross', totalesDeEquipo: () => tot(9) } as unknown as M
    expect(lineasDelResultado(gross)[0]).toMatchObject({ etiqueta: 'Gross', valor: '+3' })
  })
  it('una pareja sin hoyos jugados (o sin totales) no lleva línea', () => {
    const m = { teamEquipos: [equipo('p1'), equipo('p2')], modoJuego: 'neto', totalesDeEquipo: (id: string) => id === 'p1' ? tot(0) : null } as unknown as M
    expect(lineasDelResultado(m)).toEqual([])
  })
})
