import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react'

// La simulación del LB Open (8-dic) mostró «Entrar» en el menú tras finalizar la tarjeta: el anotador había abierto el
// scorer sin señal, getUser() falló por red y el contexto bajó al usuario aunque la sesión seguía intacta.
const sesion = { user: { id: 'u1', email: 'anotador@golfersplus-test.local' } }
const getUser = vi.fn()

vi.mock('@/lib/supabase', () => ({
  createClient: () => ({
    auth: {
      getSession: () => Promise.resolve({ data: { session: sesion } }),
      getUser,
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      signOut: () => { calls.push('signOut'); return Promise.resolve({}) },
    },
    from: () => ({ select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: { role: 'user' } }) }) }) }),
  }),
}))
vi.mock('@/lib/ronda/score-storage', () => ({ clearAllScorerGrupoSnapshots: () => {} }))
const calls = vi.hoisted((): string[] => [])
const resumePush = vi.hoisted(() => vi.fn().mockResolvedValue(null))
const released = vi.hoisted(() => ({ followed: undefined as unknown }))
const followRound = vi.hoisted(() => vi.fn())
const followTournament = vi.hoisted(() => vi.fn())
const settle = vi.hoisted(() => vi.fn())
const pushResumeFor = vi.hoisted(() => vi.fn().mockReturnValue(null))
const outlasts = vi.hoisted(() => vi.fn((work: Promise<unknown>) => work.then(() => false, () => false)))
const captureError = vi.hoisted(() => vi.fn())
vi.mock('@/lib/error-tracking', () => ({ captureError }))
const followedHere = vi.hoisted(() => ({
  rounds: [{ codigo: 'ABC123', courseName: 'Los Leones', followedAt: 1 }],
  tournaments: [{ slug: 'abierto-los-leones', playerId: 'p1' }],
}))
vi.mock('@/lib/push-notifications', () => ({
  releasePushOnSignOut: (userId: string | null, followed: unknown) => {
    calls.push(`releasePush:${userId}`)
    released.followed = followed
    return Promise.resolve()
  },
  resumePushOnSignIn: resumePush,
  settlePushResume: settle,
  pushResumeFor,
  outlastsSignOutBudget: outlasts,
}))
// What the service worker kept as stopped from a notification (the app was closed when it was tapped).
const keptStops = vi.hoisted(() => ({ rounds: vi.fn(async () => {}), tournaments: vi.fn(async () => {}) }))
vi.mock('@/lib/round-notifications', () => ({
  getFollowedRounds: () => followedHere.rounds,
  forgetFollowedRounds: () => { calls.push('forgetRounds') },
  forgetRoundsKeptByServiceWorker: keptStops.rounds,
  followRound,
}))
vi.mock('@/lib/tournament-notifications', () => ({
  getFollowedTournaments: () => followedHere.tournaments,
  forgetFollowedTournaments: () => { calls.push('forgetTournaments') },
  forgetFollowsKeptByServiceWorker: keptStops.tournaments,
  followTournament,
}))

import { AuthProvider, useAuth } from '../AuthContext'

function QuienSoy() {
  const { user, loading } = useAuth()
  return <span data-testid="quien">{loading ? 'cargando' : user?.id ?? 'nadie'}</span>
}

function SignOut() {
  const { signOut } = useAuth()
  return <button onClick={() => void signOut()}>Salir</button>
}

async function signOutNow() {
  calls.length = 0
  fireEvent.click(screen.getByRole('button', { name: 'Salir' }))
  await waitFor(() => expect(calls).toContain('signOut'))
}

function errorDeAuth(name: string, status: number) {
  return Object.assign(new Error(name), { name, status })
}

