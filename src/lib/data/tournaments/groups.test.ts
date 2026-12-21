import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  GROUPS_SELECT,
  listGroups,
  createGroup,
  deleteGroup,
  setGroupTeeTime,
  setGroupsAnotador,
  limpiarHandicapDelComite,
  assignPlayerToGroup,
  teeTimeDesdeHoraLocal,
  diaDeLasSalidas,
  escribirHorasDeSalida,
  quedaronHorasAMedias,
  ErrorAlEscribirHoras,
} from './groups'
import { horaDeSalidaEnChile, hoyEnChile as hoyEnChileReal } from '@/lib/fecha-chile'

const mockFrom = vi.fn()
const mockSupabase = { from: mockFrom } as unknown as Parameters<typeof listGroups>[0]
beforeEach(() => { mockFrom.mockReset() })

describe('diaDeLasSalidas (revisión #1075)', () => {
  it('toma el día de la salida más tardía, no el de date_start ni el del primer grupo con hora', () => {
    const grupos = [
      { id: 'a', tee_time: '2026-12-11T11:00:00+00:00' },
      { id: 'b', tee_time: null },
      { id: 'c', tee_time: '2026-12-12T15:00:00+00:00' },
    ]
    expect(diaDeLasSalidas(grupos, '2026-12-01')).toBe('2026-12-12')
  })
  it('días mezclados: una hora que ya existe se une a ESA salida, aunque no sea la del día más tardío (2ª vuelta #1075)', () => {
    // «Generar horarios» cortado a medias: Match 1-2 quedaron el 11-dic y Match 3 el 12-dic.
    const grupos = [
      { id: 'm1', tee_time: '2026-12-11T11:10:00+00:00' }, // 08:10 del 11
      { id: 'm2', tee_time: '2026-12-11T11:20:00+00:00' }, // 08:20 del 11
      { id: 'm3', tee_time: '2026-12-12T11:00:00+00:00' }, // 08:00 del 12
    ]
    expect(diaDeLasSalidas(grupos, '2026-12-12', undefined, '08:10')).toBe('2026-12-11')
    expect(diaDeLasSalidas(grupos, '2026-12-12', undefined, '8:20')).toBe('2026-12-11')
    // Una hora que nadie tiene: el día más tardío. El propio grupo no cuenta.
    expect(diaDeLasSalidas(grupos, '2026-12-01', undefined, '09:00')).toBe('2026-12-12')
    expect(diaDeLasSalidas(grupos, '2026-12-01', 'm1', '08:10')).toBe('2026-12-12')
    // Dos grupos a esa hora en días distintos: el más tardío de ellos.
    expect(diaDeLasSalidas([...grupos, { id: 'm4', tee_time: '2026-12-12T11:10:00+00:00' }], null, undefined, '08:10')).toBe('2026-12-12')
  })

  it('el grupo que se está cambiando no cuenta', () => {
    const grupos = [{ id: 'a', tee_time: '2026-12-11T11:00:00+00:00' }, { id: 'c', tee_time: '2026-12-12T15:00:00+00:00' }]
    expect(diaDeLasSalidas(grupos, '2026-12-01', 'c')).toBe('2026-12-11')
  })
  it('sin salidas con fecha: date_start; sin date_start: hoy en Chile', () => {
    expect(diaDeLasSalidas([{ id: 'a', tee_time: null }], '2026-12-12')).toBe('2026-12-12')
    expect(diaDeLasSalidas([], null)).toBe(hoyEnChileReal())
  })
  it('a las 23:30 de Chile es todavía ese día (no el UTC)', () => {
    expect(diaDeLasSalidas([{ id: 'a', tee_time: '2026-12-13T02:30:00+00:00' }], null)).toBe('2026-12-12')
  })
})

describe('GROUPS_SELECT', () => {
  it('incluye el id de la membresía (key de lista en la UI)', () => {
    expect(GROUPS_SELECT).toContain('tournament_group_players(id, player_id, jugador_ronda_id)')
  })
})

