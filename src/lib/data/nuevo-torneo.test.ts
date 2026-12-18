import { describe, it, expect, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { createInitialConfig } from '@/lib/draft/initial-config'
import { etiquetaDeLosHoyos } from '@/golf/torneo/dos-formatos'
import { canchaHabitualDelCatalogo, fetchDatosDelNuevoTorneo, fetchPrimerTorneoDelEvento } from './nuevo-torneo'
import { fetchBorradoresDelOrganizador } from './tournaments/lista-organizador'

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
      for (const op of ['select', 'eq', 'in', 'or', 'not', 'order', 'limit', 'range']) cadena[op] = () => cadena
      cadena.maybeSingle = () => Promise.resolve(resolver())
      cadena.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(resolver()).then(ok, ko)
      return cadena
    },
  } as unknown as SupabaseClient
}

const RYDER = { id: 't1', slug: 'ryder', name: 'Ryder', course_id: 'c1', date_start: '2026-12-10', hole_count: 9, hoyo_inicio: 1, formato_juego: 'match_play', format: null }
// La fila trae el status (para decidir); el primer torneo devuelto no.
const FILA_RYDER = { ...RYDER, status: 'open' }
const PH = { ...RYDER, id: 't2', slug: 'padre-hijo', name: 'Padre-Hijo', hoyo_inicio: 10, formato_juego: 'scramble' }
const conPortada = (t: typeof RYDER) => ({ ...t, status: 'draft', modo_juego: 'neto', date_end: null, course_name: null, organizer_id: 'u1', courses: null })
const FILA = { id: 'e1', slug: 'lb-open-x', nombre: 'LB Open 2026', organizer_id: 'u1', torneo_primero: 't1', torneo_segundo: 't2' }

describe('borradores en blanco', () => {
  const fila = (id: string, config: object, colaboradores = 1, links = 0) => ({
    // `name` en null: así está en la base (nadie llena la columna); el nombre sale de la config.
    id, name: null, updated_at: '2026-12-16T10:00:00Z', config,
    tournament_draft_collaborators: Array.from({ length: colaboradores }, (_, i) => ({ user_id: `u${i}` })),
    tournament_draft_share_tokens: Array.from({ length: links }, (_, i) => ({ token: `t${i}` })),
  })
  const copa = { ...createInitialConfig(), name: 'Copa' }

  it('no se listan y uno se ofrece para reusar; con un coorganizador invitado o un link para invitarlo, no', async () => {
    const filas = [fila('compartido', createInitialConfig(), 2), fila('con-link', createInitialConfig(), 1, 1), fila('blanco', createInitialConfig()), fila('copa', copa)]
    const r = await fetchDatosDelNuevoTorneo(cliente({ tournament_drafts: [{ data: filas }], courses: [{ data: [] }], course_tees: [{ data: [] }] }), 'u1')
    expect(r.drafts.map((d) => d.id)).toEqual(['copa'])
    expect(r.borradorEnBlancoId).toBe('blanco')
    expect(await fetchBorradoresDelOrganizador(cliente({ tournament_drafts: [{ data: filas }] }), 'u1')).toEqual([
      { id: 'copa', name: 'Copa', updated_at: '2026-12-16T10:00:00Z' },
    ])
  })

  it('uno en blanco de antes, con Gross marcado sin que nadie lo eligiera, no se lista ni se reusa', async () => {
    const filas = [fila('de-antes', { ...createInitialConfig(), pending_confirmations: [] })]
    const r = await fetchDatosDelNuevoTorneo(cliente({ tournament_drafts: [{ data: filas }], courses: [{ data: [] }], course_tees: [{ data: [] }] }), 'u1')
    expect(r.drafts).toEqual([])
    expect(r.borradorEnBlancoId).toBeNull()
  })

  it('sin ninguno en blanco, no hay qué reusar', async () => {
    const r = await fetchDatosDelNuevoTorneo(cliente({ tournament_drafts: [{ data: [fila('copa', copa)] }], courses: [{ data: [] }], course_tees: [{ data: [] }] }), 'u1')
    expect(r.borradorEnBlancoId).toBeNull()
  })
})

describe('cancha habitual (paso «Cancha»)', () => {
  const leones = { id: 'c-leones', nombre: 'C.G. Los Leones', ciudad: 'Las Condes', par_total: 72, course_rating: null }
  it('propone la cancha de su último torneo si está en el catálogo', async () => {
    // tournaments responde en orden: recientes, sin empezar, el último creado.
    const r = await fetchDatosDelNuevoTorneo(cliente({ courses: [{ data: [leones] }], course_tees: [{ data: [] }], tournaments: [{ data: [] }, { data: [] }, { data: [{ course_id: 'c-leones' }] }] }), 'u1')
    expect(r.canchaHabitualId).toBe('c-leones')
  })
  it('sin torneos, con una cancha que ya no está o sin poder leer, no propone nada', async () => {
    const sinTorneos = await fetchDatosDelNuevoTorneo(cliente({ courses: [{ data: [leones] }], course_tees: [{ data: [] }], tournaments: [{ data: [] }] }), 'u1')
    expect(sinTorneos.canchaHabitualId).toBeNull()
    const conError = await fetchDatosDelNuevoTorneo(cliente({ courses: [{ data: [leones] }], course_tees: [{ data: [] }], tournaments: [{ data: [] }, { data: [] }, { error: { message: 'x' } }] }), 'u1')
    expect(conError.canchaHabitualId).toBeNull()
    expect(canchaHabitualDelCatalogo('borrada', [leones])).toBeNull()
    expect(canchaHabitualDelCatalogo(null, [leones])).toBeNull()
  })
})

describe('fetchPrimerTorneoDelEvento', () => {
  it('lleva `format`: un scramble de 9 por el 10 con formato_juego null se rotula «Hoyos 10-18»', async () => {
    const fila = { ...FILA_RYDER, formato_juego: null, format: 'scramble', hoyo_inicio: 10 }
    const r = await fetchPrimerTorneoDelEvento(cliente({ tournaments: [{ data: fila }], torneos_dos_formatos: [{ data: null }] }), 'u1', 'ryder', 'LB Open 2026')
    if (r.estado !== 'ok') throw new Error(r.estado)
    expect(r.primero.format).toBe('scramble')
    expect(etiquetaDeLosHoyos(r.primero)).toBe('Hoyos 10-18')
  })

  it('libre: ok, con los hoyos que juega', async () => {
    const r = await fetchPrimerTorneoDelEvento(cliente({ tournaments: [{ data: FILA_RYDER }], torneos_dos_formatos: [{ data: null }] }), 'u1', 'ryder', 'LB Open 2026')
    expect(r).toEqual({ estado: 'ok', primero: { ...RYDER, hole_count: 9 } })
  })

  it('ya empezó o terminó y no está en un evento: ya_empezo (no se une)', async () => {
    for (const status of ['in_progress', 'closed']) {
      const r = await fetchPrimerTorneoDelEvento(cliente({ tournaments: [{ data: { ...RYDER, status } }], torneos_dos_formatos: [{ data: null }] }), 'u1', 'ryder', 'LB Open 2026')
      expect(r).toEqual({ estado: 'ya_empezo', primero: { ...RYDER, hole_count: 9 } })
    }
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
      cliente({ tournaments: [{ data: FILA_RYDER }], torneos_dos_formatos: [{ error: { code: '57014', message: 'timeout' } }] }),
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
