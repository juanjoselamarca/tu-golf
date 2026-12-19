import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  assignPlayerToGroup: vi.fn(async () => {}),
  limpiarHandicapDelComite: vi.fn(async () => {}),
}))
vi.mock('@/lib/data/tournaments/groups', () => db)
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { cambioQuienIntegraElEquipo, sumarTerceroAPareja } from './terceroEnLaPareja'

const supabase = {} as never
const g = (id: string, handicap_comite: number | null) => ({ id, name: `Equipo ${id}`, handicap_comite })

describe('cambioQuienIntegraElEquipo (cambió quién integra el equipo: el HCP del comité era de los de antes)', () => {
  const avisos = { showWarning: vi.fn(), showError: vi.fn() }
  const onHandicapBorrado = vi.fn()
  beforeEach(() => { vi.clearAllMocks() })
  const llamar = (over: Partial<Parameters<typeof cambioQuienIntegraElEquipo>[0]> = {}) =>
    cambioQuienIntegraElEquipo({
      supabase, grupos: [g('1', 5), g('2', 7), g('3', null)], tocados: ['1', '3'],
      avisos, tournamentId: 't', onHandicapBorrado, ...over,
    })

  it('borra el HCP del comité de los grupos tocados (origen y destino) y avisa una vez', async () => {
    const r = await llamar({ tocados: ['1', '2'] })
    expect(db.limpiarHandicapDelComite).toHaveBeenCalledWith(supabase, ['1', '2'])
    expect(avisos.showWarning).toHaveBeenCalledWith('Revisa el HCP del equipo', 'Revisa el HCP de Equipo 1 y Equipo 2: cambió quién lo integra.')
    expect(onHandicapBorrado).toHaveBeenCalledTimes(1)
    expect(r).toEqual({ borrados: ['1', '2'], intentados: ['1', '2'], fallo: false })
  })

  it('el tercero que SALE de un trío: el grupo de origen pierde el HCP fijado para tres', async () => {
    await llamar({ tocados: ['1', null] })
    expect(db.limpiarHandicapDelComite).toHaveBeenCalledWith(supabase, ['1'])
  })

  it('sin HCP del comité en los tocados no escribe ni avisa', async () => {
    const r = await llamar({ tocados: ['3', null] })
    expect(db.limpiarHandicapDelComite).not.toHaveBeenCalled()
    expect(avisos.showWarning).not.toHaveBeenCalled()
    expect(onHandicapBorrado).not.toHaveBeenCalled()
    expect(r).toEqual({ borrados: [], intentados: [], fallo: false })
  })

  it('no mira el formato: un HCP del comité de un equipo que cambió se borra siempre (P2-3)', async () => {
    await llamar({ tocados: ['2'] })
    expect(db.limpiarHandicapDelComite).toHaveBeenCalledWith(supabase, ['2'])
  })

  it('un grupo que quedó vacío se limpia pero no se avisa: no hay equipo que revisar (P2-4)', async () => {
    const conJugadores = [{ ...g('1', 5), players: [{ player_id: 'p' }] }, { ...g('2', 7), players: [{ player_id: 'x' }, { player_id: 'y' }] }]
    await llamar({ grupos: conJugadores, tocados: ['1', '2'], movido: { jugador: 'p', hacia: '2' } })
    expect(db.limpiarHandicapDelComite).toHaveBeenCalledWith(supabase, ['1', '2'])
    expect(avisos.showWarning).toHaveBeenCalledWith('Revisa el HCP del equipo', 'Revisa el HCP de Equipo 2: cambió quién lo integra.')
  })

  it('solo un grupo vacío: no hay aviso', async () => {
    await llamar({ grupos: [{ ...g('1', 5), players: [{ player_id: 'p' }] }], tocados: ['1', null], movido: { jugador: 'p', hacia: null } })
    expect(db.limpiarHandicapDelComite).toHaveBeenCalledWith(supabase, ['1'])
    expect(avisos.showWarning).not.toHaveBeenCalled()
  })

  it('leído después del cambio (desinscribir): un grupo sin jugadores tampoco se avisa', async () => {
    await llamar({ grupos: [{ ...g('1', 5), players: [] }], tocados: ['1'] })
    expect(avisos.showWarning).not.toHaveBeenCalled()
  })

  it('un grupo vacío que RECIBE al jugador sí se avisa', async () => {
    await llamar({ grupos: [{ ...g('2', 7), players: [] }], tocados: [null, '2'], movido: { jugador: 'p', hacia: '2' } })
    expect(avisos.showWarning).toHaveBeenCalledWith('Revisa el HCP del equipo', 'Revisa el HCP de Equipo 2: cambió quién lo integra.')
  })

  it('`excepto` borra pero no avisa de ese grupo (el llamador tiene su propio aviso)', async () => {
    await llamar({ tocados: ['1', '2'], excepto: '2' })
    expect(db.limpiarHandicapDelComite).toHaveBeenCalledWith(supabase, ['1', '2'])
    expect(avisos.showWarning).toHaveBeenCalledWith('Revisa el HCP del equipo', 'Revisa el HCP de Equipo 1: cambió quién lo integra.')
  })

  it('si el borrado falla, avisa el error, relee y no lanza', async () => {
    db.limpiarHandicapDelComite.mockRejectedValueOnce(new Error('rls'))
    const r = await llamar({ tocados: ['1'] })
    expect(avisos.showError).toHaveBeenCalledWith('Falta borrar el HCP del equipo', 'El cambio quedó, pero no se borró el HCP de Equipo 1. Corrígelo en su campo "HCP".')
    expect(avisos.showWarning).not.toHaveBeenCalled()
    expect(onHandicapBorrado).toHaveBeenCalledTimes(1)
    expect(r).toEqual({ borrados: [], intentados: ['1'], fallo: true })
  })
})

