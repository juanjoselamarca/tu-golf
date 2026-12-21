import { describe, it, expect, vi, beforeEach } from 'vitest'

// --- mocks ---

const mockGetUser = vi.fn()
const access = vi.hoisted(() => ({ admins: {} as Record<string, Record<string, string>>, error: null as Error | null }))
vi.mock('@/lib/data/tournaments/access', async (orig) =>
  (await import('@/lib/data/tournaments/__fixtures__/tournament-access')).withTestAccess(await orig(), access))
vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({
    auth: { getUser: mockGetUser },
  }),
}))

vi.mock('next/headers', () => ({
  cookies: () => ({
    getAll: () => [],
    set: () => {},
  }),
}))

const mockFrom = vi.fn()
vi.mock('@/lib/supabaseAdmin', () => ({
  createAdminClient: () => ({ from: mockFrom }),
}))

/** Tees hermanos (LB-24) y tabla de SI (LB-22): probados en su módulo; acá, el cableado. */
const cartaPorTee = new Map<string, string>()
const teesDeLaCancha: Array<Record<string, unknown>> = []
const mockRefijar = vi.fn(async (): Promise<'ok' | 'pendiente'> => 'ok')
vi.mock('@/lib/data/tournaments/tabla-si-del-match', async (orig) => ({
  avisoDeTablaDeSi: (await orig<typeof import('@/lib/data/tournaments/tabla-si-del-match')>()).avisoDeTablaDeSi,
  contextoTeesDelTorneo: async () => ({ teesDelTorneo: null, courseTees: teesDeLaCancha, cartaPorTee }),
  // P1-2: el PATCH alinea el tee de la fila de la tarjeta y re-fija (probado en su módulo); acá, el cableado.
  alinearTeeYRefijarDelInscrito: (...a: unknown[]) => mockRefijar(...(a as [])),
}))
vi.mock('@/lib/error-tracking', () => ({
  captureError: vi.fn().mockResolvedValue(undefined),
}))

import { PATCH } from './route'
import { CAMBIOS_POR_VENTANA, MENSAJE_DEMASIADOS_CAMBIOS } from '@/lib/api/gestion-en-juego'

const ORGANIZER_ID = 'user-org-123'
const TOURNAMENT_ID = 'tour-123'
const VALID_TEE_ID = '12345678-1234-4234-9234-123456789abc'

beforeEach(() => {
  mockGetUser.mockReset()
  mockFrom.mockReset()
  teesDeLaCancha.length = 0
  // Default: authenticated user
  mockGetUser.mockResolvedValue({ data: { user: { id: ORGANIZER_ID } } })
  access.admins = { [TOURNAMENT_ID]: { adm: 'admin' }, 'otro-torneo': { ajeno: 'admin' } }
  access.error = null
})

function makeReq(body: unknown) {
  return new Request('http://test/api/torneos/abc/players/p1', {
    method: 'PATCH',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  })
}

/** Build a chainable Supabase mock that is also thenable (like real PostgREST builder) */
function chain(result: { data: unknown; error: unknown }) {
  const obj: Record<string, unknown> = {}
  obj.select = vi.fn().mockReturnValue(obj)
  obj.eq = vi.fn().mockReturnValue(obj)
  obj.single = vi.fn().mockResolvedValue(result)
  obj.maybeSingle = vi.fn().mockResolvedValue(result)
  obj.update = vi.fn().mockReturnValue(obj)
  // Make it thenable so `await supabase.from(...).update(...).eq(...).eq(...)` works
  obj.then = (resolve: (v: unknown) => void) => Promise.resolve(result).then(resolve)
  return obj
}

