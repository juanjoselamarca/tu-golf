import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

const captureError = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))

import { leerDatosDeLaInvitacion } from './datos-de-la-invitacion'

type Respuesta = { data: unknown; error: unknown }

/** Cliente falso: cada tabla responde lo que diga el test y se anota qué se consultó. */
function cliente(tablas: Record<string, Respuesta>) {
  const consultadas: string[] = []
  const admin = {
    from(tabla: string) {
      consultadas.push(tabla)
      const r = tablas[tabla] ?? { data: null, error: null }
      const q = {
        select: () => q,
        eq: () => q,
        maybeSingle: () => Promise.resolve(r),
        then: (ok: (v: Respuesta) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(r).then(ok, ko),
      }
      return q
    },
  }
  return { admin: admin as unknown as SupabaseClient, consultadas }
}

const torneo = (format: string, formato_juego: string | null = null) => ({ id: 't1', format, formato_juego })

beforeEach(() => captureError.mockReset())

describe('leerDatosDeLaInvitacion', () => {
  it('copa de match play con dos categorías: equipos en el orden del motor; el perfil del organizador no se lee', async () => {
    const { admin, consultadas } = cliente({
      categories: { data: [{ id: 'b', name: 'Team Sr.' }, { id: 'a', name: 'Team Jr.' }], error: null },
    })
    expect(await leerDatosDeLaInvitacion(admin, torneo('match_play'))).toEqual({ equipos: { A: 'Team Jr.', B: 'Team Sr.' } })
    expect(consultadas).not.toContain('profiles')
  })

  it('match play con una categoría no es copa', async () => {
    const { admin } = cliente({ categories: { data: [{ id: 'a', name: 'General' }], error: null } })
    expect((await leerDatosDeLaInvitacion(admin, torneo('match_play'))).equipos).toBeNull()
  })

  it('stroke play no consulta categorías', async () => {
    const { admin, consultadas } = cliente({})
    expect(await leerDatosDeLaInvitacion(admin, torneo('stroke_play'))).toEqual({ equipos: null })
    expect(consultadas).toEqual([])
  })

  it('el formato real manda (formato_juego sobre format)', async () => {
    const { admin } = cliente({
      categories: { data: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], error: null },
    })
    expect((await leerDatosDeLaInvitacion(admin, torneo('stroke_play', 'match_play'))).equipos).toEqual({ A: 'A', B: 'B' })
  })

  it('la lectura de categorías que falla deja equipos en null y reporta (no tumba la pantalla)', async () => {
    const { admin } = cliente({ categories: { data: null, error: new Error('caída') } })
    expect(await leerDatosDeLaInvitacion(admin, torneo('match_play'))).toEqual({ equipos: null })
    expect(captureError).toHaveBeenCalledTimes(1)
    expect(captureError.mock.calls[0][1]).toMatchObject({ context: 'join-info.invitacion.equipos', level: 'warning' })
  })
})
