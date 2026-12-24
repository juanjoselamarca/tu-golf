/**
 * Scorer de grupo ante una caída del servidor — incidente del 04-oct-2026 (torneo Los Leones).
 *
 * Ese día la API respondió en 20-80 s y Auth devolvió 5xx: el scorer mandó al marcador al
 * login/dashboard y no se recuperó solo. Regla: una falla PASAJERA nunca saca a nadie de su
 * ronda; se anota desde la copia local y se reintenta solo.
 */
import { FORMATO_PERSONALIZADO } from '@/golf/formats/personalizado'
import { renderHook, act, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useRondaGrupoData, hoyoInicial } from '@/app/ronda-libre/[codigo]/score-grupo/hooks/useRondaGrupoData'
import { saveScorerGrupoSnapshot, saveGroupScores, loadScorerGrupoSnapshot, marcarPendientes, confirmarPendientes, loadGroupScores } from '@/lib/ronda/score-storage'
import { MENSAJE_SCORER_SIN_CONEXION, PLAZO_CARGA_SCORER_MS, REINTENTO_CARGA_MS } from '@/lib/data/ronda-libre-scorer'
import { useAnotadorDeEquipo } from '@/app/ronda-libre/[codigo]/score-grupo/hooks/useAnotadorDeEquipo'
import { useTarjetaDeVuelta } from '@/app/ronda-libre/[codigo]/score-grupo/hooks/useTarjetaDeVuelta'
import { MENSAJE_EQUIPOS_TARDAN } from '@/lib/data/ronda-libre-anotador'
import { CONCEDE, QUITAR_CONCESION } from '@/golf/formats/match-play'
import { marcarEquipoTomado } from '@/lib/ronda/equipos-tomados'

const push = vi.fn()
const replace = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace }) }))
const captureError = vi.hoisted(() => vi.fn())
vi.mock('@/lib/error-tracking', () => ({ captureError }))
const addToast = vi.hoisted(() => vi.fn())
vi.mock('@/hooks/useToast', () => ({ addToast }))
const reclamarEquipo = vi.hoisted(() => vi.fn())
vi.mock('@/lib/data/ronda-libre-anotador', async (orig) => ({
  ...(await orig<typeof import('@/lib/data/ronda-libre-anotador')>()),
  reclamarEquipoDeRonda: reclamarEquipo,
}))

/** El torneo de la tarjeta (`fetchTorneoDeLaTarjeta`): null = ronda libre suelta; 'lanza' = la base falla. */
const torneoDeLaTarjeta = vi.hoisted(() => ({ valor: null as unknown }))
/** La lectura del cruce de la llave: `lanza` = la base no contesta (timeout, PGRST200). */
const cruceDeLaTarjeta = vi.hoisted(() => ({ lanza: false }))
/** `tengoTarjetaPorGuardar`: true/false, o 'lanza' (sin señal). */
const porGuardar = vi.hoisted(() => ({ valor: false as unknown, pedidos: 0 }))
vi.mock('@/lib/data/ronda-libre-finalizar', async (orig) => ({
  ...(await orig<typeof import('@/lib/data/ronda-libre-finalizar')>()),
  tengoTarjetaPorGuardar: async () => {
    porGuardar.pedidos++
    if (porGuardar.valor === 'lanza') throw new Error('Failed to fetch')
    return porGuardar.valor
  },
}))
vi.mock('@/lib/data/tournaments/tarjetas-que-anoto', async (orig) => {
  const leer = async () => {
    if (torneoDeLaTarjeta.valor === 'lanza') throw new Error('Failed to fetch')
    return torneoDeLaTarjeta.valor
  }
  // La carga del scorer lee el torneo con `fetchTorneoDeLaTarjetaDelScorer` (más el cruce de la llave, cada lectura con
  // el plazo que le pasa la carga): el mismo doble, y el cruce que falla se propaga como en el real.
  type ConPlazo = <T>(l: (c: unknown) => PromiseLike<T>) => PromiseLike<T>
  const delScorer = async (_s: unknown, _id: string, conPlazo: ConPlazo = l => l(null)) => {
    const torneo = await conPlazo(async () => leer())
    if (!cruceDeLaTarjeta.lanza) return torneo
    return conPlazo(async () => { throw new Error('cruce de la tarjeta: 57014 canceling statement due to statement timeout') })
  }
  return { ...(await orig<typeof import('@/lib/data/tournaments/tarjetas-que-anoto')>()), fetchTorneoDeLaTarjeta: leer, fetchTorneoDeLaTarjetaDelScorer: delScorer }
})

type SesionMock = { session: unknown; error: unknown } | 'lanza'
const sesion = { valor: { session: { user: { id: 'u1', email: 'juanjo@x.cl' } }, error: null } as SesionMock }
/** Señales que las lecturas del scorer ataron a sus consultas (`clienteConSenal` → `.abortSignal`). */
const senalesDeConsulta: AbortSignal[] = []
/** `profiles.name` por id (la lectura del nombre del anotador); `'lanza'` = la lectura falla. */
const perfiles = { valor: {} as Record<string, string> | 'lanza', pedidos: 0 }
/** `is_ronda_manager`: what the base answers and the rounds it was asked about. */
const gestor = { respuesta: { data: false, error: null, status: 200 } as { data: unknown; error: unknown; status: number }, pedidos: [] as unknown[] }
vi.mock('@/lib/supabase', () => ({
  createClient: () => ({
    from: () => {
      const q: Record<string, unknown> = {}
      q.in = async (_col: string, ids: string[]) => {
        perfiles.pedidos++
        if (perfiles.valor === 'lanza') return { data: null, error: { message: 'Failed to fetch' } }
        const nombres = perfiles.valor
        return { data: ids.filter(id => nombres[id]).map(id => ({ id, name: nombres[id] })), error: null }
      }
      q.select = () => q
      q.abortSignal = (s: AbortSignal) => { senalesDeConsulta.push(s); return q }
      return q
    },
    rpc: (fn: string, args: unknown) => {
      if (fn !== 'is_ronda_manager') return {}
      gestor.pedidos.push(args)
      return Promise.resolve(gestor.respuesta)
    },
    auth: {
      getSession: async () => {
        if (sesion.valor === 'lanza') throw new TypeError('Failed to fetch')
        return { data: { session: sesion.valor.session }, error: sesion.valor.error }
      },
    },
  }),
}))

const RONDA = {
  id: 'r1', codigo: 'B4F5Y2', course_name: 'Club de Golf Los Leones', course_id: 'c1', tees: 'azul', holes: 18,
  fecha: '2026-10-04', estado: 'en_curso', modo_juego: 'gross', formato_juego: 'stableford', admin_mode: true,
  admin_user_id: 'u1', creador_id: 'u1', hoyo_inicio: 11, recorridos: null, es_demo: false,
  ronda_libre_jugadores: [{ id: 'j1', nombre: 'Juan José Lamarca', user_id: 'u1', scores: { 11: 4, 12: 6 }, handicap: 8.2, tees: 'azul' }],
}
const carga = { valor: { estado: 'ok', ronda: RONDA } as { estado: string; ronda?: unknown } }
const opcionesDeCarga: unknown[] = []
/** Código pedido en cada lectura, y la respuesta por código cuando un test necesita distinguirlas. */
const codigosDeCarga: string[] = []
const cargaPorCodigo: Record<string, { estado: string; ronda?: unknown }> = {}
/** Compuerta de la lectura de la ronda: mientras `espera` no se resuelva, la lectura queda en vuelo. */
const lecturaEnVuelo = { espera: null as Promise<void> | null }
function compuerta() {
  let abrir = () => {}
  const espera = new Promise<void>(r => { abrir = r })
  lecturaEnVuelo.espera = espera
  return () => { if (lecturaEnVuelo.espera === espera) lecturaEnVuelo.espera = null; abrir() }
}
const lecturaDeEquipos = { falla: false, equipos: [] as unknown[] }
/** Lectura que no contesta nunca (wifi del club que acepta la conexión y no responde). */
type LecturaDeCarga = 'equipos' | 'hoyos' | 'handicaps'
const colgada = { lectura: null as LecturaDeCarga | null }
const nunca = <T,>() => new Promise<T>(() => {})
vi.mock('@/lib/data/ronda-libre-scorer', async (orig) => {
  const real = await orig<typeof import('@/lib/data/ronda-libre-scorer')>()
  return {
    ...real,
    fetchRondaLibreParaScorer: async (_sb: unknown, codigo: string, opciones?: unknown) => {
      opcionesDeCarga.push(opciones)
      codigosDeCarga.push(codigo)
      if (lecturaEnVuelo.espera) await lecturaEnVuelo.espera
      return cargaPorCodigo[codigo] ?? carga.valor
    },
    cargarHoyosDelScorer: async () => colgada.lectura === 'hoyos'
      ? nunca()
      : ({ parMap: { 11: 3, 12: 4, 13: 4 }, holeDataMap: {}, finalParTotal: 72 }),
    resolverHandicapsDelScorer: async () => colgada.lectura === 'handicaps'
      ? nunca()
      : ({ hcpMap: { j1: 10 }, displayMap: { j1: 10 }, sinIndice: new Set<string>() }),
    fetchEquiposDelScorer: async (sb: { from: (t: string) => { select: (c: string) => unknown } }) => {
      if (colgada.lectura === 'equipos') {
        sb.from('ronda_equipos').select('*') // la consulta que el plazo debe cortar
        return nunca()
      }
      if (lecturaDeEquipos.falla) throw new Error('Failed to fetch')
      return lecturaDeEquipos.equipos
    },
  }
})

