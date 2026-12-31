import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, it, expect, vi } from 'vitest'
import { useRondaScoreData } from '@/app/ronda-libre/[codigo]/score/hooks/useRondaScoreData'
import { limpiarCopiaLocalDeRonda } from '@/lib/ronda/score-storage'
import { FORMATO_PERSONALIZADO } from '@/golf/formats/personalizado'

// Golpes que trae la BD para p1 (cada test los fija).
let golpesEnLaBd: Record<string, number> = {}
// Qué responde la lectura de la ronda: la fila, "no hay fila" (PGRST116) o una falla de red.
let respuestaRonda: 'ok' | 'no_existe' | 'red' = 'ok'
// Formato y quién anota (cada test los fija; por defecto stroke play sin modo grupo).
let formatoRonda = 'stroke_play'
let adminRonda: string | null = null
let adminModeRonda = false
let estadoRonda = 'en_curso'
/** Id del (único) jugador de la ronda: un test lo cambia para sacarlo con el scorer abierto. */
let idJugador = 'p1'
/** El torneo de la tarjeta (`fetchTorneoDeLaTarjeta`): null = ronda libre; 'lanza' = la base falla. */
const torneoDeLaTarjeta = vi.hoisted(() => ({ valor: null as unknown }))
const porGuardar = vi.hoisted(() => ({ valor: false as unknown }))
vi.mock('@/lib/data/ronda-libre-finalizar', async (orig) => ({
  ...(await orig<typeof import('@/lib/data/ronda-libre-finalizar')>()),
  tengoTarjetaPorGuardar: async () => {
    if (porGuardar.valor === 'lanza') throw new Error('Failed to fetch')
    return porGuardar.valor
  },
}))
vi.mock('@/lib/data/tournaments/tarjetas-que-anoto', async (orig) => ({
  ...(await orig<typeof import('@/lib/data/tournaments/tarjetas-que-anoto')>()),
  fetchTorneoDeLaTarjeta: async () => {
    if (torneoDeLaTarjeta.valor === 'lanza') throw new Error('Failed to fetch')
    return torneoDeLaTarjeta.valor
  },
}))
const { routerPush, routerReplace, router } = vi.hoisted(() => {
  const routerPush = vi.fn(), routerReplace = vi.fn()
  return { routerPush, routerReplace, router: { push: routerPush, replace: routerReplace } }
})

// Chainable query builder stub that supports .in(), .order(), .single()
function makeQueryBuilder(table: string) {
  const builder: Record<string, unknown> = {}

  const orderChain = {
    order: () => orderChain,
    then: (resolve: (v: { data: unknown[] }) => void) => resolve({ data: [] }),
    // make it awaitable
    [Symbol.toPrimitive]: undefined,
  }
  // Make orderChain thenable (awaitable)
  Object.defineProperty(orderChain, 'then', {
    value: (onfulfilled: (v: { data: unknown[] }) => void) => {
      return Promise.resolve({ data: [] }).then(onfulfilled)
    },
    configurable: true,
  })
  // Also support direct await by implementing the promise interface
  const awaitableOrderChain = {
    order: () => awaitableOrderChain,
  } as { order: () => typeof awaitableOrderChain } & Promise<{ data: unknown[] }>
  Object.assign(awaitableOrderChain, {
    then: (onfulfilled: (v: { data: unknown[] }) => void, onrejected?: (e: unknown) => void) =>
      Promise.resolve({ data: [] }).then(onfulfilled, onrejected),
    catch: (onrejected: (e: unknown) => void) => Promise.resolve({ data: [] }).catch(onrejected),
    finally: (f: () => void) => Promise.resolve({ data: [] }).finally(f),
  })

  builder['select'] = () => builder
  builder['eq'] = () => builder
  builder['abortSignal'] = () => builder
  builder['in'] = () => builder
  builder['order'] = () => awaitableOrderChain
  builder['single'] = async () => {
    if (table === 'rondas_libres' && respuestaRonda === 'no_existe') return { data: null, error: { code: 'PGRST116', message: '0 rows' } }
    if (table === 'rondas_libres' && respuestaRonda === 'red') return { data: null, error: { code: '', message: 'Failed to fetch' } }
    if (table === 'rondas_libres') {
      return {
        data: {
          id: 'r1', codigo: 'ABC123', course_name: 'Los Leones',
          course_id: null, tees: 'azul', holes: 9, fecha: '2026-05-12',
          estado: estadoRonda, modo_juego: 'gross', formato_juego: formatoRonda,
          hoyo_inicio: 1, admin_mode: adminModeRonda, admin_user_id: adminRonda, creador_id: 'u9', recorridos: null,
          ronda_libre_jugadores: [{
            id: idJugador, nombre: 'Juanjo', user_id: 'u1',
            scores: golpesEnLaBd, handicap: 11.1, tees: 'azul',
          }],
        },
      }
    }
    return { data: null }
  }
  return builder
}