describe('AuthContext: validación de la sesión', () => {
  beforeEach(() => getUser.mockReset())

  it('sin señal (getUser falla por red) mantiene al usuario de la sesión local', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: errorDeAuth('AuthRetryableFetchError', 0) })
    render(<AuthProvider><QuienSoy /></AuthProvider>)
    await waitFor(() => expect(getUser).toHaveBeenCalled())
    await new Promise(r => setTimeout(r, 0))
    expect(screen.getByTestId('quien').textContent).toBe('u1')
  })

  it('con Auth caído (5xx) tampoco cierra la sesión en pantalla', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: errorDeAuth('AuthApiError', 503) })
    render(<AuthProvider><QuienSoy /></AuthProvider>)
    await waitFor(() => expect(getUser).toHaveBeenCalled())
    await new Promise(r => setTimeout(r, 0))
    expect(screen.getByTestId('quien').textContent).toBe('u1')
  })

  it('si el servidor dice que la sesión no vale (401), la cierra en pantalla', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: errorDeAuth('AuthApiError', 401) })
    render(<AuthProvider><QuienSoy /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('quien').textContent).toBe('nadie'))
  })
})

describe('AuthContext: signOut', () => {
  it('forgets what this device follows and releases push while the session still holds, then signs out', async () => {
    getUser.mockResolvedValue({ data: { user: sesion.user }, error: null })
    render(<AuthProvider><SignOut /><QuienSoy /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('quien').textContent).toBe('u1'))
    await signOutNow()
    await waitFor(() => expect(calls).toEqual(['forgetRounds', 'forgetTournaments', 'releasePush:u1', 'signOut', 'forgetRounds', 'forgetTournaments']))
    expect(released.followed).toEqual(followedHere)
  })

  it('what was stopped from its notification with the app closed is not kept to follow again', async () => {
    const before = { ...followedHere }
    keptStops.rounds.mockImplementationOnce(async () => { await Promise.resolve(); followedHere.rounds = [] })
    keptStops.tournaments.mockImplementationOnce(async () => { await Promise.resolve(); followedHere.tournaments = [] })
    try {
      getUser.mockResolvedValue({ data: { user: sesion.user }, error: null })
      render(<AuthProvider><SignOut /><QuienSoy /></AuthProvider>)
      await waitFor(() => expect(screen.getByTestId('quien').textContent).toBe('u1'))
      await signOutNow()
      expect(released.followed).toEqual({ rounds: [], tournaments: [] })
    } finally {
      Object.assign(followedHere, before)
    }
  })

  it('signing out does not wait past its budget for what the service worker kept', async () => {
    keptStops.rounds.mockImplementationOnce(() => new Promise(() => {}))
    outlasts.mockImplementationOnce(() => Promise.resolve(true))
    getUser.mockResolvedValue({ data: { user: sesion.user }, error: null })
    render(<AuthProvider><SignOut /><QuienSoy /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('quien').textContent).toBe('u1'))
    await signOutNow()
    expect(released.followed).toEqual(followedHere)
  })
})