function snapshotPrevio(teamEquipos: unknown[] = []) {
  saveScorerGrupoSnapshot('B4F5Y2', {
    at: Date.now(), authUserId: 'u1', anotadorNombre: 'Juan José Lamarca', ronda: RONDA,
    parMap: { 11: 3, 12: 4, 13: 4 }, holeDataMap: {}, playerHcp: { j1: 10 }, playerDisplayHcp: { j1: 10 }, teamEquipos,
  })
}

beforeEach(() => {
  opcionesDeCarga.length = 0
  codigosDeCarga.length = 0
  for (const k of Object.keys(cargaPorCodigo)) delete cargaPorCodigo[k]
  senalesDeConsulta.length = 0
  lecturaDeEquipos.falla = false
  colgada.lectura = null
  lecturaEnVuelo.espera = null
  addToast.mockClear()
  reclamarEquipo.mockReset()
  captureError.mockClear()
  lecturaDeEquipos.equipos = []
  perfiles.valor = {}
  perfiles.pedidos = 0
  gestor.respuesta = { data: false, error: null, status: 200 }
  gestor.pedidos.length = 0
  localStorage.clear()
  push.mockClear()
  replace.mockClear()
  sesion.valor = { session: { user: { id: 'u1', email: 'juanjo@x.cl' } }, error: null }
  carga.valor = { estado: 'ok', ronda: RONDA }
  torneoDeLaTarjeta.valor = null
  cruceDeLaTarjeta.lanza = false
})
afterEach(() => vi.useRealTimers())

describe('useRondaGrupoData — el torneo de la tarjeta viaja en la misma carga (vuelta 2 Fable, punto 3)', () => {
  const LB = { slug: 'lb-open', nombre: 'LB Open', grupo: 'Salida 1' }
  it('tarjeta de torneo: el torneo llega con la carga y queda en la copia local', async () => {
    torneoDeLaTarjeta.valor = LB
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.torneo).toEqual(LB)
    expect(loadScorerGrupoSnapshot('B4F5Y2', 'u1')?.torneo).toEqual(LB)
  })
  it('ronda libre suelta: null (no undefined)', async () => {
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.torneo).toBeNull()
  })
  it('la base no contesta el torneo: la carga cuenta como sin conexión y el torneo NO se da por «ronda libre»', async () => {
    torneoDeLaTarjeta.valor = 'lanza'
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.conexion).toBe('sin_conexion'))
    expect(result.current.torneo).toBeUndefined()
  })
  it('la base no contesta si la tarjeta es un cruce de llave: la carga falla y se reintenta; nunca «no es llave» (Fable v1 P1-1)', async () => {
    torneoDeLaTarjeta.valor = { ...LB, grupoId: 'g-1', formato: 'match_play' }
    cruceDeLaTarjeta.lanza = true
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.conexion).toBe('sin_conexion'))
    expect(result.current.torneo).toBeUndefined()
    expect(loadScorerGrupoSnapshot('B4F5Y2', 'u1')?.torneo).toBeUndefined()
  })
  it('sin servidor, desde la copia local: el torneo sale de la copia', async () => {
    torneoDeLaTarjeta.valor = LB
    const primera = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(primera.result.current.loading).toBe(false))
    primera.unmount()
    carga.valor = { estado: 'sin_conexion' }
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.conexion).toBe('sin_conexion')
    expect(result.current.torneo).toEqual(LB)
  })
})

describe('useRondaGrupoData — reabrir el scorer de un match de copa ya cerrado (LB-I)', () => {
  const COPA = { slug: 'lb-open', nombre: 'LB Open', grupo: 'Match 3', grupoId: 'g-3', formato: 'match_play' }
  it('va al match en la copa', async () => {
    porGuardar.valor = false
    carga.valor = { estado: 'ok', ronda: { ...RONDA, estado: 'finalizada' } }
    torneoDeLaTarjeta.valor = COPA
    renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/torneo/lb-open/en-vivo?match=g-3&tarjeta=B4F5Y2'))
  })
  it('quien abre tiene su tarjeta fuera del historial (o no se pudo saber): a la ronda, donde la guarda (Fable P1-1)', async () => {
    for (const valor of [true, 'lanza']) {
      replace.mockClear()
      porGuardar.valor = valor
      carga.valor = { estado: 'ok', ronda: { ...RONDA, estado: 'finalizada' } }
      torneoDeLaTarjeta.valor = COPA
      const { unmount } = renderHook(() => useRondaGrupoData('B4F5Y2'))
      await waitFor(() => expect(replace).toHaveBeenCalledWith('/ronda-libre/B4F5Y2'))
      unmount()
    }
    porGuardar.valor = false
  })
  it('torneo de otro formato, ronda libre o sin poder leer el torneo: a la ronda, como siempre (sin preguntar el historial)', async () => {
    porGuardar.pedidos = 0
    for (const valor of [{ ...COPA, formato: 'stroke_play' }, null, 'lanza']) {
      replace.mockClear()
      carga.valor = { estado: 'ok', ronda: { ...RONDA, estado: 'finalizada' } }
      torneoDeLaTarjeta.valor = valor
      const { unmount } = renderHook(() => useRondaGrupoData('B4F5Y2'))
      await waitFor(() => expect(replace).toHaveBeenCalledWith('/ronda-libre/B4F5Y2'))
      unmount()
    }
    expect(porGuardar.pedidos).toBe(0)
  })
})

describe('useRondaGrupoData — quién anota la Timba (anotaLaRonda, sin bucle con /score)', () => {
  it('Timba sin modo admin: va a la ronda en vivo, nunca a /score (que la mandaría de vuelta)', async () => {
    carga.valor = { estado: 'ok', ronda: { ...RONDA, formato_juego: FORMATO_PERSONALIZADO, admin_mode: false } }
    renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/ronda-libre/B4F5Y2'))
    expect(replace).not.toHaveBeenCalledWith('/ronda-libre/B4F5Y2/score')
  })
  it('Timba en modo admin y el usuario es el admin: se queda en el scorer de grupo', async () => {
    carga.valor = { estado: 'ok', ronda: { ...RONDA, formato_juego: FORMATO_PERSONALIZADO } }
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(replace).not.toHaveBeenCalled()
  })
})