describe('sumarTerceroAPareja usa la misma regla para el origen y el destino', () => {
  const avisos = { showWarning: vi.fn(), showError: vi.fn() }
  beforeEach(() => { vi.clearAllMocks() })

  it('viene de otro equipo con HCP del comité: se borran los dos; el aviso del trío va aparte', async () => {
    await sumarTerceroAPareja({
      supabase, playerId: 'p', grupo: g('2', 7), origen: g('1', 5), conOficial: true, avisos, tournamentId: 't',
    })
    expect(db.assignPlayerToGroup).toHaveBeenCalledWith(supabase, 'p', '2')
    expect(db.limpiarHandicapDelComite).toHaveBeenCalledWith(supabase, ['1', '2'])
    expect(avisos.showWarning).toHaveBeenCalledWith('Revisa el HCP del equipo', 'Revisa el HCP de Equipo 1: cambió quién lo integra.')
    expect(avisos.showWarning).toHaveBeenCalledWith('Revisa el HCP del equipo', 'Equipo 2 ahora es de 3: juega con 30 %, 20 % y 10 %; fija de nuevo su HCP si quieres otro.')
  })

  it('falla el borrado del HCP del trío: solo el error, sin el aviso del trío que lo contradiría', async () => {
    db.limpiarHandicapDelComite.mockRejectedValueOnce(new Error('red'))
    await sumarTerceroAPareja({
      supabase, playerId: 'p', grupo: g('2', 7), origen: g('1', 5), conOficial: false, avisos, tournamentId: 't',
    })
    expect(avisos.showError).toHaveBeenCalledWith('Falta borrar el HCP del equipo', expect.stringContaining('Equipo 2'))
    expect(avisos.showWarning).not.toHaveBeenCalled()
  })

  it('falla el borrado solo en el origen (el trío no tenía HCP): el error y además el aviso del trío', async () => {
    db.limpiarHandicapDelComite.mockRejectedValueOnce(new Error('red'))
    await sumarTerceroAPareja({
      supabase, playerId: 'p', grupo: g('2', null), origen: g('1', 5), conOficial: false, avisos, tournamentId: 't',
    })
    expect(avisos.showError).toHaveBeenCalledWith('Falta borrar el HCP del equipo', 'El cambio quedó, pero no se borró el HCP de Equipo 1. Corrígelo en su campo "HCP".')
    expect(avisos.showWarning).toHaveBeenCalledWith('Falta el HCP del equipo', 'Equipo 2 ahora es de 3: fija su HCP a mano; sin él no se puede iniciar.')
  })

  it('sin origen y sin HCP: no borra; con personalizado avisa que falta el HCP', async () => {
    await sumarTerceroAPareja({
      supabase, playerId: 'p', grupo: g('2', null), conOficial: false, avisos, tournamentId: 't',
    })
    expect(db.limpiarHandicapDelComite).not.toHaveBeenCalled()
    expect(avisos.showWarning).toHaveBeenCalledWith('Falta el HCP del equipo', 'Equipo 2 ahora es de 3: fija su HCP a mano; sin él no se puede iniciar.')
  })
})