describe('listGroups', () => {
  it('lista grupos del torneo en el orden del panel: sort_order y, si se repite, el id', async () => {
    const select = vi.fn().mockReturnThis()
    const eq = vi.fn().mockReturnThis()
    const resultado = { data: [{ id: 'g1', name: 'Grupo 1' }], error: null }
    const order = vi.fn().mockReturnValueOnce({ order: (...a: unknown[]) => (order(...a), Promise.resolve(resultado)) })
    mockFrom.mockReturnValue({ select, eq, order })
    const out = await listGroups(mockSupabase, 't1')
    expect(mockFrom).toHaveBeenCalledWith('tournament_groups')
    expect(select).toHaveBeenCalledWith(GROUPS_SELECT)
    expect(eq).toHaveBeenCalledWith('tournament_id', 't1')
    expect(order.mock.calls).toEqual([['sort_order'], ['id']])
    expect(out).toEqual([{ id: 'g1', name: 'Grupo 1' }])
  })

  it('propaga el error del select', async () => {
    const order = vi.fn().mockReturnValue({ order: () => Promise.resolve({ data: null, error: { message: 'boom' } }) })
    mockFrom.mockReturnValue({ select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order })
    await expect(listGroups(mockSupabase, 't1')).rejects.toThrow('boom')
  })
})

describe('createGroup', () => {
  it('inserta tournament_id, name, tee_time, sort_order (mapea camelCase → snake)', async () => {
    const insert = vi.fn().mockResolvedValue({ error: null })
    mockFrom.mockReturnValue({ insert })
    await createGroup(mockSupabase, { tournamentId: 't1', name: 'Grupo A', teeTime: '2026-01-01T08:00:00', sortOrder: 2 })
    expect(mockFrom).toHaveBeenCalledWith('tournament_groups')
    expect(insert).toHaveBeenCalledWith({
      tournament_id: 't1',
      name: 'Grupo A',
      tee_time: '2026-01-01T08:00:00',
      sort_order: 2,
    })
  })
})

describe('deleteGroup', () => {
  it('elimina por id', async () => {
    const eq = vi.fn().mockResolvedValue({ error: null })
    const del = vi.fn().mockReturnValue({ eq })
    mockFrom.mockReturnValue({ delete: del })
    await deleteGroup(mockSupabase, 'g1')
    expect(mockFrom).toHaveBeenCalledWith('tournament_groups')
    expect(eq).toHaveBeenCalledWith('id', 'g1')
  })
})

describe('setGroupTeeTime', () => {
  const montar = (filas: Array<{ id: string }>) => {
    const select = vi.fn().mockResolvedValue({ data: filas, error: null })
    const eq = vi.fn().mockReturnValue({ select })
    const update = vi.fn().mockReturnValue({ eq })
    mockFrom.mockReturnValue({ update })
    return { update, eq }
  }

  it('actualiza tee_time del grupo por id', async () => {
    const { update, eq } = montar([{ id: 'g1' }])
    await setGroupTeeTime(mockSupabase, 'g1', '2026-01-01T09:10:00')
    expect(update).toHaveBeenCalledWith({ tee_time: '2026-01-01T09:10:00' })
    expect(eq).toHaveBeenCalledWith('id', 'g1')
  })

  it('si no tocó ninguna fila (sin permiso) no lo da por guardado', async () => {
    montar([])
    await expect(setGroupTeeTime(mockSupabase, 'g1', '2026-01-01T09:10:00')).rejects.toThrow('No se guardó la hora de salida.')
  })
})

