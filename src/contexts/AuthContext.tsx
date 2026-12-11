'use client'

// AuthContext: inicializa auth UNA vez y la comparte con Navbar y cualquier
// componente client que necesite saber si hay usuario. Evita que cada componente
// haga su propio getUser() + profiles.select() en cada navegación (~240ms de
// round-trips a Supabase por montaje).
//
// El listener onAuthStateChange mantiene el estado actualizado sin polling.
// El profile (role) se fetchea una sola vez tras el primer getUser() exitoso.

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { createClient } from '@/lib/supabase'
import type { User } from '@supabase/supabase-js'
import { clearAllScorerGrupoSnapshots } from '@/lib/ronda/score-storage'
import { esFalloTransitorioDeAuth } from '@/lib/auth/fallo-transitorio-auth'
import { captureError } from '@/lib/error-tracking'
import { outlastsSignOutBudget, pushResumeFor, releasePushOnSignOut, resumePushOnSignIn, settlePushResume } from '@/lib/push-notifications'
import { followRound, forgetFollowedRounds, forgetRoundsKeptByServiceWorker, getFollowedRounds, type FollowedRound } from '@/lib/round-notifications'
import { followTournament, forgetFollowedTournaments, forgetFollowsKeptByServiceWorker, getFollowedTournaments } from '@/lib/tournament-notifications'
import type { TournamentFollowRef } from '@/golf/notifications/tournament-follow'

/** What this device followed for the account that signs out; it comes back with that account (resumePushOnSignIn). */
interface FollowedHere {
  rounds?: FollowedRound[]
  tournaments?: TournamentFollowRef[]
}

/** A follow that failed for a reason that passes (no signal, the club wifi's one IP over the limit) is tried again. */
const RETRY_LATER: ReadonlySet<string> = new Set(['error', 'rate_limited'])

/** Following again after sign-in: `pending` is what is still to follow, `stopped` is set by sign-out. */
interface Resume {
  stopped: boolean
  pending: Required<FollowedHere> | null
  done: Promise<void>
}

/**
 * Followed again against the server, not just put back on the list: a follow made here without an account, or one the
 * server dropped while this device had no endpoint, no longer reaches it. Each one is saved only if the server takes it;
 * what is not done when it stops, or failed for a reason that passes, stays in `pending`.
 */
async function followAgain(pending: Required<FollowedHere>, stopped: () => boolean): Promise<void> {
  for (const r of [...pending.rounds]) {
    if (stopped()) return
    if (!RETRY_LATER.has(await followRound(r.codigo, r.courseName))) pending.rounds = pending.rounds.filter((x) => x !== r)
  }
  for (const t of [...pending.tournaments]) {
    if (stopped()) return
    if (!RETRY_LATER.has(await followTournament(t))) pending.tournaments = pending.tournaments.filter((x) => x !== t)
  }
}

interface AuthState {
  user: User | null
  isAdmin: boolean
  loading: boolean
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState>({
  user: null,
  isAdmin: false,
  loading: true,
  signOut: async () => {},
})

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [loading, setLoading] = useState(true)
  const initializedRef = useRef(false)
  const resumeRef = useRef<Resume | null>(null)

  useEffect(() => {
    // Guard: only initialize once. React 18 StrictMode double-mounts in dev,
    // and tab-switch can re-trigger effects. Without this guard, getUser()
    // fires on every re-activation (~120ms wasted).
    if (initializedRef.current) return
    initializedRef.current = true

    const supabase = createClient()

    // Initial auth check — uses getSession() first (reads cookie locally, no
    // network call) for instant UI. Then getUser() validates server-side in
    // background. This eliminates the 120ms flash on first paint.
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        setUser(session.user)
        setLoading(false)
        supabase.from('profiles').select('role').eq('id', session.user.id).single()
          .then(({ data: profile }) => setIsAdmin(profile?.role === 'admin'))
      }
      // Background validation — refreshes token if needed
      supabase.auth.getUser().then(({ data, error }) => {
        if (data.user) {
          setUser(data.user)
        } else if (session?.user && !esFalloTransitorioDeAuth(error)) {
          // Session existed locally but server says invalid — force logout. Sin señal (o Auth caído) NO es eso:
          // getUser() devuelve user null con un error de red, y bajar al usuario acá dejaba «Entrar» en el menú hasta
          // recargar, con la sesión intacta (simulación LB Open 8-dic: el anotador abrió el scorer sin señal).
          setUser(null)
          setIsAdmin(false)
        }
        setLoading(false)
      })
    })

    // Listen for auth changes (login, logout, token refresh)
    const { data: listener } = supabase.auth.onAuthStateChange((_e, session) => {
      setUser(session?.user ?? null)
      setLoading(false)
      if (session?.user) {
        supabase.from('profiles').select('role').eq('id', session.user.id).single()
          .then(({ data: profile }) => setIsAdmin(profile?.role === 'admin'))
      } else {
        setIsAdmin(false)
      }
    })

    return () => listener.subscription.unsubscribe()
  }, [])

  const userId = user?.id
  useEffect(() => {
    if (!userId) return
    const resume: Resume = { stopped: false, pending: null, done: Promise.resolve() }
    resumeRef.current = resume
    resume.done = resumePushOnSignIn<FollowedHere>(userId, () => resume.stopped)
      .then(async (followed) => {
        if (!followed) return
        const pending = { rounds: followed.rounds ?? [], tournaments: followed.tournaments ?? [] }
        resume.pending = pending
        await followAgain(pending, () => resume.stopped)
        if (resume.stopped) return
        resume.pending = null
        const left = pending.rounds.length + pending.tournaments.length
        const kept = settlePushResume(userId, left > 0 ? pending : undefined)
        if (left > 0) void captureError(new Error(kept ? 'push resume: follows left to try again' : 'push resume: gave up on follows'), { context: 'push.resume', level: 'warning', meta: { left } })
      })
      .catch((err) => void captureError(err, { context: 'push.resume', level: 'warning' }))
    return () => { resume.stopped = true }
  }, [userId])

  const signOut = async () => {
    const supabase = createClient()
    // La copia local del scorer (abrir sin servidor) es de ESTE usuario: no queda para el siguiente.
    clearAllScorerGrupoSnapshots()
    // A follow that lands after the lists are forgotten would save itself and, with the session still alive, subscribe
    // this device again: following again stops here, and what it had not done goes with the rest.
    const resume = resumeRef.current
    if (resume) resume.stopped = true
    // Stopped from its notification with the app closed, and no page opened since: off the list before it is kept to
    // follow again at the next sign-in. Within the same wait as following again, which a failed read does not cut short.
    await outlastsSignOutBudget(Promise.allSettled([resume?.done, forgetRoundsKeptByServiceWorker(), forgetFollowsKeptByServiceWorker()]))
    const left: FollowedHere = resume?.pending ?? (user ? pushResumeFor<FollowedHere>(user.id) : null) ?? {}
    const followed: FollowedHere = {
      rounds: [...getFollowedRounds(), ...(left.rounds ?? [])],
      tournaments: [...getFollowedTournaments(), ...(left.tournaments ?? [])],
    }
    forgetFollowedRounds()
    forgetFollowedTournaments()
    await releasePushOnSignOut(user?.id ?? null, followed)
    await supabase.auth.signOut()
    setUser(null)
    setIsAdmin(false)
    // A follow still under way past the budget saves itself when it lands: not for whoever signs in next.
    forgetFollowedRounds()
    forgetFollowedTournaments()
    window.location.href = '/'
  }

  return (
    <AuthContext.Provider value={{ user, isAdmin, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
