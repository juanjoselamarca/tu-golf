// PATCH /api/torneos/[slug]/edicion: sesión, permiso, gate de plan de la modalidad (el del dueño, solo si cambia el
// juego) y la traducción a HTTP del resultado (0 filas = 409 «cambió de estado»).
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const OWNER = 'owner-1'
let authUser: { id: string } | null
let puede: boolean
let rechazoPlan: { status: number; body: unknown } | null
const gate: unknown[][] = []
let resultado: unknown
const guardados: unknown[][] = []
let torneo: Record<string, unknown>
/** Prod antes de la migración de la llave: pedir `bracket_mode` da 42703 (y se relee sin ella). */
let sinColumnaBracketMode: boolean
const selects: string[] = []

vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: authUser } }) } }),
}))
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: () => ({ allowed: true }), rateLimitHeaders: () => ({}) }))
vi.mock('@/lib/supabaseAdmin', () => ({
  createAdminClient: () => ({
    from: () => ({
      select: (cols: string) => {
        selects.push(cols)
        const resp = sinColumnaBracketMode && cols.includes('bracket_mode')
          ? { data: null, error: { code: '42703', message: 'column tournaments.bracket_mode does not exist' } }
          : { data: torneo, error: null }
        return { eq: () => ({ maybeSingle: async () => resp }) }
      },
    }),
  }),
}))
vi.mock('@/lib/api/tournament-access', () => ({
  denyWithoutPermission: async () => (puede ? null : new Response(JSON.stringify({ error: 'forbidden' }), { status: 403 })),
}))
vi.mock('@/golf/billing/require-feature', () => ({
  checkModoAccess: async (...a: unknown[]) => { gate.push(a.slice(1)); return rechazoPlan },
}))
vi.mock('@/lib/data/tournaments/guardar-edicion-del-torneo', () => ({
  guardarEdicionDelTorneo: async (...a: unknown[]) => { guardados.push(a.slice(1)); return resultado },
}))

import { PATCH } from './route'

const cuerpo = (over: Record<string, unknown> = {}) => ({
  name: 'Ryder', courseId: '11111111-1111-4111-8111-111111111111', format: 'match_play', modo: 'neto', holeCount: 9,
  hoyoInicio: 1, coverImageUrl: null, dateStart: '2026-12-12',
  candados: { estructuraBloqueada: false, canchaBloqueada: false }, ...over,
})
const patch = (body: unknown) => PATCH(
  new NextRequest('https://golfersplus.vercel.app/api/torneos/ryder/edicion', {
    method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  }),
  { params: Promise.resolve({ slug: 'ryder' }) },
)

beforeEach(() => {
  authUser = { id: OWNER }; puede = true; rechazoPlan = null; gate.length = 0; guardados.length = 0
  sinColumnaBracketMode = false; selects.length = 0
  resultado = { estado: 'ok', teesSinEquivalente: 0 }
  torneo = { id: 't1', organizer_id: OWNER, status: 'open', format: 'match_play', formato_juego: 'match_play', modo_juego: 'gross', course_id: 'c1', total_rounds: 1, date_end: '2026-12-12' }
})