describe('escribirHorasDeSalida', () => {
  it('se corta en el 2º: dice cuántas quedaron escritas (horarios a medias); si falla el 1º, no quedaron a medias', async () => {
    let n = 0
    const update = vi.fn(() => ({ eq: () => ({ select: async () => (++n === 2 ? { data: null, error: { message: 'sin señal' } } : { data: [{ id: 'x' }], error: null }) }) }))
    mockFrom.mockReturnValue({ update })
    const e = await escribirHorasDeSalida(mockSupabase, ['a', 'b', 'c'], ['2026-12-11', '2026-12-12', '2026-12-12'], ['08:00', '08:00', '08:10']).catch((x) => x)
    expect(e).toBeInstanceOf(ErrorAlEscribirHoras)
    expect(e.escritas).toBe(1)
    expect(quedaronHorasAMedias(e)).toBe(true)
    // Cada grupo con su día.
    expect(update).toHaveBeenNthCalledWith(1, { tee_time: teeTimeDesdeHoraLocal('2026-12-11', '08:00') })
    expect(update).toHaveBeenNthCalledWith(2, { tee_time: teeTimeDesdeHoraLocal('2026-12-12', '08:00') })
    expect(quedaronHorasAMedias(new ErrorAlEscribirHoras(0, new Error('x')))).toBe(false)
    expect(quedaronHorasAMedias(new Error('x'))).toBe(false)
  })
})

describe('setGroupsAnotador', () => {
  const montar = (filas: Array<{ id: string }>) => {
    const select = vi.fn().mockResolvedValue({ data: filas, error: null })
    const is = vi.fn().mockReturnValue({ select })
    const inn = vi.fn().mockReturnValue({ is })
    const update = vi.fn().mockReturnValue({ in: inn })
    mockFrom.mockReturnValue({ update })
    return { update, inn, is }
  }

  it('pone el anotador en esos grupos, solo si todavía no tienen tarjeta', async () => {
    const { update, inn, is } = montar([{ id: 'g1' }, { id: 'g2' }])
    await setGroupsAnotador(mockSupabase, ['g1', 'g2'], 'u-a')
    expect(update).toHaveBeenCalledWith({ anotador_user_id: 'u-a' })
    expect(inn).toHaveBeenCalledWith('id', ['g1', 'g2'])
    expect(is).toHaveBeenCalledWith('ronda_libre_id', null)
  })

  it('sin grupos no llama a la base; sin filas tocadas no lo da por guardado', async () => {
    await setGroupsAnotador(mockSupabase, [], 'u-a')
    expect(mockFrom).not.toHaveBeenCalled()
    montar([])
    await expect(setGroupsAnotador(mockSupabase, ['g1'], null)).rejects.toThrow('No se guardó el anotador.')
  })
})

describe('limpiarHandicapDelComite', () => {
  const montar = (filas: Array<{ id: string }>) => {
    const select = vi.fn().mockResolvedValue({ data: filas, error: null })
    const is = vi.fn().mockReturnValue({ select })
    const inn = vi.fn().mockReturnValue({ is })
    const update = vi.fn().mockReturnValue({ in: inn })
    mockFrom.mockReturnValue({ update })
    return { update, inn, is }
  }

  it('pone handicap_comite en null en esos grupos, solo antes del inicio', async () => {
    const { update, inn, is } = montar([{ id: 'g1' }])
    await limpiarHandicapDelComite(mockSupabase, ['g1'])
    expect(update).toHaveBeenCalledWith({ handicap_comite: null })
    expect(inn).toHaveBeenCalledWith('id', ['g1'])
    expect(is).toHaveBeenCalledWith('ronda_libre_id', null)
  })

  it('si RLS o un grupo iniciado dejan filas sin tocar, no lo da por borrado', async () => {
    montar([{ id: 'g1' }])
    await expect(limpiarHandicapDelComite(mockSupabase, ['g1', 'g2'])).rejects.toThrow('No se borró el HCP de pareja.')
  })
})