describe('useRondaGrupoData — resiliencia ante caídas del servidor', () => {
  it('online: carga, conexión ok y deja la copia local para abrir sin servidor', async () => {
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.conexion).toBe('ok')
    expect(result.current.ronda?.id).toBe('r1')
    expect(result.current.currentHole).toBe(13) // primer hoyo sin anotar desde la salida del 11
    expect(loadScorerGrupoSnapshot('B4F5Y2', 'u1')?.parMap).toEqual({ 11: 3, 12: 4, 13: 4 })
  })

  it('servidor caído al abrir/recargar CON copia local: abre igual, lo local gana y NO redirige', async () => {
    snapshotPrevio()
    saveGroupScores('B4F5Y2', { j1: { 11: 4, 12: 6, 13: 5, 14: 3 } }) // golpes anotados offline
    carga.valor = { estado: 'sin_conexion' }
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.conexion).toBe('sin_conexion')
    expect(result.current.loadError).toBeNull()
    expect(result.current.scores.j1).toEqual({ 11: 4, 12: 6, 13: 5, 14: 3 })
    expect(result.current.currentHole).toBe(15)
    expect(push).not.toHaveBeenCalled()
    expect(localStorage.getItem('ronda_grupo_B4F5Y2')).not.toBeNull() // sin señal no se limpia nada
    expect(replace).not.toHaveBeenCalled()
  })

  it('Auth caído (getSession falla, como los 5xx del 04-oct): NUNCA manda al login', async () => {
    snapshotPrevio()
    sesion.valor = { session: null, error: { name: 'AuthRetryableFetchError', status: 503 } }
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.conexion).toBe('sin_conexion')
    expect(result.current.ronda?.id).toBe('r1')
    expect(push).not.toHaveBeenCalled()
  })

  it('getSession revienta (red caída): tampoco manda al login', async () => {
    snapshotPrevio()
    sesion.valor = 'lanza'
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(push).not.toHaveBeenCalled()
    expect(result.current.ronda?.id).toBe('r1')
  })

  it('sin copia local y sin servidor: pantalla de espera (no dashboard) y se recupera SOLA al volver', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    carga.valor = { estado: 'sin_conexion' }
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.loadError).toBe(MENSAJE_SCORER_SIN_CONEXION)
    expect(push).not.toHaveBeenCalled()

    carga.valor = { estado: 'ok', ronda: RONDA }
    await act(async () => { await vi.advanceTimersByTimeAsync(REINTENTO_CARGA_MS + 50) })
    await waitFor(() => expect(result.current.conexion).toBe('ok'))
    expect(result.current.loadError).toBeNull()
    expect(result.current.ronda?.id).toBe('r1')
  })

  it('si al reconectar los equipos no se pueden leer: sigue sin conexión y conserva los equipos que tenía', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const equipos = [{ id: 'e1', nombre: 'Cóndores', handicap_equipo: 8, handicap_equipo_juego: 4, scores: {}, jugadorIds: ['j1'] }]
    snapshotPrevio(equipos)
    carga.valor = { estado: 'sin_conexion' }
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.conexion).toBe('sin_conexion'))
    expect(result.current.teamEquipos).toEqual(equipos)

    carga.valor = { estado: 'ok', ronda: RONDA }
    lecturaDeEquipos.falla = true
    await act(async () => { await vi.advanceTimersByTimeAsync(REINTENTO_CARGA_MS + 50) })
    expect(result.current.conexion).toBe('sin_conexion')
    expect(result.current.teamEquipos).toEqual(equipos)
  })

  it('al reconectar en segundo plano refresca la ronda SIN pisar los golpes anotados offline', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    snapshotPrevio()
    saveGroupScores('B4F5Y2', { j1: { 11: 4, 12: 6, 13: 5 } })
    carga.valor = { estado: 'sin_conexion' }
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.conexion).toBe('sin_conexion'))
    act(() => { result.current.setScores(s => ({ ...s, j1: { ...s.j1, 14: 3 } })) })

    carga.valor = { estado: 'ok', ronda: RONDA } // la BD sólo tiene 11 y 12
    await act(async () => { await vi.advanceTimersByTimeAsync(REINTENTO_CARGA_MS + 50) })
    await waitFor(() => expect(result.current.conexion).toBe('ok'))
    expect(result.current.scores.j1).toEqual({ 11: 4, 12: 6, 13: 5, 14: 3 })
  })

  it('la ronda de verdad no existe (PGRST116): limpia su copia local y va al dashboard', async () => {
    snapshotPrevio()
    saveGroupScores('B4F5Y2', { j1: { 11: 4 } })
    localStorage.setItem('golfers_score_B4F5Y2_j1', JSON.stringify({ scores: { 11: 4 }, sincronizado: false, codigoRonda: 'B4F5Y2', jugadorId: 'j1' }))
    carga.valor = { estado: 'no_existe' }
    renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(push).toHaveBeenCalledWith('/dashboard'))
    // Sin esto el banner "Sincronizando…" quedaba pegado con golpes que ya no tienen dónde subirse.
    expect(loadScorerGrupoSnapshot('B4F5Y2', 'u1')).toBeNull()
    expect(localStorage.getItem('ronda_grupo_B4F5Y2')).toBeNull()
    expect(localStorage.getItem('golfers_score_B4F5Y2_j1')).toBeNull()
  })

  it('de verdad sin sesión y sin copia: login, como antes', async () => {
    sesion.valor = { session: null, error: null }
    renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(push).toHaveBeenCalledWith(expect.stringContaining('/login')))
  })

  it('sesión vencida pero con copia: sigue anotando (conexión sin_sesion) en vez de expulsar', async () => {
    snapshotPrevio()
    sesion.valor = { session: null, error: null }
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.conexion).toBe('sin_sesion')
    expect(push).not.toHaveBeenCalled()
  })
})

describe('useRondaGrupoData — cada lectura de la carga tiene plazo (revisión Fable #867)', () => {
  // Sin plazo, una de estas lecturas colgada dejaba el scorer en "Cargando…" para siempre (ni copia local ni
  // reintento: la carga en vuelo bloquea las siguientes). Al vencer, el mismo camino que una caída del servidor.
  const LECTURAS: LecturaDeCarga[] = ['equipos', 'hoyos', 'handicaps']

  it.each(LECTURAS)('%s colgada sin copia local: al vencer el plazo, pantalla de espera que reintenta sola', async (lectura) => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    colgada.lectura = lectura
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await act(async () => { await vi.advanceTimersByTimeAsync(PLAZO_CARGA_SCORER_MS - 1_000) })
    expect(result.current.loading).toBe(true)
    await act(async () => { await vi.advanceTimersByTimeAsync(1_050) })
    expect(result.current.loading).toBe(false)
    expect(result.current.loadError).toBe(MENSAJE_SCORER_SIN_CONEXION)
    expect(result.current.conexion).toBe('sin_conexion')
    expect(push).not.toHaveBeenCalled()

    // La señal vuelve: el reintento de siempre la recupera.
    colgada.lectura = null
    await act(async () => { await vi.advanceTimersByTimeAsync(REINTENTO_CARGA_MS + 50) })
    await waitFor(() => expect(result.current.conexion).toBe('ok'))
    expect(result.current.loadError).toBeNull()
  })

  it.each(LECTURAS)('%s colgada con copia local: al vencer el plazo abre desde la copia', async (lectura) => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    snapshotPrevio()
    colgada.lectura = lectura
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await act(async () => { await vi.advanceTimersByTimeAsync(PLAZO_CARGA_SCORER_MS + 50) })
    expect(result.current.loading).toBe(false)
    expect(result.current.conexion).toBe('sin_conexion')
    expect(result.current.loadError).toBeNull()
    expect(result.current.ronda?.id).toBe('r1')
  })
})

describe('useRondaGrupoData — recargar con una lectura en vuelo (revisión Fable, 1ª vuelta)', () => {
  it('la promesa de recargar() no se resuelve hasta que termina la vuelta que de verdad atiende el pedido', async () => {
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    const abrir1 = compuerta()
    let primera: Promise<void> | undefined
    act(() => { primera = result.current.recargar() })
    let atendida = false
    act(() => { void result.current.recargar().then(() => { atendida = true }) })
    await act(async () => { await new Promise(r => setTimeout(r, 20)) })
    expect(atendida).toBe(false)
    // Termina la lectura vieja (salió antes del pedido): arranca otra vuelta, que sigue en vuelo.
    const abrir2 = compuerta()
    abrir1()
    await act(async () => { await new Promise(r => setTimeout(r, 20)) })
    expect(atendida).toBe(false)
    abrir2()
    await waitFor(() => expect(atendida).toBe(true))
    await act(async () => { await primera })
  })

  it('reclamar con una lectura colgada en vuelo: la tarjeta sigue congelada y al vencer el plazo avisa que la lista tarda', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    reclamarEquipo.mockResolvedValue({ estado: 'ok' })
    const { result } = renderHook(() => {
      const data = useRondaGrupoData('B4F5Y2')
      const anotador = useAnotadorDeEquipo({ codigo: 'B4F5Y2', recargar: data.recargar, recargarTrasDejarEquipo: data.recargarTrasDejarEquipo })
      return { data, anotador }
    })
    await waitFor(() => expect(result.current.data.loading).toBe(false))
    const abrir = compuerta()
    act(() => { void result.current.data.recargar() }) // el refresco periódico, colgado por la mala señal
    act(() => { void result.current.anotador.reclamar('e2') })
    await act(async () => { await vi.advanceTimersByTimeAsync(PLAZO_CARGA_SCORER_MS - 1_000) })
    expect(result.current.anotador.enCurso).toBe('e2')
    expect(addToast).not.toHaveBeenCalledWith(expect.objectContaining({ title: MENSAJE_EQUIPOS_TARDAN }))
    await act(async () => { await vi.advanceTimersByTimeAsync(1_050) })
    expect(result.current.anotador.enCurso).toBeNull()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: MENSAJE_EQUIPOS_TARDAN }))
    abrir()
  })
})

