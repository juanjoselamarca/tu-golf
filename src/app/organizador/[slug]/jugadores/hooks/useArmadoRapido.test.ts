// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const showError = vi.fn()
const showWarning = vi.fn()
const showSuccess = vi.fn()
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showError, showWarning, showSuccess }) }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
const captureError = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))

type Fila = { id: string; name: string; tee_time: string | null; sort_order: number; ronda_libre_id: null; anotador_user_id: string | null; handicap_comite?: number | null; tournament_group_players: Array<{ id: string; player_id: string }> }
let filas: Fila[] = []
const db = {
  createGroups: vi.fn(async (_s: unknown, inputs: Array<{ name: string }>) => inputs.map((i) => `nuevo-${i.name}`)),
  addPlayersToGroups: vi.fn(async () => {}),
  deleteGroup: vi.fn(async () => {}),
  escribirHorasDeSalida: vi.fn(async () => {}),
  // Como la base: cada fila conserva su grupo y toma el jugador nuevo (la relectura ve el cambio).
  reemplazarJugadoresEnGrupos: vi.fn(async (_s: unknown, cambios: Array<{ filaId: string; playerId: string }>) => {
    for (const c of cambios) for (const g of filas) for (const f of g.tournament_group_players) if (f.id === c.filaId) f.player_id = c.playerId
  }),
  setGroupsAnotador: vi.fn(async () => {}),
  limpiarHandicapDelComite: vi.fn(async () => {}),
  assignPlayerToGroup: vi.fn(async () => {}),
}
vi.mock('@/lib/data/tournaments/groups', async () => ({
  // La real: decide en qué día se escribe la hora nueva (revisión #1075).
  diaDeLasSalidas: (await vi.importActual<typeof import('@/lib/data/tournaments/groups')>('@/lib/data/tournaments/groups')).diaDeLasSalidas,
  quedaronHorasAMedias: (await vi.importActual<typeof import('@/lib/data/tournaments/groups')>('@/lib/data/tournaments/groups')).quedaronHorasAMedias,
  ErrorAlEscribirHoras: (await vi.importActual<typeof import('@/lib/data/tournaments/groups')>('@/lib/data/tournaments/groups')).ErrorAlEscribirHoras,
  listGroups: vi.fn(async () => filas),
  createGroups: (...a: unknown[]) => (db.createGroups as (...x: unknown[]) => unknown)(...a),
  addPlayersToGroups: (...a: unknown[]) => (db.addPlayersToGroups as (...x: unknown[]) => unknown)(...a),
  deleteGroup: (...a: unknown[]) => (db.deleteGroup as (...x: unknown[]) => unknown)(...a),
  escribirHorasDeSalida: (...a: unknown[]) => (db.escribirHorasDeSalida as (...x: unknown[]) => unknown)(...a),
  reemplazarJugadoresEnGrupos: (...a: unknown[]) => (db.reemplazarJugadoresEnGrupos as (...x: unknown[]) => unknown)(...a),
  setGroupsAnotador: (...a: unknown[]) => (db.setGroupsAnotador as (...x: unknown[]) => unknown)(...a),
  limpiarHandicapDelComite: (...a: unknown[]) => (db.limpiarHandicapDelComite as (...x: unknown[]) => unknown)(...a),
  assignPlayerToGroup: (...a: unknown[]) => (db.assignPlayerToGroup as (...x: unknown[]) => unknown)(...a),
  teeTimeDesdeHoraLocal: (dia: string, hhmm: string) => `${dia}|${hhmm}`,
}))

// Los inscritos como están en la base («Usar estos equipos» los relee).
let enLaBase: unknown[] = []
vi.mock('@/lib/data/tournaments/players', async () => ({
  ...(await vi.importActual<typeof import('@/lib/data/tournaments/players')>('@/lib/data/tournaments/players')),
  listInscritosDelPanel: vi.fn(async () => enLaBase),
}))

import { useArmadoRapido } from './useArmadoRapido'
import { propuestaDelCruce } from './entradaDelCruce'
import { grupoDelPanel } from './useGroups'
import { huellaDeLaPropuesta } from '@/golf/torneo/armado-de-matches'
import { ladoDeLaCategoria } from '@/lib/data/tournaments/copa'
import { huellaDeLosEquipos, propuestaDeEquipos, type EleccionDelTrio } from './propuestaDeEquipos'

const lados = { A: { id: 'cat-j', nombre: 'Junior' }, B: { id: 'cat-s', nombre: 'Senior' } }
const p = (id: string, cat: string, hcp: number | null, user: string | null = `u-${id}`) =>
  ({ id, status: 'approved', category_id: cat, handicap_at_registration: hcp, user_id: user ?? undefined, player_name: null, profiles: { name: `Nombre ${id}`, indice: null } })
const players = [p('j1', 'cat-j', 5), p('j2', 'cat-j', 20), p('s1', 'cat-s', 8), p('s2', 'cat-s', 3, null)] as never[]
const fetchGroups = vi.fn(async () => {})
const onHandicapBorrado = vi.fn()
const montar = (ps: never[] = players, inicio = '08:00', formato?: string) => renderHook(() => useArmadoRapido({
  tournament: { id: 't1', date_start: '2026-12-10', organizer_id: 'org', hcp_calc_mode: 'whs', ...(formato ? { format: formato, formato_juego: formato } : {}) } as never, players: ps, lados, gruposFijos: false, fetchGroups, onHandicapBorrado,
  horario: { inicio, intervalo: 10, porSalida: 2 },
}))

beforeEach(() => {
  filas = []
  enLaBase = []
  Object.values(db).forEach((f) => f.mockClear())
  ;[showError, showWarning, showSuccess, captureError, fetchGroups, onHandicapBorrado].forEach((f) => f.mockClear())
})

