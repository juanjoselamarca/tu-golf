// ¿La tarjeta es de un cruce de llave? El scorer nunca se rompe por esta lectura (falla = «no es llave», registrada); el
// cierre forzado sí se frena si no puede saberlo.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { captureError } = vi.hoisted(() => ({ captureError: vi.fn() }))
vi.mock('@/lib/error-tracking', () => ({ captureError }))

import { esGrupoDeCruceDeLlave, rondasDeCrucesDeLlave, tarjetaEsCruceDeLlave } from './cruce-de-la-tarjeta'

type Resp = { data: unknown; error: { code?: string; message?: string } | null }

/** Cliente falso: cada `from(tabla)` responde lo de `respuestas[tabla]` y anota los filtros. */
function cliente(respuestas: Record<string, Resp | (() => never)>) {
  const llamadas: Array<{ tabla: string; select?: string; eq?: [string, unknown]; in?: [string, unknown[]] }> = []
  const from = (tabla: string) => {
    const r = respuestas[tabla]
    const llamada: (typeof llamadas)[number] = { tabla }
    llamadas.push(llamada)
    const resolver = () => (typeof r === 'function' ? r() : Promise.resolve(r))
    const q = {
      select: (c: string) => { llamada.select = c; return q },
      eq: (c: string, v: unknown) => { llamada.eq = [c, v]; return q },
      in: (c: string, v: unknown[]) => { llamada.in = [c, v]; return q },
      limit: () => resolver(),
      then: (ok: (v: Resp) => unknown, ko: (e: unknown) => unknown) => resolver().then(ok, ko),
    }
    return q
  }
  return { from, llamadas } as unknown as { from: never; llamadas: typeof llamadas }
}

beforeEach(() => { captureError.mockClear() })

describe('esGrupoDeCruceDeLlave', () => {
  it('cruce y torneo con llave', () => {
    expect(esGrupoDeCruceDeLlave('single_elimination', { id: 'c1' })).toBe(true)
    expect(esGrupoDeCruceDeLlave('single_elimination', [{ id: 'c1' }])).toBe(true)
  })
  it('sin cruce, o el torneo no se juega con llave: no es cruce', () => {
    expect(esGrupoDeCruceDeLlave('single_elimination', null)).toBe(false)
    expect(esGrupoDeCruceDeLlave('single_elimination', [])).toBe(false)
    expect(esGrupoDeCruceDeLlave(null, { id: 'c1' })).toBe(false)
    expect(esGrupoDeCruceDeLlave('one_vs_one', { id: 'c1' })).toBe(false)
  })
})

describe('tarjetaEsCruceDeLlave (scorer)', () => {
  it('lee tournament_bracket_matches por group_id', async () => {
    const c = cliente({ tournament_bracket_matches: { data: [{ id: 'c1', tournaments: { bracket_mode: 'single_elimination' } }], error: null } })
    expect(await tarjetaEsCruceDeLlave(c, 'g1')).toBe(true)
    expect(c.llamadas[0]).toMatchObject({ tabla: 'tournament_bracket_matches', eq: ['group_id', 'g1'] })
  })
  it('sin fila: no es llave', async () => {
    expect(await tarjetaEsCruceDeLlave(cliente({ tournament_bracket_matches: { data: [], error: null } }), 'g1')).toBe(false)
  })
  it('base sin la tabla: no es llave y no ensucia los errores', async () => {
    const c = cliente({ tournament_bracket_matches: { data: null, error: { code: 'PGRST205', message: 'no table' } } })
    expect(await tarjetaEsCruceDeLlave(c, 'g1')).toBe(false)
    expect(captureError).not.toHaveBeenCalled()
  })
  it('la lectura falla: LANZA (con el código), nunca «no es llave» (Fable v1 P1-1)', async () => {
    const c = cliente({ tournament_bracket_matches: { data: null, error: { code: '57014', message: 'timeout' } } })
    await expect(tarjetaEsCruceDeLlave(c, 'g1')).rejects.toThrow('57014')
  })
  it('relación embebida ausente (PGRST200, caché de esquema desfasada): lanza; no es «base sin llave»', async () => {
    const c = cliente({ tournament_bracket_matches: { data: null, error: { code: 'PGRST200', message: "Could not find a relationship between 'tournament_bracket_matches' and 'tournaments'" } } })
    await expect(tarjetaEsCruceDeLlave(c, 'g1')).rejects.toThrow('PGRST200')
  })
  it('base sin la columna bracket_mode: no es llave', async () => {
    const c = cliente({ tournament_bracket_matches: { data: null, error: { code: '42703', message: 'column tournaments.bracket_mode does not exist' } } })
    expect(await tarjetaEsCruceDeLlave(c, 'g1')).toBe(false)
  })
  it('la red lanza: se propaga', async () => {
    const c = cliente({ tournament_bracket_matches: () => { throw new Error('offline') } })
    await expect(tarjetaEsCruceDeLlave(c, 'g1')).rejects.toThrow('offline')
  })
})

describe('rondasDeCrucesDeLlave (cierre forzado)', () => {
  it('devuelve las rondas de grupos con cruce en un torneo con llave', async () => {
    const c = cliente({ tournament_groups: { data: [
      { ronda_libre_id: 'r1', tournaments: { bracket_mode: 'single_elimination' }, tournament_bracket_matches: { id: 'c1' } },
      { ronda_libre_id: 'r2', tournaments: { bracket_mode: 'single_elimination' }, tournament_bracket_matches: null },
      { ronda_libre_id: 'r3', tournaments: { bracket_mode: null }, tournament_bracket_matches: { id: 'c3' } },
    ], error: null } })
    expect([...await rondasDeCrucesDeLlave(c, ['r1', 'r2', 'r3', 'r4'])]).toEqual(['r1'])
  })
  it('base sin la llave: ninguna', async () => {
    const c = cliente({ tournament_groups: { data: null, error: { code: '42703', message: 'column tournaments.bracket_mode does not exist' } } })
    expect((await rondasDeCrucesDeLlave(c, ['r1'])).size).toBe(0)
  })
  it('PGRST200 (caché de esquema desfasada, la tabla existe): lanza; no se cierran cruces (Fable v1 P2-1)', async () => {
    const c = cliente({ tournament_groups: { data: null, error: { code: 'PGRST200', message: "Could not find a relationship between 'tournament_groups' and 'tournament_bracket_matches'" } } })
    await expect(rondasDeCrucesDeLlave(c, ['r1'])).rejects.toThrow('PGRST200')
  })
  it('otro error: lanza (no se cierra a ciegas)', async () => {
    const c = cliente({ tournament_groups: { data: null, error: { code: '57014', message: 'timeout' } } })
    await expect(rondasDeCrucesDeLlave(c, ['r1'])).rejects.toThrow('timeout')
  })
})
