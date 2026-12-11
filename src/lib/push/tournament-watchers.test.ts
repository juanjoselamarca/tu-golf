import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeAdmin, filterValue, opsOf, type FakeOp, type FakeResponse } from './__tests__/fake-admin'
import { WatcherLimitError } from './watchers'
import { JUGADOR_FUERA_STATUSES } from '@/golf/tournament-status'

const fetchEquipos = vi.fn()
vi.mock('@/lib/data/ronda-libre', () => ({ fetchEquiposDeRondas: (...a: unknown[]) => fetchEquipos(...a) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

const {
  addTournamentWatcher, FollowLimitError, MAX_FOLLOWS_PER_IDENTITY, MAX_WATCHERS_PER_TOURNAMENT, removeTournamentFollow, resolveTournamentFollow,
} = await import('./tournament-watchers')

const NOW = new Date('2026-12-11T15:00:00Z')
const T_ID = 't-1'
const GROUP = { id: 'g-1', ronda_libre_id: 'r-1' }

function tournament(over: Record<string, unknown> = {}) {
  return {
    id: T_ID, status: 'in_progress', date_start: '2026-12-11', date_end: null, format: 'stroke_play', formato_juego: 'stroke_play',
    tournament_groups: [GROUP], ...over,
  }
}

const IDENTITY_COLUMNS = ['user_id', 'push_subscription_id']

function admin(opts: { tournament?: unknown; player?: unknown; inGroup?: boolean; already?: boolean; count?: number; mine?: number } = {}) {
  return createFakeAdmin((op: FakeOp): FakeResponse | undefined => {
    if (op.table === 'tournaments') return { data: opts.tournament === undefined ? tournament() : opts.tournament }
    if (op.table === 'players') return { data: opts.player ?? null }
    if (op.table === 'tournament_group_players') return { data: opts.inGroup === false ? [] : [{ id: 'tgp-1' }] }
    if (op.table === 'tournament_watchers' && op.verb === 'select') {
      if (!op.selectOptions?.count) return { data: opts.already ? { id: 'w-1' } : null }
      const own = op.filters.some(f => IDENTITY_COLUMNS.includes(f[1]))
      return { count: own ? opts.mine ?? 0 : opts.count ?? 0 }
    }
    return undefined
  })
}

const PLAYING = { id: 'p-1', status: 'confirmed' }

beforeEach(() => {
  fetchEquipos.mockReset()
  fetchEquipos.mockResolvedValue(new Map([['r-1', [{ id: 'e-1' }]]]))
})

describe('resolveTournamentFollow', () => {
  it('the tournament of a public, live tournament', async () => {
    const { admin: a } = admin()
    expect(await resolveTournamentFollow(a, { slug: 'lb-open' }, NOW)).toEqual({ tournamentId: T_ID, playerId: null, groupId: null })
  })

  it('a player of THAT tournament; one of another tournament is not found', async () => {
    const own = admin({ player: PLAYING })
    expect(await resolveTournamentFollow(own.admin, { slug: 'lb-open', playerId: 'p-1' }, NOW)).toEqual({ tournamentId: T_ID, playerId: 'p-1', groupId: null })
    const read = opsOf(own.ops, 'players', 'select')[0]
    expect(filterValue(read, 'id')).toBe('p-1')
    expect(filterValue(read, 'tournament_id')).toBe(T_ID)

    const foreign = admin({ player: null })
    expect(await resolveTournamentFollow(foreign.admin, { slug: 'lb-open', playerId: 'p-other' }, NOW)).toBe('not_found')
  })

  it('a team of THAT tournament; a group of another tournament is not found', async () => {
    const teams = { tournament: tournament({ format: 'scramble', formato_juego: 'scramble' }) }
    expect(await resolveTournamentFollow(admin(teams).admin, { slug: 'lb-open', groupId: 'g-1' }, NOW))
      .toEqual({ tournamentId: T_ID, playerId: null, groupId: 'g-1' })
    expect(await resolveTournamentFollow(admin(teams).admin, { slug: 'lb-open', groupId: 'g-other' }, NOW)).toBe('not_found')
  })

  it('a card with two teams (best ball with two pairs) is not one team to follow, like the fan-out', async () => {
    fetchEquipos.mockResolvedValue(new Map([['r-1', [{ id: 'e-1' }, { id: 'e-2' }]]]))
    const bestBall = admin({ tournament: tournament({ format: 'best_ball', formato_juego: 'best_ball' }) })
    expect(await resolveTournamentFollow(bestBall.admin, { slug: 'lb-open', groupId: 'g-1' }, NOW)).toBe('not_followable')
  })

  it('only what the board tells: no player in a team format, no team in an individual one, only the tournament in a cup', async () => {
    const scramble = admin({ tournament: tournament({ format: 'scramble', formato_juego: 'scramble' }), player: PLAYING })
    expect(await resolveTournamentFollow(scramble.admin, { slug: 'lb-open', playerId: 'p-1' }, NOW)).toBe('not_followable')
    expect(await resolveTournamentFollow(admin().admin, { slug: 'lb-open', groupId: 'g-1' }, NOW)).toBe('not_followable')

    const cup = admin({ tournament: tournament({ format: 'match_play', formato_juego: 'match_play' }), player: PLAYING })
    expect(await resolveTournamentFollow(cup.admin, { slug: 'lb-open' }, NOW)).toEqual({ tournamentId: T_ID, playerId: null, groupId: null })
    expect(await resolveTournamentFollow(cup.admin, { slug: 'lb-open', playerId: 'p-1' }, NOW)).toBe('not_followable')

    const legacyMatchPlay = admin({ tournament: tournament({ format: 'match_play', formato_juego: 'match_play', tournament_groups: [] }) })
    expect(await resolveTournamentFollow(legacyMatchPlay.admin, { slug: 'lb-open' }, NOW)).toBe('not_followable')
  })

  it('a tournament without group cards is never told, so it is not one to follow', async () => {
    const legacy = admin({ tournament: tournament({ tournament_groups: [{ ...GROUP, ronda_libre_id: null }] }), player: PLAYING })
    expect(await resolveTournamentFollow(legacy.admin, { slug: 'lb-open' }, NOW)).toBe('not_followable')
    expect(await resolveTournamentFollow(legacy.admin, { slug: 'lb-open', playerId: 'p-1' }, NOW)).toBe('not_followable')
  })

  it('a player who plays no card (in no group, withdrawn, disqualified) is not one to follow', async () => {
    const loose = admin({ player: PLAYING, inGroup: false })
    expect(await resolveTournamentFollow(loose.admin, { slug: 'lb-open', playerId: 'p-1' }, NOW)).toBe('not_followable')
    expect(filterValue(opsOf(loose.ops, 'tournament_group_players', 'select')[0], 'player_id')).toBe('p-1')
    for (const status of JUGADOR_FUERA_STATUSES) {
      const out = admin({ player: { id: 'p-1', status } })
      expect(await resolveTournamentFollow(out.admin, { slug: 'lb-open', playerId: 'p-1' }, NOW), status).toBe('not_followable')
    }
  })

  it('not found when it does not exist or is not public; not live before it starts or once closed', async () => {
    expect(await resolveTournamentFollow(admin({ tournament: null }).admin, { slug: 'nope' }, NOW)).toBe('not_found')
    expect(await resolveTournamentFollow(admin({ tournament: tournament({ status: 'draft' }) }).admin, { slug: 'lb-open' }, NOW)).toBe('not_found')
    expect(await resolveTournamentFollow(admin({ tournament: tournament({ status: 'open' }) }).admin, { slug: 'lb-open' }, NOW)).toBe('not_live')
    expect(await resolveTournamentFollow(admin({ tournament: tournament({ status: 'closed' }) }).admin, { slug: 'lb-open' }, NOW)).toBe('not_live')
    const forgotten = tournament({ date_start: '2026-11-01' })
    expect(await resolveTournamentFollow(admin({ tournament: forgotten }).admin, { slug: 'lb-open' }, NOW)).toBe('not_live')
  })
})

describe('addTournamentWatcher', () => {
  const follow = { tournamentId: T_ID, playerId: 'p-1', groupId: null }

  it('with a session, writes the user and nothing else as identity', async () => {
    const { admin: a, ops } = admin()
    await addTournamentWatcher(a, follow, { kind: 'user', userId: 'u-1' })
    const [upsert] = opsOf(ops, 'tournament_watchers', 'upsert')
    expect(upsert.payload).toEqual({ user_id: 'u-1', tournament_id: T_ID, player_id: 'p-1', group_id: null, created_at: expect.any(String) })
    expect(upsert.upsertOptions).toEqual({ onConflict: 'user_id,target' })
  })

  it('without a session, writes the device', async () => {
    const { admin: a, ops } = admin()
    await addTournamentWatcher(a, { tournamentId: T_ID, playerId: null, groupId: null }, { kind: 'device', subscriptionId: 's-1' })
    const [upsert] = opsOf(ops, 'tournament_watchers', 'upsert')
    expect(upsert.payload).toEqual({ push_subscription_id: 's-1', tournament_id: T_ID, player_id: null, group_id: null, created_at: expect.any(String) })
    expect(upsert.upsertOptions).toEqual({ onConflict: 'push_subscription_id,target' })
  })

  it('a full tournament (the three targets together) refuses a new follower', async () => {
    const { admin: a, ops } = admin({ count: MAX_WATCHERS_PER_TOURNAMENT })
    await expect(addTournamentWatcher(a, follow, { kind: 'device', subscriptionId: 's-1' })).rejects.toBeInstanceOf(WatcherLimitError)
    expect(filterValue(opsOf(ops, 'tournament_watchers', 'select')[1], 'tournament_id')).toBe(T_ID)
    expect(opsOf(ops, 'tournament_watchers', 'upsert')).toHaveLength(0)
  })

  it('one follower reaching its own follows is refused before the tournament fills, counting only its identity', async () => {
    const { admin: a, ops } = admin({ mine: MAX_FOLLOWS_PER_IDENTITY })
    await expect(addTournamentWatcher(a, follow, { kind: 'user', userId: 'u-1' })).rejects.toBeInstanceOf(FollowLimitError)
    const counts = opsOf(ops, 'tournament_watchers', 'select').filter(o => o.selectOptions?.count)
    expect(counts.map(o => filterValue(o, 'user_id'))).toContain('u-1')
    expect(opsOf(ops, 'tournament_watchers', 'upsert')).toHaveLength(0)

    const below = admin({ mine: MAX_FOLLOWS_PER_IDENTITY - 1 })
    await addTournamentWatcher(below.admin, follow, { kind: 'user', userId: 'u-1' })
    expect(opsOf(below.ops, 'tournament_watchers', 'upsert')).toHaveLength(1)
  })

  it('following again does not count against the cap, and renews when it was made', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(NOW)
      const { admin: a, ops } = admin({ already: true, count: MAX_WATCHERS_PER_TOURNAMENT })
      await addTournamentWatcher(a, follow, { kind: 'user', userId: 'u-1' })
      const [read] = opsOf(ops, 'tournament_watchers', 'select')
      expect(filterValue(read, 'target')).toBe('p-1')
      const [upsert] = opsOf(ops, 'tournament_watchers', 'upsert')
      expect(upsert.payload).toMatchObject({ created_at: NOW.toISOString() })
      expect(upsert.upsertOptions).not.toHaveProperty('ignoreDuplicates')
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('removeTournamentFollow', () => {
  it('deletes the target of the given identities', async () => {
    const { admin: a, ops } = admin()
    await removeTournamentFollow(a, { slug: 'lb-open', groupId: 'g-1' }, { subscriptionIds: ['s-1'], userIds: ['u-1'] })
    const deletes = opsOf(ops, 'tournament_watchers', 'delete')
    expect(deletes).toHaveLength(2)
    for (const d of deletes) {
      expect(filterValue(d, 'tournament_id')).toBe(T_ID)
      expect(filterValue(d, 'target')).toBe('g-1')
      expect(d.filters.some(f => f[0] === 'lt')).toBe(false)
    }
  })

  it('with a tap time, deletes only a follow made before it', async () => {
    const { admin: a, ops } = admin()
    const tapped = '2026-12-11T14:58:30.000Z'
    await removeTournamentFollow(a, { slug: 'lb-open', groupId: 'g-1' }, { subscriptionIds: ['s-1'], userIds: ['u-1'] }, tapped)
    const deletes = opsOf(ops, 'tournament_watchers', 'delete')
    expect(deletes).toHaveLength(2)
    for (const d of deletes) expect(d.filters).toContainEqual(['lt', 'created_at', tapped])
  })

  it('the tournament itself is the target without a player or team', async () => {
    const { admin: a, ops } = admin()
    await removeTournamentFollow(a, { slug: 'lb-open' }, { subscriptionIds: [], userIds: ['u-1'] })
    expect(filterValue(opsOf(ops, 'tournament_watchers', 'delete')[0], 'target')).toBe(T_ID)
  })

  it('a tournament that does not exist has nothing to delete', async () => {
    const { admin: a, ops } = admin({ tournament: null })
    await removeTournamentFollow(a, { slug: 'nope' }, { subscriptionIds: ['s-1'], userIds: [] })
    expect(opsOf(ops, 'tournament_watchers', 'delete')).toHaveLength(0)
  })
})
