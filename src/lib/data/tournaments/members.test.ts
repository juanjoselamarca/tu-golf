import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { addTournamentMember, motivoDelError, removeTournamentMember } from './members'

// SQLSTATE + HINT exactly as raised by add/remove_tournament_member (migration 20261207210000).
describe('motivoDelError', () => {
  it.each([
    [{ code: '42501', hint: 'sin_permiso' }, 'forbidden'],
    [{ code: '42501', hint: 'rol_superior' }, 'forbidden'],
    [{ code: '42501', hint: 'es_el_dueno' }, 'owner'],
    [{ code: '23514', hint: 'tope_admins' }, 'cap'],
    [{ code: '22023', hint: 'usuario_no_existe' }, 'user_not_found'],
    [{ code: '40001', hint: 'vinculo_cambio' }, 'conflict'],
    [{ code: 'PGRST202' }, 'unavailable'],
    [{ code: 'XX000' }, 'unknown'],
  ] as const)('%o → %s', (error, motivo) => {
    expect(motivoDelError(error)).toBe(motivo)
  })
})

function clientQueResponde(...errores: (Record<string, string> | null)[]) {
  const llamadas: string[] = []
  const client = {
    rpc: async (fn: string) => {
      llamadas.push(fn)
      return { error: errores.shift() ?? null }
    },
  } as unknown as SupabaseClient
  return { client, llamadas }
}

describe('altas y bajas', () => {
  it('reintenta una vez si el vínculo del evento cambió (40001)', async () => {
    const { client, llamadas } = clientQueResponde({ code: '40001', hint: 'vinculo_cambio' }, null)
    expect(await addTournamentMember(client, 't1', 'u1')).toEqual({ ok: true })
    expect(llamadas).toEqual(['add_tournament_member', 'add_tournament_member'])
  })

  it('no reintenta un rechazo de permiso y devuelve el texto para la persona', async () => {
    const { client, llamadas } = clientQueResponde({ code: '42501', hint: 'es_el_dueno' })
    const r = await removeTournamentMember(client, 't1', 'u1')
    expect(r).toEqual({ ok: false, reason: 'owner', message: 'El dueño del torneo no se puede quitar ni cambiar.' })
    expect(llamadas).toEqual(['remove_tournament_member'])
  })
})