describe('useArmadoRapido · Armar matches', () => {
  it('dice si quedaron armados: true al armar, false si falla la escritura (la propuesta se cierra solo con true)', async () => {
    const h = montar()
    let r: boolean | undefined
    await act(async () => { r = await h.result.current.armarMatches() })
    expect(r).toBe(true)
    db.createGroups.mockRejectedValueOnce(new Error('red'))
    await act(async () => { r = await h.result.current.armarMatches() })
    expect(r).toBe(false)
  })

  /** La huella de lo que mostraría la pantalla 7 con `filas` tal como están ahora (como la arma `usePropuestaDeMatches`). */
  const huellaDeLaVista = () => {
    const vista = filas.map((f) => grupoDelPanel(f as never, players))
    const porId = new Map((players as Array<{ id: string; category_id: string }>).map((x) => [x.id, x]))
    return huellaDeLaPropuesta(propuestaDelCruce(players, vista, (id) => ladoDeLaCategoria(porId.get(id)?.category_id, lados),
      { organizer_id: 'org', hcp_calc_mode: 'whs', date_start: '2026-12-10' }, { inicio: '08:00', intervalo: 10, porSalida: 2 }))
  }
  const matchAMedias = (): Fila => ({
    // 08:00 en Chile del 12-dic (date_start dice 10-dic), con su anotador puesto y un solo jugador.
    id: 'm1', name: 'Match 1', tee_time: '2026-12-12T11:00:00.000Z', sort_order: 0, ronda_libre_id: null, anotador_user_id: 'u-j1',
    tournament_group_players: [{ id: 'f1', player_id: 'j1' }],
  })

  it('pantalla 7: la vista de los grupos del panel (hora ISO, match a medias, anotador, otro día) calza con la relectura y arma', async () => {
    filas = [matchAMedias()]
    const vista = huellaDeLaVista()
    const h = montar()
    let r: boolean | undefined
    await act(async () => { r = await h.result.current.armarMatches(vista) })
    expect(r).toBe(true)
    expect(showWarning).not.toHaveBeenCalledWith('La lista cambió', expect.any(String))
    expect(db.addPlayersToGroups).toHaveBeenCalledTimes(1)
  })

  it('pantalla 7: si la lista cambia entre lo que se vio y el toque, no escribe nada', async () => {
    filas = [matchAMedias()]
    const vista = huellaDeLaVista()
    // Otro teléfono completó el match con s2 entre medio.
    filas[0].tournament_group_players.push({ id: 'f2', player_id: 's2' })
    const h = montar()
    let r: boolean | undefined
    await act(async () => { r = await h.result.current.armarMatches(vista) })
    expect(r).toBe(false)
    expect(db.createGroups).not.toHaveBeenCalled()
    expect(db.addPlayersToGroups).not.toHaveBeenCalled()
    expect(showWarning).toHaveBeenCalledWith('La lista cambió', expect.any(String))
  })

  it('pantalla 7: con la huella de lo que se vio arma; si la lista recién leída propone otra cosa, no escribe y avisa', async () => {
    const porId = new Map((players as Array<{ id: string; category_id: string }>).map((x) => [x.id, x]))
    const vista = huellaDeLaPropuesta(propuestaDelCruce(players, [], (id) => ladoDeLaCategoria(porId.get(id)?.category_id, lados),
      { organizer_id: 'org', hcp_calc_mode: 'whs', date_start: '2026-12-10' }, { inicio: '08:00', intervalo: 10, porSalida: 2 }))
    const h = montar()
    let r: boolean | undefined
    await act(async () => { r = await h.result.current.armarMatches('otra cosa') })
    expect(r).toBe(false)
    expect(db.createGroups).not.toHaveBeenCalled()
    expect(showWarning).toHaveBeenCalledWith('La lista cambió', expect.any(String))
    expect(fetchGroups).toHaveBeenCalled()
    await act(async () => { r = await h.result.current.armarMatches(vista) })
    expect(r).toBe(true)
    expect(db.createGroups).toHaveBeenCalledTimes(1)
  })

  it('crea los matches, pone a los cruzados por índice en UNA escritura, genera horas y relee', async () => {
    const h = montar()
    await act(async () => { await h.result.current.armarMatches() })
    expect(db.createGroups).toHaveBeenCalledWith({}, [
      { tournamentId: 't1', name: 'Match 1', teeTime: null, sortOrder: 0 },
      { tournamentId: 't1', name: 'Match 2', teeTime: null, sortOrder: 1 },
    ])
    // j1 (5) contra s2 (3, el mejor Senior); j2 (20) contra s1 (8).
    expect(db.addPlayersToGroups).toHaveBeenCalledTimes(1)
    expect(db.addPlayersToGroups).toHaveBeenCalledWith({}, [
      { groupId: 'nuevo-Match 1', playerId: 'j1' }, { groupId: 'nuevo-Match 1', playerId: 's2' },
      { groupId: 'nuevo-Match 2', playerId: 'j2' }, { groupId: 'nuevo-Match 2', playerId: 's1' },
    ])
    expect(db.escribirHorasDeSalida).toHaveBeenCalled()
    expect(fetchGroups).toHaveBeenCalled()
    expect(showError).not.toHaveBeenCalled()
  })

  it('si los jugadores no entran, borra los matches recién creados, avisa y deja traza', async () => {
    db.addPlayersToGroups.mockRejectedValueOnce(new Error('sin señal'))
    const h = montar()
    await act(async () => { await h.result.current.armarMatches() })
    expect(db.deleteGroup).toHaveBeenCalledTimes(2)
    expect(db.escribirHorasDeSalida).not.toHaveBeenCalled()
    expect(showError).toHaveBeenCalledWith('No se armaron los matches', expect.any(String))
    expect(captureError).toHaveBeenCalled()
    expect(fetchGroups).toHaveBeenCalled()
  })

  it('llegan tarde y se toca «Armar»: los matches que ya tenían hora la conservan; solo el nuevo recibe una', async () => {
    filas = [{ id: 'm1', name: 'Match 1', tee_time: '2026-12-10T11:00:00.000Z', sort_order: 0, ronda_libre_id: null, anotador_user_id: null, tournament_group_players: [{ id: 'f1', player_id: 'j1' }, { id: 'f2', player_id: 's2' }] }]
    db.createGroups.mockImplementationOnce(async (_s: unknown, inputs: Array<{ name: string }>) => {
      for (const i of inputs) filas.push({ id: `nuevo-${i.name}`, name: i.name, tee_time: null, sort_order: 1, ronda_libre_id: null, anotador_user_id: null, tournament_group_players: [] })
      return inputs.map((i) => `nuevo-${i.name}`)
    })
    const h = montar()
    await act(async () => { await h.result.current.armarMatches() })
    expect(db.escribirHorasDeSalida).toHaveBeenCalledTimes(1)
    // Match 1 no se toca; el nuevo completa la salida de las 08:00 (2 por salida).
    expect(db.escribirHorasDeSalida).toHaveBeenCalledWith({}, ['nuevo-Match 2'], ['2026-12-10'], ['08:00'])
  })

  it('el nuevo se escribe en el día de la salida que ya existe, aunque date_start diga otro (si no, sería otra salida)', async () => {
    filas = [{ id: 'm1', name: 'Match 1', tee_time: '2026-12-12T11:00:00.000Z', sort_order: 0, ronda_libre_id: null, anotador_user_id: null, tournament_group_players: [{ id: 'f1', player_id: 'j1' }, { id: 'f2', player_id: 's2' }] }]
    db.createGroups.mockImplementationOnce(async (_s: unknown, inputs: Array<{ name: string }>) => {
      for (const i of inputs) filas.push({ id: `nuevo-${i.name}`, name: i.name, tee_time: null, sort_order: 1, ronda_libre_id: null, anotador_user_id: null, tournament_group_players: [] })
      return inputs.map((i) => `nuevo-${i.name}`)
    })
    const h = montar()
    await act(async () => { await h.result.current.armarMatches() })
    expect(db.escribirHorasDeSalida).toHaveBeenCalledWith({}, ['nuevo-Match 2'], ['2026-12-12'], ['08:00'])
  })
})

