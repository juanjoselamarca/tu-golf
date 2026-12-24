// `reopen_tarjeta`: reabrir UNA tarjeta finalizada con el torneo en juego (LB Open, corregir un hoyo sin reabrir todo).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { reopenTarjetaAction } from '../tournament-lifecycle-actions'
import { reabrirTarjetaDelGrupo } from '@/lib/data/tournaments/lifecycle'
import { captureError } from '@/lib/error-tracking'
import type { Svc } from '../game-errors'
import type { TournamentAccess } from '@/lib/data/tournaments/access'

vi.mock('@/lib/data/tournaments/lifecycle', () => ({
  openTournament: vi.fn(), revertToDraft: vi.fn(), closeTournament: vi.fn(), reopenTournament: vi.fn(),
  reabrirTarjetaDelGrupo: vi.fn(),
}))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn(async () => undefined) }))

const svc = {} as Svc
const ORG = 'org-1'
const accessOf = (userId: string): TournamentAccess =>
  userId === ORG ? { role: 'owner', can: () => true } : { role: null, can: () => false }
const GRUPO = '11111111-1111-4111-8111-111111111111'

async function llamar(opts: { userId?: string; status?: string; grupo?: unknown } = {}) {
  const res = await reopenTarjetaAction(svc, 't1', accessOf(opts.userId ?? ORG), opts.status ?? 'in_progress', { grupo_id: 'grupo' in opts ? opts.grupo : GRUPO })
  return { status: res.status, body: await res.json() as { error?: string; code?: string; success?: boolean } }
}

beforeEach(() => {
  vi.mocked(reabrirTarjetaDelGrupo).mockReset()
  vi.mocked(captureError).mockClear()
})

describe('reopenTarjetaAction', () => {
  it('403 si no es el organizador, sin tocar la base', async () => {
    const r = await llamar({ userId: 'otro' })
    expect(r.status).toBe(403)
    expect(reabrirTarjetaDelGrupo).not.toHaveBeenCalled()
  })

  it('409 con el torneo cerrado: «Reabre el torneo primero»', async () => {
    const r = await llamar({ status: 'closed' })
    expect(r.status).toBe(409)
    expect(r.body.error).toContain('Reabre el torneo primero')
    expect(reabrirTarjetaDelGrupo).not.toHaveBeenCalled()
  })

  it.each(['draft', 'open', 'official', 'cancelled'])('409 con el torneo %s (solo en juego)', async (status) => {
    const r = await llamar({ status })
    expect(r.status).toBe(409)
    expect(reabrirTarjetaDelGrupo).not.toHaveBeenCalled()
  })

  it('400 sin grupo_id válido', async () => {
    expect((await llamar({ grupo: undefined })).status).toBe(400)
    expect((await llamar({ grupo: 'x; drop' })).status).toBe(400)
    expect(reabrirTarjetaDelGrupo).not.toHaveBeenCalled()
  })

  it('éxito: reabre la tarjeta de ESE grupo de ESE torneo', async () => {
    vi.mocked(reabrirTarjetaDelGrupo).mockResolvedValue('reabierta')
    const r = await llamar()
    expect(r.status).toBe(200)
    expect(r.body.success).toBe(true)
    expect(reabrirTarjetaDelGrupo).toHaveBeenCalledWith(svc, 't1', GRUPO)
  })

  it('404 tarjeta_no_encontrada si el grupo no es del torneo o no tiene tarjeta', async () => {
    vi.mocked(reabrirTarjetaDelGrupo).mockResolvedValue('sin_tarjeta')
    const r = await llamar()
    expect(r.status).toBe(404)
    expect(r.body.code).toBe('tarjeta_no_encontrada')
  })

  it('409 tarjeta_en_curso si la tarjeta no estaba finalizada (idempotente: no escribe)', async () => {
    vi.mocked(reabrirTarjetaDelGrupo).mockResolvedValue('ya_en_curso')
    const r = await llamar()
    expect(r.status).toBe(409)
    expect(r.body.code).toBe('tarjeta_en_curso')
  })

  it('409 si el match siguiente de la llave ya empezó (la tarjeta volvió a finalizada)', async () => {
    vi.mocked(reabrirTarjetaDelGrupo).mockResolvedValue('siguiente_jugado')
    const r = await llamar()
    expect(r.status).toBe(409)
    expect(r.body.error).toBe('El match siguiente ya empezó: esta tarjeta ya no se puede reabrir.')
  })

  it('409 «Deshaz la decisión del comité primero.» si el comité decidió ese cruce de la llave', async () => {
    vi.mocked(reabrirTarjetaDelGrupo).mockResolvedValue('decidido_por_el_comite')
    const r = await llamar()
    expect(r.status).toBe(409)
    expect(r.body.error).toBe('Deshaz la decisión del comité primero.')
    expect(r.body.code).toBeUndefined()
  })

  it('409 «Reabre el torneo primero» si el torneo se cerró mientras se reabría (la tarjeta volvió a finalizada)', async () => {
    vi.mocked(reabrirTarjetaDelGrupo).mockResolvedValue('torneo_cerrado')
    const r = await llamar()
    expect(r.status).toBe(409)
    expect(r.body.error).toContain('Reabre el torneo primero')
    expect(r.body.code).toBeUndefined()
  })

  it('500 reportado si la base falla', async () => {
    vi.mocked(reabrirTarjetaDelGrupo).mockRejectedValue(new Error('caída'))
    const r = await llamar()
    expect(r.status).toBe(500)
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'game-engine.reopen_tarjeta' }))
  })
})
