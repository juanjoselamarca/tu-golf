// El HCP de los equipos propuestos (pantalla 12) sale de la MISMA cuenta que el inicio: se verifica que a
// `handicapsDeEquipoDelGrupo` le llegan los integrantes de cada equipo como los vería el inicio, en orden. Que el número
// del motor sea el de la regla (30/20/10 del trío, 35/15 de la pareja) lo verifica el e2e contra la base de pruebas.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('./rounds', () => ({ fetchRoundPlayConfig: vi.fn(async () => ({ courseId: 'c1', holeCount: 18, date: null })) }))
const contexto = { ctx: true }
const fetchContexto = vi.fn(async (): Promise<unknown> => contexto)
vi.mock('./hcp-al-iniciar', () => ({ fetchContextoHcpDeEquipos: () => fetchContexto() }))
const motor = vi.fn((a: { members: Array<{ id: string; handicap_at_registration: number | null }> }) =>
  ({ completo: a.members.reduce((s, m) => s + (m.handicap_at_registration ?? 100), 0) }))
vi.mock('./teamRounds', () => ({ handicapsDeEquipoDelGrupo: (a: never) => motor(a) }))

import { handicapsDeEquiposPropuestos } from './handicap-de-parejas'
import type { LecturaParaIniciar } from './leer-para-iniciar'

const svc = {} as SupabaseClient
const lectura = (format: string) => ({
  ok: true,
  torneo: { id: 't1', format, formato_juego: format, hcp_calc_mode: 'whs', team_config: { size: 2, handicap: { modo: 'oficial' } }, hole_count: 18 },
  aprobados: [
    { id: 'a', handicap_at_registration: 2, profiles: null },
    { id: 'b', handicap_at_registration: 6, profiles: null },
    // Sin índice inscrito en WHS: el inicio le copia el del perfil (`comoAlIniciar`).
    { id: 'c', handicap_at_registration: null, profiles: { indice: 10 } },
  ],
  grupos: [],
}) as unknown as Extract<LecturaParaIniciar, { ok: true }>

beforeEach(() => { motor.mockClear(); fetchContexto.mockClear() })

describe('handicapsDeEquiposPropuestos', () => {
  it('un número por equipo, en el orden que llegaron, con los integrantes como los vería el inicio', async () => {
    const r = await handicapsDeEquiposPropuestos(svc, lectura('scramble'), [['a', 'b'], ['a', 'b', 'c']])
    expect(r?.map((e) => e.calculado)).toEqual([8, 18])
    expect(r?.[0]).toMatchObject({ hoyos: 18, hoyoInicio: null })
    expect(motor.mock.calls[1][0].members.map((m) => m.id)).toEqual(['a', 'b', 'c'])
  })

  it('un integrante que no es aprobado del torneo, o un equipo vacío: null (no se inventa un número)', async () => {
    const r = await handicapsDeEquiposPropuestos(svc, lectura('scramble'), [['a', 'zz'], []])
    expect(r?.map((e) => e.calculado)).toEqual([null, null])
    expect(motor).not.toHaveBeenCalled()
  })

  it('sin contexto de cancha: null en cada equipo', async () => {
    fetchContexto.mockResolvedValueOnce(null)
    expect((await handicapsDeEquiposPropuestos(svc, lectura('scramble'), [['a', 'b']]))?.map((e) => e.calculado)).toEqual([null])
  })

  it('mejor bola (sin HCP de equipo): null, la pantalla no muestra la columna', async () => {
    expect(await handicapsDeEquiposPropuestos(svc, lectura('fourball'), [['a', 'b']])).toBeNull()
    expect(fetchContexto).not.toHaveBeenCalled()
  })
})