describe('useArmadoRapido · cambiar', () => {
  beforeEach(() => {
    filas = [
      { id: 'm1', name: 'Match 1', tee_time: null, sort_order: 0, ronda_libre_id: null, anotador_user_id: null, tournament_group_players: [{ id: 'f1', player_id: 'j1' }, { id: 'f2', player_id: 's1' }] },
      { id: 'm2', name: 'Match 2', tee_time: null, sort_order: 1, ronda_libre_id: null, anotador_user_id: null, tournament_group_players: [{ id: 'f3', player_id: 'j2' }, { id: 'f4', player_id: 's2' }] },
    ]
  })

  it('completar salidas cortado a medias: «Quedaron horarios a medias» (2ª vuelta #1075)', async () => {
    const { ErrorAlEscribirHoras } = await vi.importActual<typeof import('@/lib/data/tournaments/groups')>('@/lib/data/tournaments/groups')
    db.escribirHorasDeSalida.mockImplementationOnce(async () => { throw new ErrorAlEscribirHoras(1, new Error('sin señal')) })
    const h = montar()
    await act(async () => { await h.result.current.completarSalidas() })
    expect(showError).toHaveBeenCalledWith('Quedaron horarios a medias', 'Vuelve a generarlos.')
  })

  it('completar salidas con la hora de inicio vacía avisa «desde las 08:00» (nunca la hora cruda)', async () => {
    const h = montar(players, '')
    await act(async () => { await h.result.current.completarSalidas() })
    expect(showSuccess).toHaveBeenCalledWith('Salidas listas', 'Horarios desde las 08:00 y un anotador por salida.')
  })

  it('intercambia en una sola escritura y no inventa anotador si la salida no tenía', async () => {
    const h = montar()
    let ok = false
    await act(async () => { ok = await h.result.current.cambiar('j1', 'j2', 'm2') })
    expect(ok).toBe(true)
    expect(db.reemplazarJugadoresEnGrupos).toHaveBeenCalledWith({}, [
      { filaId: 'f1', groupId: 'm1', playerId: 'j2' }, { filaId: 'f3', groupId: 'm2', playerId: 'j1' },
    ])
    expect(db.setGroupsAnotador).not.toHaveBeenCalled()
  })

  it('si la escritura falla: nadie se movió, toast claro, traza y relectura', async () => {
    db.reemplazarJugadoresEnGrupos.mockRejectedValueOnce(new Error('timeout'))
    const h = montar()
    let ok = true
    await act(async () => { ok = await h.result.current.cambiar('j1', 'j2', 'm2') })
    expect(ok).toBe(false)
    expect(showError).toHaveBeenCalledWith('No se hizo el cambio', 'Nadie se movió. Revisa tu conexión y reintenta.')
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'organizador.jugadores.cambiar-jugadores' }))
    expect(fetchGroups).toHaveBeenCalled()
  })

  it('si la lista cambió desde que se abrió la hoja, no escribe', async () => {
    const h = montar()
    await act(async () => { await h.result.current.cambiar('j1', 'j2', 'm9') })
    expect(db.reemplazarJugadoresEnGrupos).not.toHaveBeenCalled()
    expect(showWarning).toHaveBeenCalledWith('La lista cambió', expect.any(String))
  })

  it('si el anotador era el que se fue, cada salida tocada queda con uno de sus jugadores', async () => {
    filas[0].anotador_user_id = 'u-j1'
    filas[1].anotador_user_id = 'u-j2'
    const h = montar()
    await act(async () => { await h.result.current.cambiar('j1', 'j2', 'm2') })
    // Tras el cambio, Match 1 tiene a j2 y Match 2 a j1 (Junior, con cuenta): el anotador sigue al de su salida.
    expect(db.setGroupsAnotador).toHaveBeenCalledWith({}, ['m1'], 'u-j2')
    expect(db.setGroupsAnotador).toHaveBeenCalledWith({}, ['m2'], 'u-j1')
  })
})

