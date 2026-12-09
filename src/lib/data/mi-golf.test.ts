import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

const captureError = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))
vi.mock('@/utils/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('./tournaments/access', () => ({ ownedOrMemberFilter: async (_s: unknown, u: string) => `organizer_id.eq.${u}` }))

import { createClient } from '@/utils/supabase/server'
import { bloque, cargarMiGolf, cargarMiGolfCon } from './mi-golf'

const U = 'user-1'

/** Lo que se le pidió a una tabla: los filtros y el orden, para responder según la consulta. */
interface Consulta {
  tabla: string
  select: string
  eq: Array<[string, unknown]>
  or: string[]
  match: Record<string, unknown>[]
  limit: number | null
  range: [number, number] | null
}
type Respuesta = { data: unknown; error: unknown }
type Responder = (c: Consulta) => Respuesta

/** Cliente falso encadenable: cada consulta se resuelve con `responder(consulta)`. */
function clienteFalso(responder: Responder) {
  const consultas: Consulta[] = []
  const from = (tabla: string) => {
    const c: Consulta = { tabla, select: '', eq: [], or: [], match: [], limit: null, range: null }
    consultas.push(c)
    const b: Record<string, unknown> = {}
    const encadena = (fn?: (...a: unknown[]) => void) => (...a: unknown[]) => { fn?.(...a); return b }
    Object.assign(b, {
      select: encadena((s) => { c.select = String(s) }),
      eq: encadena((k, v) => { c.eq.push([String(k), v]) }),
      or: encadena((s) => { c.or.push(String(s)) }),
      match: encadena((m) => { c.match.push(m as Record<string, unknown>) }),
      in: encadena(), order: encadena(),
      range: encadena((a, b) => { c.range = [Number(a), Number(b)] }),
      limit: encadena((n) => { c.limit = Number(n) }),
      maybeSingle: encadena(), single: encadena(),
      then: (ok: (r: Respuesta) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve().then(() => responder(c)).then(ok, ko),
    })
    return b
  }
  return { cliente: { from } as unknown as SupabaseClient, consultas }
}

const tieneEq = (c: Consulta, k: string, v?: unknown) => c.eq.some(([kk, vv]) => kk === k && (v === undefined || vv === v))

const RONDA = {
  id: 'r1', course_name: 'C.G. Los Leones', course_id: 'c1', played_at: '2026-12-06', scores: [4, 4, 3, 5, 4, 4, 3, 5, 4],
  total_gross: 36, holes_played: 9, import_source: null, metadata: null, par_per_hole: null, formato_juego: 'stroke_play',
  diferencial: 12.3, slope_rating: 130, course_rating: 35.5, excluded_from_handicap: false, tee_color: 'Azul',
}

/** La base sana: cada tabla responde algo válido. `fallas` fuerza el error de una consulta. */
function base(fallas: Partial<Record<string, true>> = {}): Responder {
  const err = { message: 'boom', code: 'XX000' }
  return (c) => {
    const key = c.tabla === 'historical_rounds' ? (tieneEq(c, 'import_source') ? 'tarjetas' : 'rondas')
      : c.tabla === 'rondas_libres' && tieneEq(c, 'ronda_libre_jugadores.user_id') ? 'rondas_donde_juego'
        : c.tabla
    if (fallas[key]) return { data: null, error: err }
    switch (key) {
      case 'profiles': return { data: { indice_golfers: 10.4, indice_golfers_updated_at: '2026-12-07T10:00:00Z', genero: 'M' }, error: null }
      case 'fedegolf_credentials': return { data: { ultimo_indice: 8.5, ultimo_sync: '2026-12-09T10:00:00Z', activo: true, sin_indice_desde: null, ultimo_sync_tarjetas: null }, error: null }
      case 'rondas': return { data: [RONDA], error: null }
      case 'tarjetas': return { data: [{ id: 't1', course_name: 'C.G. Los Leones', course_id: 'c1', played_at: '2026-11-15', total_gross: 98, diferencial: 20.5, holes_played: 18, tee_color: null }], error: null }
      case 'courses': return { data: [{ id: 'c1', nombre: 'C.G. Los Leones', fedegolf_club_id: 7 }], error: null }
      case 'course_holes': return { data: Array.from({ length: 9 }, (_, i) => ({ course_id: 'c1', numero: i + 1, par: 4 })), error: null }
      case 'players': return { data: [{ status: 'approved', tournaments: { id: 'T1', name: 'Ryder', slug: 'ryder', status: 'open', date_start: '2026-12-10', date_end: null, courses: null } }, { status: 'approved', tournaments: null }], error: null }
      case 'tournaments': return { data: [{ id: 'T2', name: 'Padre-Hijo', slug: 'ph', status: 'open', date_start: '2026-12-10', players: [] }], error: null }
      case 'rondas_donde_juego': return { data: [{ id: 'rl1', codigo: 'ABC', course_name: 'C.G. Los Leones', fecha: '2026-12-09', estado: 'en_curso', admin_mode: false, admin_user_id: null, formato_juego: 'scramble', holes: 9, courses: { fedegolf_club_id: 7 }, ronda_libre_jugadores: [{ user_id: U }], ronda_equipos: [], tournament_groups: [] },
        // La tarjeta de un grupo de torneo donde juego sin anotarla (`materializeGroupScorecard` me puso en ella).
        { id: 'rl3', codigo: 'GRP', course_name: 'C.G. Los Leones', fecha: '2026-12-09', estado: 'en_curso', admin_mode: true, admin_user_id: 'otro', formato_juego: 'stroke_play', holes: 18, courses: null, ronda_libre_jugadores: [{ user_id: U }], ronda_equipos: [], tournament_groups: [{ tournaments: { slug: 'lb-open', name: 'LB Open' } }] }], error: null }
      case 'rondas_libres': return { data: [{ id: 'rl2', codigo: 'XYZ', course_name: 'C.G. Los Leones', fecha: '2026-12-09', estado: 'en_curso', admin_mode: true, admin_user_id: U, formato_juego: 'stroke_play', holes: 18, courses: null, tournament_groups: [{ tournaments: [{ slug: 'ryder', name: 'Ryder' }] }] }], error: null }
      default: return { data: [], error: null }
    }
  }
}

beforeEach(() => captureError.mockReset())

describe('bloque()', () => {
  it('devuelve el dato', async () => {
    expect(await bloque('x', async () => 5, U)).toEqual({ ok: true, data: 5 })
    expect(captureError).not.toHaveBeenCalled()
  })

  it('un error se reporta con el nombre del bloque y no se lanza', async () => {
    const r = await bloque('perfil', async () => { throw new Error('caída') }, U)
    expect(r).toEqual({ ok: false })
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), { context: 'mi-golf.perfil', userId: U })
  })
})

