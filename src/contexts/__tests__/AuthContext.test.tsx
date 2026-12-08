import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'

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
      signOut: () => Promise.resolve({}),
    },
    from: () => ({ select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: { role: 'user' } }) }) }) }),
  }),
}))
vi.mock('@/lib/ronda/score-storage', () => ({ clearAllScorerGrupoSnapshots: () => {} }))

import { AuthProvider, useAuth } from '../AuthContext'

function QuienSoy() {
  const { user, loading } = useAuth()
  return <span data-testid="quien">{loading ? 'cargando' : user?.id ?? 'nadie'}</span>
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