describe('useRondaGrupoData — la primera lectura lanza (un bug, no la red) (Fable, 3ª vuelta)', () => {
  it('no queda en «Preparando scorer»: pantalla de espera que reintenta sola, y el error se reporta como error', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    carga.valor = { estado: 'ok', ronda: { ...RONDA, es_demo: true } } // redirige a la ronda en vivo…
    replace.mockImplementationOnce(() => { throw new Error('navegación') }) // …y la navegación revienta
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.loadError).toBe(MENSAJE_SCORER_SIN_CONEXION)
    expect(result.current.conexion).toBe('sin_conexion')
    expect(captureError).toHaveBeenCalledWith(expect.objectContaining({ message: 'navegación' }), expect.objectContaining({ level: 'error' }))

    // El reintento de siempre vuelve a leer.
    await act(async () => { await vi.advanceTimersByTimeAsync(REINTENTO_CARGA_MS + 50) })
    expect(replace).toHaveBeenCalledTimes(2)
  })

  // Opus, 4ª vuelta: un bug determinista se repite en cada reintento; solo el primero va como error.
  it('si la lectura lanza en cada reintento, solo el primer reporte es error; los siguientes, warning', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    carga.valor = { estado: 'ok', ronda: { ...RONDA, es_demo: true } }
    replace.mockImplementation(() => { throw new Error('navegación') })
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    await act(async () => { await vi.advanceTimersByTimeAsync(REINTENTO_CARGA_MS + 50) })
    await act(async () => { await vi.advanceTimersByTimeAsync(REINTENTO_CARGA_MS + 50) })
    const niveles = captureError.mock.calls
      .filter(([e]) => (e as Error)?.message === 'navegación')
      .map(([, ctx]) => (ctx as { level: string }).level)
    expect(niveles.length).toBeGreaterThanOrEqual(3)
    expect(niveles[0]).toBe('error')
    expect(niveles.slice(1).every(n => n === 'warning')).toBe(true)
    replace.mockReset()
  })
})

describe('useRondaGrupoData — pendientes ganan (revisión Fable)', () => {
  it('corrección offline (hoyo 12: 6 → 7) sobrevive a reabrir con el servidor de vuelta', async () => {
    marcarPendientes('B4F5Y2', 'j1', { 12: 7 }) // la BD tiene 12: 6
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.conexion).toBe('ok')
    expect(result.current.scores.j1[12]).toBe(7)
    expect(result.current.golpesSinSubir).toBe(true)
  })
})

describe('hoyoInicial', () => {
  const base = { hoyo_inicio: 1, holes: 9, ronda_libre_jugadores: [{ id: 'p1' }, { id: 'p2' }] }
  it('individual: primer hoyo sin anotar', () => {
    const r = { ...base, formato_juego: 'stroke_play' } as never
    expect(hoyoInicial(r, { p1: { 1: 4, 2: 5 }, p2: { 1: 4, 2: 5 } })).toBe(3)
  })
  it('si otro jugador va atrás abre en su hoyo: el primero que le falte a alguna tarjeta', () => {
    const r = { ...base, formato_juego: 'stroke_play' } as never
    expect(hoyoInicial(r, { p1: { 1: 4, 2: 5, 3: 4 }, p2: { 1: 4 } })).toBe(2)
  })
  it('con la tarjeta llena abre en el último hoyo, donde está Finalizar', () => {
    const r = { ...base, holes: 3, formato_juego: 'stroke_play' } as never
    expect(hoyoInicial(r, { p1: { 1: 4, 2: 5, 3: 4 }, p2: { 1: 5, 2: 4, 3: 4 } })).toBe(3)
  })
  it('scramble (bola compartida): mira la tarjeta del primer EQUIPO, no la del jugador (vacía)', () => {
    const r = { ...base, formato_juego: 'scramble' } as never
    expect(hoyoInicial(r, { p1: {} }, [{ id: 'e1', scores: { '1': 4, '2': 3, '3': 5 } }])).toBe(4)
  })
  it('salida del 10 en 18 hoyos: respeta el orden de juego', () => {
    const r = { ...base, holes: 18, hoyo_inicio: 10, formato_juego: 'stroke_play' } as never
    expect(hoyoInicial(r, { p1: { 10: 4, 11: 4 }, p2: { 10: 5, 11: 4 } })).toBe(12)
  })
})

// Revisión Fable (17-nov): una copia local anterior al orden del juego abre en el orden canónico y el servidor trae
// el del juego. El refresco de fondo no mueve las filas bajo el dedo, pero sí trae los datos nuevos de cada jugador.
describe('useRondaGrupoData — orden de los jugadores al reconectar', () => {
  const jug = (id: string, nombre: string, handicap: number) => ({ id, nombre, user_id: id === 'j1' ? 'u1' : null, scores: {}, handicap, tees: 'azul' })
  it('pide reglas_juego (con sesión) y al reconectar conserva el orden en pantalla con los datos nuevos', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const enCopia = { ...RONDA, ronda_libre_jugadores: [jug('j1', 'Ana', 8.2), jug('j2', 'Beto', 12), jug('j3', 'Caro', 20)] }
    saveScorerGrupoSnapshot('B4F5Y2', {
      at: Date.now(), authUserId: 'u1', anotadorNombre: 'Ana', ronda: enCopia,
      parMap: { 11: 3, 12: 4, 13: 4 }, holeDataMap: {}, playerHcp: { j1: 10 }, playerDisplayHcp: { j1: 10 }, teamEquipos: [],
    })
    carga.valor = { estado: 'sin_conexion' }
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.conexion).toBe('sin_conexion'))
    expect(result.current.ronda?.ronda_libre_jugadores.map(j => j.id)).toEqual(['j1', 'j2', 'j3'])

    carga.valor = { estado: 'ok', ronda: { ...RONDA, ronda_libre_jugadores: [jug('j3', 'Caro', 21), jug('j1', 'Ana', 8.2), jug('j2', 'Beto', 13)] } }
    await act(async () => { await vi.advanceTimersByTimeAsync(REINTENTO_CARGA_MS + 50) })
    await waitFor(() => expect(result.current.conexion).toBe('ok'))
    expect(result.current.ronda?.ronda_libre_jugadores.map(j => j.id)).toEqual(['j1', 'j2', 'j3'])
    expect(result.current.ronda?.ronda_libre_jugadores.map(j => j.handicap)).toEqual([8.2, 13, 21])
    expect(opcionesDeCarga.length).toBeGreaterThan(0)
    expect(opcionesDeCarga.every(o => (o as { conReglasDelJuego?: boolean })?.conReglasDelJuego === true)).toBe(true)
  })
})