describe('useArmadoRapido · cambiar (hándicap y anotador)', () => {
  beforeEach(() => {
    filas = [
      { id: 'm1', name: 'Pareja 1', tee_time: null, sort_order: 0, ronda_libre_id: null, anotador_user_id: null, handicap_comite: 12, tournament_group_players: [{ id: 'f1', player_id: 'j1' }, { id: 'f2', player_id: 's1' }] },
      { id: 'm2', name: 'Pareja 2', tee_time: null, sort_order: 1, ronda_libre_id: null, anotador_user_id: null, handicap_comite: null, tournament_group_players: [{ id: 'f3', player_id: 'j2' }, { id: 'f4', player_id: 's2' }] },
    ]
  })

  it('cambió quién integra la pareja: borra el HCP que escribió el comité y avisa', async () => {
    const h = montar(players, '08:00', 'foursome')
    await act(async () => { await h.result.current.cambiar('j1', 'j2', 'm2') })
    expect(db.limpiarHandicapDelComite).toHaveBeenCalledWith({}, ['m1'])
    expect(onHandicapBorrado).toHaveBeenCalledTimes(1)
    expect(showWarning).toHaveBeenCalledWith('Revisa el HCP del equipo', 'Revisa el HCP de Pareja 1: cambió quién lo integra.')
  })

  it('si el cambio quedó pero falla el borrado del HCP: lo dice con el nombre de la pareja, relee y sigue con el anotador', async () => {
    db.limpiarHandicapDelComite.mockRejectedValueOnce(new Error('No se borró el HCP de pareja.'))
    filas[0].anotador_user_id = 'u-j1'
    const h = montar(players, '08:00', 'foursome')
    let ok = false
    await act(async () => { ok = await h.result.current.cambiar('j1', 'j2', 'm2') })
    expect(ok).toBe(true)
    expect(showError).toHaveBeenCalledTimes(1)
    expect(showError).toHaveBeenCalledWith('Falta borrar el HCP del equipo', 'El cambio quedó, pero no se borró el HCP de Pareja 1. Corrígelo en su campo "HCP".')
    expect(onHandicapBorrado).toHaveBeenCalledTimes(1)
    // La etapa del anotador corrió igual.
    expect(db.setGroupsAnotador).toHaveBeenCalled()
    expect(showSuccess).toHaveBeenCalled()
  })

  it('si falla el borrado del HCP y después también el anotador: dos avisos, cada uno con lo suyo, y relee', async () => {
    db.limpiarHandicapDelComite.mockRejectedValueOnce(new Error('No se borró el HCP de pareja.'))
    db.setGroupsAnotador.mockRejectedValueOnce(new Error('No se guardó el anotador.'))
    filas[0].anotador_user_id = 'u-j1'
    const h = montar(players, '08:00', 'foursome')
    await act(async () => { await h.result.current.cambiar('j1', 'j2', 'm2') })
    expect(showError).toHaveBeenCalledTimes(2)
    expect(showError).toHaveBeenNthCalledWith(1, 'Falta borrar el HCP del equipo', expect.stringContaining('Corrígelo en su campo "HCP"'))
    expect(showError).toHaveBeenNthCalledWith(2, 'Falta revisar el anotador', expect.any(String))
    expect(onHandicapBorrado).toHaveBeenCalledTimes(1)
    expect(fetchGroups).toHaveBeenCalled()
    expect(showSuccess).not.toHaveBeenCalled()
  })

  it('si falla el cambio mismo: «Nadie se movió» y no se toca el HCP', async () => {
    db.reemplazarJugadoresEnGrupos.mockRejectedValueOnce(new Error('x'))
    const h = montar(players, '08:00', 'foursome')
    await act(async () => { await h.result.current.cambiar('j1', 'j2', 'm2') })
    expect(showError).toHaveBeenCalledWith('No se hizo el cambio', 'Nadie se movió. Revisa tu conexión y reintenta.')
    expect(db.limpiarHandicapDelComite).not.toHaveBeenCalled()
  })

  it('sin HCP del comité no borra nada', async () => {
    filas[0].handicap_comite = null
    const h = montar(players, '08:00', 'foursome')
    await act(async () => { await h.result.current.cambiar('j1', 'j2', 'm2') })
    expect(db.limpiarHandicapDelComite).not.toHaveBeenCalled()
  })

  it('si tras el cambio nadie de la salida tiene cuenta, su anotador queda en null (no uno que ya no sale con ella)', async () => {
    filas[0].anotador_user_id = 'u-j1'
    const sinCuentas = [p('j1', 'cat-j', 5), p('j2', 'cat-j', 20, null), p('s1', 'cat-s', 8, null), p('s2', 'cat-s', 3, null)] as never[]
    const h = montar(sinCuentas)
    await act(async () => { await h.result.current.cambiar('j1', 'j2', 'm2') })
    expect(db.setGroupsAnotador).toHaveBeenCalledWith({}, ['m1'], null)
  })
})

describe('useArmadoRapido · pareja', () => {
  it('crea la pareja con nombre por apellido común y los dos jugadores en una escritura', async () => {
    const h = renderHook(() => useArmadoRapido({
      tournament: { id: 't1', date_start: '2026-12-10', organizer_id: 'org' } as never,
      players: [
        { id: 'a', status: 'approved', profiles: { name: 'Juan José Lamarca', indice: 10 } },
        { id: 'b', status: 'approved', profiles: { name: 'Tomás Lamarca', indice: 20 } },
      ] as never[],
      lados: null, gruposFijos: false, fetchGroups, horario: { inicio: '08:00', intervalo: 10, porSalida: 2 },
    }))
    await act(async () => { await h.result.current.armarPareja('a', 'b') })
    expect(db.createGroups).toHaveBeenCalledWith({}, [{ tournamentId: 't1', name: 'Lamarca', teeTime: '2026-12-10|08:00', sortOrder: 0 }])
    expect(db.addPlayersToGroups).toHaveBeenCalledWith({}, [{ groupId: 'nuevo-Lamarca', playerId: 'a' }, { groupId: 'nuevo-Lamarca', playerId: 'b' }])
  })

  it('la segunda pareja sale con la primera (misma salida: un anotador para las dos, inbox 09-dic)', async () => {
    // La primera pareja sale el 12-dic aunque date_start diga 10-dic: la segunda va ese mismo día (revisión #1075).
    filas = [{ id: 'g1', name: 'Soto', tee_time: '2026-12-12T12:30:00+00:00', sort_order: 0, ronda_libre_id: null, anotador_user_id: null, tournament_group_players: [{ id: 'f1', player_id: 'c' }, { id: 'f2', player_id: 'd' }] }]
    const h = renderHook(() => useArmadoRapido({
      tournament: { id: 't1', date_start: '2026-12-10', organizer_id: 'org' } as never,
      players: [
        { id: 'a', status: 'approved', profiles: { name: 'Juan José Lamarca', indice: 10 } },
        { id: 'b', status: 'approved', profiles: { name: 'Tomás Lamarca', indice: 20 } },
      ] as never[],
      lados: null, gruposFijos: false, fetchGroups, horario: { inicio: '08:00', intervalo: 10, porSalida: 2 },
    }))
    await act(async () => { await h.result.current.armarPareja('a', 'b') })
    expect(db.createGroups).toHaveBeenLastCalledWith({}, [{ tournamentId: 't1', name: 'Lamarca', teeTime: '2026-12-12|09:30', sortOrder: 1 }])
    filas = []
  })

  it('días mezclados: la pareja que completa la salida de las 08:10 va el día de ESA salida, no el más tardío (2ª vuelta #1075)', async () => {
    const pareja = (id: string, tee: string, a: string, b: string) =>
      ({ id, name: id, tee_time: tee, sort_order: 0, ronda_libre_id: null, anotador_user_id: null, tournament_group_players: [{ id: `f-${a}`, player_id: a }, { id: `f-${b}`, player_id: b }] })
    // 08:10 del 11-dic y 08:00 del 12-dic (un «Generar horarios» cortado a medias).
    filas = [pareja('Soto', '2026-12-11T11:10:00+00:00', 'c', 'd'), pareja('Rojas', '2026-12-12T11:00:00+00:00', 'e', 'f')]
    const h = renderHook(() => useArmadoRapido({
      tournament: { id: 't1', date_start: '2026-12-12', organizer_id: 'org' } as never,
      players: [
        { id: 'a', status: 'approved', profiles: { name: 'Juan José Lamarca', indice: 10 } },
        { id: 'b', status: 'approved', profiles: { name: 'Tomás Lamarca', indice: 20 } },
      ] as never[],
      lados: null, gruposFijos: false, fetchGroups, horario: { inicio: '08:00', intervalo: 10, porSalida: 2 },
    }))
    await act(async () => { await h.result.current.armarPareja('a', 'b') })
    expect(db.createGroups).toHaveBeenLastCalledWith({}, [expect.objectContaining({ teeTime: '2026-12-11|08:10' })])
    filas = []
  })
})

