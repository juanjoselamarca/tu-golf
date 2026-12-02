import { describe, it, expect } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { ultimaRondaCerrada } from './ultima-ronda-cerrada'

type Fila = Record<string, unknown>
interface Tablas {
  tournament_groups?: { data: Fila[] | null; error?: { message: string } | null }
  rounds?: { data: Fila[] | null; error?: { message: string } | null }
  rondas_libres?: { data: Fila[] | null; error?: { message: string } | null }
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

const grupos = (...ids: Array<string | null>) => ({ data: ids.map((ronda_libre_id) => ({ ronda_libre_id })) })

describe('ultimaRondaCerrada — torneo con tarjetas de grupo (LB Open 02-dic)', () => {
  it('todas las tarjetas de grupo finalizadas: se puede cerrar aunque las rounds sigan en curso', async () => {
    const sb = cliente({
      tournament_groups: grupos('r1', 'r2'),
      rondas_libres: { data: [{ id: 'r1', estado: 'finalizada' }, { id: 'r2', estado: 'finalizada' }] },
      rounds: { data: [{ id: 'x', status: 'in_progress', round_number: 1 }] },
    })
    expect(await ultimaRondaCerrada(sb, 't1')).toBe(true)
  })

  it('una tarjeta de grupo todavía en curso: no', async () => {
    const sb = cliente({
      tournament_groups: grupos('r1', 'r2'),
      rondas_libres: { data: [{ id: 'r1', estado: 'finalizada' }, { id: 'r2', estado: 'en_curso' }] },
    })
    expect(await ultimaRondaCerrada(sb, 't1')).toBe(false)
  })

  it('una tarjeta que no se pudo leer cuenta como abierta', async () => {
    const sb = cliente({ tournament_groups: grupos('r1', 'r2'), rondas_libres: { data: [{ id: 'r1', estado: 'finalizada' }] } })
    expect(await ultimaRondaCerrada(sb, 't1')).toBe(false)
  })

  it('falla la lectura de las tarjetas o de los grupos: no (nunca habilitado de más)', async () => {
    expect(await ultimaRondaCerrada(cliente({ tournament_groups: grupos('r1'), rondas_libres: { data: null, error: { message: 'x' } } }), 't1')).toBe(false)
    expect(await ultimaRondaCerrada(cliente({ tournament_groups: { data: null, error: { message: 'x' } } }), 't1')).toBe(false)
  })

  it('un grupo sin tarjeta (vacío) no bloquea el cierre', async () => {
    const sb = cliente({ tournament_groups: grupos('r1', null), rondas_libres: { data: [{ id: 'r1', estado: 'finalizada' }] } })
    expect(await ultimaRondaCerrada(sb, 't1')).toBe(true)
  })
})

describe('ultimaRondaCerrada — legacy por jugador (sin tarjetas de grupo)', () => {
  it('todas las rounds de la última ronda cerradas u oficiales: sí', async () => {
    const sb = cliente({
      tournament_groups: grupos(null),
      rounds: { data: [
        { id: 'a', status: 'in_progress', round_number: 1 },
        { id: 'b', status: 'closed', round_number: 2 },
        { id: 'c', status: 'official', round_number: 2 },
      ] },
    })
    expect(await ultimaRondaCerrada(sb, 't1')).toBe(true)
  })

  it('alguna abierta o sin rounds: no', async () => {
    expect(await ultimaRondaCerrada(cliente({ rounds: { data: [{ id: 'a', status: 'in_progress', round_number: 1 }] } }), 't1')).toBe(false)
    expect(await ultimaRondaCerrada(cliente({ rounds: { data: [] } }), 't1')).toBe(false)
  })
})