describe('useRondaGrupoData — un celular por equipo (scramble rápido)', () => {
  const SCRAMBLE = { ...RONDA, formato_juego: 'scramble', admin_mode: false, admin_user_id: null }
  const eq = (id: string, anotador: string | null, nombre: string | null = null) => ({
    id, nombre: id, handicap_equipo: 10, handicap_equipo_juego: 3, handicap_origen: 'club', scores: {}, jugadorIds: [], jugadorNombres: [],
    anotador_user_id: anotador, anotador_nombre: nombre,
  })
  it('el creador carga solo su equipo; el de Pedro y el libre (sin golpes ni tomado) quedan aparte, nunca en teamEquipos', async () => {
    carga.valor = { estado: 'ok', ronda: SCRAMBLE }
    lecturaDeEquipos.equipos = [eq('e1', 'u1'), eq('e2', 'u-pedro', 'Pedro'), eq('e3', null)]
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    // Juanjo, 26-nov: el creador no anota al otro equipo por defecto (queda «Anotarlo yo» en la franja).
    expect(result.current.teamEquipos.map(e => e.id)).toEqual(['e1'])
    expect(result.current.equiposDeOtroCelular.map(e => e.id)).toEqual(['e2', 'e3'])
    expect(result.current.unCelularPorEquipo).toBe(true)
    expect(result.current.eleccion).toBeNull()
    // La copia local también guarda solo los suyos: al abrir sin red no aparece el equipo de Pedro.
    expect((loadScorerGrupoSnapshot('B4F5Y2', 'u1')?.teamEquipos as { id: string }[] | undefined)?.map(e => e.id)).toEqual(['e1'])
  })
  it('el libre que el creador tomó a mano («Anotarlo yo») sí lo carga', async () => {
    carga.valor = { estado: 'ok', ronda: SCRAMBLE }
    marcarEquipoTomado('B4F5Y2', 'e3')
    lecturaDeEquipos.equipos = [eq('e1', 'u1'), eq('e2', 'u-pedro', 'Pedro'), eq('e3', null)]
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.teamEquipos.map(e => e.id)).toEqual(['e1', 'e3'])
    expect(result.current.equiposDeOtroCelular.map(e => e.id)).toEqual(['e2'])
  })
  it('anotador que no juega la ronda: el encabezado muestra su nombre, nunca el correo (ensayo 24-nov)', async () => {
    carga.valor = { estado: 'ok', ronda: SCRAMBLE }
    sesion.valor = { session: { user: { id: 'u-ross', email: 'ensayo-ross-1795@x.cl' } }, error: null }
    lecturaDeEquipos.equipos = [eq('e1', 'u1'), eq('e2', 'u-ross', 'Cristián Ross')]
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.anotadorNombre).toBe('Cristián Ross')
    expect(perfiles.pedidos).toBe(0) // el nombre ya venía en su equipo: no se lee el perfil
  })
  it('sin nombre en la ronda ni en el equipo: lee su perfil; si no hay o falla, «Anotador» (nunca el correo)', async () => {
    carga.valor = { estado: 'ok', ronda: SCRAMBLE }
    sesion.valor = { session: { user: { id: 'u-ross', email: 'ensayo-ross-1795@x.cl' } }, error: null }
    lecturaDeEquipos.equipos = [eq('e1', 'u1'), eq('e2', 'u-ross', null)]
    perfiles.valor = { 'u-ross': 'Cristián' }
    const a = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(a.result.current.loading).toBe(false))
    expect(a.result.current.anotadorNombre).toBe('Cristián')
    a.unmount()
    perfiles.valor = 'lanza'
    const b = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(b.result.current.loading).toBe(false))
    expect(b.result.current.anotadorNombre).toBe('Anotador')
    expect(b.result.current.anotadorNombre).not.toContain('ensayo-ross')
  })
  it('una cuenta sin equipo (abrió el link): elige equipo, no anota ni va a la ronda en vivo', async () => {
    sesion.valor = { session: { user: { id: 'u-juan' } }, error: null }
    carga.valor = { estado: 'ok', ronda: SCRAMBLE }
    lecturaDeEquipos.equipos = [eq('e1', 'u1'), eq('e2', null)]
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.eleccion).not.toBeNull())
    expect(result.current.eleccion?.equipos.map(e => e.id)).toEqual(['e1', 'e2'])
    expect(result.current.teamEquipos).toEqual([])
    expect(replace).not.toHaveBeenCalled()
  })
  it('«Elige tu equipo» se relee solo: un equipo que otro toma aparece tomado sin recargar la página', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    sesion.valor = { session: { user: { id: 'u-juan' } }, error: null }
    carga.valor = { estado: 'ok', ronda: SCRAMBLE }
    lecturaDeEquipos.equipos = [eq('e1', 'u1'), eq('e2', null)]
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.eleccion).not.toBeNull())
    lecturaDeEquipos.equipos = [eq('e1', 'u1'), eq('e2', 'u-pedro', 'Pedro')]
    await act(async () => { await vi.advanceTimersByTimeAsync(REINTENTO_CARGA_MS + 50) })
    await waitFor(() => expect(result.current.eleccion?.equipos.find(e => e.id === 'e2')?.anotador_user_id).toBe('u-pedro'))
  })
  it('«Elige tu equipo» sin señal (plazo vencido): la lista se queda, no la pantalla de sin conexión', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    sesion.valor = { session: { user: { id: 'u-juan' } }, error: null }
    carga.valor = { estado: 'ok', ronda: SCRAMBLE }
    lecturaDeEquipos.equipos = [eq('e1', 'u1'), eq('e2', null)]
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.eleccion).not.toBeNull())
    colgada.lectura = 'equipos'
    await act(async () => { await vi.advanceTimersByTimeAsync(REINTENTO_CARGA_MS + PLAZO_CARGA_SCORER_MS + 50) })
    expect(result.current.conexion).toBe('sin_conexion')
    expect(result.current.loadError).toBeNull()
    expect(result.current.eleccion?.equipos.map(e => e.id)).toEqual(['e1', 'e2'])
    expect(push).not.toHaveBeenCalled()

    // La señal vuelve: se relee y la lista se pone al día.
    colgada.lectura = null
    lecturaDeEquipos.equipos = [eq('e1', 'u1'), eq('e2', 'u-pedro', 'Pedro')]
    await act(async () => { await vi.advanceTimersByTimeAsync(REINTENTO_CARGA_MS + 50) })
    await waitFor(() => expect(result.current.conexion).toBe('ok'))
    expect(result.current.eleccion?.equipos.find(e => e.id === 'e2')?.anotador_user_id).toBe('u-pedro')
  })

  /** Los tres pedidos de fondo que pasan por `cargar` (Fable, 2ª vuelta): ninguno encola vuelta. */
  const TICS: Array<[string, () => Promise<void>]> = [
    ['el intervalo', async () => { await act(async () => { await vi.advanceTimersByTimeAsync(REINTENTO_CARGA_MS + 50) }) }],
    ['«online»', async () => { act(() => { window.dispatchEvent(new Event('online')) }) }],
    ['volver a la app', async () => {
      const ahora = Date.now()
      const visible = vi.spyOn(document, 'visibilityState', 'get')
      const reloj = vi.spyOn(Date, 'now')
      visible.mockReturnValue('hidden'); reloj.mockReturnValue(ahora)
      act(() => { document.dispatchEvent(new Event('visibilitychange')) })
      visible.mockReturnValue('visible'); reloj.mockReturnValue(ahora + 5000)
      act(() => { document.dispatchEvent(new Event('visibilitychange')) })
      visible.mockRestore(); reloj.mockRestore()
    }],
  ]
  it.each(TICS)('con señal lenta, %s no alarga la corrida: recargar() se resuelve tras la vuelta siguiente', async (_n, tic) => {
    // Revisión Fable, 2ª vuelta: cada tic (15 s) caía dentro de una vuelta de ~58 s y encolaba otra; la corrida no
    // terminaba nunca y Finalizar, que espera recargar(), quedaba en «Finalizando…».
    vi.useFakeTimers({ shouldAdvanceTime: true })
    sesion.valor = { session: { user: { id: 'u-juan' } }, error: null }
    carga.valor = { estado: 'ok', ronda: SCRAMBLE }
    lecturaDeEquipos.equipos = [eq('e1', 'u1'), eq('e2', null)]
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.eleccion).not.toBeNull())
    const abrir1 = compuerta()
    await act(async () => { await vi.advanceTimersByTimeAsync(REINTENTO_CARGA_MS + 50) }) // tic: vuelta 1, colgada
    let atendida = false
    act(() => { void result.current.recargar().then(() => { atendida = true }) })
    const abrir2 = compuerta()
    abrir1() // termina la vuelta 1; la 2 (la del pedido) queda colgada
    await act(async () => { await vi.advanceTimersByTimeAsync(50) })
    await tic() // un pedido de fondo dentro de la vuelta 2
    expect(atendida).toBe(false)
    const abrir3 = compuerta()
    abrir2()
    await act(async () => { await vi.advanceTimersByTimeAsync(50) })
    expect(atendida).toBe(true)
    abrir3()
  })

  it('una vuelta que lanza no pierde el pedido encolado ni deja un rechazo sin manejar', async () => {
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    const abrir1 = compuerta()
    const estados: string[] = []
    act(() => { result.current.recargar().then(() => estados.push('p1 ok'), () => estados.push('p1 rechazo')) })
    act(() => { result.current.recargar().then(() => estados.push('p2 ok'), () => estados.push('p2 rechazo')) })
    // La vuelta 1 termina en una ronda demo (redirige) y la navegación revienta una vez.
    carga.valor = { estado: 'ok', ronda: { ...RONDA, es_demo: true } }
    replace.mockImplementationOnce(() => { throw new Error('navegación') })
    abrir1()
    await waitFor(() => expect(estados).toEqual(['p1 ok', 'p2 ok']))
    expect(replace).toHaveBeenCalledTimes(2) // la vuelta encolada corrió igual
    expect(captureError).toHaveBeenCalledWith(expect.objectContaining({ message: 'navegación' }), expect.anything())
  })

  it('una vuelta que lanza con «Elige tu equipo» en pantalla: la lista se queda (sin pantalla de error)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    sesion.valor = { session: { user: { id: 'u-juan' } }, error: null }
    carga.valor = { estado: 'ok', ronda: SCRAMBLE }
    lecturaDeEquipos.equipos = [eq('e1', 'u1'), eq('e2', null)]
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.eleccion).not.toBeNull())
    carga.valor = { estado: 'ok', ronda: { ...SCRAMBLE, es_demo: true } }
    replace.mockImplementationOnce(() => { throw new Error('navegación') })
    await act(async () => { await result.current.recargar() })
    expect(captureError).toHaveBeenCalled()
    expect(result.current.loadError).toBeNull()
    expect(result.current.eleccion?.equipos.map(e => e.id)).toEqual(['e1', 'e2'])
  })

  it('«Elige tu equipo» relee al volver a la app (más de 2 s afuera)', async () => {
    sesion.valor = { session: { user: { id: 'u-juan' } }, error: null }
    carga.valor = { estado: 'ok', ronda: SCRAMBLE }
    lecturaDeEquipos.equipos = [eq('e1', 'u1'), eq('e2', null)]
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.eleccion).not.toBeNull())
    lecturaDeEquipos.equipos = [eq('e1', 'u1'), eq('e2', 'u-pedro', 'Pedro')]
    const ahora = Date.now()
    const visible = vi.spyOn(document, 'visibilityState', 'get')
    const reloj = vi.spyOn(Date, 'now')
    visible.mockReturnValue('hidden'); reloj.mockReturnValue(ahora)
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    visible.mockReturnValue('visible'); reloj.mockReturnValue(ahora + 5000)
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    visible.mockRestore(); reloj.mockRestore()
    await waitFor(() => expect(result.current.eleccion?.equipos.find(e => e.id === 'e2')?.anotador_user_id).toBe('u-pedro'))
  })
  it('ronda de un celular (admin_mode): un extraño va a la ronda en vivo, como siempre', async () => {
    sesion.valor = { session: { user: { id: 'u-juan' } }, error: null }
    carga.valor = { estado: 'ok', ronda: { ...SCRAMBLE, admin_mode: true, admin_user_id: 'u1' } }
    lecturaDeEquipos.equipos = [eq('e1', null)]
    renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/ronda-libre/B4F5Y2'))
  })
  it('par al pasar de hoyo: otro celular reclama un equipo del creador y sale de teamEquipos (lo que se rellena con par)', async () => {
    carga.valor = { estado: 'ok', ronda: SCRAMBLE }
    marcarEquipoTomado('B4F5Y2', 'e3') // el creador lo tomó a mano: es suyo en pantalla
    lecturaDeEquipos.equipos = [eq('e1', 'u1'), eq('e3', null)]
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.teamEquipos.map(e => e.id)).toEqual(['e1', 'e3'])
    addToast.mockClear()
    lecturaDeEquipos.equipos = [eq('e1', 'u1'), eq('e3', 'u-pedro', 'Pedro')]
    await act(async () => { await result.current.recargar() })
    // autoFillTeamsWithPar y completarEquiposConPar recorren teamEquipos: e3 ya no está ahí.
    expect(result.current.teamEquipos.map(e => e.id)).toEqual(['e1'])
    expect(result.current.equiposDeOtroCelular.map(e => e.id)).toEqual(['e3'])
    // Era suyo en pantalla: se avisa.
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Ya no anotas este equipo.' }))
  })
  it('dos equipos en este celular: el que terminó sale de teamEquipos SIN el aviso «Ya no anotas» (P2-1 Fable 27-nov)', async () => {
    carga.valor = { estado: 'ok', ronda: SCRAMBLE }
    marcarEquipoTomado('B4F5Y2', 'e3')
    lecturaDeEquipos.equipos = [eq('e1', 'u1'), eq('e3', null)]
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.teamEquipos.map(e => e.id)).toEqual(['e1', 'e3'])
    addToast.mockClear()
    // «Terminar mi equipo»: e1 terminó, e3 dio incompleto y se relee.
    lecturaDeEquipos.equipos = [{ ...eq('e1', 'u1'), terminado_at: '2026-11-28T15:00:00Z' }, eq('e3', null)]
    await act(async () => { await result.current.recargar() })
    expect(result.current.teamEquipos.map(e => e.id)).toEqual(['e3'])
    expect(addToast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Ya no anotas este equipo.' }))
  })
  it('lo liberaron mientras anotaba (P0003 → recargar): «Ya no anotas este equipo.» y vuelve a elegir equipo', async () => {
    sesion.valor = { session: { user: { id: 'u-pedro' } }, error: null }
    carga.valor = { estado: 'ok', ronda: SCRAMBLE }
    lecturaDeEquipos.equipos = [eq('e1', 'u1'), eq('e2', 'u-pedro', 'Pedro')]
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.teamEquipos.map(e => e.id)).toEqual(['e2'])
    addToast.mockClear()
    // El creador liberó e2: la relectura (la que dispara el P0003 vía alPerderEquipo) ya no lo trae como suyo.
    lecturaDeEquipos.equipos = [eq('e1', 'u1'), eq('e2', null)]
    await act(async () => { await result.current.recargar() })
    expect(result.current.eleccion?.equipos.map(e => e.id)).toEqual(['e1', 'e2'])
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Ya no anotas este equipo.' }))
    // La copia local del equipo perdido se borra: sin señal no vuelve a abrir el scorer de e2.
    expect(loadScorerGrupoSnapshot('B4F5Y2', 'u-pedro')).toBeNull()
  })
  it('«Dejar este equipo»: vuelve a elegir equipo SIN el aviso «Ya no anotas» y sin la copia local', async () => {
    sesion.valor = { session: { user: { id: 'u-pedro' } }, error: null }
    carga.valor = { estado: 'ok', ronda: SCRAMBLE }
    lecturaDeEquipos.equipos = [eq('e1', 'u1'), eq('e2', 'u-pedro', 'Pedro')]
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    addToast.mockClear()
    lecturaDeEquipos.equipos = [eq('e1', 'u1'), eq('e2', null)]
    await act(async () => { await result.current.recargarTrasDejarEquipo() })
    expect(result.current.eleccion?.equipos.map(e => e.id)).toEqual(['e1', 'e2'])
    expect(addToast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Ya no anotas este equipo.' }))
    expect(loadScorerGrupoSnapshot('B4F5Y2', 'u-pedro')).toBeNull()
  })
})