describe('cargarMiGolfCon', () => {
  it('con la base sana, todos los bloques ok', async () => {
    const { cliente } = clienteFalso(base())
    const d = await cargarMiGolfCon(cliente, U)
    expect(d.perfil).toEqual({ ok: true, data: { indiceGolfers: 10.4, indiceGolfersActualizado: '2026-12-07T10:00:00Z', genero: 'M' } })
    expect(d.fedegolf.ok && d.fedegolf.data.status.ultimoIndice).toBe(8.5)
    expect(d.rondas.ok && d.rondas.data.normalizadas.map((r) => [r.id, r.tee, r.clubIdFedegolf, r.vsPar])).toEqual([['r1', 'Azul', 7, 0]])
    expect(d.rondas.ok && d.rondas.data.paraIndice[0]).toMatchObject({ id: 'r1', diferencial: 12.3, slope_rating: 130 })
    expect(d.tarjetasFedegolf.ok && d.tarjetasFedegolf.data.map((t) => [t.id, t.clubIdFedegolf])).toEqual([['t1', 7]])
    // El torneo que RLS no deja ver (embebido null) no entra.
    expect(d.torneosQueJuego.ok && d.torneosQueJuego.data.map((t) => t.id)).toEqual(['T1'])
    expect(d.torneosQueOrganizo.ok && d.torneosQueOrganizo.data.map((t) => t.id)).toEqual(['T2'])
    expect(d.eventosQueOrganizo).toEqual({ ok: true, data: [] })

    // rl1: ronda libre común donde juego (anota su fila desde /score); rl2: la tarjeta que anoto, de un torneo;
    // rl3: la tarjeta del grupo de un torneo donde juego sin anotarla.
    expect(d.rondasEnJuego.ok && d.rondasEnJuego.data.map((r) => [r.id, r.anoto, r.anotaSuFila, r.torneo?.slug ?? null, r.clubIdFedegolf])).toEqual([
      ['rl2', true, false, 'ryder', null], ['rl1', false, true, null, 7], ['rl3', false, false, 'lb-open', null],
    ])
    expect(captureError).not.toHaveBeenCalled()
  })

  it('toda lectura filtra por el usuario (RLS deja ver filas ajenas)', async () => {
    const { cliente, consultas } = clienteFalso(base())
    await cargarMiGolfCon(cliente, U)
    for (const c of consultas.filter((c) => ['historical_rounds', 'players', 'fedegolf_credentials'].includes(c.tabla))) {
      expect(tieneEq(c, 'user_id', U), `${c.tabla} ${c.select}`).toBe(true)
    }
    expect(consultas.find((c) => c.tabla === 'profiles')?.eq).toEqual([['id', U]])
    const libres = consultas.filter((c) => c.tabla === 'rondas_libres')
    expect(libres.map((c) => c.match.length ? c.match : c.eq.filter(([k]) => k === 'ronda_libre_jugadores.user_id'))).toEqual([
      [['ronda_libre_jugadores.user_id', U]],
      [{ admin_mode: true, admin_user_id: U }],
    ])
    expect(consultas.find((c) => c.tabla === 'tournaments')?.or).toEqual([`organizer_id.eq.${U}`])
    // rondas_libres tiene dos FK a courses (course_id y si_course_id): sin el hint, PostgREST
    // responde "more than one relationship" y el bloque entero cae (probado contra prod 9-dic).
    for (const c of libres) {
      expect(c.select).toContain('courses!rondas_libres_course_id_fkey(fedegolf_club_id)')
      // El torneo de la tarjeta de grupo viaja embebido (sin otra lectura de tarjetas que anoto).
      expect(c.select).toContain('tournament_groups!tournament_groups_ronda_libre_id_fkey(tournaments!tournament_groups_tournament_id_fkey(id, slug, name, status))')
    }
  })

  it('una sola lectura de profiles y una de rondas propias, sin tope de 50', async () => {
    const { cliente, consultas } = clienteFalso(base())
    await cargarMiGolfCon(cliente, U)
    expect(consultas.filter((c) => c.tabla === 'profiles')).toHaveLength(1)
    const rondas = consultas.filter((c) => c.tabla === 'historical_rounds' && !tieneEq(c, 'import_source'))
    expect(rondas).toHaveLength(1)
    expect(rondas[0].limit).toBeNull()
    expect(rondas[0].range).toEqual([0, 999])
    const tarjetas = consultas.filter((c) => c.tabla === 'historical_rounds' && tieneEq(c, 'import_source', 'fedegolf'))
    expect(tarjetas.map((c) => c.limit)).toEqual([5])
  })

  it.each([
    ['fedegolf_credentials', 'fedegolf'],
    ['tarjetas', 'tarjetasFedegolf'],
    ['players', 'torneosQueJuego'],
    ['tournaments', 'torneosQueOrganizo'],
    ['rondas_libres', 'rondasEnJuego'],
    ['rondas_donde_juego', 'rondasEnJuego'],
    ['rondas', 'rondas'],
    ['course_holes', 'rondas'],
  ] as const)('si falla %s, solo cae su bloque (%s) y se reporta', async (falla, cae) => {
    const { cliente } = clienteFalso(base({ [falla]: true }))
    const d = await cargarMiGolfCon(cliente, U)
    for (const [nombre, b] of Object.entries(d)) {
      expect(b.ok, nombre).toBe(nombre !== cae)
    }
    expect(captureError).toHaveBeenCalled()
  })

  it('las rondas se paginan de a 1000 (PostgREST corta ahí sin avisar): 1003 rondas = 2 páginas, todas', async () => {
    const r = base()
    const { cliente, consultas } = clienteFalso((c) => {
      if (c.tabla !== 'historical_rounds' || tieneEq(c, 'import_source')) return r(c)
      const n = c.range?.[0] === 0 ? 1000 : 3
      return { data: Array.from({ length: n }, (_, i) => ({ ...RONDA, id: `r${c.range?.[0]}-${i}` })), error: null }
    })
    const d = await cargarMiGolfCon(cliente, U)
    const paginas = consultas.filter((c) => c.tabla === 'historical_rounds' && !tieneEq(c, 'import_source'))
    expect(paginas.map((c) => c.range)).toEqual([[0, 999], [1000, 1999]])
    expect(d.rondas.ok && d.rondas.data.paraIndice.length).toBe(1003)
  })

  it('si falla el catálogo de canchas, caen las rondas y las tarjetas (error ≠ vacío); el resto sigue', async () => {
    const { cliente } = clienteFalso(base({ courses: true }))
    const d = await cargarMiGolfCon(cliente, U)
    for (const [nombre, b] of Object.entries(d)) {
      expect(b.ok, nombre).toBe(nombre !== 'rondas' && nombre !== 'tarjetasFedegolf')
    }
  })

  it('sin fila en profiles (cuenta nueva): perfil vacío (ok null), y las rondas se leen igual', async () => {
    const r = base()
    const { cliente } = clienteFalso((c) => (c.tabla === 'profiles' ? { data: null, error: null } : r(c)))
    const d = await cargarMiGolfCon(cliente, U)
    expect(d.perfil).toEqual({ ok: true, data: null })
    expect(d.rondas.ok).toBe(true)
    expect(captureError).not.toHaveBeenCalled()
  })

  it('si falla el perfil, caen el perfil y las rondas (sin género no se adivina la ficha); el resto sigue', async () => {
    const { cliente } = clienteFalso(base({ profiles: true }))
    const d = await cargarMiGolfCon(cliente, U)
    expect(d.perfil.ok).toBe(false)
    expect(d.rondas.ok).toBe(false)
    expect([d.fedegolf, d.tarjetasFedegolf, d.torneosQueJuego, d.torneosQueOrganizo, d.rondasEnJuego].every((b) => b.ok)).toBe(true)
  })

  it('sin fila de credenciales = no vinculado (ok), no error', async () => {
    const r = base()
    const { cliente } = clienteFalso((c) => (c.tabla === 'fedegolf_credentials' ? { data: null, error: null } : r(c)))
    const d = await cargarMiGolfCon(cliente, U)
    expect(d.fedegolf).toEqual({ ok: true, data: { status: expect.objectContaining({ vinculado: false, requiereReconexion: false }), ultimoSyncTarjetas: null } })
  })

  it('una excepción (no un {error}) también queda en su bloque', async () => {
    const r = base()
    const { cliente } = clienteFalso((c) => { if (c.tabla === 'players') throw new Error('red'); return r(c) })
    const d = await cargarMiGolfCon(cliente, U)
    expect(d.torneosQueJuego.ok).toBe(false)
    expect(d.torneosQueOrganizo.ok).toBe(true)
  })
})

