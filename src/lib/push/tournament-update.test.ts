import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PushSender, PushSubscriptionRow } from './deliver'
import { createFakeAdmin, filterValue, opsOf, type FakeOp, type FakeResponse } from './__tests__/fake-admin'
import type { TorneoEnVivo } from '@/lib/data/tournaments/en-vivo'
import { vistaPublica, torneoPublicaNetoCompleto } from '@/lib/data/tournaments/vista-publica'
import { KNOWN_FORMAT_KEYS, seJuegaComoCopa } from '@/golf/formats'
import type { FormatoJuego, ModoJuego } from '@/golf/core/rules'

const armar = vi.fn()
const fetchCard = vi.fn()
const fetchEquipos = vi.fn()
const captureError = vi.fn()
vi.mock('@/lib/data/tournaments/en-vivo-servidor', () => ({ armarTorneoEnVivoParaRuta: (...a: unknown[]) => armar(...a) }))
vi.mock('@/lib/data/tournaments/tarjetas-que-anoto', () => ({ fetchTorneoDeLaTarjeta: (...a: unknown[]) => fetchCard(...a) }))
vi.mock('@/lib/data/ronda-libre', () => ({ fetchEquiposDeRondas: (...a: unknown[]) => fetchEquipos(...a) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))

const { pushTournamentUpdate, pushTournamentFinal } = await import('./tournament-update')

const T_ID = 't-1'
const sub = (id: string, user_id: string | null): PushSubscriptionRow & { id: string; user_id: string | null } =>
  ({ id, user_id, endpoint: `https://push/${id}`, p256dh: 'k', auth: 'a' })

interface Watcher { user_id?: string; push_subscription_id?: string; player_id?: string; group_id?: string }
const watcher = (w: Watcher) => ({ user_id: null, push_subscription_id: null, player_id: null, group_id: null, ...w })

function board(over: {
  modoReal?: 'gross' | 'neto'; format?: string; visorConSesion?: boolean; publicaNetoCompleto?: boolean
  players?: unknown[]; teams?: unknown[]; copa?: unknown; equiposNoDisponibles?: boolean
} = {}): TorneoEnVivo {
  const modoReal = over.modoReal ?? 'gross'
  const vista = vistaPublica({
    visorConSesion: over.visorConSesion ?? true, caminoRondaLibre: true, modoJuego: modoReal as ModoJuego,
    formatoJuego: (over.format ?? 'stroke_play') as FormatoJuego, publicaNetoCompleto: over.publicaNetoCompleto,
  })
  return {
    tournament: {
      id: T_ID, slug: 'lb-open', name: 'LB Open', format: vista.formato, modo: vista.modo, modoReal, vista,
      caminoRondaLibre: true, hole_count: 18,
    },
    players: over.players ?? [
      { id: 'rlj-1', name: 'Juan José Lamarca', gross_total: 34, vs_par: -2, thru: 9, clave_empate: 'a' },
      { id: 'rlj-2', name: 'Pedro González', gross_total: 36, vs_par: 0, thru: 9, clave_empate: 'b' },
    ],
    teams: over.teams ?? [],
    ...(over.copa ? { copa: over.copa } : {}),
    ...(over.equiposNoDisponibles ? { equiposNoDisponibles: true } : {}),
  } as unknown as TorneoEnVivo
}

function setup(opts: {
  watchers?: Watcher[]
  watchersError?: { message: string; code?: string }
  subscriptions?: ReturnType<typeof sub>[]
  deleteError?: (op: FakeOp) => boolean
} = {}) {
  const subs = opts.subscriptions ?? []
  return createFakeAdmin((op): FakeResponse | undefined => {
    if (op.table === 'tournament_watchers' && op.verb === 'select') {
      return opts.watchersError ? { error: opts.watchersError } : { data: (opts.watchers ?? []).map(watcher) }
    }
    if (op.table === 'tournament_watchers' && op.verb === 'delete' && opts.deleteError?.(op)) return { error: { message: 'boom' } }
    if (op.table === 'tournament_groups') {
      return { data: [
        { id: 'g-1', ronda_libre_id: 'r-1', tournament_group_players: [{ player_id: 'p-1', jugador_ronda_id: 'rlj-1' }] },
        { id: 'g-2', ronda_libre_id: 'r-2', tournament_group_players: [{ player_id: 'p-2', jugador_ronda_id: 'rlj-2' }] },
      ] }
    }
    if (op.table === 'tournaments') return { data: { slug: 'lb-open' } }
    if (op.table === 'push_subscriptions' && op.verb === 'select') {
      const [, column, ids] = op.filters.find((f) => f[0] === 'in') ?? []
      return { data: subs.filter((s) => (ids as string[]).includes(column === 'user_id' ? s.user_id ?? '' : s.id)) }
    }
    return undefined
  })
}

function recorder(fail: (sub: PushSubscriptionRow) => number | null = () => null) {
  const calls: Array<{ endpoint: string; payload: ReturnType<typeof JSON.parse>; ttl: number; topic?: string }> = []
  const send: PushSender = async (s, payload, opts) => {
    calls.push({ endpoint: s.endpoint, payload: JSON.parse(payload), ttl: opts.ttlSeconds, topic: opts.topic })
    const code = fail(s)
    if (code) throw Object.assign(new Error('push'), { statusCode: code })
  }
  return { send, calls }
}

beforeEach(() => {
  armar.mockReset(); fetchCard.mockReset(); fetchEquipos.mockReset(); captureError.mockReset()
  fetchCard.mockResolvedValue({ slug: 'lb-open', nombre: 'LB Open', grupo: 'Grupo 1', torneoId: T_ID, grupoId: 'g-1', inscritos: [{ playerId: 'p-1', jugadorRondaId: 'rlj-1' }] })
  fetchEquipos.mockResolvedValue(new Map())
})

describe('pushTournamentUpdate', () => {
  it('a card outside a tournament ends without reading followers', async () => {
    fetchCard.mockResolvedValue(null)
    const { admin, ops } = setup()
    expect(await pushTournamentUpdate(admin, 'r-1', recorder().send)).toEqual({ status: 'skipped', reason: 'not_a_tournament_card' })
    expect(opsOf(ops, 'tournament_watchers', 'select')).toHaveLength(0)
  })

  it('without followers the board is not armed', async () => {
    const { admin, ops } = setup()
    expect(await pushTournamentUpdate(admin, 'r-1', recorder().send)).toEqual({ status: 'skipped', reason: 'no_watchers' })
    expect(armar).not.toHaveBeenCalled()
    expect(opsOf(ops, 'tournament_groups', 'select')).toHaveLength(0)
  })

  it('without the table (deploy before the migration) it is a warning and nothing else', async () => {
    const { admin } = setup({ watchersError: { message: 'relation does not exist', code: '42P01' } })
    expect(await pushTournamentUpdate(admin, 'r-1', recorder().send)).toEqual({ status: 'skipped', reason: 'no_watchers' })
    expect(armar).not.toHaveBeenCalled()
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ level: 'warning' }))
  })

  it('only the followers of the tournament and of this group: a player of another group waits for his group', async () => {
    armar.mockResolvedValue(board())
    const { admin, ops } = setup({ watchers: [{ push_subscription_id: 's-other', player_id: 'p-2' }] })
    expect(await pushTournamentUpdate(admin, 'r-1', recorder().send)).toEqual({ status: 'skipped', reason: 'no_watchers' })
    expect(armar).not.toHaveBeenCalled()
    // Past the cap, the oldest followers are the ones kept: the same ones on every hole.
    expect(opsOf(ops, 'tournament_watchers', 'select')[0].order).toBe('created_at')
  })

  it('tournament follow: leader and top 3, versioned, without topic, the device gets the anonymous board', async () => {
    armar.mockResolvedValue(board())
    const { send, calls } = recorder()
    const { admin, ops } = setup({ watchers: [{ push_subscription_id: 's-1' }], subscriptions: [sub('s-1', null)] })
    const before = Date.now()
    const result = await pushTournamentUpdate(admin, 'r-1', send)
    expect(result).toMatchObject({ status: 'sent', sent: 1 })
    expect(armar).toHaveBeenCalledTimes(1)
    expect(armar).toHaveBeenCalledWith('lb-open', { visorConSesion: false })
    const { sentAt } = (calls[0].payload as { data: { sentAt: number } }).data
    expect(sentAt).toBeGreaterThanOrEqual(before)
    expect(sentAt).toBeLessThanOrEqual(Date.now())
    expect(calls).toHaveLength(1)
    expect(calls[0].topic).toBeUndefined()
    expect(calls[0].ttl).toBe(600)
    expect(calls[0].payload).toMatchObject({
      title: 'LB Open', body: '1 Lamarca -2 | 2 González E', tag: 'golfers-torneo-lb-open', type: 'tournament-follow', finished: false,
      data: { url: '/torneo/lb-open/en-vivo', finished: false, follow: { slug: 'lb-open' } },
    })
    expect(opsOf(ops, 'tournament_watchers', 'delete')).toHaveLength(0)
  })

  it('version: a push that read the tournament in play is older than its final, and a score corrected after it is newer', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      armar.mockResolvedValue(board())
      const { send, calls } = recorder()
      const { admin } = setup({ watchers: [{ push_subscription_id: 's-1' }], subscriptions: [sub('s-1', null)] })
      const card = await fetchCard()
      vi.setSystemTime(1_000_000)
      fetchCard.mockImplementationOnce(async () => {
        vi.setSystemTime(2_000_000)
        await pushTournamentFinal(admin, T_ID, send)
        return card
      })
      await pushTournamentUpdate(admin, 'r-1', send)
      vi.setSystemTime(3_000_000)
      await pushTournamentUpdate(admin, 'r-1', send)
      expect(calls.map((c) => [c.payload.finished, c.payload.data.version])).toEqual([[true, 2_000_000], [false, 1_000_000], [false, 3_000_000]])
    } finally {
      vi.useRealTimers()
    }
  })

  it('neto: each audience gets its own board; an endpoint in both stays with the signed-in one', async () => {
    const signedIn = board({ modoReal: 'neto', players: [{ id: 'rlj-1', name: 'Juan José Lamarca', gross_total: 34, net_total: 30, vs_par: -6, thru: 9, clave_empate: 'a' }] })
    const anonymous = board({ modoReal: 'neto', visorConSesion: false, players: [{ id: 'rlj-1', name: 'Juan José Lamarca', gross_total: 34, vs_par: -2, thru: 9, clave_empate: 'a' }] })
    armar.mockImplementation(async (_slug: string, o: { visorConSesion: boolean }) => (o.visorConSesion ? signedIn : anonymous))
    const { send, calls } = recorder()
    const { admin } = setup({
      watchers: [{ user_id: 'u-1' }, { push_subscription_id: 's-shared' }, { push_subscription_id: 's-anon' }],
      subscriptions: [sub('s-user', 'u-1'), sub('s-shared', 'u-1'), sub('s-anon', null)],
    })
    await pushTournamentUpdate(admin, 'r-1', send)
    expect(armar).toHaveBeenCalledTimes(2)
    const bodyOf = (endpoint: string) => calls.filter((c) => c.endpoint === endpoint).map((c) => c.payload.body)
    expect(bodyOf('https://push/s-user')).toEqual(['1 Lamarca -6'])
    expect(bodyOf('https://push/s-shared')).toEqual(['1 Lamarca -6'])
    expect(bodyOf('https://push/s-anon')).toEqual(['1 Lamarca -2'])
  })

  it('gross: one board for both audiences', async () => {
    armar.mockResolvedValue(board({ modoReal: 'gross' }))
    const { send, calls } = recorder()
    const { admin } = setup({ watchers: [{ user_id: 'u-1' }, { push_subscription_id: 's-anon' }], subscriptions: [sub('s-user', 'u-1'), sub('s-anon', null)] })
    await pushTournamentUpdate(admin, 'r-1', send)
    expect(armar).toHaveBeenCalledTimes(1)
    expect(calls).toHaveLength(2)
  })

  it('a tournament that publishes its full net: the anonymous player row is still gross, like the board', async () => {
    armar.mockResolvedValue(board({
      modoReal: 'neto', visorConSesion: false, publicaNetoCompleto: true,
      players: [{ id: 'rlj-1', name: 'Juan José Lamarca', gross_total: 34, net_total: 30, vs_par: -2, thru: 9, clave_empate: 'a' }],
    }))
    const { send, calls } = recorder()
    const { admin } = setup({ watchers: [{ push_subscription_id: 's-1', player_id: 'p-1' }], subscriptions: [sub('s-1', null)] })
    await pushTournamentUpdate(admin, 'r-1', send)
    expect(calls[0].payload.body).toBe('Pos 1 · -2 (34) · Thru 9')
  })

  it('neto con un jugador sin hándicap: viaja su gross, sin posición ni puntos', async () => {
    armar.mockResolvedValue(board({
      modoReal: 'neto', format: 'stableford',
      players: [{ id: 'rlj-1', name: 'Juan José Lamarca', gross_total: 34, vs_par: -2, points_total: 0, thru: 9, clave_empate: null, sin_indice: true }],
    }))
    const { send, calls } = recorder()
    const { admin } = setup({ watchers: [{ user_id: 'u-1', player_id: 'p-1' }], subscriptions: [sub('s-1', 'u-1')] })
    await pushTournamentUpdate(admin, 'r-1', send)
    expect(calls[0].payload.body).toBe('34 gross · Thru 9')
  })

  it('stableford neto that publishes its full net: anonymous rows travel in strokes, never as zero points', async () => {
    armar.mockResolvedValue(board({ modoReal: 'neto', format: 'stableford', visorConSesion: false, publicaNetoCompleto: true }))
    const { send, calls } = recorder()
    const { admin } = setup({ watchers: [{ push_subscription_id: 's-1' }], subscriptions: [sub('s-1', null)] })
    await pushTournamentUpdate(admin, 'r-1', send)
    expect(calls[0].payload.body).toBe('1 Lamarca -2 | 2 González E')
  })

  it('a card that moves once the tournament is closed sends a final and retires whoever received it', async () => {
    fetchCard.mockResolvedValue({ slug: 'lb-open', torneoId: T_ID, grupoId: 'g-1', estado: 'closed', inscritos: [{ playerId: 'p-1', jugadorRondaId: 'rlj-1' }] })
    armar.mockResolvedValue(board())
    const { send, calls } = recorder()
    const { admin, ops } = setup({ watchers: [{ push_subscription_id: 's-1' }], subscriptions: [sub('s-1', null)] })
    await pushTournamentUpdate(admin, 'r-1', send)
    expect(calls[0].payload).toMatchObject({ title: 'Resultado final · LB Open', finished: true })
    expect(calls[0].ttl).toBe(86_400)
    expect(opsOf(ops, 'tournament_watchers', 'delete')).toHaveLength(1)
  })

  it('player follow: the row of his card, with position, vs par, strokes and Thru', async () => {
    armar.mockResolvedValue(board())
    const { send, calls } = recorder()
    const { admin } = setup({ watchers: [{ push_subscription_id: 's-1', player_id: 'p-1' }], subscriptions: [sub('s-1', null)] })
    await pushTournamentUpdate(admin, 'r-1', send)
    expect(calls[0].payload).toMatchObject({
      title: 'Juan José Lamarca · LB Open', body: 'Pos 1 · -2 (34) · Thru 9', tag: 'golfers-jugador-p-1',
      data: { follow: { slug: 'lb-open', playerId: 'p-1' } },
    })
  })

  it('a followed player out of the ranking (WD/DQ) gets nothing', async () => {
    armar.mockResolvedValue(board({ players: [{ id: 'rlj-2', name: 'Pedro González', gross_total: 36, vs_par: 0, thru: 9, clave_empate: 'b' }] }))
    const { send, calls } = recorder()
    const { admin } = setup({ watchers: [{ push_subscription_id: 's-1', player_id: 'p-1' }], subscriptions: [sub('s-1', null)] })
    await pushTournamentUpdate(admin, 'r-1', send)
    expect(calls).toHaveLength(0)
  })

  it('team follow: the team row of the group card', async () => {
    armar.mockResolvedValue(board({ format: 'scramble', teams: [
      { id: 'eq-1', name: 'Los Tigres', team_total: 32, vs_par: -4, thru: 9, clave_empate: 'a' },
      { id: 'eq-2', name: 'Los Leones', team_total: 34, vs_par: -2, thru: 9, clave_empate: 'b' },
    ] }))
    fetchEquipos.mockResolvedValue(new Map([['r-1', [{ id: 'eq-1' }]]]))
    const { send, calls } = recorder()
    const { admin } = setup({ watchers: [{ push_subscription_id: 's-1', group_id: 'g-1' }], subscriptions: [sub('s-1', null)] })
    await pushTournamentUpdate(admin, 'r-1', send)
    expect(fetchEquipos).toHaveBeenCalledWith(admin, ['r-1'])
    expect(calls[0].payload).toMatchObject({ title: 'Los Tigres · Thru 9', body: 'Pos 1 · -4 (32)', tag: 'golfers-equipo-g-1' })
  })

  describe('tournament follow of a team format: one notification per team that moved', () => {
    const scramble = (over: object = {}) => board({ format: 'scramble', modoReal: 'neto', teams: [
      { id: 'eq-1', name: 'Los Tigres', team_total: 28, vs_par: -8, gross_total: 32, gross_vs_par: -4, modo: 'neto', thru: 9, clave_empate: 'a' },
      { id: 'eq-2', name: 'Los Leones', team_total: 30, vs_par: -6, gross_total: 34, gross_vs_par: -2, modo: 'neto', thru: 8, clave_empate: 'b' },
      { id: 'eq-3', name: 'Los Cóndores', team_total: 0, vs_par: 0, modo: 'neto', thru: 0, clave_empate: 'c' },
    ], ...over })
    const follow = () => setup({ watchers: [{ user_id: 'u-1' }], subscriptions: [sub('s-user', 'u-1')] })

    it('only the teams that closed the hole, each one under the tag of the tournament', async () => {
      armar.mockResolvedValue(scramble())
      const { send, calls } = recorder()
      await pushTournamentUpdate(follow().admin, 'r-1', send, ['eq-2'])
      expect(calls.map((c) => [c.payload.title, c.payload.body, c.payload.tag, c.payload.finished])).toEqual([
        ['Los Leones · Thru 8', 'Pos 2 · -6 neto (34 gross)', 'golfers-torneo-lb-open/eq-2', false],
      ])
      // Read from the round: the teams of the card are not asked again.
      expect(fetchEquipos).not.toHaveBeenCalled()
    })

    it('without knowing which one (best ball, a closed card): every team of the card that has started', async () => {
      armar.mockResolvedValue(scramble())
      fetchEquipos.mockResolvedValue(new Map([['r-1', [{ id: 'eq-1' }, { id: 'eq-3' }]]]))
      const { send, calls } = recorder()
      await pushTournamentUpdate(follow().admin, 'r-1', send)
      expect(fetchEquipos).toHaveBeenCalledWith(expect.anything(), ['r-1'])
      expect(calls.map((c) => c.payload.title)).toEqual(['Los Tigres · Thru 9'])
    })

    it('the final is one, with who won, and the follow ends', async () => {
      armar.mockResolvedValue(scramble())
      const { send, calls } = recorder()
      const { admin, ops } = follow()
      await pushTournamentFinal(admin, T_ID, send)
      expect(calls).toHaveLength(1)
      expect(calls[0].payload).toMatchObject({
        title: 'Resultado final · LB Open', body: 'Los Tigres · -8 neto (32 gross)', tag: 'golfers-torneo-lb-open', finished: true,
      })
      expect(opsOf(ops, 'tournament_watchers', 'delete').map((d) => filterValue(d, 'user_id'))).toContainEqual(['u-1'])
    })

    const both = () => setup({
      watchers: [{ user_id: 'u-1' }, { push_subscription_id: 's-anon' }], subscriptions: [sub('s-user', 'u-1'), sub('s-anon', null)],
    })
    const bodies = (calls: Array<{ endpoint: string; payload: { body: string } }>) => Object.fromEntries(calls.map((c) => [c.endpoint.split('/').pop(), c.payload.body]))

    it('best ball net: without an account the final does not pass the best gross as who won', async () => {
      const net = (id: string, name: string, vs_par: number, gross: number, clave_empate: string) =>
        ({ id, name, team_total: gross + vs_par, vs_par, gross_total: gross, gross_vs_par: gross - 72, modo: 'neto', thru: 18, clave_empate })
      const gross = (id: string, name: string, team_total: number, clave_empate: string) =>
        ({ id, name, team_total, vs_par: team_total - 72, gross_total: team_total, gross_vs_par: team_total - 72, modo: 'gross', thru: 18, clave_empate })
      armar.mockImplementation(async (_slug: string, { visorConSesion }: { visorConSesion: boolean }) => board({
        format: 'best_ball', modoReal: 'neto', visorConSesion,
        teams: visorConSesion
          ? [net('eq-1', 'Los Tigres', -9, 70, 'a'), net('eq-2', 'Las Águilas', -5, 68, 'b')]
          : [gross('eq-2', 'Las Águilas', 68, 'a'), gross('eq-1', 'Los Tigres', 70, 'b')],
      }))
      const { send, calls } = recorder()
      await pushTournamentFinal(both().admin, T_ID, send)
      expect(bodies(calls)).toEqual({ 's-user': 'Los Tigres · -9 neto (70 gross)', 's-anon': 'Clasificación gross: Las Águilas · -4 (68)' })
    })

    describe('teams that could not be read', () => {
      beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout'] }) })
      afterEach(() => { vi.useRealTimers() })

      const unread = (over: object = {}) => scramble({ teams: [], equiposNoDisponibles: true, ...over })
      const settle = async <T,>(push: Promise<T>) => { await vi.runAllTimersAsync(); return push }
      const unfollowed = (ops: FakeOp[], column: string) =>
        opsOf(ops, 'tournament_watchers', 'delete').flatMap((d) => filterValue(d, column) ?? [])

      it('the final is read once more: it is told, and the follow ends', async () => {
        armar.mockResolvedValueOnce(unread()).mockResolvedValue(scramble())
        const { send, calls } = recorder()
        const { admin, ops } = follow()
        const push = pushTournamentFinal(admin, T_ID, send)
        await vi.advanceTimersByTimeAsync(999)
        expect(armar).toHaveBeenCalledTimes(1)
        await settle(push)
        expect(armar).toHaveBeenCalledTimes(2)
        expect(bodies(calls)).toEqual({ 's-user': 'Los Tigres · -8 neto (32 gross)' })
        expect(unfollowed(ops, 'user_id')).toContain('u-1')
      })

      it('twice: those followers hear no final and keep following', async () => {
        armar.mockImplementation(async (_slug: string, { visorConSesion }: { visorConSesion: boolean }) =>
          (visorConSesion ? scramble({ visorConSesion }) : unread({ visorConSesion })))
        const { send, calls } = recorder()
        const { admin, ops } = both()
        await settle(pushTournamentFinal(admin, T_ID, send))
        expect(armar).toHaveBeenCalledTimes(3)
        expect(Object.keys(bodies(calls))).toEqual(['s-user'])
        expect(unfollowed(ops, 'push_subscription_id')).not.toContain('s-anon')
      })

      it('the second read throws: the audience that could be read still hears its final', async () => {
        armar.mockResolvedValueOnce(scramble()).mockResolvedValueOnce(unread({ visorConSesion: false })).mockRejectedValueOnce(new Error('statement timeout'))
        const { send, calls } = recorder()
        const { admin, ops } = both()
        await settle(pushTournamentFinal(admin, T_ID, send))
        expect(armar).toHaveBeenCalledTimes(3)
        expect(bodies(calls)).toEqual({ 's-user': 'Los Tigres · -8 neto (32 gross)' })
        expect(unfollowed(ops, 'push_subscription_id')).not.toContain('s-anon')
        expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'push.tournament-update.final-retry' }))
      })

      it('for no audience: nothing is sent and nobody stops following', async () => {
        armar.mockResolvedValue(unread())
        const { send, calls } = recorder()
        const { admin, ops } = both()
        await settle(pushTournamentFinal(admin, T_ID, send))
        expect(calls).toEqual([])
        expect(opsOf(ops, 'tournament_watchers', 'delete')).toEqual([])
      })

      it('in play it is not read again: the next hole tells it', async () => {
        armar.mockResolvedValue(unread())
        const { send, calls } = recorder()
        await settle(pushTournamentUpdate(follow().admin, 'r-1', send, ['eq-2']))
        expect(armar).toHaveBeenCalledTimes(1)
        expect(calls).toEqual([])
      })

      it('gross: whichever audience could be read, its board is for both', async () => {
        const gross = (over: object = {}) => scramble({ modoReal: 'gross', teams: [
          { id: 'eq-2', name: 'Los Leones', team_total: 34, vs_par: -2, gross_total: 34, gross_vs_par: -2, modo: 'gross', thru: 8, clave_empate: 'a' },
        ], ...over })
        armar.mockImplementation(async (_slug: string, { visorConSesion }: { visorConSesion: boolean }) =>
          gross(visorConSesion ? { visorConSesion, teams: [], equiposNoDisponibles: true } : { visorConSesion }))
        const { send, calls } = recorder()
        await settle(pushTournamentUpdate(both().admin, 'r-1', send, ['eq-2']))
        expect(bodies(calls)).toEqual({ 's-user': 'Pos 1 · -2 (34)', 's-anon': 'Pos 1 · -2 (34)' })
      })
    })
  })

  it('a card with two team rows is not one team: nothing for that follow', async () => {
    armar.mockResolvedValue(board({ format: 'best_ball', teams: [
      { id: 'eq-1', name: 'A', team_total: 32, vs_par: -4, thru: 9 }, { id: 'eq-2', name: 'B', team_total: 34, vs_par: -2, thru: 9 },
    ] }))
    fetchEquipos.mockResolvedValue(new Map([['r-1', [{ id: 'eq-1' }, { id: 'eq-2' }]]]))
    const { send, calls } = recorder()
    const { admin } = setup({ watchers: [{ push_subscription_id: 's-1', group_id: 'g-1' }], subscriptions: [sub('s-1', null)] })
    await pushTournamentUpdate(admin, 'r-1', send)
    expect(calls).toHaveLength(0)
  })

  const cupMatch = (id: string, a: string, b: string, over: object = {}) => ({
    id, grupo: id === 'g-1' ? 'Match 1' : 'Match 2', a: { nombre: a, lado: 'A' }, b: { nombre: b, lado: 'B' },
    estado: 'en_juego', marcador: '2 UP', lider: 'a', jugados: 4, hoyos: Array.from({ length: 18 }, () => ({})), valor: 1, salida: null, ...over,
  })
  const cup = (matches: unknown[], marcador: unknown = { oficial: { A: 0, B: 0 }, proyectado: { A: 2, B: 0 }, decidida: null }) =>
    board({ format: 'match_play', copa: { lados: { A: { nombre: 'Junior' }, B: { nombre: 'Senior' } }, marcador, matches, sinMarcador: [] } })
  const pushCup = async (copa: TorneoEnVivo) => {
    armar.mockResolvedValue(copa)
    const { send, calls } = recorder()
    const { admin, ops } = setup({ watchers: [{ push_subscription_id: 's-1' }], subscriptions: [sub('s-1', null)] })
    await pushTournamentUpdate(admin, 'r-1', send)
    return { calls, ops }
  }

  it('cup in play: the match of the card that moved, in its own notification', async () => {
    const { calls } = await pushCup(cup([cupMatch('g-2', 'Beto Soto', 'Iván Díaz'), cupMatch('g-1', 'Agustín Pérez', 'Cristián Ross')]))
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({
      ttl: 600, payload: { title: 'Match 1 · Thru 4', body: 'Pérez 2 UP', tag: 'golfers-torneo-lb-open/g-1', finished: false, data: { finished: false, follow: { slug: 'lb-open' } } },
    })
  })

  it('cup: a match decided on the course, its card still open, ends with its result and the score counting how each match stands', async () => {
    const { calls, ops } = await pushCup(cup([cupMatch('g-1', 'Agustín Pérez', 'Cristián Ross', { estado: 'por_cerrar', marcador: '3&2', jugados: 16 })]))
    expect(calls[0]).toMatchObject({
      ttl: 86_400, payload: { title: 'Pérez le ganó 3&2 a Ross', body: 'Junior 2 – Senior 0', tag: 'golfers-torneo-lb-open/g-1', finished: true, data: { finished: true } },
    })
    // The tournament is still in play: the follow stays for the other matches.
    expect(opsOf(ops, 'tournament_watchers', 'delete')).toHaveLength(0)
  })

  it('cup: a match that has not started, or is not on the board, sends nothing', async () => {
    const notStarted = cupMatch('g-1', 'Agustín Pérez', 'Cristián Ross', { estado: 'sin_empezar', marcador: '', lider: null, jugados: 0 })
    expect((await pushCup(cup([notStarted]))).calls).toHaveLength(0)
    expect((await pushCup(cup([cupMatch('g-2', 'Beto Soto', 'Iván Díaz')]))).calls).toHaveLength(0)
  })

  it('a dead device leaves; a user whose devices all died stops following', async () => {
    armar.mockResolvedValue(board())
    const { send } = recorder(() => 410)
    const { admin, ops } = setup({ watchers: [{ user_id: 'u-1' }], subscriptions: [sub('s-user', 'u-1')] })
    const result = await pushTournamentUpdate(admin, 'r-1', send)
    expect(result).toMatchObject({ status: 'sent', cleaned: 1 })
    const deletes = opsOf(ops, 'tournament_watchers', 'delete')
    expect(deletes).toHaveLength(1)
    expect(filterValue(deletes[0], 'target')).toBe(T_ID)
    expect(filterValue(deletes[0], 'user_id')).toEqual(['u-1'])
    expect(opsOf(ops, 'push_subscriptions', 'delete')).toHaveLength(1)
  })
})