describe('useRondaGrupoData — lecturas vencidas se cancelan y nunca se aplican', () => {
  it('desmontada con la lectura en vuelo: la vuelta se aborta y lo que llega tarde no navega ni borra la copia', async () => {
    snapshotPrevio()
    const abrir = compuerta()
    const { unmount } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(opcionesDeCarga).toHaveLength(1))
    const { signal } = opcionesDeCarga[0] as { signal: AbortSignal }
    expect(signal.aborted).toBe(false)
    unmount()
    expect(signal.aborted).toBe(true)
    // Sin la cancelación: «no existe» tardío → limpiaba la copia local y mandaba al dashboard desde una pantalla cerrada.
    carga.valor = { estado: 'no_existe' }
    abrir()
    await new Promise(r => setTimeout(r, 20))
    expect(push).not.toHaveBeenCalled()
    expect(replace).not.toHaveBeenCalled()
    expect(loadScorerGrupoSnapshot('B4F5Y2', 'u1')).not.toBeNull()
    expect(captureError).not.toHaveBeenCalled()
  })

  it('un paso colgado: al vencer el plazo su consulta queda abortada (no sigue ocupando la conexión)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    colgada.lectura = 'equipos'
    renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(senalesDeConsulta).toHaveLength(1))
    expect(senalesDeConsulta[0].aborted).toBe(false)
    await act(async () => { await vi.advanceTimersByTimeAsync(PLAZO_CARGA_SCORER_MS + 50) })
    expect(senalesDeConsulta[0].aborted).toBe(true)
  })

  it('desmontada con una vuelta ENCOLADA (tic en vuelo + recargar): la encolada no corre ni aplica nada', async () => {
    snapshotPrevio()
    const abrir = compuerta()
    const { result, unmount } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(opcionesDeCarga).toHaveLength(1))
    // «Dejar equipo» / Finalizar piden una lectura posterior: queda encolada detrás de la que está en vuelo.
    act(() => { void result.current.recargar() })
    unmount()
    carga.valor = { estado: 'no_existe' }
    abrir()
    await new Promise(r => setTimeout(r, 30))
    expect(opcionesDeCarga).toHaveLength(1)
    expect(push).not.toHaveBeenCalled()
    expect(replace).not.toHaveBeenCalled()
    expect(loadScorerGrupoSnapshot('B4F5Y2', 'u1')).not.toBeNull()
  })

  it('desmontada con un paso colgado: la cancelación no se reporta como error y la consulta queda abortada', async () => {
    colgada.lectura = 'equipos'
    const { unmount } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(senalesDeConsulta).toHaveLength(1))
    unmount()
    await new Promise(r => setTimeout(r, 20))
    expect(senalesDeConsulta[0].aborted).toBe(true)
    expect(captureError).not.toHaveBeenCalled()
  })

  it('otro `codigo` sin desmontar: la lectura vieja se aborta, se lee el nuevo y lo tardío del viejo no se aplica', async () => {
    snapshotPrevio()
    const abrir = compuerta()
    const { result, rerender } = renderHook(({ codigo }) => useRondaGrupoData(codigo), { initialProps: { codigo: 'B4F5Y2' } })
    await waitFor(() => expect(opcionesDeCarga).toHaveLength(1))
    const primera = (opcionesDeCarga[0] as { signal: AbortSignal }).signal
    rerender({ codigo: 'ZZ9ZZ9' })
    expect(primera.aborted).toBe(true)
    // La vieja contesta tarde «no existe»: sin la cancelación borraría la copia de B4F5Y2 y mandaría al dashboard.
    cargaPorCodigo.B4F5Y2 = { estado: 'no_existe' }
    abrir()
    await waitFor(() => expect(codigosDeCarga).toEqual(['B4F5Y2', 'ZZ9ZZ9']))
    const segunda = (opcionesDeCarga[1] as { signal: AbortSignal }).signal
    expect(segunda.aborted).toBe(false)
    // La ronda nueva sí se aplica (la cancelación no deja el scorer colgado en «cargando»).
    await waitFor(() => expect(result.current.loading).toBe(false))
    await new Promise(r => setTimeout(r, 20))
    expect(push).not.toHaveBeenCalledWith('/dashboard')
    expect(loadScorerGrupoSnapshot('B4F5Y2', 'u1')).not.toBeNull()
  })
})

