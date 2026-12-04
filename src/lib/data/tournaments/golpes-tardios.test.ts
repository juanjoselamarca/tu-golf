import { describe, it, expect, vi, beforeEach } from 'vitest'

const captureError = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))

import { enviosTardios, leerGolpesTardios, resolverGolpesTardios, textoDeGolpes } from './golpes-tardios'

const SESION = 'Tu sesión venció. Inicia sesión y vuelve a intentarlo.'

function cliente(respuesta: { data?: unknown; error?: { code: string; details?: string; hint?: string } | null } | 'lanza') {
  const rpc = vi.fn(() => {
    if (respuesta === 'lanza') return Promise.reject(new Error('fetch failed'))
    return Promise.resolve({ data: respuesta.data ?? null, error: respuesta.error ?? null })
  })
  return { rpc } as never as { rpc: typeof rpc }
}

const fila = (o: Partial<Record<string, unknown>>) => ({
  grupo_id: 'g2', grupo_nombre: 'Salida 2', ronda_id: 'r1', ronda_estado: 'en_curso',
  jugador_id: 'j-ross', equipo_id: null, nombre: 'Ross', hoyo: 5, golpes: 4, golpes_actuales: 5,
  de_user_id: 'u-diego', de_nombre: 'Diego', llego_at: '2026-12-10T14:00:00Z', ...o,
})
const TARJETAS = [
  { ronda_id: 'r1', tipo: 'jugador', id: 'j-perez', nombre: 'Pérez', scores: { 5: 4 } },
  { ronda_id: 'r1', tipo: 'jugador', id: 'j-ross', nombre: 'Ross', scores: { 5: 5 } },
]

beforeEach(() => captureError.mockClear())

describe('enviosTardios', () => {
  it('arma la hoja del diseño: el hoyo completo, «Ahora» contra «Llegó»', () => {
    const [e, ...resto] = enviosTardios([
      fila({}),
      fila({ jugador_id: 'j-perez', nombre: 'Pérez', hoyo: 6, golpes: 4, golpes_actuales: null, llego_at: '2026-12-10T14:05:00Z' }),
      fila({ hoyo: 6, golpes: 3, golpes_actuales: null }),
    ] as never, TARJETAS as never)
    expect(resto).toEqual([])
    expect(e).toMatchObject({
      clave: 'r1:u-diego', rondaId: 'r1', grupoId: 'g2', grupoNombre: 'Salida 2', deUserId: 'u-diego', deNombre: 'Diego',
      tarjetaEnCurso: true, llegoAt: '2026-12-10T14:05:00Z',
    })
    expect(e.hoyos).toEqual([
      {
        hoyo: 5,
        ahora: [{ nombre: 'Pérez', golpes: 4, cambia: false }, { nombre: 'Ross', golpes: 5, cambia: false }],
        llego: [{ nombre: 'Pérez', golpes: 4, cambia: false }, { nombre: 'Ross', golpes: 4, cambia: true }],
      },
      {
        hoyo: 6,
        ahora: [{ nombre: 'Pérez', golpes: null, cambia: false }, { nombre: 'Ross', golpes: null, cambia: false }],
        llego: [{ nombre: 'Pérez', golpes: 4, cambia: true }, { nombre: 'Ross', golpes: 3, cambia: true }],
      },
    ])
  })

  it('separa por tarjeta y por teléfono', () => {
    const envios = enviosTardios([
      fila({}), fila({ de_user_id: 'u-otro', de_nombre: null }), fila({ ronda_id: 'r2', grupo_id: 'g3' }),
    ] as never, TARJETAS as never)
    expect(envios.map(e => e.clave)).toEqual(['r1:u-diego', 'r1:u-otro', 'r2:u-diego'])
  })

  it('en una tarjeta de equipos muestra los equipos, no los jugadores', () => {
    const [e] = enviosTardios([
      fila({ jugador_id: null, equipo_id: 'eq1', nombre: 'Pareja', hoyo: 3, golpes: 4, golpes_actuales: null }),
    ] as never, [...TARJETAS, { ronda_id: 'r1', tipo: 'equipo', id: 'eq1', nombre: 'Pareja', scores: {} }] as never)
    expect(e.hoyos[0].llego).toEqual([{ nombre: 'Pareja', golpes: 4, cambia: true }])
  })

  it('tarjeta cerrada: tarjetaEnCurso false', () => {
    const [e] = enviosTardios([fila({ ronda_estado: 'finalizada' })] as never, TARJETAS as never)
    expect(e.tarjetaEnCurso).toBe(false)
  })

  it('sin las filas de la tarjeta, muestra al menos las que llegaron', () => {
    const [e] = enviosTardios([fila({})] as never, [])
    expect(e.hoyos[0]).toEqual({
      hoyo: 5, ahora: [{ nombre: 'Ross', golpes: 5, cambia: false }], llego: [{ nombre: 'Ross', golpes: 4, cambia: true }],
    })
  })
})

describe('textoDeGolpes', () => {
  it('vacío, golpes y CONCEDE', () => {
    expect(textoDeGolpes(null)).toBe('–')
    expect(textoDeGolpes(4)).toBe('4')
    expect(textoDeGolpes(-1)).toBe('concede')
  })
})