describe('rondas en juego: quien anota en dos torneos lee el evento de cada uno', () => {
  const tarjeta = (id: string, torneoId: string, slug: string) => ({
    id, codigo: id.toUpperCase(), course_name: 'C.G. Los Leones', fecha: '2026-12-09', estado: 'en_curso', admin_mode: true, admin_user_id: U,
    formato_juego: 'stroke_play', holes: 9, courses: null, tournament_groups: [{ tournaments: { id: torneoId, slug, name: slug, status: 'in_progress' } }],
  })
  // La de los eventos de las tarjetas (la del organizador también lee torneos_dos_formatos, con otro filtro).
  const deLosTorneos = (c: Consulta) => c.tabla === 'torneos_dos_formatos' && c.or.some((o) => o.includes('.in.('))
  const conDos = (evento: Respuesta): Responder => {
    const r = base()
    return (c) => c.tabla === 'rondas_libres' && !tieneEq(c, 'ronda_libre_jugadores.user_id')
      ? { data: [tarjeta('ryd', 'T-R', 'lb-ryder'), tarjeta('ph', 'T-P', 'lb-ph')], error: null }
      : deLosTorneos(c) ? evento : r(c)
  }

  it('dos torneos: una consulta al evento y cada tarjeta lleva el suyo (con el status del torneo)', async () => {
    const { cliente, consultas } = clienteFalso(conDos({ data: [{ slug: 'lb-open', nombre: 'LB Open 2026', torneo_primero: 'T-R', torneo_segundo: 'T-P' }], error: null }))
    const d = await cargarMiGolfCon(cliente, U)
    const ev = consultas.filter(deLosTorneos)
    expect(ev).toHaveLength(1)
    expect(ev[0].or).toEqual(['torneo_primero.in.(T-R,T-P),torneo_segundo.in.(T-R,T-P)'])
    const deTorneo = d.rondasEnJuego.ok ? d.rondasEnJuego.data.filter((r) => r.anoto) : []
    expect(deTorneo.map((r) => r.torneo)).toEqual([
      { slug: 'lb-ryder', nombre: 'lb-ryder', status: 'in_progress', evento: { slug: 'lb-open', nombre: 'LB Open 2026' } },
      { slug: 'lb-ph', nombre: 'lb-ph', status: 'in_progress', evento: { slug: 'lb-open', nombre: 'LB Open 2026' } },
    ])
  })

  it('si el evento no se puede leer, se reporta y las tarjetas siguen (sin evento): el bloque no cae', async () => {
    const { cliente } = clienteFalso(conDos({ data: null, error: { message: 'boom', code: 'XX000' } }))
    const d = await cargarMiGolfCon(cliente, U)
    expect(d.rondasEnJuego.ok && d.rondasEnJuego.data.filter((r) => r.anoto).map((r) => r.torneo?.evento)).toEqual([null, null])
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'mi-golf.eventos-de-las-tarjetas' }))
  })

  it('con un solo torneo no se consulta el evento', async () => {
    const { cliente, consultas } = clienteFalso(base())
    await cargarMiGolfCon(cliente, U)
    expect(consultas.some(deLosTorneos)).toBe(false)
  })
})

