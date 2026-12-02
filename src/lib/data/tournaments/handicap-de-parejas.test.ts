// Escritura del hándicap del comité desde el panel (LB Open): solo antes de iniciar, a 18 hoyos y con `esperado`.
import { describe, it, expect, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
import { ERROR_COMITE_EN_JUEGO, ERROR_COMITE_OTRO_CAMBIO, guardarHandicapDelComite } from './handicap-de-parejas'
import { firmaDeParejas, valorAGuardar } from '@/app/organizador/[slug]/jugadores/hooks/useHandicapDeParejas'
import type { LecturaParaIniciar } from './leer-para-iniciar'

type Filtro = [string, string, unknown]
function base(filas: Array<{ handicap_comite: number | null }>, error: unknown = null, rondaAhora: string | null = null) {
  const llamadas: { update?: unknown; filtros: Filtro[] } = { filtros: [] }
  const chain = {
    eq: (c: string, v: unknown) => (llamadas.filtros.push(['eq', c, v]), chain),
    is: (c: string, v: unknown) => (llamadas.filtros.push(['is', c, v]), chain),
    select: async () => ({ data: error ? null : filas, error }),
  }
  // Relectura tras 0 filas: el `ronda_libre_id` que tiene hoy el grupo.
  const relectura = { eq: () => ({ maybeSingle: async () => ({ data: { ronda_libre_id: rondaAhora }, error: null }) }) }
  const svc = {
    from: () => ({ update: (u: unknown) => ((llamadas.update = u), chain), select: () => relectura }),
  } as unknown as SupabaseClient
  return { svc, llamadas }
}

const lectura = (format: string, grupo: Partial<{ ronda_libre_id: string | null; handicap_comite: number | null }> = {}) =>
  ({
    ok: true,
    torneo: { id: 't1', format, formato_juego: format },
    aprobados: [],
    grupos: [{ id: 'g1', name: 'Los Pérez', ronda_libre_id: null, handicap_comite: null, players: [], ...grupo }],
    motivo: null,
    sinIndice: [],
  }) as unknown as Extract<LecturaParaIniciar, { ok: true }>

describe('guardarHandicapDelComite', () => {
  it('fija el número solo si sigue siendo el que vio el comité, y solo en una pareja sin tarjeta', async () => {
    const { svc, llamadas } = base([{ handicap_comite: 7 }])
    expect(await guardarHandicapDelComite(svc, lectura('scramble'), { grupoId: 'g1', valor: 7, esperado: null })).toEqual({ ok: true, comite: 7 })
    expect(llamadas.update).toEqual({ handicap_comite: 7 })
    expect(llamadas.filtros).toEqual([
      ['eq', 'id', 'g1'], ['eq', 'tournament_id', 't1'], ['is', 'ronda_libre_id', null], ['is', 'handicap_comite', null],
    ])
  })

  it('volver al calculado borra el número (null), con el que había como esperado', async () => {
    const { svc, llamadas } = base([{ handicap_comite: null }])
    expect(await guardarHandicapDelComite(svc, lectura('scramble'), { grupoId: 'g1', valor: null, esperado: 7 })).toEqual({ ok: true, comite: null })
    expect(llamadas.filtros).toContainEqual(['eq', 'handicap_comite', 7])
  })

  it('otro cambio ganó (0 filas): 409 para que el panel relea', async () => {
    const { svc } = base([])
    expect(await guardarHandicapDelComite(svc, lectura('scramble'), { grupoId: 'g1', valor: 9, esperado: 7 }))
      .toEqual({ ok: false, status: 409, error: ERROR_COMITE_OTRO_CAMBIO })
  })

  it('0 filas porque el inicio le armó la tarjeta entremedio: dice que ya está jugando, no «otro cambio»', async () => {
    const { svc } = base([], null, 'r1')
    expect(await guardarHandicapDelComite(svc, lectura('scramble'), { grupoId: 'g1', valor: 9, esperado: 7 }))
      .toEqual({ ok: false, status: 409, error: ERROR_COMITE_EN_JUEGO })
  })

  it('el número es a 18 hoyos: 0 a 36 entero; 37 o 7,5 no se escriben', async () => {
    for (const valor of [37, 7.5, -1]) {
      const { svc, llamadas } = base([])
      expect(await guardarHandicapDelComite(svc, lectura('scramble'), { grupoId: 'g1', valor, esperado: null }))
        .toMatchObject({ ok: false, status: 400 })
      expect(llamadas.update).toBeUndefined()
    }
  })

  it('pareja que ya tiene tarjeta, formato sin hándicap de pareja o grupo ajeno: no escribe', async () => {
    const enJuego = base([])
    expect(await guardarHandicapDelComite(enJuego.svc, lectura('scramble', { ronda_libre_id: 'r1' }), { grupoId: 'g1', valor: 7, esperado: null }))
      .toEqual({ ok: false, status: 409, error: ERROR_COMITE_EN_JUEGO })
    expect(enJuego.llamadas.update).toBeUndefined()
    const bestBall = base([])
    expect(await guardarHandicapDelComite(bestBall.svc, lectura('best_ball'), { grupoId: 'g1', valor: 7, esperado: null })).toMatchObject({ ok: false, status: 409 })
    const ajeno = base([])
    expect(await guardarHandicapDelComite(ajeno.svc, lectura('scramble'), { grupoId: 'otro', valor: 7, esperado: null })).toMatchObject({ ok: false, status: 404 })
  })

  it('error de la base: 500 y no dice que quedó', async () => {
    const { svc } = base([], { code: '57014' })
    expect(await guardarHandicapDelComite(svc, lectura('scramble'), { grupoId: 'g1', valor: 7, esperado: null })).toMatchObject({ ok: false, status: 500 })
  })
})

describe('valorAGuardar — escribir el calculado es volver a él', () => {
  it('igual al calculado → null; distinto → el número; vacío → null', () => {
    expect(valorAGuardar(11, 11)).toBeNull()
    expect(valorAGuardar(9, 11)).toBe(9)
    expect(valorAGuardar(null, 11)).toBeNull()
    expect(valorAGuardar(9, null)).toBe(9)
  })
})

describe('firmaDeParejas', () => {
  const grupos = [{ id: 'g1', players: [{ player_id: 'p1' }, { player_id: 'p2' }] }]
  const inscritos = [
    { id: 'p1', status: 'approved', handicap_at_registration: 8.4, category_id: 'c1', profiles: { indice: 8.4 } },
    { id: 'p2', status: 'approved', handicap_at_registration: null, category_id: 'c1', profiles: { indice: 22.1 } },
  ]
  const conTees = [
    { id: 'p1', tee_id: 't1', genero: 'M', category_id: 'c1' },
    { id: 'p2', tee_id: 't1', genero: 'M', category_id: 'c1' },
  ]
  const firma = firmaDeParejas(grupos, inscritos, conTees)

  it('cambia con todo lo que mueve el calculado: categoría, género, tee, índice inscrito o del perfil, integrantes', () => {
    const variantes = [
      firmaDeParejas(grupos, [{ ...inscritos[0], category_id: 'c2' }, inscritos[1]], conTees),
      firmaDeParejas(grupos, inscritos, [{ ...conTees[0], genero: 'F' }, conTees[1]]),
      firmaDeParejas(grupos, inscritos, [conTees[0], { ...conTees[1], tee_id: 't2' }]),
      firmaDeParejas(grupos, [{ ...inscritos[0], handicap_at_registration: 9 }, inscritos[1]], conTees),
      firmaDeParejas(grupos, [inscritos[0], { ...inscritos[1], profiles: { indice: 20 } }], conTees),
      firmaDeParejas([{ id: 'g1', players: [{ player_id: 'p1' }] }], inscritos, conTees),
      firmaDeParejas(grupos, [{ ...inscritos[0], status: 'pending' }, inscritos[1]], conTees),
    ]
    for (const v of variantes) expect(v).not.toBe(firma)
  })

  it('misma información, misma firma (no relee de más)', () => {
    expect(firmaDeParejas(grupos.map((g) => ({ ...g })), inscritos.map((p) => ({ ...p })), conTees.map((p) => ({ ...p })))).toBe(firma)
  })
})