vi.mock('@/lib/supabase', () => ({
  createClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: 'u1' } } }),
      // El scorer lee la sesión del teléfono (sesionDelScorer), no el servidor de login.
      getSession: async () => ({ data: { session: { user: { id: 'u1', email: null } } }, error: null }),
    },
    from: (table: string) => makeQueryBuilder(table),
  }),
}))

// La lectura de handicaps (real por defecto); un test la retiene para desmontar el scorer en plena carga.
const handicapsRetenidos = vi.hoisted(() => ({ espera: null as null | Promise<void> }))
vi.mock('@/lib/data/ronda-libre-scorer', async (orig) => {
  const real = await orig<typeof import('@/lib/data/ronda-libre-scorer')>()
  return {
    ...real,
    resolverHandicapsDelScorer: async (...args: Parameters<typeof real.resolverHandicapsDelScorer>) => {
      if (!handicapsRetenidos.espera) return real.resolverHandicapsDelScorer(...args)
      await handicapsRetenidos.espera
      return { hcpMap: {}, hcpAMostrar: () => null, escalaDelHcpLeida: false, escalaReintentable: true }
    },
  }
})
const crearRelectura = vi.hoisted(() => ({ llamadas: 0 }))
vi.mock('@/lib/red/relectura-con-espera', async (orig) => {
  const real = await orig<typeof import('@/lib/red/relectura-con-espera')>()
  return {
    ...real,
    crearRelecturaConEspera: (...args: Parameters<typeof real.crearRelecturaConEspera>) => {
      crearRelectura.llamadas += 1
      return real.crearRelecturaConEspera(...args)
    },
  }
})

// La recarga con el scorer abierto la pide `useHandicapsDelScorer` (`alCambiarLaRonda`): el test la dispara a mano.
const recarga = vi.hoisted(() => ({ pedir: null as null | (() => void) }))
vi.mock('@/app/ronda-libre/[codigo]/score/hooks/useHandicapsDelScorer', async (orig) => {
  const real = await orig<typeof import('@/app/ronda-libre/[codigo]/score/hooks/useHandicapsDelScorer')>()
  return {
    ...real,
    useHandicapsDelScorer: (opciones?: Parameters<typeof real.useHandicapsDelScorer>[0]) => {
      recarga.pedir = opciones?.alCambiarLaRonda ?? null
      return real.useHandicapsDelScorer(opciones)
    },
  }
})

vi.mock('next/navigation', () => ({
  // El mismo objeto en cada render, como el router de Next: uno nuevo por render recargaba la ronda en cada render.
  useRouter: () => router,
}))

vi.mock('@/golf/core/course-handicap', () => ({
  resolverCourseHandicap: () => 11,
  // El handicap que puntúa (`resolverHandicapDeJuego`) parte del CH sin redondear.
  resolverCourseHandicapSinRedondear: () => 11,
  resolverCourseHandicapDisplay: () => 15,
  // El HCP a mostrar sale de la fuente única, que resuelve por su cuenta el
  // CourseData de 18h cuando la vuelta es de 9.
  resolverHandicapDisplayDeRonda: async () => 15,
  cargarCourseData: async () => ({ cr: 72, slope: 113, holes: 9, parTotal: 36 }),
}))

vi.mock('@/lib/ronda/score-storage', async (importOriginal) => ({
  // La limpieza es la real (envuelta para espiarla): las aserciones miran el localStorage.
  limpiarCopiaLocalDeRonda: vi.fn((await importOriginal<typeof import('@/lib/ronda/score-storage')>()).limpiarCopiaLocalDeRonda),
  loadScores: () => ({}),
  saveScores: vi.fn(),
  clearScores: vi.fn(),
}))

