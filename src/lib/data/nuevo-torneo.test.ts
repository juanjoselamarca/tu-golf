import { describe, it, expect, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { fetchPrimerTorneoDelEvento, fueraDeEventos } from './nuevo-torneo'

type Resp = { data?: unknown; error?: { code?: string; message: string } | null }

/** Cliente falso: cada tabla responde en orden lo de su lista (la última se repite). */
function cliente(respuestas: Record<string, Resp[]>) {
  const usadas: Record<string, number> = {}
  return {
    from(tabla: string) {
      const cadena: Record<string, unknown> = {}
      const resolver = () => {
        const lista = respuestas[tabla] ?? [{}]
        const i = usadas[tabla] ?? 0
        usadas[tabla] = i + 1
        const v = lista[Math.min(i, lista.length - 1)]
        return { data: v.data ?? null, error: v.error ?? null }
      }
      for (const op of ['select', 'eq', 'in', 'or', 'order', 'limit']) cadena[op] = () => cadena
      cadena.maybeSingle = () => Promise.resolve(resolver())
      cadena.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(resolver()).then(ok, ko)
      return cadena
    },
  } as unknown as SupabaseClient
}

const RYDER = { id: 't1', slug: 'ryder', name: 'Ryder', course_id: 'c1', date_start: '2026-12-10', hole_count: 9, hoyo_inicio: 1, formato_juego: 'match_play' }
const PH = { ...RYDER, id: 't2', slug: 'padre-hijo', name: 'Padre-Hijo', hoyo_inicio: 10, formato_juego: 'scramble' }
const conPortada = (t: typeof RYDER) => ({ ...t, status: 'draft', modo_juego: 'neto', date_end: null, course_name: null, organizer_id: 'u1', courses: null })
const FILA = { id: 'e1', slug: 'lb-open-x', nombre: 'LB Open 2026', organizer_id: 'u1', torneo_primero: 't1', torneo_segundo: 't2' }

describe('fetchPrimerTorneoDelEvento', () => {
  it('libre: ok, con los hoyos que juega', async () => {
    const r = await fetchPrimerTorneoDelEvento(cliente({ tournaments: [{ data: RYDER }], torneos_dos_formatos: [{ data: null }] }), 'u1', 'ryder', 'LB Open 2026')
    expect(r).toEqual({ estado: 'ok', primero: { ...RYDER, hole_count: 9 } })
  })

  it('no está (o es de otro organizador): no_encontrado', async () => {
    const r = await fetchPrimerTorneoDelEvento(cliente({ tournaments: [{ data: null }] }), 'u1', 'ryder', 'LB Open 2026')
    expect(r).toEqual({ estado: 'no_encontrado' })
  })

  it('la lectura del torneo falla: error (se puede reintentar), nunca «no encontrado»', async () => {
    const r = await fetchPrimerTorneoDelEvento(cliente({ tournaments: [{ error: { message: 'timeout' } }] }), 'u1', 'ryder', 'LB Open 2026')
    expect(r).toEqual({ estado: 'error' })
  })

  it('la lectura del evento falla: error', async () => {
    const r = await fetchPrimerTorneoDelEvento(
      cliente({ tournaments: [{ data: RYDER }], torneos_dos_formatos: [{ error: { code: '57014', message: 'timeout' } }] }),
      'u1', 'ryder', 'LB Open 2026',
    )
    expect(r).toEqual({ estado: 'error' })
  })

  it('ya unido en ESTE evento (volvió atrás tras crear el segundo): ya_armado, con la portada y el segundo', async () => {
    const r = await fetchPrimerTorneoDelEvento(
      cliente({ tournaments: [{ data: RYDER }, { data: [conPortada(RYDER), conPortada(PH)] }], torneos_dos_formatos: [{ data: FILA }] }),
      'u1', 'ryder', 'LB Open 2026',
    )
    expect(r).toMatchObject({ estado: 'ya_armado', evento: { slug: 'lb-open-x', nombre: 'LB Open 2026', segundoSlug: 'padre-hijo' } })
  })

  it('unido en OTRO evento: ya_en_otro_evento', async () => {
    const r = await fetchPrimerTorneoDelEvento(
      cliente({ tournaments: [{ data: RYDER }, { data: [conPortada(RYDER), conPortada(PH)] }], torneos_dos_formatos: [{ data: FILA }] }),
      'u1', 'ryder', 'Copa Otra',
    )
    expect(r).toMatchObject({ estado: 'ya_en_otro_evento', primero: { id: 't1' }, evento: { slug: 'lb-open-x', nombre: 'LB Open 2026' } })
  })
})

describe('fueraDeEventos («Torneo 1» de un evento nuevo)', () => {
  const t = (id: string, slug = id) => ({ id, name: id, format: 'stroke_play', date_start: '2026-12-20', slug })

  it('saca los que ya están en un evento, como primero o como segundo, y los sin link', () => {
    const libres = fueraDeEventos([t('a'), t('b'), t('c'), t('d', '')], [{ torneo_primero: 'a', torneo_segundo: 'x' }, { torneo_primero: 'y', torneo_segundo: 'b' }])
    expect(libres.map((x) => x.id)).toEqual(['c'])
  })

  it('sin eventos quedan todos los que tienen link', () => {
    expect(fueraDeEventos([t('a'), t('b')], []).map((x) => x.id)).toEqual(['a', 'b'])
  })
})
