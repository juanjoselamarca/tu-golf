import { describe, it, expect } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { ultimaRondaCerrada } from './ultima-ronda-cerrada'

type Fila = Record<string, unknown>
interface Tablas {
  tournament_groups?: { data: Fila[] | null; error?: { message: string } | null }
  rounds?: { data: Fila[] | null; error?: { message: string } | null }
}

/** Cliente falso: cada tabla responde lo configurado (select/eq/in encadenables y `await`-ables). */
function cliente(t: Tablas): SupabaseClient {
  return {
    from(tabla: keyof Tablas) {
      const r = t[tabla] ?? { data: [] }
      const res = Promise.resolve({ data: r.data, error: r.error ?? null })
      const q = { select: () => q, eq: () => q, in: () => q, then: res.then.bind(res) }
      return q
    },
  } as unknown as SupabaseClient
}

/** Grupos con su tarjeta embebida (`rondas_libres(estado)`); `undefined` = la tarjeta no vino. */
const grupos = (...g: Array<[string | null, string | null | undefined]>) => ({
  data: g.map(([ronda_libre_id, estado]) => ({ ronda_libre_id, rondas_libres: estado === undefined ? null : { estado } })),
})

describe('ultimaRondaCerrada — torneo con tarjetas de grupo (LB Open 02-dic)', () => {
  it('todas las tarjetas de grupo finalizadas: se puede cerrar aunque las rounds sigan en curso', async () => {
    const sb = cliente({
      tournament_groups: grupos(['r1', 'finalizada'], ['r2', 'finalizada']),
      rounds: { data: [{ id: 'x', status: 'in_progress', round_number: 1 }] },
    })
    expect(await ultimaRondaCerrada(sb, 't1')).toBe(true)
  })

  it('una tarjeta de grupo todavía en curso: no', async () => {
    expect(await ultimaRondaCerrada(cliente({ tournament_groups: grupos(['r1', 'finalizada'], ['r2', 'en_curso']) }), 't1')).toBe(false)
  })

  it('una tarjeta que no vino cuenta como abierta', async () => {
    expect(await ultimaRondaCerrada(cliente({ tournament_groups: grupos(['r1', 'finalizada'], ['r2', undefined]) }), 't1')).toBe(false)
  })

  it('falla la lectura: null (no se sabe; quien llama conserva lo que mostraba)', async () => {
    expect(await ultimaRondaCerrada(cliente({ tournament_groups: { data: null, error: { message: 'x' } } }), 't1')).toBeNull()
  })

  it('un grupo sin tarjeta (vacío) no bloquea el cierre', async () => {
    expect(await ultimaRondaCerrada(cliente({ tournament_groups: grupos(['r1', 'finalizada'], [null, undefined]) }), 't1')).toBe(true)
  })
})

describe('ultimaRondaCerrada — legacy por jugador (sin tarjetas de grupo)', () => {
  it('todas las rounds de la última ronda cerradas u oficiales: sí', async () => {
    const sb = cliente({
      tournament_groups: grupos([null, undefined]),
      rounds: { data: [
        { id: 'a', status: 'in_progress', round_number: 1 },
        { id: 'b', status: 'closed', round_number: 2 },
        { id: 'c', status: 'official', round_number: 2 },
      ] },
    })
    expect(await ultimaRondaCerrada(sb, 't1')).toBe(true)
  })

  it('alguna abierta o sin rounds: no; falla la lectura: null', async () => {
    expect(await ultimaRondaCerrada(cliente({ rounds: { data: [{ id: 'a', status: 'in_progress', round_number: 1 }] } }), 't1')).toBe(false)
    expect(await ultimaRondaCerrada(cliente({ rounds: { data: [] } }), 't1')).toBe(false)
    expect(await ultimaRondaCerrada(cliente({ rounds: { data: null, error: { message: 'x' } } }), 't1')).toBeNull()
  })
})