vi.mock('@/golf/core/round-score', () => ({
  parTotalEstandar: (holes: number) => holes * 4,
}))

beforeEach(() => {
  golpesEnLaBd = {}
  respuestaRonda = 'ok'
  routerPush.mockClear()
  localStorage.clear()
  formatoRonda = 'stroke_play'
  adminRonda = null
  adminModeRonda = false
  estadoRonda = 'en_curso'
  idJugador = 'p1'
  torneoDeLaTarjeta.valor = null
  routerReplace.mockClear()
})

describe('useRondaScoreData — reabrir el scorer de un match de copa ya cerrado (LB-I)', () => {
  const COPA = { slug: 'lb-open', nombre: 'LB Open', grupo: 'Match 3', grupoId: 'g-3', formato: 'match_play' }
  it('va al match en la copa', async () => {
    estadoRonda = 'finalizada'
    formatoRonda = 'match_play'
    torneoDeLaTarjeta.valor = COPA
    renderHook(() => useRondaScoreData('ABC123', null))
    await waitFor(() => expect(routerReplace).toHaveBeenCalledWith('/torneo/lb-open/en-vivo?match=g-3&tarjeta=ABC123'))
  })
  it('con su tarjeta fuera del historial (o sin poder saberlo): a la ronda, donde la guarda (Fable P1-1)', async () => {
    estadoRonda = 'finalizada'
    formatoRonda = 'match_play'
    torneoDeLaTarjeta.valor = COPA
    for (const valor of [true, 'lanza']) {
      routerReplace.mockClear()
      porGuardar.valor = valor
      const { unmount } = renderHook(() => useRondaScoreData('ABC123', null))
      await waitFor(() => expect(routerReplace).toHaveBeenCalledWith('/ronda-libre/ABC123'))
      unmount()
    }
    porGuardar.valor = false
  })
  it('otro formato, ronda libre o sin poder leer el torneo: a la ronda, como siempre', async () => {
    estadoRonda = 'finalizada'
    for (const valor of [{ ...COPA, formato: 'stroke_play' }, null, 'lanza']) {
      routerReplace.mockClear()
      torneoDeLaTarjeta.valor = valor
      const { unmount } = renderHook(() => useRondaScoreData('ABC123', null))
      await waitFor(() => expect(routerReplace).toHaveBeenCalledWith('/ronda-libre/ABC123'))
      unmount()
    }
  })
})