describe('leerGolpesTardios', () => {
  it('llama a la RPC con el torneo y arma los envíos', async () => {
    const c = cliente({ data: { filas: [fila({})], tarjetas: TARJETAS } })
    const r = await leerGolpesTardios(c as never, 't1')
    expect(c.rpc).toHaveBeenCalledWith('golpes_tardios_del_torneo', { p_tournament_id: 't1' })
    expect(r.estado === 'ok' && r.envios.map(e => e.clave)).toEqual(['r1:u-diego'])
    expect(captureError).not.toHaveBeenCalled()
  })

  it('sin tardíos: lista vacía', async () => {
    expect(await leerGolpesTardios(cliente({ data: { filas: [], tarjetas: [] } }) as never, 't1')).toEqual({ estado: 'ok', envios: [] })
  })

  it('migración sin aplicar (PGRST202): no disponible, reportado como error', async () => {
    const r = await leerGolpesTardios(cliente({ error: { code: 'PGRST202' } }) as never, 't1')
    expect(r).toMatchObject({ estado: 'error', motivo: 'no_disponible' })
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ level: 'error' }))
  })

  it('no es el organizador → sin_permiso', async () => {
    const r = await leerGolpesTardios(cliente({ error: { code: 'P0003', details: 'solo el organizador' } }) as never, 't1')
    expect(r).toMatchObject({ estado: 'error', motivo: 'sin_permiso' })
  })

  it('sin red → sin_respuesta', async () => {
    expect(await leerGolpesTardios(cliente('lanza') as never, 't1')).toMatchObject({ estado: 'error', motivo: 'sin_respuesta' })
    expect(captureError).toHaveBeenCalledTimes(1)
  })

  it('respuesta con otra forma → sin_respuesta y a captureError', async () => {
    expect(await leerGolpesTardios(cliente({ data: { nada: 1 } }) as never, 't1')).toMatchObject({ estado: 'error', motivo: 'sin_respuesta' })
    expect(captureError).toHaveBeenCalledTimes(1)
  })
})

describe('resolverGolpesTardios', () => {
  it('manda la tarjeta, el teléfono y si se usa', async () => {
    const c = cliente({ data: { estado: 'usado', filas: 3 } })
    expect(await resolverGolpesTardios(c as never, { rondaId: 'r1', deUserId: 'u-diego' }, true)).toEqual({ estado: 'ok', accion: 'usado' })
    expect(c.rpc).toHaveBeenCalledWith('resolver_golpes_tardios', { p_ronda_id: 'r1', p_de_user_id: 'u-diego', p_usar: true })
  })

  it.each(['descartado', 'nada'] as const)('%s → ok', async (estado) => {
    expect(await resolverGolpesTardios(cliente({ data: { estado, filas: 0 } }) as never, { rondaId: 'r1', deUserId: 'u' }, false))
      .toEqual({ estado: 'ok', accion: estado })
  })

  it.each([
    [{ code: 'P0002' }, 'cerrada', 'Esta tarjeta ya se cerró: solo puedes descartar lo que llegó.'],
    [{ code: 'P0003', details: 'hoyo_concedido', hint: '8' }, 'hoyo_dado', 'El hoyo 8 ya se dio por ganado. Descarta lo que llegó o corrige el hoyo en la tarjeta.'],
    [{ code: 'P0003', details: 'hoyo_concedido', hint: '7,8,9' }, 'hoyo_dado', 'Los hoyos 7, 8 y 9 ya se dieron por ganados. Descarta lo que llegó o corrige el hoyo en la tarjeta.'],
    [{ code: 'P0003', details: 'hoyo_concedido' }, 'hoyo_dado', 'Ese hoyo ya se dio por ganado. Descarta lo que llegó o corrige el hoyo en la tarjeta.'],
    [{ code: 'P0003', details: 'equipo_terminado' }, 'equipo_terminado', 'Ese equipo ya terminó su tarjeta. Descarta lo que llegó o reabre el equipo.'],
    [{ code: 'P0003', details: 'ronda demo' }, 'demo', 'Es una tarjeta de demo.'],
    [{ code: 'P0003', details: 'solo el organizador' }, 'sin_permiso', 'Solo el organizador resuelve los hoyos que llegaron tarde.'],
    [{ code: 'P0003', details: 'sin sesión' }, 'sin_sesion', SESION],
    [{ code: '42501' }, 'sin_sesion', SESION],
    [{ code: 'PGRST303' }, 'sin_sesion', SESION],
    [{ code: 'P0001' }, 'no_existe', 'Esa tarjeta ya no está en el torneo.'],
    [{ code: '57014' }, 'sin_respuesta', 'Sin señal. Prueba de nuevo.'],
  ])('error %o → %s, con su copy y a captureError', async (error, motivo, mensaje) => {
    const r = await resolverGolpesTardios(cliente({ error }) as never, { rondaId: 'r1', deUserId: 'u' }, true)
    expect(r).toEqual({ estado: 'error', motivo, mensaje })
    expect(captureError).toHaveBeenCalledTimes(1)
  })

  it('respuesta desconocida → sin_respuesta', async () => {
    expect(await resolverGolpesTardios(cliente({ data: { estado: 'raro' } }) as never, { rondaId: 'r1', deUserId: 'u' }, true))
      .toMatchObject({ estado: 'error', motivo: 'sin_respuesta' })
  })
})