describe('etiquetaDelHandicap', () => {
  it('rotula con lo que es: índice en WHS, HCP si no; el índice del perfil no se pasa por HCP', async () => {
    const { etiquetaDelHandicap } = await import('./useArmadoRapido')
    const con = (hcp: number | null, perfil: number | null) => ({ ...p('x', 'cat-j', hcp), profiles: { name: 'X', indice: perfil } }) as never
    expect(etiquetaDelHandicap(con(12.4, null), 'whs')).toMatch(/^Índice 12[.,]4$/)
    expect(etiquetaDelHandicap(con(null, 9.1), 'whs')).toMatch(/^Índice 9[.,]1$/)
    expect(etiquetaDelHandicap(con(14, null), 'manual')).toBe('HCP 14')
    expect(etiquetaDelHandicap(con(null, 9.1), 'manual')).toBe('Sin HCP')
  })
})

describe('useArmadoRapido · Armar grupos (individual y equipos)', () => {
  const grupos4 = { tamano: 4, orden: 'lista', unidad: { uno: 'grupo', varios: 'grupos' }, equipos: false } as const
  const de2 = { tamano: 2, orden: 'lista', unidad: { uno: 'pareja', varios: 'parejas' }, equipos: true } as const
  const cien = Array.from({ length: 100 }, (_, i) => p(`x${i}`, 'cat-j', i, null)) as never[]

  it('100 jugadores: los 25 grupos nacen con su hora en UNA escritura y los jugadores entran en otra', async () => {
    const h = montar(cien)
    let hecho: unknown
    await act(async () => { hecho = await h.result.current.armarGrupos(grupos4) })
    expect(db.createGroups).toHaveBeenCalledTimes(1)
    const creados = db.createGroups.mock.calls[0][1] as Array<{ name: string; teeTime: string }>
    expect(creados).toHaveLength(25)
    expect(creados.slice(0, 3).map((g) => g.teeTime)).toEqual(['2026-12-10|08:00', '2026-12-10|08:00', '2026-12-10|08:10'])
    expect(db.addPlayersToGroups).toHaveBeenCalledTimes(1)
    expect(db.escribirHorasDeSalida).not.toHaveBeenCalled()
    expect(hecho).toMatchObject({ grupos: 25, jugadores: 100, fuera: 0 })
    expect(fetchGroups).toHaveBeenCalled()
  })

  it('individual: no elige anotador por nadie; parejas: deja uno por salida', async () => {
    const h = montar()
    await act(async () => { await h.result.current.armarGrupos(grupos4) })
    expect(db.setGroupsAnotador).not.toHaveBeenCalled()
    const h2 = montar()
    db.createGroups.mockImplementationOnce(async (_s: unknown, inputs: Array<{ name: string }>) => {
      filas = inputs.map((i, n) => ({ id: `g${n}`, name: i.name, tee_time: '2026-12-10T11:00:00Z', sort_order: n, ronda_libre_id: null, anotador_user_id: null, tournament_group_players: [{ id: `f${n}`, player_id: n === 0 ? 'j1' : 's1' }] }))
      return filas.map((f) => f.id)
    })
    await act(async () => { await h2.result.current.armarGrupos(de2) })
    expect(db.setGroupsAnotador).toHaveBeenCalled()
  })

  it('si los jugadores no entran, borra los grupos recién creados, avisa y no dice que quedó hecho', async () => {
    db.addPlayersToGroups.mockRejectedValueOnce(new Error('sin señal'))
    const h = montar()
    let hecho: unknown = 'x'
    await act(async () => { hecho = await h.result.current.armarGrupos(de2) })
    expect(hecho).toBeNull()
    expect(db.deleteGroup).toHaveBeenCalledTimes(2)
    expect(showError).toHaveBeenCalledWith('No se armaron las parejas', expect.any(String))
    expect(captureError).toHaveBeenCalled()
  })

  const fila = (id: string, orden: number, tee: string | null, ids: string[]) =>
    ({ id, name: id, tee_time: tee, sort_order: orden, ronda_libre_id: null, anotador_user_id: null, tournament_group_players: ids.map((x) => ({ id: `f-${x}`, player_id: x })) })
  const hechoDe = (asignados: Array<{ grupo: string; jugador: string }>) => ({ grupos: 2, jugadores: 5, fuera: 0, creados: ['g9'], asignados, incompleto: false })

  it('si falla el anotador, los grupos quedaron armados: se marcan incompletos y se pueden deshacer', async () => {
    const h = montar()
    db.createGroups.mockImplementationOnce(async (_s: unknown, inputs: Array<{ name: string }>) => {
      filas = inputs.map((i, n) => fila(`g${n}`, n, '2026-12-10T11:00:00Z', [n === 0 ? 'j1' : 's1']))
      return filas.map((f) => f.id)
    })
    db.setGroupsAnotador.mockRejectedValueOnce(new Error('sin señal'))
    let hecho: unknown
    await act(async () => { hecho = await h.result.current.armarGrupos(de2) })
    expect(hecho).toMatchObject({ creados: expect.arrayContaining(['g0']), incompleto: true })
    expect(showError).not.toHaveBeenCalled()
    filas = []
  })

  it('un grupo vacío que ya existía sale antes que los nuevos que le siguen', async () => {
    filas = [fila('v1', 0, null, [])]
    const h = montar(cien.slice(0, 12))
    await act(async () => { await h.result.current.armarGrupos(grupos4) })
    const nuevos = db.createGroups.mock.calls.at(-1)![1] as unknown as Array<{ teeTime: string }>
    expect(db.escribirHorasDeSalida).toHaveBeenCalledWith({}, ['v1'], ['2026-12-10'], ['08:00'])
    expect(nuevos.map((g) => g.teeTime)).toEqual(['2026-12-10|08:00', '2026-12-10|08:10'])
    filas = []
  })

  it('deshacer borra lo creado y saca a quien sumó a un grupo que ya existía, sin tocar a los demás', async () => {
    filas = [fila('viejo', 0, null, ['s1', 'j1']), fila('g9', 1, null, ['j2'])]
    const h = montar()
    let ok: unknown
    await act(async () => { ok = await h.result.current.deshacerArmado(hechoDe([{ grupo: 'viejo', jugador: 'j1' }, { grupo: 'g9', jugador: 'j2' }])) })
    expect(ok).toBe(true)
    expect(db.deleteGroup.mock.calls).toEqual([[{}, 'g9']])
    expect(db.assignPlayerToGroup.mock.calls).toEqual([[{}, 'j1', null]])
    filas = []
  })

  it('deshacer no borra un grupo donde otro organizador metió a alguien', async () => {
    filas = [fila('g9', 0, null, ['j2', 'otro'])]
    const h = montar()
    await act(async () => { await h.result.current.deshacerArmado(hechoDe([{ grupo: 'g9', jugador: 'j2' }])) })
    expect(db.deleteGroup).not.toHaveBeenCalled()
    expect(showWarning).toHaveBeenCalledWith('Los grupos cambiaron', expect.any(String))
    filas = []
  })
})