describe('PATCH edicion', () => {
  it('sin sesión: 401; sin permiso: 403, sin guardar', async () => {
    authUser = null
    expect((await patch(cuerpo())).status).toBe(401)
    authUser = { id: OWNER }; puede = false
    expect((await patch(cuerpo())).status).toBe(403)
    expect(guardados).toHaveLength(0)
  })

  it('cambia gross → neto: gate con el plan del DUEÑO; sin plan, 403 y no se guarda', async () => {
    rechazoPlan = { status: 403, body: { error: 'pro_required' } }
    const res = await patch(cuerpo())
    expect(res.status).toBe(403)
    expect(gate).toEqual([[OWNER, 'match_play', 'neto']])
    expect(guardados).toHaveLength(0)
  })

  it('misma modalidad y formato: no consulta el plan (un torneo neto no se traba por cambiarle el nombre)', async () => {
    torneo.modo_juego = 'neto'
    expect((await patch(cuerpo())).status).toBe(200)
    expect(gate).toHaveLength(0)
  })

  it('estructura fija: no consulta el plan aunque el cuerpo traiga otra modalidad', async () => {
    expect((await patch(cuerpo({ candados: { estructuraBloqueada: true, canchaBloqueada: true } }))).status).toBe(200)
    expect(gate).toHaveLength(0)
  })

  it('0 filas tocadas: 409 con «El torneo cambió de estado, recarga la página.»', async () => {
    resultado = { estado: 'cambio-de-estado' }
    const res = await patch(cuerpo())
    expect(res.status).toBe(409)
    expect((await res.json()).message).toBe('El torneo cambió de estado, recarga la página.')
  })

  it('ok: devuelve cuántos inscritos quedaron sin tee; total_rounds sale de la base, no del cliente', async () => {
    resultado = { estado: 'ok', teesSinEquivalente: 2 }
    const res = await patch(cuerpo({ totalRounds: 1 }))
    expect(await res.json()).toEqual({ ok: true, teesSinEquivalente: 2 })
    expect(guardados[0][3]).toMatchObject({ total_rounds: 1, format: 'match_play', course_id: 'c1' })
  })

  it('dato inválido (fecha, hoyos, equipos): 400 con el mensaje del servidor; date_end sale de la base', async () => {
    resultado = { estado: 'dato-invalido', mensaje: 'La fecha no puede quedar después de la ronda 2.' }
    const res = await patch(cuerpo())
    expect(res.status).toBe(400)
    expect((await res.json()).message).toBe('La fecha no puede quedar después de la ronda 2.')
    expect(guardados[0][3]).toMatchObject({ date_end: '2026-12-12' })
  })

  it('rechazo tras remapear los tees: el 500 lleva teesSinEquivalente (el aviso no se pierde)', async () => {
    resultado = { estado: 'rechazado', teesSinEquivalente: 2 }
    const res = await patch(cuerpo())
    expect(res.status).toBe(500)
    expect(await res.json()).toMatchObject({ error: 'rechazado', teesSinEquivalente: 2 })
  })

  it('rechazo sin remapeo: sin teesSinEquivalente', async () => {
    resultado = { estado: 'rechazado' }
    expect(await (await patch(cuerpo())).json()).not.toHaveProperty('teesSinEquivalente')
  })

  it('hándicap de juego: viaja al guardado con el estado y la modalidad de la base (el servidor decide si se puede)', async () => {
    torneo.modo_juego = 'neto'
    expect((await patch(cuerpo({ hcpPct: 85 }))).status).toBe(200)
    expect(guardados[0][1]).toMatchObject({ hcpPct: 85 })
    expect(guardados[0][3]).toMatchObject({ status: 'open', modo_juego: 'neto' })
  })

  it('bracket_mode de la fila viaja al guardado; si la fila no lo trae (undefined), viaja null', async () => {
    torneo = { ...torneo, bracket_mode: 'single_elimination' }
    await patch(cuerpo())
    expect(guardados[0][3]).toMatchObject({ bracket_mode: 'single_elimination' })
    torneo = { ...torneo, bracket_mode: undefined }
    await patch(cuerpo())
    expect(guardados[1][3]).toMatchObject({ bracket_mode: null })
  })

  it('prod sin la columna bracket_mode (42703): relee sin ella, guarda con bracket_mode null y responde 200', async () => {
    sinColumnaBracketMode = true
    const res = await patch(cuerpo())
    expect(res.status).toBe(200)
    expect(selects).toHaveLength(2)
    expect(selects[1]).not.toContain('bracket_mode')
    expect((guardados[0][3] as { bracket_mode: unknown }).bracket_mode).toBeNull()
  })

  it('sin hcpPct en el cuerpo: no viaja (lo guardado no se toca)', async () => {
    await patch(cuerpo())
    expect(guardados[0][1]).not.toHaveProperty('hcpPct')
  })

  it('torneo empezado: 409 «el hándicap de juego queda fijo»', async () => {
    resultado = { estado: 'hcp-pct-fijo' }
    const res = await patch(cuerpo({ hcpPct: 85 }))
    expect(res.status).toBe(409)
    expect((await res.json()).message).toBe('El torneo ya empezó: el hándicap de juego queda fijo. Recarga la página.')
  })

  it('tarjetas armadas por un inicio que falló: 409 con el motivo real (no «el torneo ya empezó»)', async () => {
    resultado = { estado: 'con-tarjetas' }
    const res = await patch(cuerpo({ holeCount: 9 }))
    expect(res.status).toBe(409)
    expect((await res.json()).message).toBe('Formato, modalidad, hoyos, cancha y hándicap de juego quedaron fijos: las tarjetas se armaron al intentar iniciar. Inicia el torneo. Recarga la página.')
  })

  it('no se pudieron leer las tarjetas: 500 reintentable', async () => {
    resultado = { estado: 'tarjetas-sin-leer' }
    const res = await patch(cuerpo({ hcpPct: 85 }))
    expect(res.status).toBe(500)
    expect((await res.json()).message).toMatch(/Intenta de nuevo\.$/)
  })

  it('portada que la ficha no pintaría (sin https://): 400 sin guardar', async () => {
    expect((await patch(cuerpo({ coverImageUrl: 'www.club.cl/afiche.jpg' }))).status).toBe(400)
    expect(guardados).toHaveLength(0)
  })

  it('hcpPct no entero: 400 sin guardar', async () => {
    expect((await patch(cuerpo({ hcpPct: 85.5 }))).status).toBe(400)
    expect((await patch(cuerpo({ hcpPct: '85' }))).status).toBe(400)
    expect(guardados).toHaveLength(0)
  })

  it('primera salida: «HH:MM» o null viajan al guardado; otra forma, 400 sin guardar (PR 11b)', async () => {
    await patch(cuerpo({ firstTeeTime: '09:30' }))
    expect(guardados[0][1]).toMatchObject({ firstTeeTime: '09:30' })
    await patch(cuerpo({ firstTeeTime: null }))
    expect(guardados[1][1]).toMatchObject({ firstTeeTime: null })
    await patch(cuerpo())
    expect(guardados[2][1]).not.toHaveProperty('firstTeeTime')
    expect((await patch(cuerpo({ firstTeeTime: '9:30' }))).status).toBe(400)
    expect((await patch(cuerpo({ firstTeeTime: '24:00' }))).status).toBe(400)
    expect(guardados).toHaveLength(3)
  })

  it('cuerpo inválido: 400', async () => {
    expect((await patch(cuerpo({ modo: 'medio' }))).status).toBe(400)
  })
})
