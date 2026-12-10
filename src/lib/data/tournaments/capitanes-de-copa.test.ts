import { describe, it, expect } from 'vitest'
import { esCapitanDeSuEquipo, escribirCapitanDeEquipo, leerCapitanesDeLaCopa, leerEquiposConCapitan } from './capitanes-de-copa'

type Resp = { data: unknown; error: unknown }
/** Cliente falso: cada `from(tabla)` consume la siguiente respuesta de esa tabla y anota lo pedido. */
function cliente(respuestas: Record<string, Resp[]>) {
  const pedidos: Array<{ tabla: string; select?: string; update?: unknown; eq: Array<[string, unknown]> }> = []
  const from = (tabla: string) => {
    const pedido: (typeof pedidos)[number] = { tabla, eq: [] }
    pedidos.push(pedido)
    const resp = () => respuestas[tabla].shift()!
    const cadena: Record<string, unknown> = {
      select: (c: string) => { pedido.select = c; return cadena },
      update: (u: unknown) => { pedido.update = u; return cadena },
      eq: (k: string, v: unknown) => { pedido.eq.push([k, v]); return cadena },
      order: () => cadena,
      then: (ok: (r: Resp) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(resp()).then(ok, ko),
    }
    return cadena
  }
  return { cliente: { from } as never, pedidos }
}

describe('leerCapitanesDeLaCopa', () => {
  it('categoría → capitán, sin las que no tienen', async () => {
    const { cliente: c } = cliente({ categories: [{ data: [{ id: 'j', capitan_player_id: null }, { id: 's', capitan_player_id: 'p9' }], error: null }] })
    expect(Object.fromEntries(await leerCapitanesDeLaCopa(c, 't1'))).toEqual({ s: 'p9' })
  })
  it('sin la migración (42703) → sin capitanes; otro error LANZA', async () => {
    expect((await leerCapitanesDeLaCopa(cliente({ categories: [{ data: null, error: { code: '42703' } }] }).cliente, 't1')).size).toBe(0)
    await expect(leerCapitanesDeLaCopa(cliente({ categories: [{ data: null, error: { code: '57014' } }] }).cliente, 't1')).rejects.toMatchObject({ code: '57014' })
  })
})

describe('esCapitanDeSuEquipo', () => {
  const capitanes = new Map([['s', 'p9']])
  it('solo el designado, y solo mientras siga en ese equipo', () => {
    expect(esCapitanDeSuEquipo(capitanes, 'p9', 's')).toBe(true)
    expect(esCapitanDeSuEquipo(capitanes, 'p9', 'j')).toBe(false)
    expect(esCapitanDeSuEquipo(capitanes, 'p1', 's')).toBe(false)
    expect(esCapitanDeSuEquipo(capitanes, undefined, 's')).toBe(false)
  })
})

describe('leerEquiposConCapitan', () => {
  const inscritos = {
    data: [
      { id: 'p1', player_name: 'Ana', category_id: 'j', status: 'approved' },
      { id: 'p2', player_name: 'Beto', category_id: 's', status: 'approved' },
      { id: 'p3', player_name: 'Caro', category_id: 's', status: 'rejected' },
      { id: 'p4', player_name: 'Dani', category_id: 'j', status: 'approved' },
    ],
    error: null,
  }
  it('equipos en el orden de la copa (por nombre), solo aprobados; un capitán que ya no está en el equipo no cuenta', async () => {
    const { cliente: c } = cliente({
      categories: [{ data: [{ id: 's', name: 'Senior', capitan_player_id: 'p2' }, { id: 'j', name: 'Junior', capitan_player_id: 'p2' }], error: null }],
      players: [inscritos],
    })
    expect(await leerEquiposConCapitan(c, 't1')).toEqual({
      disponible: true,
      equipos: [
        { id: 'j', nombre: 'Junior', capitanId: null, jugadores: [{ id: 'p1', nombre: 'Ana' }, { id: 'p4', nombre: 'Dani' }] },
        { id: 's', nombre: 'Senior', capitanId: 'p2', jugadores: [{ id: 'p2', nombre: 'Beto' }] },
      ],
    })
  })
  it('mismo predicado que el tablero: el designado no se filtra por estado de inscripción (sigue en la lista)', async () => {
    const { cliente: c } = cliente({
      categories: [{ data: [{ id: 's', name: 'Senior', capitan_player_id: 'p3' }], error: null }],
      players: [inscritos],
    })
    const [senior] = (await leerEquiposConCapitan(c, 't1')).equipos
    expect(senior.capitanId).toBe('p3')
    expect(senior.jugadores).toEqual([{ id: 'p2', nombre: 'Beto' }, { id: 'p3', nombre: 'Caro' }])
  })
  it('el inscrito con cuenta sale con el nombre de su perfil (no en blanco), y la lista va por nombre', async () => {
    const { cliente: c, pedidos } = cliente({
      categories: [{ data: [{ id: 'j', name: 'Junior', capitan_player_id: null }], error: null }],
      players: [{ data: [
        { id: 'p7', player_name: null, category_id: 'j', status: 'approved', profiles: { name: 'Tomás Lamarca' } },
        { id: 'p8', player_name: 'Martín (invitado)', category_id: 'j', status: 'approved', profiles: null },
        { id: 'p9', player_name: 'tomi', category_id: 'j', status: 'approved', profiles: { name: 'Benja Ross' } },
      ], error: null }],
    })
    const [junior] = (await leerEquiposConCapitan(c, 't1')).equipos
    expect(junior.jugadores).toEqual([
      { id: 'p9', nombre: 'Benja Ross' },
      { id: 'p8', nombre: 'Martín (invitado)' },
      { id: 'p7', nombre: 'Tomás Lamarca' },
    ])
    expect(pedidos.find((p) => p.tabla === 'players')?.select).toContain('profiles(name)')
  })
  it('sin la migración: los equipos sin capitán y no disponible', async () => {
    const { cliente: c, pedidos } = cliente({
      categories: [{ data: null, error: { code: 'PGRST204' } }, { data: [{ id: 'j', name: 'Junior' }], error: null }],
      players: [inscritos],
    })
    const r = await leerEquiposConCapitan(c, 't1')
    expect(r.disponible).toBe(false)
    expect(r.equipos[0]).toMatchObject({ id: 'j', capitanId: null })
    expect(pedidos.filter((p) => p.tabla === 'categories')[1].select).toBe('id, name')
  })
})

describe('escribirCapitanDeEquipo', () => {
  it('UPDATE de la categoría dentro del torneo; null quita el capitán', async () => {
    const { cliente: c, pedidos } = cliente({ categories: [{ data: [{ id: 's' }], error: null }, { data: [{ id: 's' }], error: null }] })
    expect(await escribirCapitanDeEquipo(c, 't1', 's', 'p2')).toEqual({ ok: true })
    expect(pedidos[0]).toMatchObject({ update: { capitan_player_id: 'p2' }, eq: [['id', 's'], ['tournament_id', 't1']] })
    expect(await escribirCapitanDeEquipo(c, 't1', 's', null)).toEqual({ ok: true })
    expect(pedidos[1].update).toEqual({ capitan_player_id: null })
  })
  it('rechazos: sin columna, jugador de otro equipo (guarda), categoría ajena; otro error LANZA', async () => {
    const con = (r: Resp) => cliente({ categories: [r] }).cliente
    expect(await escribirCapitanDeEquipo(con({ data: null, error: { code: '42703' } }), 't1', 's', 'p1')).toEqual({ ok: false, motivo: 'sin_columna' })
    expect(await escribirCapitanDeEquipo(con({ data: null, error: { code: 'P0001', hint: 'capitan_fuera_del_equipo' } }), 't1', 's', 'p1'))
      .toEqual({ ok: false, motivo: 'fuera_del_equipo' })
    expect(await escribirCapitanDeEquipo(con({ data: [], error: null }), 't1', 's', 'p1')).toEqual({ ok: false, motivo: 'no_encontrado' })
    await expect(escribirCapitanDeEquipo(con({ data: null, error: { code: '57014' } }), 't1', 's', 'p1')).rejects.toMatchObject({ code: '57014' })
  })
})