describe('pushTournamentFinal', () => {
  it('sends the final result to every follower and retires whoever received it', async () => {
    armar.mockResolvedValue(board())
    const { send, calls } = recorder()
    const { admin, ops } = setup({
      watchers: [{ push_subscription_id: 's-1' }, { push_subscription_id: 's-1', player_id: 'p-2' }],
      subscriptions: [sub('s-1', null)],
    })
    const result = await pushTournamentFinal(admin, T_ID, send)
    expect(result).toMatchObject({ status: 'sent', sent: 2 })
    expect(calls.map((c) => c.payload.title)).toEqual(['Resultado final · LB Open', 'Resultado final · Pedro González'])
    expect(calls.every((c) => c.ttl === 86_400 && c.payload.finished === true)).toBe(true)
    const deletes = opsOf(ops, 'tournament_watchers', 'delete')
    expect(deletes.map((d) => filterValue(d, 'target'))).toEqual([T_ID, 'p-2'])
    expect(deletes.every((d) => (filterValue(d, 'push_subscription_id') as string[]).includes('s-1'))).toBe(true)
  })

  it('a transient failure keeps the follow; one target failing does not stop the next', async () => {
    armar.mockResolvedValue(board())
    const { send, calls } = recorder((s) => (s.endpoint.endsWith('s-2') ? 503 : null))
    const { admin, ops } = setup({
      watchers: [{ push_subscription_id: 's-1' }, { push_subscription_id: 's-2', player_id: 'p-1' }, { push_subscription_id: 's-1', player_id: 'p-2' }],
      subscriptions: [sub('s-1', null), sub('s-2', null)],
      deleteError: (op) => filterValue(op, 'target') === T_ID,
    })
    const result = await pushTournamentFinal(admin, T_ID, send)
    expect(calls).toHaveLength(3)
    expect(result).toMatchObject({ transientFailed: 1 })
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'push.tournament-update.target' }))
    const deletedTargets = opsOf(ops, 'tournament_watchers', 'delete').map((d) => filterValue(d, 'target'))
    expect(deletedTargets).toEqual([T_ID, 'p-2'])
  })

  it('cup decided: the headline is the title', async () => {
    const lados = { A: { nombre: 'Junior' }, B: { nombre: 'Senior' } }
    armar.mockResolvedValue(board({ format: 'match_play', copa: { lados, marcador: { oficial: { A: 3, B: 4 }, decidida: 'B' }, matches: [], sinMarcador: [] } }))
    const { send, calls } = recorder()
    await pushTournamentFinal(setup({ watchers: [{ user_id: 'u-1' }], subscriptions: [sub('s-user', 'u-1')] }).admin, T_ID, send)
    expect(calls[0].payload).toMatchObject({ title: 'Senior gana la copa 4 a 3', body: 'LB Open', tag: 'golfers-torneo-lb-open', finished: true })
  })

  it('cup closed undecided: the official score, without the matches left in play', async () => {
    const lados = { A: { nombre: 'Junior' }, B: { nombre: 'Senior' } }
    const marcador = { oficial: { A: 2, B: 3 }, proyectado: { A: 4, B: 3 }, decidida: null }
    armar.mockResolvedValue(board({ format: 'match_play', copa: { lados, marcador, matches: [], sinMarcador: [] } }))
    const { send, calls } = recorder()
    await pushTournamentFinal(setup({ watchers: [{ user_id: 'u-1' }], subscriptions: [sub('s-user', 'u-1')] }).admin, T_ID, send)
    expect(calls[0].payload).toMatchObject({ title: 'Resultado final · LB Open', body: 'Senior 3 – Junior 2' })
  })

  it('cup closed: the final carries the results that stand, and fits in a push with 40 matches', async () => {
    const match = (n: number, over: object = {}) => ({
      id: `g-${n}`, grupo: `Match ${n}`, a: { nombre: `Agustín Fernández${n}`, lado: 'A' }, b: { nombre: `Cristián Undurraga${n}`, lado: 'B' },
      estado: 'cerrado', marcador: '3&2', lider: 'a', jugados: 16, hoyos: Array.from({ length: 18 }, () => ({})), valor: 1, salida: null, ...over,
    })
    const matches = [match(0, { estado: 'sin_terminar', marcador: '2 UP', jugados: 8 }), ...Array.from({ length: 39 }, (_, i) => match(i + 1))]
    armar.mockResolvedValue(board({ format: 'match_play', copa: { lados: null, marcador: null, matches, sinMarcador: [] } }))
    const { send, calls } = recorder()
    await pushTournamentFinal(setup({ watchers: [{ user_id: 'u-1' }], subscriptions: [sub('s-user', 'u-1')] }).admin, T_ID, send)
    const { results } = calls[0].payload as { results: string[] }
    expect(results).toHaveLength(39)
    expect(results[0]).toBe('Fernández1 le ganó 3&2 a Undurraga1')
    expect(Buffer.byteLength(JSON.stringify(calls[0].payload))).toBeLessThan(3_900)
  })

  it('cup closed without score: the final still comes, so the matches in play leave and the follow ends', async () => {
    armar.mockResolvedValue(board({ format: 'match_play', copa: { lados: null, marcador: null, matches: [], sinMarcador: [] } }))
    const { send, calls } = recorder()
    const { admin, ops } = setup({ watchers: [{ user_id: 'u-1' }], subscriptions: [sub('s-user', 'u-1')] })
    await pushTournamentFinal(admin, T_ID, send)
    expect(calls[0].payload).toMatchObject({ title: 'Resultado final', body: 'LB Open', tag: 'golfers-torneo-lb-open', finished: true })
    expect(opsOf(ops, 'tournament_watchers', 'delete')).not.toHaveLength(0)
  })

  it('without followers nothing is read nor armed', async () => {
    const { admin, ops } = setup()
    expect(await pushTournamentFinal(admin, T_ID, recorder().send)).toEqual({ status: 'skipped', reason: 'no_watchers' })
    expect(opsOf(ops, 'tournaments', 'select')).toHaveLength(0)
    expect(armar).not.toHaveBeenCalled()
  })
})

describe('one board for a gross tournament', () => {
  it('the public view is the same for both audiences in every format (only handicaps are hidden)', () => {
    for (const formato of KNOWN_FORMAT_KEYS) {
      for (const caminoRondaLibre of [true, false]) {
        const args = { caminoRondaLibre, modoJuego: 'gross' as ModoJuego, formatoJuego: formato as FormatoJuego, publicaNetoCompleto: torneoPublicaNetoCompleto({ formatoJuego: formato }) }
        const signedIn = vistaPublica({ ...args, visorConSesion: true })
        const anonymous = vistaPublica({ ...args, visorConSesion: false })
        const ranking = (v: typeof signedIn) => ({ modo: v.modo, formato: v.formato, modoFilas: v.modoFilas, formatoFilas: v.formatoFilas, soloBruto: v.soloBruto })
        expect(ranking(anonymous), `${formato} ${caminoRondaLibre}`).toEqual(ranking(signedIn))
        const cup = (v: typeof signedIn) => seJuegaComoCopa({ formato, caminoRondaLibre, netoVisible: !v.sinNeto })
        expect(cup(anonymous), `${formato} ${caminoRondaLibre} cup`).toBe(cup(signedIn))
      }
    }
  })
})