describe('useArmadoRapido · sumarAlTrio (scramble de parejas con impares)', () => {
  const inscrito = (id: string, indice: number) => ({ id, status: 'approved', profiles: { name: `Jugador ${id}`, indice } })
  const pareja = (id: string, a: string, b: string, comite: number | null = null): Fila =>
    ({ id, name: id, tee_time: null, sort_order: 0, ronda_libre_id: null, anotador_user_id: null, handicap_comite: comite, tournament_group_players: [{ id: `f-${a}`, player_id: a }, { id: `f-${b}`, player_id: b }] })
  const montarTrio = (ps: unknown[], teamConfig: unknown = { size: 2, handicap: { modo: 'oficial' } }) => renderHook(() => useArmadoRapido({
    tournament: { id: 't1', date_start: '2026-12-10', organizer_id: 'org', hcp_calc_mode: 'whs', format: 'scramble', formato_juego: 'scramble', team_config: teamConfig } as never,
    players: ps as never[], lados: null, gruposFijos: false, fetchGroups, onHandicapBorrado, horario: { inicio: '08:00', intervalo: 10, porSalida: 2 },
  }))
  const siete = [inscrito('1', 2), inscrito('2', 6), inscrito('3', 4), inscrito('4', 9), inscrito('5', 8), inscrito('6', 15), inscrito('7', 12)]

  it('7 aprobados: el séptimo va a la pareja de números más altos', async () => {
    filas = [pareja('E1', '1', '2'), pareja('E2', '3', '4'), pareja('E3', '5', '6')]
    const h = montarTrio(siete)
    let equipo: string | null = null
    await act(async () => { equipo = await h.result.current.sumarAlTrio('7') })
    expect(equipo).toBe('E3')
    expect(db.assignPlayerToGroup).toHaveBeenCalledWith({}, '7', 'E3')
    expect(showWarning).not.toHaveBeenCalled()
  })

  it('paridad con lo recién leído: con 8 aprobados no sobra nadie y no se suma', async () => {
    filas = [pareja('E1', '1', '2'), pareja('E2', '3', '4'), pareja('E3', '5', '6')]
    const h = montarTrio([...siete, inscrito('8', 20)])
    await act(async () => { await h.result.current.sumarAlTrio('7') })
    expect(db.assignPlayerToGroup).not.toHaveBeenCalled()
    expect(showWarning).toHaveBeenCalledWith('Ya no hace falta', expect.any(String))
  })

  it('ya hay un equipo de 3 (otro teléfono): no se suma otro', async () => {
    filas = [pareja('E1', '1', '2'), { ...pareja('E2', '3', '4'), tournament_group_players: [{ id: 'f3', player_id: '3' }, { id: 'f4', player_id: '4' }, { id: 'f5', player_id: '5' }] }]
    const h = montarTrio([...siete.slice(0, 5), inscrito('6', 15), inscrito('7', 12)])
    await act(async () => { await h.result.current.sumarAlTrio('7') })
    expect(db.assignPlayerToGroup).not.toHaveBeenCalled()
  })

  it('personalizado de parejas: se suma y avisa que falta su HCP a mano (sin él no se inicia)', async () => {
    filas = [pareja('E1', '1', '2'), pareja('E2', '3', '4'), pareja('E3', '5', '6')]
    const h = montarTrio(siete, { size: 2, handicap: { modo: 'personalizado', porcentajes: [40, 10] } })
    await act(async () => { await h.result.current.sumarAlTrio('7') })
    expect(db.assignPlayerToGroup).toHaveBeenCalledWith({}, '7', 'E3')
    expect(showWarning).toHaveBeenCalledWith('Falta el HCP del equipo', 'E3 ahora es de 3: fija su HCP a mano; sin él no se puede iniciar.')
  })

  it('la pareja tenía HCP del comité: se borra, se relee y se avisa', async () => {
    filas = [pareja('E1', '1', '2'), pareja('E2', '3', '4'), pareja('E3', '5', '6', 9)]
    const h = montarTrio(siete)
    await act(async () => { await h.result.current.sumarAlTrio('7') })
    expect(db.limpiarHandicapDelComite).toHaveBeenCalledWith({}, ['E3'])
    expect(onHandicapBorrado).toHaveBeenCalled()
    expect(showWarning).toHaveBeenCalledWith('Revisa el HCP del equipo', expect.stringContaining('30 %, 20 % y 10 %'))
  })
})