/** Set up mockFrom to handle the standard flow: tournament → player → (tee) → update */
function setupMocks(opts: {
  tournament?: { id: string; course_id: string; organizer_id: string; status?: string; tees?: string | null; modo_juego?: string; hcp_calc_mode?: string } | null
  player?: { id: string; tee_id?: string | null; genero?: string | null } | null
  courseTee?: { course_id: string; rating?: number | null; slope?: number | null } | null
  updateError?: { message: string } | null
}) {
  let playerCall = 0
  mockFrom.mockImplementation((table: string) => {
    if (table === 'tournaments') {
      const data = opts.tournament ?? null
      return chain({ data, error: data ? null : { message: 'not found' } })
    }
    if (table === 'players') {
      playerCall++
      if (playerCall === 1) {
        // player existence check (select)
        const data = opts.player ?? null
        return chain({ data, error: data ? null : { message: 'not found' } })
      }
      // players update — .update().eq().eq() resolves directly
      return chain({ data: null, error: opts.updateError ?? null })
    }
    if (table === 'course_tees') {
      return chain({ data: opts.courseTee ?? null, error: null })
    }
    return chain({ data: null, error: null })
  })
}

describe('PATCH /api/torneos/[slug]/players/[playerId]', () => {
  it('401 si no está autenticado', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } })
    const res = await PATCH(makeReq({ tee_id: null }), { params: Promise.resolve({ slug: 'abc', playerId: 'p1' }) })
    expect(res.status).toBe(401)
    const j = await res.json()
    expect(j.error).toBe('unauthorized')
  })

  it('400 si body no es JSON válido', async () => {
    const req = new Request('http://test/x', {
      method: 'PATCH',
      body: 'not-json',
      headers: { 'content-type': 'application/json' },
    })
    const res = await PATCH(req, { params: Promise.resolve({ slug: 'abc', playerId: 'p1' }) })
    expect(res.status).toBe(400)
    const j = await res.json()
    expect(j.error).toBe('invalid_json')
  })

  it('400 si tee_id no es UUID', async () => {
    const res = await PATCH(makeReq({ tee_id: 'not-a-uuid' }), { params: Promise.resolve({ slug: 'abc', playerId: 'p1' }) })
    expect(res.status).toBe(400)
  })

  it('403 si el usuario no es el organizador', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'otro-user' } } })
    setupMocks({
      tournament: { id: TOURNAMENT_ID, course_id: 'c1', organizer_id: ORGANIZER_ID },
    })
    const res = await PATCH(makeReq({ tee_id: null }), { params: Promise.resolve({ slug: 'abc', playerId: 'p1' }) })
    expect(res.status).toBe(403)
    const j = await res.json()
    expect(j.error).toBe('forbidden')
  })

  it('un admin del torneo cambia el tee como el dueño; el de otro torneo → 403; acceso ilegible → 503', async () => {
    const params = { params: Promise.resolve({ slug: 'abc', playerId: 'p1' }) }
    const tournament = { id: TOURNAMENT_ID, course_id: 'c1', organizer_id: ORGANIZER_ID }
    mockGetUser.mockResolvedValue({ data: { user: { id: 'adm' } } })
    setupMocks({ tournament, player: { id: 'p1' } })
    expect((await PATCH(makeReq({ tee_id: null }), params)).status).toBe(200)
    mockGetUser.mockResolvedValue({ data: { user: { id: 'ajeno' } } })
    setupMocks({ tournament, player: { id: 'p1' } })
    expect((await PATCH(makeReq({ tee_id: null }), params)).status).toBe(403)
    access.error = new Error('down')
    setupMocks({ tournament, player: { id: 'p1' } })
    expect((await PATCH(makeReq({ tee_id: null }), params)).status).toBe(503)
  })

  it('404 si tournament no existe', async () => {
    setupMocks({ tournament: null })
    const res = await PATCH(makeReq({ tee_id: VALID_TEE_ID }), { params: Promise.resolve({ slug: 'abc', playerId: 'p1' }) })
    expect(res.status).toBe(404)
  })

  it('404 si el jugador no pertenece al torneo', async () => {
    setupMocks({
      tournament: { id: TOURNAMENT_ID, course_id: 'c1', organizer_id: ORGANIZER_ID },
      player: null,
    })
    const res = await PATCH(makeReq({ tee_id: null }), { params: Promise.resolve({ slug: 'abc', playerId: 'p1' }) })
    expect(res.status).toBe(404)
    const j = await res.json()
    expect(j.error).toBe('player_not_in_tournament')
  })

  it('200 con tee_id null (limpia asignación)', async () => {
    setupMocks({
      tournament: { id: TOURNAMENT_ID, course_id: 'c1', organizer_id: ORGANIZER_ID },
      player: { id: 'p1' },
    })
    const res = await PATCH(makeReq({ tee_id: null }), { params: Promise.resolve({ slug: 'abc', playerId: 'p1' }) })
    expect(res.status).toBe(200)
  })

  describe('quitar el tee con el torneo en juego (neto WHS) no lo deja sin HCP', () => {
    const BLANCO = { id: VALID_TEE_ID, nombre: 'Blanco', rating: 71.6, slope: 137, yardaje_total: null, genero: 'M' }
    const enJuego = (o: { status?: string; tees?: string | null; modo_juego?: string } = {}) => ({
      id: TOURNAMENT_ID, course_id: 'c1', organizer_id: ORGANIZER_ID, status: 'in_progress', tees: null, modo_juego: 'neto', hcp_calc_mode: 'whs', ...o,
    })
    const quitar = () => PATCH(makeReq({ tee_id: null }), { params: Promise.resolve({ slug: 'abc', playerId: 'p1' }) })

    it('sin otro tee que le calce → 409 con el texto que el panel muestra, y no se toca la base', async () => {
      teesDeLaCancha.push(BLANCO)
      setupMocks({ tournament: enJuego(), player: { id: 'p1', tee_id: VALID_TEE_ID, genero: 'M' } })
      const res = await quitar()
      expect(res.status).toBe(409)
      expect(await res.json()).toMatchObject({ error: 'Sin tee no hay HCP para su match. Elige otro tee en vez de quitarlo.', code: 'tee-sin-hcp' })
      expect(mockRefijar).not.toHaveBeenCalled()
    })

    it('con el tee del torneo de respaldo, antes de iniciar o en gross → 200', async () => {
      teesDeLaCancha.push(BLANCO)
      for (const torneo of [enJuego({ tees: 'Blanco' }), enJuego({ status: 'draft' }), enJuego({ modo_juego: 'gross' })]) {
        setupMocks({ tournament: torneo, player: { id: 'p1', tee_id: VALID_TEE_ID, genero: 'M' } })
        expect((await quitar()).status).toBe(200)
      }
    })
  })

  it('200 con tee_id válido (mismo course)', async () => {
    setupMocks({
      tournament: { id: TOURNAMENT_ID, course_id: 'course-abc', organizer_id: ORGANIZER_ID },
      player: { id: 'p1' },
      courseTee: { course_id: 'course-abc', rating: 71.2, slope: 128 },
    })
    const res = await PATCH(makeReq({ tee_id: VALID_TEE_ID }), { params: Promise.resolve({ slug: 'abc', playerId: 'p1' }) })
    expect(res.status).toBe(200)
  })

  it('409 si tee_id pertenece a otra cancha', async () => {
    setupMocks({
      tournament: { id: TOURNAMENT_ID, course_id: 'course-abc', organizer_id: ORGANIZER_ID },
      player: { id: 'p1' },
      courseTee: { course_id: 'course-OTRA' },
    })
    const res = await PATCH(makeReq({ tee_id: VALID_TEE_ID }), { params: Promise.resolve({ slug: 'abc', playerId: 'p1' }) })
    expect(res.status).toBe(409)
    const j = await res.json()
    expect(j.error).toBe('tee_belongs_to_other_course')
  })

  it('409 en español si el tee del torneo no tiene slope (no da HCP) y no lo guarda', async () => {
    setupMocks({
      tournament: { id: TOURNAMENT_ID, course_id: 'course-abc', organizer_id: ORGANIZER_ID },
      player: { id: 'p1' },
      courseTee: { course_id: 'course-abc', rating: 71.2, slope: null },
    })
    const res = await PATCH(makeReq({ tee_id: VALID_TEE_ID }), { params: Promise.resolve({ slug: 'abc', playerId: 'p1' }) })
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ error: 'Ese tee no tiene rating ni slope. Elige otro.', code: 'tee-sin-rating' })
  })

  it('LB-24: acepta el tee de la carta hermana (rojo · Damas) y re-fija la tabla de SI del match', async () => {
    cartaPorTee.set(VALID_TEE_ID, 'course-abc-damas')
    setupMocks({
      tournament: { id: TOURNAMENT_ID, course_id: 'course-abc', organizer_id: ORGANIZER_ID },
      player: { id: 'p1' },
      courseTee: { course_id: 'course-abc-damas', rating: 72.4, slope: 131 },
    })
    const res = await PATCH(makeReq({ tee_id: VALID_TEE_ID }), { params: Promise.resolve({ slug: 'abc', playerId: 'p1' }) })
    cartaPorTee.clear()
    expect(res.status).toBe(200)
    expect(mockRefijar).toHaveBeenCalledWith(expect.anything(), 'p1')
    expect(await res.json()).toEqual({ ok: true })
  })

  it('Fable #950 P2-a: si el re-fijado falla, 200 con tablaDeSi: pendiente (no se calla)', async () => {
    mockRefijar.mockResolvedValueOnce('pendiente')
    setupMocks({
      tournament: { id: TOURNAMENT_ID, course_id: 'course-abc', organizer_id: ORGANIZER_ID },
      player: { id: 'p1' },
      courseTee: { course_id: 'course-abc', rating: 71.2, slope: 128 },
    })
    const res = await PATCH(makeReq({ tee_id: VALID_TEE_ID }), { params: Promise.resolve({ slug: 'abc', playerId: 'p1' }) })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, tablaDeSi: 'pendiente' })
  })

  it('500 si update falla', async () => {
    setupMocks({
      tournament: { id: TOURNAMENT_ID, course_id: 'c1', organizer_id: ORGANIZER_ID },
      player: { id: 'p1' },
      updateError: { message: 'rls denied' },
    })
    const res = await PATCH(makeReq({ tee_id: null }), { params: Promise.resolve({ slug: 'abc', playerId: 'p1' }) })
    expect(res.status).toBe(500)
  })

  // LB Open: Ryder (12) + Padre-Hijo (~20) los arma el mismo organizador en la misma hora, y cada inscrito lleva su tee.
  // Con el tope viejo (30 por hora) el cambio 31 respondía 429 y la fila mostraba «rate_limited».
  describe('tope de cambios de tee', () => {
    const patchDe = async (organizador: string, n: number) => {
      mockGetUser.mockResolvedValue({ data: { user: { id: organizador } } })
      setupMocks({
        tournament: { id: TOURNAMENT_ID, course_id: 'course-abc', organizer_id: organizador },
        player: { id: `p${n}` },
      })
      return PATCH(makeReq({ tee_id: null }), { params: Promise.resolve({ slug: 'abc', playerId: `p${n}` }) })
    }

    it('el organizador asigna el tee de un torneo grande entero (64 seguidos) sin que lo frene', async () => {
      for (let n = 1; n <= 64; n++) {
        const res = await patchDe('org-torneo-grande', n)
        expect(res.status, `cambio ${n}`).toBe(200)
      }
    })

    it('un bucle sí se frena: pasado el tope responde 429 con un mensaje que el panel puede mostrar', async () => {
      for (let n = 1; n <= CAMBIOS_POR_VENTANA; n++) await patchDe('org-bucle', n)
      const res = await patchDe('org-bucle', CAMBIOS_POR_VENTANA + 1)
      expect(res.status).toBe(429)
      expect((await res.json()).error).toBe(MENSAJE_DEMASIADOS_CAMBIOS)
    })
  })
})