describe('useRondaGrupoData — la tarjeta de torneo vuelve a este teléfono (A→B→A, revisión Fable PR2 P1-1)', () => {
  it('repinta desde el servidor: lo de B gana al respaldo de A y «Siguiente» no tiene valores viejos para reenviar', async () => {
    // A anotó 11-13 y perdió señal; su respaldo local tiene el 12 en 6.
    carga.valor = { estado: 'ok', ronda: { ...RONDA, anotador_turno: 0, ronda_libre_jugadores: [{ ...RONDA.ronda_libre_jugadores[0], scores: { 11: 4, 12: 6, 13: 5 } }] } }
    saveGroupScores('B4F5Y2', { j1: { 11: 4, 12: 6, 13: 5 } })
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.turnoPintado).toBe(0)
    // B corrigió el 12 (a 7) y anotó 14-15; la tarjeta volvió a A con el turno 2.
    const deB = { 11: 4, 12: 7, 13: 5, 14: 4, 15: 3 }
    carga.valor = { estado: 'ok', ronda: { ...RONDA, anotador_turno: 2, ronda_libre_jugadores: [{ ...RONDA.ronda_libre_jugadores[0], scores: deB }] } }
    // Una recarga común no toca los golpes en pantalla (lo de A seguiría ahí).
    await act(async () => { await result.current.recargar() })
    expect(result.current.scores.j1[12]).toBe(6)
    await act(async () => { await result.current.repintarDesdeElServidor('vuelta') })
    expect(result.current.scores.j1).toEqual(deB)
    expect(result.current.turnoPintado).toBe(2)
    expect(result.current.repintando).toBe(false)
    expect(result.current.currentHole).toBe(16)
  })

  it('sin señal al repintar: queda pendiente (congelada) hasta la próxima lectura buena', async () => {
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    carga.valor = { estado: 'sin_conexion' }
    await act(async () => { await result.current.repintarDesdeElServidor('vuelta') })
    expect(result.current.repintando).toBe(true)
    carga.valor = { estado: 'ok', ronda: { ...RONDA, anotador_turno: 1 } }
    await act(async () => { await result.current.recargar() })
    expect(result.current.repintando).toBe(false)
    expect(result.current.turnoPintado).toBe(1)
  })

  it('si la lectura del repintado lanza (un bug): no queda congelada, corre el reintento de 15 s y repinta (Fable PR2 2ª, P2-2)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    carga.valor = { estado: 'ok', ronda: { ...RONDA, es_demo: true } } // redirige…
    replace.mockImplementationOnce(() => { throw new Error('navegación') }) // …y la navegación revienta
    await act(async () => { await result.current.repintarDesdeElServidor('vuelta') })
    expect(result.current.repintando).toBe(true)
    expect(result.current.conexion).toBe('sin_conexion')
    carga.valor = { estado: 'ok', ronda: { ...RONDA, anotador_turno: 2 } }
    await act(async () => { await vi.advanceTimersByTimeAsync(REINTENTO_CARGA_MS + 50) })
    await waitFor(() => expect(result.current.repintando).toBe(false))
    expect(result.current.turnoPintado).toBe(2)
    expect(result.current.conexion).toBe('ok')
  })

  it('con golpes en la cola no se borra el respaldo: lo pendiente sigue por encima', async () => {
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    marcarPendientes('B4F5Y2', 'j1', { 13: 5 })
    carga.valor = { estado: 'ok', ronda: { ...RONDA, anotador_turno: 1 } }
    await act(async () => { await result.current.repintarDesdeElServidor('vuelta') })
    expect(result.current.scores.j1[13]).toBe(5)
  })
})