describe('useArmadoRapido · «Usar estos equipos» (pantalla 12)', () => {
  const inscrito = (id: string, indice: number) => ({ id, status: 'approved', user_id: `u-${id}`, profiles: { name: `Jugador ${id}`, indice } })
  const siete = [inscrito('1', 2), inscrito('2', 6), inscrito('3', 4), inscrito('4', 9), inscrito('5', 8), inscrito('6', 15), inscrito('7', 12)]
  const torneo = (teamConfig: unknown = { size: 2, handicap: { modo: 'oficial' } }) =>
    ({ id: 't1', date_start: '2026-12-10', organizer_id: 'org', hcp_calc_mode: 'whs', format: 'scramble', formato_juego: 'scramble', team_config: teamConfig })
  const horario = { inicio: '08:00', intervalo: 10, porSalida: 2 }
  const de2 = { tamano: 2, orden: 'lista', unidad: { uno: 'pareja', varios: 'parejas' }, equipos: true } as const
  const fetchPlayers = vi.fn(async () => {})
  const montarEquipos = (ps: unknown[], teamConfig?: unknown) => {
    enLaBase = ps
    return renderHook(() => useArmadoRapido({
      tournament: torneo(teamConfig) as never, players: ps as never[], lados: null, gruposFijos: false, fetchGroups, fetchPlayers, onHandicapBorrado, horario,
    }))
  }
  const huella = (ps: unknown[], eleccion: EleccionDelTrio) => huellaDeLosEquipos(propuestaDeEquipos(ps as never[], filas.map((f) => grupoDelPanel(f as never, ps as never[])), torneo() as never, { tamano: 2, unidad: 'pareja', horario, eleccion }))

  it('con el trío elegido escribe exactamente lo que se vio: tres equipos, el séptimo en la pareja más alta', async () => {
    const h = montarEquipos(siete)
    const vista = huella(siete, 'trio')
    await act(async () => { await h.result.current.armarGrupos({ ...de2, propuesta: { huella: vista, eleccion: 'trio' } }) })
    const entradas = (db.addPlayersToGroups.mock.calls[0] as unknown[])[1] as Array<{ groupId: string; playerId: string }>
    const creados = (db.createGroups.mock.calls[0][1] as Array<{ name: string }>).map((g) => `nuevo-${g.name}`)
    expect(creados).toHaveLength(3)
    expect(entradas.filter((e) => e.groupId === creados[2]).map((e) => e.playerId)).toEqual(['5', '6', '7'])
    expect(showWarning).not.toHaveBeenCalled()
    // Lo mismo que dijo la pantalla («Armamos 2 parejas y un equipo de 3.»), en pasado.
    expect(showSuccess).toHaveBeenCalledWith('Equipos armados', '2 parejas y un equipo de 3 armados, con hora de salida.')
  })

  it('«Esperar»: arma las parejas y deja al séptimo sin pareja', async () => {
    const h = montarEquipos(siete)
    await act(async () => { await h.result.current.armarGrupos({ ...de2, propuesta: { huella: huella(siete, 'esperar'), eleccion: 'esperar' } }) })
    const entradas = (db.addPlayersToGroups.mock.calls[0] as unknown[])[1] as Array<{ playerId: string }>
    expect(entradas.map((e) => e.playerId)).toEqual(['1', '2', '3', '4', '5', '6'])
  })

  it('si la lista cambió entre lo que se vio y el toque (o falta elegir), no escribe nada y avisa', async () => {
    const vista = huella(siete, 'trio')
    const h = montarEquipos([...siete, inscrito('8', 1)])
    await act(async () => { await h.result.current.armarGrupos({ ...de2, propuesta: { huella: vista, eleccion: 'trio' } }) })
    expect(db.createGroups).not.toHaveBeenCalled()
    expect(showWarning).toHaveBeenCalledWith('La lista cambió', 'Revísala antes de usar los equipos.')
    const h2 = montarEquipos(siete)
    await act(async () => { await h2.result.current.armarGrupos({ ...de2, propuesta: { huella: huella(siete, null), eleccion: null } }) })
    expect(db.createGroups).not.toHaveBeenCalled()
  })

  it('un inscrito se retiró en otro teléfono (el panel aún no lo sabe): no escribe, avisa y relee la lista', async () => {
    fetchPlayers.mockClear()
    const vista = huella(siete, 'trio')
    const h = montarEquipos(siete)
    enLaBase = siete.map((x) => (x.id === '4' ? { ...x, status: 'withdrawn' } : x))
    await act(async () => { await h.result.current.armarGrupos({ ...de2, propuesta: { huella: vista, eleccion: 'trio' } }) })
    expect(db.createGroups).not.toHaveBeenCalled()
    expect(db.addPlayersToGroups).not.toHaveBeenCalled()
    expect(showWarning).toHaveBeenCalledWith('La lista cambió', 'Revísala antes de usar los equipos.')
    expect(fetchPlayers).toHaveBeenCalledTimes(1)
  })

  it('trío con un % personalizado de parejas: se arma y avisa que falta su HCP a mano', async () => {
    const pers = { size: 2, handicap: { modo: 'personalizado', porcentajes: [40, 10] } }
    const h = montarEquipos(siete, pers)
    const vista = huellaDeLosEquipos(propuestaDeEquipos(siete as never[], [], torneo(pers) as never, { tamano: 2, unidad: 'pareja', horario, eleccion: 'trio' }))
    await act(async () => { await h.result.current.armarGrupos({ ...de2, propuesta: { huella: vista, eleccion: 'trio' } }) })
    expect(db.addPlayersToGroups).toHaveBeenCalled()
    expect(showWarning).toHaveBeenCalledWith('Falta el HCP del equipo', expect.stringContaining('ahora es de 3'))
  })

  const fila = (id: string, orden: number, ids: string[], hcp: number | null = null): Fila => ({
    id, name: `Pareja ${orden + 1}`, tee_time: null, sort_order: orden, ronda_libre_id: null, anotador_user_id: null, handicap_comite: hcp,
    tournament_group_players: ids.map((pid) => ({ id: `f-${pid}`, player_id: pid })),
  })

  it('2 parejas armadas + 3 que llegan tarde: el tercero va a la más débil de TODAS (una ya armada) y su HCP a mano se borra', async () => {
    // Pareja 2 (20 + 18) es más débil que la nueva (8 + 15): la regla mira todas las completas, no solo las propuestas.
    const ps = [inscrito('1', 2), inscrito('2', 6), inscrito('3', 20), inscrito('4', 18), inscrito('5', 8), inscrito('6', 15), inscrito('7', 12)]
    filas = [fila('g1', 0, ['1', '2'], 5), fila('g2', 1, ['3', '4'], 7)]
    const h = montarEquipos(ps)
    const vista = huella(ps, 'trio')
    await act(async () => { await h.result.current.armarGrupos({ ...de2, propuesta: { huella: vista, eleccion: 'trio' } }) })
    const entradas = (db.addPlayersToGroups.mock.calls[0] as unknown[])[1] as Array<{ groupId: string; playerId: string }>
    expect(entradas).toContainEqual({ groupId: 'g2', playerId: '7' })
    expect(entradas.filter((e) => e.groupId !== 'g2').map((e) => e.playerId)).toEqual(['5', '6'])
    // Solo la pareja que cambió pierde el HCP fijado a mano; la otra no se toca.
    expect(db.limpiarHandicapDelComite).toHaveBeenCalledWith(expect.anything(), ['g2'])
    expect(showWarning).toHaveBeenCalledWith('Revisa el HCP del equipo', expect.stringContaining('Pareja 2 ahora es de 3'))
    // La Pareja 2 ya estaba armada: no se cuenta como recién armada; se dice que el tercero se suma.
    expect(showSuccess).toHaveBeenCalledWith('Equipos armados', '1 pareja armada, con hora de salida. Jugador 7 se suma a Pareja 2.')
  })

  it('el HCP a mano se borra apenas entran los jugadores, antes de horas y anotadores: si eso falla, igual quedó borrado', async () => {
    const ps = [inscrito('1', 2), inscrito('2', 6), inscrito('3', 20), inscrito('4', 18), inscrito('5', 8), inscrito('6', 15), inscrito('7', 12)]
    filas = [fila('g1', 0, ['1', '2'], 5), fila('g2', 1, ['3', '4'], 7)]
    db.escribirHorasDeSalida.mockRejectedValueOnce(new Error('red'))
    const h = montarEquipos(ps)
    await act(async () => { await h.result.current.armarGrupos({ ...de2, propuesta: { huella: huella(ps, 'trio'), eleccion: 'trio' } }) })
    expect(db.limpiarHandicapDelComite).toHaveBeenCalledWith(expect.anything(), ['g2'])
    expect(db.limpiarHandicapDelComite.mock.invocationCallOrder[0]).toBeLessThan(db.escribirHorasDeSalida.mock.invocationCallOrder[0])
    expect(showSuccess).not.toHaveBeenCalled()
    expect(showWarning).toHaveBeenCalledWith('Parejas sin salida completa', '1 pareja armada. Jugador 7 se suma a Pareja 2. Falta alguna hora o quién anota.')
  })

  it('si no se puede borrar el HCP viejo (personalizado): solo el error, sin el aviso del trío que lo contradiría', async () => {
    const pers = { size: 2, handicap: { modo: 'personalizado', porcentajes: [40, 10] } }
    const ps = [inscrito('1', 2), inscrito('2', 6), inscrito('3', 20), inscrito('4', 18), inscrito('5', 8), inscrito('6', 15), inscrito('7', 12)]
    filas = [fila('g1', 0, ['1', '2']), fila('g2', 1, ['3', '4'], 7)]
    db.limpiarHandicapDelComite.mockRejectedValueOnce(new Error('red'))
    const h = montarEquipos(ps, pers)
    const vista = huellaDeLosEquipos(propuestaDeEquipos(ps as never[], filas.map((f) => grupoDelPanel(f as never, ps as never[])), torneo(pers) as never, { tamano: 2, unidad: 'pareja', horario, eleccion: 'trio' }))
    await act(async () => { await h.result.current.armarGrupos({ ...de2, propuesta: { huella: vista, eleccion: 'trio' } }) })
    expect(db.addPlayersToGroups).toHaveBeenCalled()
    expect(showError).toHaveBeenCalledWith('Falta borrar el HCP del equipo', expect.stringContaining('Pareja 2'))
    expect(showWarning).not.toHaveBeenCalledWith('Falta el HCP del equipo', expect.anything())
  })

  it('si falla el borrado del HCP de OTRO grupo (personalizado): el error de ese y el aviso del trío igual', async () => {
    const pers = { size: 2, handicap: { modo: 'personalizado', porcentajes: [40, 10] } }
    const ps = [inscrito('1', 2), inscrito('2', 6), inscrito('3', 20), inscrito('4', 18), inscrito('5', 8), inscrito('6', 15), inscrito('7', 12)]
    // Pareja 3 está vacía con un HCP a mano viejo: se reutiliza para 5 y 6. El trío cae en Pareja 2, que no tenía HCP.
    filas = [fila('g1', 0, ['1', '2']), fila('g2', 1, ['3', '4']), fila('g3', 2, [], 5)]
    db.limpiarHandicapDelComite.mockRejectedValueOnce(new Error('red'))
    const h = montarEquipos(ps, pers)
    const vista = huellaDeLosEquipos(propuestaDeEquipos(ps as never[], filas.map((f) => grupoDelPanel(f as never, ps as never[])), torneo(pers) as never, { tamano: 2, unidad: 'pareja', horario, eleccion: 'trio' }))
    await act(async () => { await h.result.current.armarGrupos({ ...de2, propuesta: { huella: vista, eleccion: 'trio' } }) })
    expect(db.limpiarHandicapDelComite).toHaveBeenCalledWith(expect.anything(), ['g3'])
    expect(showError).toHaveBeenCalledWith('Falta borrar el HCP del equipo', expect.stringContaining('Pareja 3'))
    expect(showWarning).toHaveBeenCalledWith('Falta el HCP del equipo', expect.stringContaining('Pareja 2'))
  })

  it('un grupo vacío que se reutiliza con un HCP a mano viejo: se limpia sin avisar (no había equipo que revisar)', async () => {
    const cuatro = siete.slice(0, 4)
    filas = [fila('g0', 0, [], 9)]
    const h = montarEquipos(cuatro)
    await act(async () => { await h.result.current.armarGrupos({ ...de2, propuesta: { huella: huella(cuatro, null), eleccion: null } }) })
    expect(db.limpiarHandicapDelComite).toHaveBeenCalledWith(expect.anything(), ['g0'])
    expect(showWarning).not.toHaveBeenCalledWith('Revisa el HCP del equipo', expect.anything())
  })

  it('dice lo que quedó: «Equipos armados» si todo salió; si faltó una hora o un anotador, lo avisa (no es un éxito)', async () => {
    const seis = siete.slice(0, 6)
    const h = montarEquipos(seis)
    await act(async () => { await h.result.current.armarGrupos({ ...de2, propuesta: { huella: huella(seis, null), eleccion: null } }) })
    expect(showSuccess).toHaveBeenCalledWith('Equipos armados', '3 parejas armadas, con hora de salida.')
    showSuccess.mockClear()
    // Una pareja que ya estaba sin hora: se le escribe la suya y esa escritura falla. Las parejas nuevas quedan igual.
    filas = [fila('g0', 0, ['1', '2'])]
    db.escribirHorasDeSalida.mockRejectedValueOnce(new Error('red'))
    const h2 = montarEquipos(seis)
    await act(async () => { await h2.result.current.armarGrupos({ ...de2, propuesta: { huella: huella(seis, null), eleccion: null } }) })
    expect(showSuccess).not.toHaveBeenCalledWith('Equipos armados', expect.anything())
    expect(showWarning).toHaveBeenCalledWith('Parejas sin salida completa', '2 parejas armadas. Falta alguna hora o quién anota.')
  })
})
