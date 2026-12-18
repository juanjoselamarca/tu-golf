// Contrato del join-info SIN sesión: además del torneo público, la respuesta trae el cupo (`capacity`). Si
// desaparece, `/unirse` vuelve a ofrecer un formulario que el backend va a rechazar (409 "amplía el cupo").
import { describe, it, expect, vi } from 'vitest'
import { NextRequest } from 'next/server'

let user: { id: string } | null = null
vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user } }) } }),
}))
vi.mock('@/lib/supabaseAdmin', () => ({ createAdminClient: () => ({ admin: true }) }))
const captureError = vi.hoisted(() => vi.fn())
vi.mock('@/lib/error-tracking', () => ({ captureError }))

const TORNEO = { id: 't1', name: 'Copa', slug: 'copa', status: 'open', organizer_id: 'o1', course_id: 'c1' }
const joinFlow = vi.hoisted(() => ({
  fetchJoinInfoPublica: vi.fn(),
  fetchJoinInfo: vi.fn(),
  FICHA_EN_BORRADOR: 'borrador' as const,
}))
vi.mock('@/lib/data/tournaments/joinFlow', () => joinFlow)
const tournamentCapacity = vi.hoisted(() => vi.fn())
vi.mock('@/lib/data/tournaments/enrollPlayer', () => ({ tournamentCapacity }))

const getTees = vi.hoisted(() => vi.fn(async (): Promise<unknown[]> => []))
vi.mock('@/lib/data/course-tees', () => ({ getTeesElegiblesDelTorneo: getTees }))

// ¿Inscribe el comité? Por defecto, torneo suelto (null); los tests del evento lo cambian.
const comiteQueInscribe = vi.hoisted(() => vi.fn(async (): Promise<{ portada: string | null } | null> => null))
vi.mock('@/lib/data/torneos-dos-formatos', () => ({ comiteQueInscribe }))
// Quién organiza y los equipos de la copa (pantalla 5 del v4): se leen aparte y nunca tumban la respuesta.
const INVITACION = { organizador: 'Jugador 1', equipos: null }
const leerDatosDeLaInvitacion = vi.hoisted(() => vi.fn(async () => ({ organizador: 'Jugador 1', equipos: null })))
vi.mock('@/lib/data/tournaments/datos-de-la-invitacion', () => ({ leerDatosDeLaInvitacion }))

import { GET } from '../route'

const params = { params: Promise.resolve({ slug: 'copa' }) }
const req = () => new NextRequest('https://golfersplus.vercel.app/api/torneos/copa/join-info')

describe('GET /api/torneos/[slug]/join-info sin sesión', () => {
  it('adelanta el cupo junto al torneo público', async () => {
    joinFlow.fetchJoinInfoPublica.mockResolvedValueOnce(TORNEO)
    tournamentCapacity.mockResolvedValueOnce({ full: false, maxPlayers: 24, approved: 3 })

    const res = await GET(req(), params)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      tournament: TORNEO,
      courseTees: [],
      profile: null,
      alreadyRegistered: false,
      authenticated: false,
      capacity: { full: false, maxPlayers: 24, approved: 3 },
      comite: null,
      invitacion: INVITACION,
    })
    expect(leerDatosDeLaInvitacion).toHaveBeenCalledWith({ admin: true }, TORNEO)
    expect(tournamentCapacity).toHaveBeenCalledWith({ admin: true }, 't1')
    expect(joinFlow.fetchJoinInfo).not.toHaveBeenCalled()
  })

  it('torneo inexistente → 404 sin consultar el cupo', async () => {
    joinFlow.fetchJoinInfoPublica.mockResolvedValueOnce(null)
    const res = await GET(req(), params)
    expect(res.status).toBe(404)
    expect(tournamentCapacity).not.toHaveBeenCalled()
  })

  it('con sesión sigue el camino completo (perfil + alreadyRegistered), sin el cupo anónimo', async () => {
    user = { id: 'u1' }
    joinFlow.fetchJoinInfo.mockResolvedValueOnce({ tournament: TORNEO, profile: { id: 'u1' }, alreadyRegistered: true, esOrganizador: false })
    const res = await GET(req(), params)
    user = null
    expect(await res.json()).toEqual({
      tournament: TORNEO, profile: { id: 'u1' }, alreadyRegistered: true, authenticated: true, esOrganizador: false, comite: null, invitacion: INVITACION,
    })
    expect(tournamentCapacity).not.toHaveBeenCalled()
  })
})