// Revisión Fable (tardíos, 1ª vuelta): el organizador usó golpes que llegaron tarde. El anotador vigente (este teléfono)
// no relee golpes con señal: el sello del sondeo lo hace repintar por el mismo camino A→B→A.
describe('useRondaGrupoData — el organizador usó tardíos (sello tardios_usados_at)', () => {
  const SELLO = '2026-12-04T15:00:00+00:00'
  const conGolpes = (scores: Record<number, number>, sello: string | null) =>
    ({ estado: 'ok', ronda: { ...RONDA, anotador_turno: 1, tardios_usados_at: sello, ronda_libre_jugadores: [{ ...RONDA.ronda_libre_jugadores[0], scores }] } })
  function montar() {
    return renderHook(({ sello }: { sello: string | null }) => {
      const d = useRondaGrupoData('B4F5Y2')
      useTarjetaDeVuelta({
        estado: 'anota', turno: d.turnoPintado, turnoPintado: d.turnoPintado, repintando: d.repintando,
        hayPendientes: true, repintar: d.repintarDesdeElServidor, sello, selloPintado: d.selloPintado,
      })
      return d
    }, { initialProps: { sello: null as string | null } })
  }

  it('cambia el sello: repinta desde el servidor (lo usado aparece) y los pendientes del teléfono siguen encima', async () => {
    carga.valor = conGolpes({ 11: 4, 12: 6 }, null)
    const { result, rerender } = montar()
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.selloPintado).toBeNull()
    // Este teléfono anotó el 14 sin señal (en cola) y el 12 en 5 (también en cola).
    marcarPendientes('B4F5Y2', 'j1', { 12: 5, 14: 4 })
    // El organizador usó el 13 (5) que mandó el anotador anterior: el servidor marca el sello.
    carga.valor = conGolpes({ 11: 4, 12: 6, 13: 5 }, SELLO)
    // Una recarga común no repinta golpes: el 13 no se ve todavía.
    await act(async () => { await result.current.recargar() })
    expect(result.current.scores.j1[13]).toBeUndefined()
    const lecturas = codigosDeCarga.length
    // El sondeo trae el sello nuevo: repinta solo.
    rerender({ sello: SELLO })
    await waitFor(() => expect(result.current.selloPintado).toBe(SELLO))
    expect(result.current.scores.j1).toEqual({ 11: 4, 12: 5, 13: 5, 14: 4 })
    expect(result.current.repintando).toBe(false)
    expect(codigosDeCarga.length).toBe(lecturas + 1)
    // Sello igual al pintado: no vuelve a repintar.
    rerender({ sello: SELLO })
    await new Promise(r => setTimeout(r, 20))
    expect(codigosDeCarga.length).toBe(lecturas + 1)
  })

  it('un golpe sale de la cola mientras vuela la lectura del repintado: relee (no pinta el valor viejo) y el respaldo se queda', async () => {
    carga.valor = conGolpes({ 11: 4, 12: 6 }, null)
    const { result, rerender } = montar()
    await waitFor(() => expect(result.current.loading).toBe(false))
    // El anotador corrige el 12 a 5: respaldo + cola.
    saveGroupScores('B4F5Y2', { j1: { 11: 4, 12: 5 } })
    marcarPendientes('B4F5Y2', 'j1', { 12: 5 })
    // 1ª lectura: la BD de antes del commit del 12 (sigue en 6) con lo usado (13). 2ª: ya con el 12 en 5.
    const vieja = conGolpes({ 11: 4, 12: 6, 13: 5 }, SELLO)
    const nueva = conGolpes({ 11: 4, 12: 5, 13: 5 }, SELLO)
    let n = 0
    const original = carga.valor
    Object.defineProperty(carga, 'valor', { get: () => (n++ === 0 ? vieja : nueva), configurable: true })
    try {
      const abrir = compuerta()
      const lecturas = codigosDeCarga.length
      rerender({ sello: SELLO })
      await waitFor(() => expect(codigosDeCarga.length).toBe(lecturas + 1))
      // Llega la confirmación del 12 con la lectura en vuelo: sale de la cola.
      confirmarPendientes('B4F5Y2', 'j1', { 12: 5 })
      abrir()
      await waitFor(() => expect(result.current.selloPintado).toBe(SELLO))
      expect(codigosDeCarga.length).toBe(lecturas + 2)
      expect(result.current.scores.j1).toEqual({ 11: 4, 12: 5, 13: 5 })
      expect(result.current.repintando).toBe(false)
      // Por tardíos el respaldo del anotador vigente no se borra.
      expect(loadGroupScores('B4F5Y2').j1?.[12]).toBe(5)
    } finally {
      Object.defineProperty(carga, 'valor', { value: original, writable: true, configurable: true })
    }
  })

  it('abierto desde la copia local (sin señal): el sello pintado queda null aunque la copia traiga uno, y repinta al ver el del servidor', async () => {
    saveScorerGrupoSnapshot('B4F5Y2', {
      at: Date.now(), authUserId: 'u1', anotadorNombre: 'Juan José Lamarca', ronda: { ...RONDA, anotador_turno: 1, tardios_usados_at: SELLO },
      parMap: { 11: 3, 12: 4, 13: 4 }, holeDataMap: {}, playerHcp: { j1: 10 }, playerDisplayHcp: { j1: 10 }, teamEquipos: [],
    })
    carga.valor = { estado: 'sin_conexion' }
    const { result, rerender } = montar()
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.conexion).toBe('sin_conexion')
    // La copia es de antes: su sello no dice qué hay en pantalla (lo local ganó).
    expect(result.current.selloPintado).toBeNull()
    carga.valor = conGolpes({ 11: 4, 13: 5 }, SELLO)
    rerender({ sello: SELLO })
    await waitFor(() => expect(result.current.selloPintado).toBe(SELLO))
    expect(result.current.scores.j1[13]).toBe(5)
  })

  it('la lectura del repintado vuelve sin señal: suelta «repintando» (nunca congelado), no lo pide otra vez y la próxima lectura buena repinta', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      carga.valor = conGolpes({ 11: 4 }, null)
      const { result, rerender } = montar()
      await waitFor(() => expect(result.current.loading).toBe(false))
      carga.valor = { estado: 'sin_conexion' }
      const lecturas = codigosDeCarga.length
      rerender({ sello: SELLO })
      await waitFor(() => expect(codigosDeCarga.length).toBe(lecturas + 1))
      await waitFor(() => expect(result.current.repintando).toBe(false))
      expect(result.current.conexion).toBe('sin_conexion')
      expect(result.current.selloPintado).toBeNull()
      // El mismo pedido no se repite (cada uno congelaría la pantalla sin señal).
      rerender({ sello: SELLO })
      await act(async () => { await vi.advanceTimersByTimeAsync(50) })
      expect(codigosDeCarga.length).toBe(lecturas + 1)
      // Vuelve la señal: el reintento de 15 s repinta lo pendiente.
      carga.valor = conGolpes({ 11: 4, 13: 5 }, SELLO)
      await act(async () => { await vi.advanceTimersByTimeAsync(REINTENTO_CARGA_MS + 50) })
      await waitFor(() => expect(result.current.selloPintado).toBe(SELLO))
      expect(result.current.scores.j1[13]).toBe(5)
      expect(result.current.repintando).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('deshacer «Gana el hoyo» sin red y recargar (vuelta 3 Fable, P0)', () => {
  it('la BD aún tiene el CONCEDE y la cola el borrado: el hoyo queda vacío; unos golpes en la BD no se borran', async () => {
    const j1 = { ...RONDA.ronda_libre_jugadores[0], scores: { 11: 4, 12: CONCEDE, 13: 5 } }
    carga.valor = { estado: 'ok', ronda: { ...RONDA, ronda_libre_jugadores: [j1] } }
    marcarPendientes('B4F5Y2', 'j1', { 12: QUITAR_CONCESION, 13: QUITAR_CONCESION })
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.scores.j1[12]).toBeUndefined()
    expect(result.current.scores.j1[13]).toBe(5)
    expect(result.current.scores.j1[11]).toBe(4)
    expect(result.current.golpesSinSubir).toBe(true) // el borrado sigue por subir
  })
})

describe('useRondaGrupoData — a tournament admin manages the group card (is_ronda_manager)', () => {
  const ADMIN = 'u-admin'
  const CARD = {
    ...RONDA, formato_juego: 'scramble', admin_mode: false, admin_user_id: null, creador_id: 'u-owner',
    grupos_de_torneo: [{ id: 'g1' }],
  }
  const eq = (id: string) => ({
    id, nombre: id, handicap_equipo: 10, handicap_equipo_juego: 3, handicap_origen: 'comite', scores: {}, jugadorIds: ['j1'], jugadorNombres: [],
    anotador_user_id: null, anotador_nombre: null,
  })
  beforeEach(() => {
    sesion.valor = { session: { user: { id: ADMIN, email: 'admin@x.cl' } }, error: null }
    lecturaDeEquipos.equipos = [eq('e1'), eq('e2')]
  })

  it('confirmed by the base: scores every team, and the card carries the confirmation', async () => {
    carga.valor = { estado: 'ok', ronda: CARD }
    gestor.respuesta = { data: true, error: null, status: 200 }
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(gestor.pedidos).toEqual([{ p_ronda_id: 'r1' }])
    expect(replace).not.toHaveBeenCalled()
    expect(result.current.teamEquipos.map(e => e.id)).toEqual(['e1', 'e2'])
    expect(result.current.ronda?.manager_user_ids).toEqual([ADMIN])
  })

  it('an outsider (the base says no): to the live view, as before', async () => {
    carga.valor = { estado: 'ok', ronda: CARD }
    renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/ronda-libre/B4F5Y2'))
    expect(gestor.pedidos).toHaveLength(1)
  })

  it('a base without the migration degrades to the creator-only rule and reports it', async () => {
    carga.valor = { estado: 'ok', ronda: CARD }
    gestor.respuesta = { data: null, error: { code: 'PGRST202' }, status: 404 }
    renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/ronda-libre/B4F5Y2'))
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'ronda_manager.degraded' }))
  })

  it('unable to ask (network): never sent away, stays without connection and retries', async () => {
    carga.valor = { estado: 'ok', ronda: CARD }
    gestor.respuesta = { data: null, error: { code: '' }, status: 0 }
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.conexion).toBe('sin_conexion')
    expect(replace).not.toHaveBeenCalled()
  })

  it('an expired session or rate limit (4xx) never sends the admin away: retries and enters when the base answers', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    carga.valor = { estado: 'ok', ronda: CARD }
    gestor.respuesta = { data: null, error: { code: 'PGRST301' }, status: 401 }
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.conexion).toBe('sin_conexion')
    expect(replace).not.toHaveBeenCalled()

    gestor.respuesta = { data: true, error: null, status: 200 }
    await act(async () => { await vi.advanceTimersByTimeAsync(REINTENTO_CARGA_MS + 50) })
    await waitFor(() => expect(result.current.conexion).toBe('ok'))
    expect(replace).not.toHaveBeenCalled()
    expect(result.current.ronda?.manager_user_ids).toEqual([ADMIN])
  })

  it('an admin already scoring is never sent away when a reload gets a 4xx from the base', async () => {
    carga.valor = { estado: 'ok', ronda: CARD }
    gestor.respuesta = { data: true, error: null, status: 200 }
    const { result } = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.teamEquipos.map(e => e.id)).toEqual(['e1', 'e2'])

    gestor.respuesta = { data: null, error: { code: 'PGRST301' }, status: 401 }
    await act(async () => { await result.current.recargar() })
    expect(gestor.pedidos).toHaveLength(2)
    expect(replace).not.toHaveBeenCalled()
    expect(result.current.conexion).toBe('sin_conexion')
    expect(result.current.teamEquipos.map(e => e.id)).toEqual(['e1', 'e2'])
  })

  it('the creator, a player and a free round never ask', async () => {
    carga.valor = { estado: 'ok', ronda: CARD }
    sesion.valor = { session: { user: { id: 'u-owner', email: 'owner@x.cl' } }, error: null }
    const owner = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(owner.result.current.loading).toBe(false))
    owner.unmount()
    sesion.valor = { session: { user: { id: 'u1', email: 'juanjo@x.cl' } }, error: null }
    const player = renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(player.result.current.loading).toBe(false))
    player.unmount()
    carga.valor = { estado: 'ok', ronda: { ...CARD, grupos_de_torneo: [] } }
    sesion.valor = { session: { user: { id: ADMIN, email: 'admin@x.cl' } }, error: null }
    renderHook(() => useRondaGrupoData('B4F5Y2'))
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/ronda-libre/B4F5Y2'))
    expect(gestor.pedidos).toEqual([])
  })
})