describe('useRondaScoreData', () => {
  it('Timba libre (un solo celular): el que lleva el score va al scorer de grupo; el resto, a la ronda en vivo', async () => {
    formatoRonda = FORMATO_PERSONALIZADO
    adminModeRonda = true
    adminRonda = 'u1'
    renderHook(() => useRondaScoreData('ABC123', null))
    await waitFor(() => expect(routerReplace).toHaveBeenCalledWith('/ronda-libre/ABC123/score-grupo'))
    routerReplace.mockClear()
    adminRonda = 'otro'
    const { result } = renderHook(() => useRondaScoreData('ABC123', null))
    await waitFor(() => expect(routerReplace).toHaveBeenCalledWith('/ronda-libre/ABC123'))
    // Nunca llega a cargar el scorer individual (ni su Finalizar).
    expect(result.current.ronda).toBeNull()
  })

  it('Timba sin modo admin: aunque admin_user_id sea el usuario, va a la ronda en vivo (no al grupo, que lo devolvería: bucle)', async () => {
    formatoRonda = FORMATO_PERSONALIZADO
    adminModeRonda = false
    adminRonda = 'u1'
    renderHook(() => useRondaScoreData('ABC123', null))
    await waitFor(() => expect(routerReplace).toHaveBeenCalledWith('/ronda-libre/ABC123'))
    expect(routerReplace).not.toHaveBeenCalledWith('/ronda-libre/ABC123/score-grupo')
  })

  // Fable #1043: desmontado mientras lee los handicaps (copa de 9 sin escala por señal), no arma la relectura:
  // el cleanup ya corrió y nadie la cancelaría (seguiría leyendo la base con la pantalla cerrada).
  it('desmontado durante la carga: no arma la relectura del HCP visible', async () => {
    let soltar = () => {}
    handicapsRetenidos.espera = new Promise<void>(res => { soltar = res })
    crearRelectura.llamadas = 0
    try {
      const { unmount } = renderHook(() => useRondaScoreData('ABC123', null))
      await new Promise(r => setTimeout(r, 50))
      unmount()
      soltar()
      await new Promise(r => setTimeout(r, 50))
      expect(crearRelectura.llamadas).toBe(0)
    } finally {
      handicapsRetenidos.espera = null
    }
  })

  it('carga ronda + jugadores y deja loading en false', async () => {
    const { result } = renderHook(() => useRondaScoreData('ABC123', null))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.ronda?.codigo).toBe('ABC123')
    expect(result.current.ronda?.ronda_libre_jugadores.length).toBe(1)
    // playerHcp = scoring (9h); hcpAMostrar = completo (18h) para mostrar.
    expect(result.current.playerHcp.p1).toBe(11)
    expect(result.current.hcpAMostrar('p1')).toBe(15)
  })

  it('devuelve activeJugadorId del jugador matched por user_id', async () => {
    const { result } = renderHook(() => useRondaScoreData('ABC123', null))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.activeJugadorId).toBe('p1')
  })

  // Revisión Fable del #684: corregir el hoyo 3 (6 → 4) sin señal deja la tarjeta pendiente en el
  // respaldo; al recargar con señal la BD todavía tiene el 6. Si la pantalla mostrara el 6, el
  // siguiente toque reenviaría la tarjeta con el 6 y la corrección se perdería.
  it('la tarjeta que el servidor no confirmó gana sobre la BD al cargar', async () => {
    golpesEnLaBd = { '1': 5, '2': 4, '3': 6 }
    localStorage.setItem('golfers_score_ABC123_p1', JSON.stringify({
      scores: { 1: 5, 2: 4, 3: 4 }, timestamp: Date.now(), sincronizado: false, codigoRonda: 'ABC123', jugadorId: 'p1',
    }))
    const { result } = renderHook(() => useRondaScoreData('ABC123', null))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.scores.p1).toEqual({ 1: 5, 2: 4, 3: 4 })
  })

  it('una tarjeta ya sincronizada no pisa a la BD', async () => {
    golpesEnLaBd = { '1': 5, '2': 4, '3': 6 }
    localStorage.setItem('golfers_score_ABC123_p1', JSON.stringify({
      scores: { 1: 5, 2: 4, 3: 4 }, timestamp: Date.now(), sincronizado: true, codigoRonda: 'ABC123', jugadorId: 'p1',
    }))
    const { result } = renderHook(() => useRondaScoreData('ABC123', null))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.scores.p1).toEqual({ 1: 5, 2: 4, 3: 6 })
  })

  // PR #759: con la ronda borrada, el scorer manda al dashboard. El respaldo sin
  // sincronizar quedaba en el teléfono y el banner "Sincronizando N hoyos…" no se iba nunca.
  const respaldo = (jugador: string) => localStorage.setItem(`golfers_score_ABC123_${jugador}`, JSON.stringify({
    scores: { 1: 4 }, timestamp: Date.now(), sincronizado: false, codigoRonda: 'ABC123', jugadorId: jugador,
  }))

  it('ronda que ya no existe (PGRST116): borra las copias locales de la ronda y va al dashboard', async () => {
    respuestaRonda = 'no_existe'
    respaldo('p1'); respaldo('p2')
    localStorage.setItem('golfers_score_OTRA_p1', '{"sincronizado":false}')
    renderHook(() => useRondaScoreData('ABC123', null))
    await waitFor(() => expect(routerPush).toHaveBeenCalledWith('/dashboard'))
    expect(localStorage.getItem('golfers_score_ABC123_p1')).toBeNull()
    expect(localStorage.getItem('golfers_score_ABC123_p2')).toBeNull()
    expect(localStorage.getItem('golfers_score_OTRA_p1')).not.toBeNull()
    expect(limpiarCopiaLocalDeRonda).toHaveBeenCalledWith('ABC123')
  })

  it('inverso: sin señal al leer la ronda NO borra nada ni saca al jugador', async () => {
    respuestaRonda = 'red'
    vi.mocked(limpiarCopiaLocalDeRonda).mockClear()
    respaldo('p1')
    const { result } = renderHook(() => useRondaScoreData('ABC123', null))
    await waitFor(() => expect(result.current.loadError).not.toBeNull())
    expect(routerPush).not.toHaveBeenCalled()
    expect(localStorage.getItem('golfers_score_ABC123_p1')).not.toBeNull()
    expect(limpiarCopiaLocalDeRonda).not.toHaveBeenCalled()
  })

  // Opus PR2 v5: la ronda se recarga con el scorer abierto (la cambió el creador). El golfista sigue donde estaba.
  const abiertoEnElHoyo = async (hoyo: number, golpes: Record<number, number>) => {
    const hook = renderHook(() => useRondaScoreData('ABC123', null))
    await waitFor(() => expect(hook.result.current.loading).toBe(false))
    act(() => { hook.result.current.setCurrentHole(hoyo); hook.result.current.setScores(prev => ({ ...prev, p1: golpes })) })
    return hook
  }
  const recargar = () => act(() => { recarga.pedir?.() })

  it('recarga: el mismo jugador, en su hoyo, con los golpes de la pantalla aunque la lectura no los traiga', async () => {
    golpesEnLaBd = { '1': 5 }
    const { result } = await abiertoEnElHoyo(2, { 1: 5, 2: 4 })
    golpesEnLaBd = { '1': 5, '9': 3 }
    recargar()
    await waitFor(() => expect(result.current.scores.p1).toEqual({ 1: 5, 2: 4, 9: 3 }))
    expect(result.current.currentHole).toBe(2)
    expect(result.current.selectedPlayer).toBe('p1')
    expect(result.current.jugadorFueraDeLaRonda).toBe(false)
  })
  it('recarga sin señal: sigue el scorer (sin pantalla de error) y reintenta', async () => {
    const { result } = await abiertoEnElHoyo(3, { 1: 5 })
    respuestaRonda = 'red'
    recargar()
    await new Promise(r => setTimeout(r, 50))
    expect(result.current.loadError).toBeNull()
    expect(result.current.ronda?.codigo).toBe('ABC123')
    expect(result.current.currentHole).toBe(3)
  })
  it('recarga y el jugador ya no está en la ronda: no anota a nadie y lo dice', async () => {
    const { result } = await abiertoEnElHoyo(3, { 1: 5 })
    idJugador = 'p2'
    recargar()
    await waitFor(() => expect(result.current.jugadorFueraDeLaRonda).toBe(true))
    expect(result.current.activeJugadorId).toBeNull()
    expect(result.current.selectedPlayer).toBeNull()
  })
  it('recarga lenta: lo que el golfista hizo mientras (otro hoyo, otro golpe) es lo que queda (Opus PR2 v6)', async () => {
    const { result } = await abiertoEnElHoyo(7, { 1: 5 })
    let soltar: () => void = () => {}
    handicapsRetenidos.espera = new Promise<void>(r => { soltar = r })
    recargar()
    await new Promise(r => setTimeout(r, 30))
    // Mientras la recarga espera los hándicaps: anota el 7 y pasa al 8.
    act(() => { result.current.setScores(prev => ({ ...prev, p1: { ...prev.p1, 7: 4 } })); result.current.setCurrentHole(8) })
    await act(async () => { soltar(); handicapsRetenidos.espera = null; await new Promise(r => setTimeout(r, 30)) })
    expect(result.current.currentHole).toBe(8)
    expect(result.current.scores.p1).toEqual({ 1: 5, 7: 4 })
  })
  it('pantalla «ya no está» y otra recarga: sigue sin anotarle a nadie, aunque quede uno con la cuenta del teléfono', async () => {
    const { result } = await abiertoEnElHoyo(3, { 1: 5 })
    idJugador = 'p2'
    recargar()
    await waitFor(() => expect(result.current.jugadorFueraDeLaRonda).toBe(true))
    recargar()
    await new Promise(r => setTimeout(r, 50))
    expect(result.current.jugadorFueraDeLaRonda).toBe(true)
    expect(result.current.activeJugadorId).toBeNull()
  })
})