// 25-nov-2026: con sesión, un error de la base al leer perfil o inscripción subía sin registrar. Ahora es un 500
// reintentable que queda en error_logs; nunca un 200 con «sin perfil» (botón Inscribirme muerto) o «no inscrito».
describe('GET join-info con sesión · la base falla', () => {
  it('500 lookup_failed y se registra', async () => {
    user = { id: 'u1' }
    joinFlow.fetchJoinInfo.mockRejectedValueOnce({ code: '57014' })
    const res = await GET(req(), params)
    user = null
    expect(res.status).toBe(500)
    expect((await res.json()).error).toBe('lookup_failed')
    expect(captureError).toHaveBeenCalledWith({ code: '57014' }, expect.objectContaining({ context: 'join-info' }))
  })
})

// 26-nov-2026: `tournamentCapacity` ya no cuenta 0 inscritos cuando la base falla (lanza). Sin sesión, ese error
// sale como 500 reintentable registrado; la pantalla /unirse muestra «Reintentar» en vez de un cupo inventado.
describe('GET join-info sin sesión · no se pudo leer el cupo', () => {
  it('500 lookup_failed y se registra', async () => {
    joinFlow.fetchJoinInfoPublica.mockResolvedValueOnce(TORNEO)
    tournamentCapacity.mockRejectedValueOnce({ code: '57014' })
    const res = await GET(req(), params)
    expect(res.status).toBe(500)
    expect((await res.json()).error).toBe('lookup_failed')
    expect(captureError).toHaveBeenCalledWith({ code: '57014' }, expect.objectContaining({ context: 'join-info.publica' }))
  })
})

describe('GET join-info sin sesión · tees de la cancha', () => {
  const CUPO = { full: false, maxPlayers: 24, approved: 3 }
  it('trae los tees de la cancha del torneo', async () => {
    joinFlow.fetchJoinInfoPublica.mockResolvedValueOnce(TORNEO)
    tournamentCapacity.mockResolvedValueOnce(CUPO)
    getTees.mockResolvedValueOnce([{ id: 't-azul' }])
    expect((await (await GET(req(), params)).json()).courseTees).toEqual([{ id: 't-azul' }])
    expect(getTees).toHaveBeenLastCalledWith({ admin: true }, 'c1')
  })
  it('no se pudieron leer: 200 sin el campo (es opcional) y se registra', async () => {
    joinFlow.fetchJoinInfoPublica.mockResolvedValueOnce(TORNEO)
    tournamentCapacity.mockResolvedValueOnce(CUPO)
    getTees.mockRejectedValueOnce({ code: '57014' })
    const res = await GET(req(), params)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ courseTees: [], teesNoLeidos: true })
    expect(captureError).toHaveBeenCalledWith({ code: '57014' }, expect.objectContaining({ context: 'join-info.tees' }))
  })
})

// Tanda 1 LB Open: en un torneo de evento inscribe el comité; join-info lo dice para que /unirse no ofrezca inscribirse.
describe('GET join-info · torneo de un evento', () => {
  it.each([null, { id: 'u1' }])('trae `comite` con la portada, con y sin sesión (user=%o)', async (quien) => {
    user = quien
    comiteQueInscribe.mockResolvedValueOnce({ portada: '/evento/lb-open' })
    if (quien) joinFlow.fetchJoinInfo.mockResolvedValueOnce({ tournament: TORNEO, profile: { id: 'u1' }, alreadyRegistered: false })
    else {
      joinFlow.fetchJoinInfoPublica.mockResolvedValueOnce(TORNEO)
      tournamentCapacity.mockResolvedValueOnce({ full: false, maxPlayers: null, approved: 0 })
    }
    const res = await GET(req(), params)
    user = null
    expect((await res.json()).comite).toEqual({ portada: '/evento/lb-open' })
    expect(comiteQueInscribe).toHaveBeenLastCalledWith({ admin: true }, 't1')
  })
})
