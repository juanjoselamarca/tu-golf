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

const torneo = (format: string, formato_juego: string | null = null) => ({ id: 't1', organizer_id: 'u1', format, formato_juego })

beforeEach(() => captureError.mockReset())

describe('leerDatosDeLaInvitacion', () => {
  it('copa de match play con dos categorías: equipos en el orden del motor y el organizador', async () => {
    const { admin } = cliente({
      profiles: { data: { name: ' Jugador 1 ' }, error: null },
      categories: { data: [{ id: 'b', name: 'Team Sr.' }, { id: 'a', name: 'Team Jr.' }], error: null },
    })
    expect(await leerDatosDeLaInvitacion(admin, torneo('match_play'))).toEqual({
      organizador: 'Jugador 1',
      equipos: { A: 'Team Jr.', B: 'Team Sr.' },
    })
  })

  it('match play con una categoría no es copa', async () => {
    const { admin } = cliente({ categories: { data: [{ id: 'a', name: 'General' }], error: null } })
    expect((await leerDatosDeLaInvitacion(admin, torneo('match_play'))).equipos).toBeNull()
  })

  it('stroke play no consulta categorías', async () => {
    const { admin, consultadas } = cliente({ profiles: { data: { name: 'Jugador 2' }, error: null } })
    const datos = await leerDatosDeLaInvitacion(admin, torneo('stroke_play'))
    expect(datos).toEqual({ organizador: 'Jugador 2', equipos: null })
    expect(consultadas).not.toContain('categories')
  })

  it('el formato real manda (formato_juego sobre format)', async () => {
    const { admin } = cliente({
      categories: { data: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], error: null },
    })
    expect((await leerDatosDeLaInvitacion(admin, torneo('stroke_play', 'match_play'))).equipos).toEqual({ A: 'A', B: 'B' })
  })

  it('perfil sin nombre: organizador null', async () => {
    const { admin } = cliente({ profiles: { data: { name: '   ' }, error: null } })
    expect((await leerDatosDeLaInvitacion(admin, torneo('stroke_play'))).organizador).toBeNull()
  })

  it('una lectura que falla deja su campo en null, reporta y no tumba la otra', async () => {
    const { admin } = cliente({
      profiles: { data: null, error: new Error('caída') },
      categories: { data: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], error: null },
    })
    expect(await leerDatosDeLaInvitacion(admin, torneo('match_play'))).toEqual({ organizador: null, equipos: { A: 'A', B: 'B' } })
    expect(captureError).toHaveBeenCalledTimes(1)
    expect(captureError.mock.calls[0][1]).toMatchObject({ context: 'join-info.invitacion.organizador', level: 'warning' })
  })
})