describe('AuthContext: sign-in', () => {
  beforeEach(() => {
    followRound.mockReset().mockResolvedValue('ok')
    followTournament.mockReset().mockResolvedValue('ok')
    settle.mockReset()
    captureError.mockReset()
    pushResumeFor.mockReset().mockReturnValue(null)
  })

  it('gives this device its push back for the account that signs in, and follows again what it followed here', async () => {
    resumePush.mockResolvedValue(followedHere)
    getUser.mockResolvedValue({ data: { user: sesion.user }, error: null })
    render(<AuthProvider><QuienSoy /></AuthProvider>)
    await waitFor(() => expect(followTournament).toHaveBeenCalledWith({ slug: 'abierto-los-leones', playerId: 'p1' }))
    expect(resumePush).toHaveBeenCalledWith('u1', expect.any(Function))
    expect(followRound).toHaveBeenCalledWith('ABC123', 'Los Leones')
    await waitFor(() => expect(settle).toHaveBeenCalledWith('u1', undefined))
  })

  it('keeps for the next sign-in what failed for a reason that passes, and reports it', async () => {
    resumePush.mockResolvedValue(followedHere)
    followRound.mockResolvedValue('error')
    followTournament.mockResolvedValue('rate_limited')
    settle.mockReturnValue(true)
    getUser.mockResolvedValue({ data: { user: sesion.user }, error: null })
    render(<AuthProvider><QuienSoy /></AuthProvider>)
    await waitFor(() => expect(settle).toHaveBeenCalledWith('u1', followedHere))
    expect(captureError).toHaveBeenCalledWith(expect.objectContaining({ message: 'push resume: follows left to try again' }), expect.objectContaining({ context: 'push.resume' }))
  })

  it('says it gave up when what is left will not be tried again', async () => {
    resumePush.mockResolvedValue(followedHere)
    followRound.mockResolvedValue('error')
    settle.mockReturnValue(false)
    getUser.mockResolvedValue({ data: { user: sesion.user }, error: null })
    render(<AuthProvider><QuienSoy /></AuthProvider>)
    await waitFor(() => expect(captureError).toHaveBeenCalledWith(expect.objectContaining({ message: 'push resume: gave up on follows' }), expect.objectContaining({ context: 'push.resume' })))
  })

  it('does not try again what the server turned down for good', async () => {
    resumePush.mockResolvedValue(followedHere)
    followRound.mockResolvedValue('round_over')
    followTournament.mockResolvedValue('not_live')
    getUser.mockResolvedValue({ data: { user: sesion.user }, error: null })
    render(<AuthProvider><QuienSoy /></AuthProvider>)
    await waitFor(() => expect(settle).toHaveBeenCalledWith('u1', undefined))
  })

  it('signing out stops following again; what it had not done leaves with the rest', async () => {
    const resumed = { rounds: [{ codigo: 'XYZ789', courseName: 'Prince of Wales', followedAt: 2 }], tournaments: [{ slug: 'copa-x' }] }
    resumePush.mockResolvedValue(resumed)
    let landRound: (outcome: string) => void = () => {}
    followRound.mockReturnValue(new Promise((resolve) => { landRound = resolve }))
    outlasts.mockImplementationOnce(() => Promise.resolve(true))
    getUser.mockResolvedValue({ data: { user: sesion.user }, error: null })
    render(<AuthProvider><SignOut /><QuienSoy /></AuthProvider>)
    await waitFor(() => expect(followRound).toHaveBeenCalledWith('XYZ789', 'Prince of Wales'))
    await signOutNow()
    expect(released.followed).toEqual({
      rounds: [...followedHere.rounds, ...resumed.rounds],
      tournaments: [...followedHere.tournaments, ...resumed.tournaments],
    })
    await act(async () => { landRound('ok') })
    expect(followTournament).not.toHaveBeenCalled()
    expect(settle).not.toHaveBeenCalled()
  })

  it('signing out waits, within its budget, for the follow under way: what landed does not go back', async () => {
    const resumed = { rounds: [{ codigo: 'XYZ789', courseName: 'Prince of Wales', followedAt: 2 }], tournaments: [{ slug: 'copa-x' }] }
    resumePush.mockResolvedValue(resumed)
    let landRound: (outcome: string) => void = () => {}
    followRound.mockReturnValue(new Promise((resolve) => { landRound = resolve }))
    getUser.mockResolvedValue({ data: { user: sesion.user }, error: null })
    render(<AuthProvider><SignOut /><QuienSoy /></AuthProvider>)
    await waitFor(() => expect(followRound).toHaveBeenCalledWith('XYZ789', 'Prince of Wales'))
    calls.length = 0
    fireEvent.click(screen.getByRole('button', { name: 'Salir' }))
    await act(async () => {})
    expect(calls).not.toContain('releasePush:u1')
    await act(async () => { landRound('ok') })
    await waitFor(() => expect(calls).toContain('signOut'))
    expect(released.followed).toEqual({ rounds: followedHere.rounds, tournaments: [...followedHere.tournaments, ...resumed.tournaments] })
    expect(followTournament).not.toHaveBeenCalled()
  })

  it('signing out still waits for the follow under way when what the service worker kept cannot be read', async () => {
    resumePush.mockResolvedValue({ rounds: [{ codigo: 'XYZ789', courseName: 'Prince of Wales', followedAt: 2 }], tournaments: [] })
    let landRound: (outcome: string) => void = () => {}
    followRound.mockReturnValue(new Promise((resolve) => { landRound = resolve }))
    keptStops.rounds.mockImplementationOnce(() => Promise.reject(new Error('SecurityError')))
    getUser.mockResolvedValue({ data: { user: sesion.user }, error: null })
    render(<AuthProvider><SignOut /><QuienSoy /></AuthProvider>)
    await waitFor(() => expect(followRound).toHaveBeenCalledWith('XYZ789', 'Prince of Wales'))
    calls.length = 0
    fireEvent.click(screen.getByRole('button', { name: 'Salir' }))
    await act(async () => {})
    expect(calls).not.toContain('releasePush:u1')
    await act(async () => { landRound('ok') })
    await waitFor(() => expect(calls).toContain('signOut'))
    expect(released.followed).toEqual({ rounds: followedHere.rounds, tournaments: followedHere.tournaments })
  })

  it('signing out before following again takes back what the marker still holds', async () => {
    const resumed = { rounds: [{ codigo: 'XYZ789', courseName: 'Prince of Wales', followedAt: 2 }], tournaments: [{ slug: 'copa-x' }] }
    resumePush.mockResolvedValue(null)
    pushResumeFor.mockReturnValue(resumed)
    getUser.mockResolvedValue({ data: { user: sesion.user }, error: null })
    render(<AuthProvider><SignOut /><QuienSoy /></AuthProvider>)
    await waitFor(() => expect(resumePush).toHaveBeenCalledWith('u1', expect.any(Function)))
    await signOutNow()
    expect(pushResumeFor).toHaveBeenCalledWith('u1')
    expect(released.followed).toEqual({
      rounds: [...followedHere.rounds, ...resumed.rounds],
      tournaments: [...followedHere.tournaments, ...resumed.tournaments],
    })
  })

  it('signing out while the push is coming back follows nothing again, and tells it to register nothing', async () => {
    let back: (followed: unknown) => void = () => {}
    resumePush.mockReturnValue(new Promise((resolve) => { back = resolve }))
    outlasts.mockImplementationOnce(() => Promise.resolve(true))
    getUser.mockResolvedValue({ data: { user: sesion.user }, error: null })
    render(<AuthProvider><SignOut /><QuienSoy /></AuthProvider>)
    await waitFor(() => expect(resumePush).toHaveBeenCalledWith('u1', expect.any(Function)))
    const stopped = resumePush.mock.lastCall?.[1] as () => boolean
    expect(stopped()).toBe(false)
    await signOutNow()
    expect(stopped()).toBe(true)
    await act(async () => { back(followedHere) })
    expect(followRound).not.toHaveBeenCalled()
    expect(settle).not.toHaveBeenCalled()
  })

  it('when the provider goes (the account changes), following again stops for the account before', async () => {
    resumePush.mockResolvedValue(followedHere)
    let landRound: (outcome: string) => void = () => {}
    followRound.mockReturnValue(new Promise((resolve) => { landRound = resolve }))
    getUser.mockResolvedValue({ data: { user: sesion.user }, error: null })
    const { unmount } = render(<AuthProvider><QuienSoy /></AuthProvider>)
    await waitFor(() => expect(followRound).toHaveBeenCalledWith('ABC123', 'Los Leones'))
    unmount()
    await act(async () => { landRound('ok') })
    expect(followTournament).not.toHaveBeenCalled()
    expect(settle).not.toHaveBeenCalled()
  })

  it('follows nothing again while that push has not come back', async () => {
    resumePush.mockResolvedValue(null)
    getUser.mockResolvedValue({ data: { user: sesion.user }, error: null })
    render(<AuthProvider><QuienSoy /></AuthProvider>)
    await waitFor(() => expect(resumePush).toHaveBeenCalledWith('u1', expect.any(Function)))
    await act(async () => {})
    expect(followRound).not.toHaveBeenCalled()
    expect(followTournament).not.toHaveBeenCalled()
  })
})