describe('assignPlayerToGroup', () => {
  it('con groupId: saca de TODO grupo previo (por player_id) y luego inserta en el elegido', async () => {
    const delEq = vi.fn().mockResolvedValue({ error: null })
    const del = vi.fn().mockReturnValue({ eq: delEq })
    const insert = vi.fn().mockResolvedValue({ error: null })
    mockFrom.mockReturnValue({ delete: del, insert })
    await assignPlayerToGroup(mockSupabase, 'p1', 'g1')
    expect(mockFrom).toHaveBeenCalledWith('tournament_group_players')
    expect(delEq).toHaveBeenCalledWith('player_id', 'p1')
    expect(insert).toHaveBeenCalledWith({ group_id: 'g1', player_id: 'p1' })
  })

  it('con groupId null: sólo saca del grupo, no inserta', async () => {
    const delEq = vi.fn().mockResolvedValue({ error: null })
    const del = vi.fn().mockReturnValue({ eq: delEq })
    const insert = vi.fn()
    mockFrom.mockReturnValue({ delete: del, insert })
    await assignPlayerToGroup(mockSupabase, 'p1', null)
    expect(delEq).toHaveBeenCalledWith('player_id', 'p1')
    expect(insert).not.toHaveBeenCalled()
  })

  it('un duplicado en el insert NO es error (jugador ya está donde se pidió)', async () => {
    const del = vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) })
    const insert = vi.fn().mockResolvedValue({ error: { message: 'duplicate key value violates unique constraint' } })
    mockFrom.mockReturnValue({ delete: del, insert })
    await expect(assignPlayerToGroup(mockSupabase, 'p1', 'g1')).resolves.toBeUndefined()
  })

  it('un error real del insert SÍ se propaga', async () => {
    const del = vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) })
    const insert = vi.fn().mockResolvedValue({ error: { message: 'permission denied' } })
    mockFrom.mockReturnValue({ delete: del, insert })
    await expect(assignPlayerToGroup(mockSupabase, 'p1', 'g1')).rejects.toThrow('permission denied')
  })

  it('un error del delete SÍ se propaga (no intenta insertar)', async () => {
    const insert = vi.fn()
    const del = vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: { message: 'rls denied' } }) })
    mockFrom.mockReturnValue({ delete: del, insert })
    await expect(assignPlayerToGroup(mockSupabase, 'p1', 'g1')).rejects.toThrow('rls denied')
    expect(insert).not.toHaveBeenCalled()
  })
})

describe('teeTimeDesdeHoraLocal', () => {
  // Regresión 03-nov-2026: el organizador creaba un grupo a las 08:10 (Chile) y la hoja de salida
  // decía 05:10. Se mandaba "YYYY-MM-DDTHH:MM:00" sin zona y Postgres lo tomaba como UTC.
  it('devuelve un instante con zona explícita (Z), nunca un literal sin zona', () => {
    expect(teeTimeDesdeHoraLocal('2026-12-20', '08:10')).toMatch(/Z$/)
  })

  it('interpreta la hora como hora de Chile, sea cual sea la zona del navegador', () => {
    // Diciembre: Chile en horario de verano (UTC-3). Junio: UTC-4.
    expect(teeTimeDesdeHoraLocal('2026-12-10', '08:10')).toBe('2026-12-10T11:10:00.000Z')
    expect(teeTimeDesdeHoraLocal('2026-06-10', '08:10')).toBe('2026-06-10T12:10:00.000Z')
  })

  it('ida y vuelta con la lectura: escribe 08:10 y se lee 08:10', () => {
    expect(horaDeSalidaEnChile(teeTimeDesdeHoraLocal('2026-12-10', '08:10'))).toBe('08:10')
    expect(horaDeSalidaEnChile(teeTimeDesdeHoraLocal('2026-12-10', '7:50'))).toBe('07:50')
  })

  it('rechaza una hora inválida en vez de guardar basura', () => {
    expect(() => teeTimeDesdeHoraLocal('2026-12-20', '25:99')).toThrow(/inválida/)
    expect(() => teeTimeDesdeHoraLocal('20-12-2026', '08:10')).toThrow(/inválida/)
  })
})

describe('esErrorGruposFijos (#810)', () => {
  it('reconoce el error de los triggers grupos_fijos_* y nada más', async () => {
    const { esErrorGruposFijos } = await import('./groups')
    expect(esErrorGruposFijos(new Error('El torneo ya empezó: los grupos quedan fijos'))).toBe(true)
    expect(esErrorGruposFijos(new Error('El torneo ya empezó: retira al jugador con WD'))).toBe(true)
    expect(esErrorGruposFijos(new Error('violates foreign key constraint'))).toBe(false)
    expect(esErrorGruposFijos(null)).toBe(false)
  })
})