describe('torneos que juego: players.status', () => {
  const t = (id: string) => ({ id, name: id, slug: id, status: 'open', date_start: '2026-12-10', date_end: null, courses: null })

  it('pide el status; retirado y DQ salen de todo; pending y waitlist quedan con su inscripción', async () => {
    const r = base()
    const filas = [
      { status: 'withdrawn', tournaments: t('RET') },
      { status: 'disqualified', tournaments: t('DQ') },
      { status: 'pending', tournaments: t('PEN') },
      { status: 'waitlist', tournaments: t('WL') },
      { status: 'approved', tournaments: t('OK') },
    ]
    const { cliente, consultas } = clienteFalso((c) => (c.tabla === 'players' ? { data: filas, error: null } : r(c)))
    const d = await cargarMiGolfCon(cliente, U)
    expect(consultas.find((c) => c.tabla === 'players')?.select).toMatch(/^status, tournaments[(]/)
    expect(d.torneosQueJuego.ok && d.torneosQueJuego.data.map((x) => [x.id, x.miInscripcion])).toEqual([
      ['PEN', 'pending'], ['WL', 'waitlist'], ['OK', 'approved'],
    ])
  })

  it('dos filas en el mismo torneo: gana la aprobada; solo filas de retiro: fuera', async () => {
    const r = base()
    const filas = [
      { status: 'pending', tournaments: t('A') },
      { status: 'approved', tournaments: t('A') },
      { status: 'withdrawn', tournaments: t('A') },
      { status: 'withdrawn', tournaments: t('B') },
    ]
    const { cliente } = clienteFalso((c) => (c.tabla === 'players' ? { data: filas, error: null } : r(c)))
    const d = await cargarMiGolfCon(cliente, U)
    expect(d.torneosQueJuego.ok && d.torneosQueJuego.data.map((x) => [x.id, x.miInscripcion])).toEqual([['A', 'approved']])
  })
})

describe('cargarMiGolf (sesión)', () => {
  it('el usuario sale de auth.getUser(), no de un parámetro', async () => {
    const { cliente, consultas } = clienteFalso(base())
    const getUser = vi.fn(async () => ({ data: { user: { id: U } }, error: null }))
    vi.mocked(createClient).mockResolvedValue({ ...cliente, auth: { getUser } } as never)
    const d = await cargarMiGolf()
    expect(getUser).toHaveBeenCalled()
    expect(d?.perfil.ok).toBe(true)
    expect(consultas.find((c) => c.tabla === 'profiles')?.eq).toEqual([['id', U]])
  })

  it('sin sesión: null, sin leer nada', async () => {
    const { cliente, consultas } = clienteFalso(base())
    vi.mocked(createClient).mockResolvedValue({ ...cliente, auth: { getUser: async () => ({ data: { user: null }, error: null }) } } as never)
    expect(await cargarMiGolf()).toBeNull()
    expect(consultas).toHaveLength(0)
  })
})
