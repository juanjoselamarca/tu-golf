// Finalizar del scorer de grupo con el envío REAL (useGrupoScoreSave) y el almacenamiento real:
// Finalizar no clasifica los errores del guardado por su cuenta (PR #763, vuelta 5). Antes contaba
// P0001 / P0004 como "sin servidor": con la ronda cerrada mostraba "No se pudo finalizar todavía" y,
// con un jugador que ya no está en la ronda o un golpe inválido, pedía reintentar para siempre.
import { renderHook, act, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useEstadoConRef } from '@/hooks/useEstadoConRef'
import { useGrupoScoreSave } from '@/app/ronda-libre/[codigo]/score-grupo/hooks/useGrupoScoreSave'
import { useFinalizeGrupo } from '@/app/ronda-libre/[codigo]/score-grupo/hooks/useFinalizeGrupo'
import { hoyosDeLaRonda } from '@/golf/core/hoyos-jugados'
import { leerPendientes, leerRechazados, hayPendientes, apartarRechazados } from '@/lib/ronda/score-storage'
import { contarHoyosPendientes, leerRespaldoPendiente } from '@/lib/ronda/respaldo-local'
import { AVISO_FINALIZAR_OTRO_ANOTADOR, AVISO_FINALIZAR_TARDIOS_USADOS, AVISO_FINALIZAR_SIN_SERVIDOR, AVISO_RONDA_YA_FINALIZADA, avisoTarjetasNoGuardadas } from '@/components/ronda/finalizar-copy'
import type { AnotadorVigente } from '@/lib/data/anotador-de-tarjeta'
import { captureError } from '@/lib/error-tracking'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn() }) }))
// Lecturas de `rondas_libres.estado` en orden (la de Finalizar y la que confirma un P0001); después, la última.
const { lecturas, cliente } = vi.hoisted(() => {
  const lecturas: string[] = []
  let ultima = 'en_curso'
  const cliente = {
    from: () => ({ select: () => ({ eq: () => ({ single: async () => {
      ultima = lecturas.shift() ?? ultima
      return { data: { estado: ultima }, error: null }
    } }) }) }),
  }
  return { lecturas, cliente }
})
vi.mock('@/lib/supabase', () => ({ createClient: () => cliente }))
const addToast = vi.fn()
vi.mock('@/hooks/useToast', () => ({ addToast: (...a: unknown[]) => addToast(...a) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/lib/ronda/helpers', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/ronda/helpers')>()), haptic: vi.fn() }))

const saveRondaLibreScores = vi.fn(async (_c: unknown, _a: { jugadorId: string }) => ({ error: null as { code: string } | null }))
const saveRondaEquiposScores = vi.fn(async () => ({ error: null as { code: string } | null }))
const finalizarRondaLibre = vi.fn(async (): Promise<{ finalizada: boolean; error: unknown }> => ({ finalizada: true, error: null }))
vi.mock('@/lib/data/ronda-libre-scores', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/data/ronda-libre-scores')>()),
  saveRondaLibreScores: (...a: unknown[]) => saveRondaLibreScores(...(a as [unknown, { jugadorId: string }])),
  saveRondaEquiposScores: (...a: unknown[]) => saveRondaEquiposScores(...(a as [])),
  finalizarRondaLibre: (...a: unknown[]) => finalizarRondaLibre(...(a as [])),
}))
const guardarTarjetaEnHistorial = vi.fn(async (): Promise<{ status: string; id: null; tarjeta: object; error?: Error }> => ({ status: 'insertada', id: null, tarjeta: {} }))
const recalcularIndiceGolfers = vi.fn(async () => true)
vi.mock('@/lib/data/ronda-libre-finalizar', async () => {
  const estado = await import('@/lib/data/ronda-libre-estado')
  return {
    RONDA_NO_EXISTE: estado.RONDA_NO_EXISTE,
    esTarjetaDeRondaDescartada: (await vi.importActual<typeof import('@/lib/data/ronda-libre-finalizar')>('@/lib/data/ronda-libre-finalizar')).esTarjetaDeRondaDescartada,
    esRondaCerrada: estado.esRondaCerrada,
    fetchEstadoRondaLibre: estado.fetchEstadoRondaLibre,
    guardarTarjetaEnHistorial: (...a: unknown[]) => guardarTarjetaEnHistorial(...(a as [])),
    recalcularIndiceGolfers: (...a: unknown[]) => recalcularIndiceGolfers(...(a as [])),
    actualizarNivelDelJugador: vi.fn(async () => {}),
    avisarAlCoachRondaNueva: vi.fn(),
  }
})

// Anotador vigente de una tarjeta de torneo (`compuertaDelAnotador`): en ronda libre no se lee nunca.
const leerAnotadorVigente = vi.fn(async (): Promise<AnotadorVigente | null> => null)
vi.mock('@/lib/data/anotador-de-tarjeta', async (orig) => ({
  ...(await orig<typeof import('@/lib/data/anotador-de-tarjeta')>()),
  leerAnotadorVigente: (...a: unknown[]) => leerAnotadorVigente(...(a as [])),
}))

const PAR: Record<number, number> = { 10: 4, 11: 3, 12: 4, 13: 4, 14: 3, 15: 4, 16: 4, 17: 5, 18: 5 }
const back9 = hoyosDeLaRonda(10, 9)
const rondaCompleta = {
  id: 'r1', codigo: 'ABC', course_name: 'X', course_id: 'c1', tees: 'azul', holes: 9, fecha: '2026-09-30', estado: 'en_curso',
  modo_juego: 'gross', formato_juego: 'stroke_play', hoyo_inicio: 10,
  ronda_libre_jugadores: [
    { id: 'p1', nombre: 'Ana', user_id: 'u1', scores: {} },
    { id: 'p2', nombre: 'Beto', user_id: null, scores: {} },
  ],
}
const ronda = rondaCompleta as never

function montar(r: never = ronda, teamEquipos: never[] = []) {
  return renderHook(({ ronda }: { ronda: never }) => {
    const [scores, setScores, scoresRef] = useEstadoConRef<Record<string, Record<number, number>>>({ p1: { 10: 4 }, p2: { 10: 5 } })
    const save = useGrupoScoreSave({ ronda, codigo: 'ABC', currentHole: 18, setScores, scoresRef, parMap: PAR, teamEquipos })
    const fin = useFinalizeGrupo({
      ronda, codigo: 'ABC', hoyos: back9, scores, setScores, parMap: PAR, teamEquipos,
      completarEquiposConPar: ((e: unknown) => e) as never, matchResult: null, authUserId: 'u1', enviarPendientes: save.saveAllScores,
    })
    return { save, fin }
  }, { initialProps: { ronda: r } })
}
async function finalizar(r: ReturnType<typeof montar>['result']) {
  await act(async () => { await r.current.fin.finalizeRound() })
  await act(async () => { await r.current.fin.finalizeRound() })
}
const rechazaA = (jugadorId: string, code: string) => saveRondaLibreScores.mockImplementation(async (_c, a) => ({ error: a.jugadorId === jugadorId ? { code } : null }))
const avisoSinServidor = expect.objectContaining({ title: AVISO_FINALIZAR_SIN_SERVIDOR.title })

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  lecturas.length = 0
  lecturas.push('en_curso')
  saveRondaLibreScores.mockImplementation(async () => ({ error: null }))
  saveRondaEquiposScores.mockImplementation(async () => ({ error: null }))
  finalizarRondaLibre.mockResolvedValue({ finalizada: true, error: null })
})

describe('Finalizar (grupo) usa la clasificación del envío', () => {
  it('todo entra: guarda el historial, cierra y borra la copia del grupo', async () => {
    const { result } = montar()
    await finalizar(result)
    expect(saveRondaLibreScores).toHaveBeenCalledTimes(2)
    expect(guardarTarjetaEnHistorial).toHaveBeenCalledTimes(1)
    expect(finalizarRondaLibre).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem('ronda_grupo_ABC')).toBeNull()
    expect(push).toHaveBeenCalledWith('/ronda-libre/ABC?finished=true')
    // Ronda libre: la compuerta del anotador no hace ninguna lectura extra.
    expect(leerAnotadorVigente).not.toHaveBeenCalled()
  })

  it('P0001 con la ronda CERRADA (el RPC busca la fila antes del estado): no es "sin servidor"; historial sí, cierre no, golpes guardados', async () => {
    rechazaA('p2', 'P0001')
    lecturas.push('finalizada') // la confirmación del P0001
    const { result } = montar()
    await finalizar(result)
    expect(addToast).not.toHaveBeenCalledWith(avisoSinServidor)
    expect(guardarTarjetaEnHistorial).toHaveBeenCalledTimes(1)
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(leerPendientes('ABC').p2).toBeDefined()
    expect(push).toHaveBeenCalledWith('/ronda-libre/ABC?finished=true')
  })

  // Decisión de Juanjo (10-nov-2026): con una tarjeta rechazada en firme NO se cierra; los golpes quedan en
  // el teléfono y el aviso nombra al jugador. Antes se cerraba y cerrarCopiaLocalAlFinalizar borraba los de Beto.
  const avisoBeto = expect.objectContaining(avisoTarjetasNoGuardadas(['Beto']))
  const avisoGenerico = expect.objectContaining({ title: 'Un golpe no se pudo guardar' })
  it.each(['P0004', '22023'])('rechazo firme de la tarjeta de Beto con la ronda viva (%s): NO cierra, sus golpes siguen en el teléfono y el aviso lo nombra', async (code) => {
    rechazaA('p2', code)
    const { result } = montar()
    await finalizar(result)
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(guardarTarjetaEnHistorial).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith(avisoBeto)
    // Un solo aviso: el que nombra (el genérico del envío no sale encima).
    expect(addToast).not.toHaveBeenCalledWith(avisoGenerico)
    expect(addToast).not.toHaveBeenCalledWith(avisoSinServidor)
    expect(leerRechazados('ABC').p2).toMatchObject({ 10: 5, 18: 5 })
    expect(localStorage.getItem('ronda_grupo_ABC')).not.toBeNull()
    expect(result.current.fin.finalizing).toBe(false)
    // Sin bucle ni aviso pegado: no queda pendiente que la sincronización automática reintente.
    expect(hayPendientes('ABC')).toBe(false)
    expect(result.current.save.pendienteDeEnvio).toBe(false)
  })

  it('el aviso con nombre sale aunque el envío ya haya avisado otro rechazo antes', async () => {
    rechazaA('p2', 'P0004')
    const { result } = montar()
    await act(async () => { await result.current.save.saveAllScores({ p2: { 10: 5 } }) })
    expect(addToast).toHaveBeenCalledWith(avisoGenerico)
    await finalizar(result)
    expect(addToast).toHaveBeenCalledWith(avisoBeto)
    // El genérico salió una vez (el guardado de antes), no otra con Finalizar.
    expect(addToast.mock.calls.filter(c => (c[0] as { title: string }).title === 'Un golpe no se pudo guardar')).toHaveLength(1)
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
  })

  it('corregida la tarjeta, volver a finalizar la reenvía entera y cierra', async () => {
    rechazaA('p2', 'P0004')
    const { result } = montar()
    await finalizar(result)
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    saveRondaLibreScores.mockImplementation(async () => ({ error: null }))
    lecturas.push('en_curso')
    await finalizar(result)
    const beto = saveRondaLibreScores.mock.calls.filter(c => c[1].jugadorId === 'p2').at(-1)
    expect(Object.keys((beto![1] as unknown as { delta: object }).delta)).toHaveLength(9)
    expect(finalizarRondaLibre).toHaveBeenCalledTimes(1)
    expect(leerRechazados('ABC')).toEqual({})
    expect(push).toHaveBeenCalledWith('/ronda-libre/ABC?finished=true')
  })

  it('P0001 con la ronda viva (el organizador sacó a Beto): cierra igual y, cerrada, sus golpes apartados se borran (nadie los reenvía)', async () => {
    rechazaA('p2', 'P0001')
    const { result } = montar()
    await finalizar(result)
    expect(addToast).not.toHaveBeenCalledWith(avisoBeto)
    expect(finalizarRondaLibre).toHaveBeenCalledTimes(1)
    expect(push).toHaveBeenCalledWith('/ronda-libre/ABC?finished=true')
    // P3-3 del #763: antes quedaban huérfanos para siempre (ni se leían ni se barrían).
    expect(leerRechazados('ABC')).toEqual({})
  })

  it('Beto rechazado antes y ya no aparece en la pantalla: su rechazo no bloquea Finalizar; cerrada, sus apartados se borran', async () => {
    rechazaA('p2', 'P0004')
    const { result, rerender } = montar()
    await act(async () => { await result.current.save.saveAllScores({ p2: { 10: 5 } }) })
    expect(leerRechazados('ABC').p2).toEqual({ 10: 5 })
    const sinBeto = { ...rondaCompleta, ronda_libre_jugadores: rondaCompleta.ronda_libre_jugadores.filter(j => j.id !== 'p2') } as never
    rerender({ ronda: sinBeto })
    await finalizar(result)
    expect(addToast).not.toHaveBeenCalledWith(avisoBeto)
    expect(finalizarRondaLibre).toHaveBeenCalledTimes(1)
    expect(leerRechazados('ABC')).toEqual({})
  })

  it('la misma tarjeta vuelve a ser rechazada sin cambios: sigue bloqueado con el mismo aviso', async () => {
    rechazaA('p2', 'P0004')
    const { result } = montar()
    await finalizar(result)
    await finalizar(result)
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(addToast.mock.calls.filter(c => (c[0] as { title: string }).title === avisoTarjetasNoGuardadas(['Beto']).title)).toHaveLength(2)
  })

  // P3-2 del #763: sin señal no sube NINGUNA tarjeta, no sólo la de Beto: el aviso es el de siempre, sin nombres.
  it('el reenvío de la tarjeta rechazada no tiene señal (ni el resto): "sin servidor", sin nombrar a nadie', async () => {
    rechazaA('p2', 'P0004')
    const { result } = montar()
    await act(async () => { await result.current.save.saveAllScores({ p2: { 10: 5 } }) })
    saveRondaLibreScores.mockImplementation(async () => ({ error: { code: 'SIN_RESPUESTA' } }))
    addToast.mockClear()
    await finalizar(result)
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith(avisoSinServidor)
    expect(addToast.mock.calls.some(c => /Beto/.test((c[0] as { title: string }).title))).toBe(false)
  })

  it('Beto rechazado de nuevo y Ana sin señal: el aviso nombra sólo a Beto (lo único que hay que revisar)', async () => {
    saveRondaLibreScores.mockImplementation(async (_c, a) => ({ error: { code: a.jugadorId === 'p2' ? 'P0004' : 'SIN_RESPUESTA' } }))
    const { result } = montar()
    await finalizar(result)
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith(avisoBeto)
  })

  // P3-1 del #763: un envío en vuelo cuando se toca Finalizar. Su vuelta extra (la que pidió Finalizar)
  // reenvía la tarjeta rechazada; antes des-silenciaba y salía el aviso genérico encima del que nombra.
  it('Finalizar con un envío en vuelo: la vuelta extra sigue en silencio y sale un solo aviso, el que nombra', async () => {
    let soltar: (() => void) | undefined
    let primera = true
    saveRondaLibreScores.mockImplementation(async (_c, a) => {
      if (primera && a.jugadorId === 'p1') { primera = false; await new Promise<void>(r => { soltar = r }) }
      return { error: a.jugadorId === 'p2' ? { code: 'P0004' } : null }
    })
    const { result } = montar()
    let envio: Promise<unknown> | undefined
    act(() => { envio = result.current.save.saveAllScores({ p1: { 10: 4 } }) })
    await waitFor(() => expect(soltar).toBeDefined())
    // Primer toque: pide confirmación; el segundo finaliza (y espera el envío en vuelo).
    act(() => { void result.current.fin.finalizeRound() })
    let fin: Promise<unknown> | undefined
    act(() => { fin = result.current.fin.finalizeRound() })
    await new Promise(r => setTimeout(r, 20))
    soltar!()
    await act(async () => { await envio; await fin })
    await waitFor(() => expect(addToast).toHaveBeenCalledWith(avisoBeto))
    expect(addToast).not.toHaveBeenCalledWith(avisoGenerico)
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
  })

  it('el organizador sacó a Beto (P0001, ronda viva): al reabrir sin él, su tarjeta apartada no bloquea Finalizar', async () => {
    localStorage.setItem('ronda_grupo_rechazados_ABC', JSON.stringify({ p2: { 10: 5 } }))
    const sinBeto = { ...rondaCompleta, ronda_libre_jugadores: rondaCompleta.ronda_libre_jugadores.filter(j => j.id !== 'p2') } as never
    const { result } = montar(sinBeto)
    await finalizar(result)
    expect(saveRondaLibreScores.mock.calls.some(c => c[1].jugadorId === 'p2')).toBe(false)
    expect(finalizarRondaLibre).toHaveBeenCalledTimes(1)
  })

  it('P0002 al enviar: historial sí, NO se vuelve a cerrar y lo que no subió queda en el teléfono', async () => {
    rechazaA('p1', 'P0002')
    const { result } = montar()
    await finalizar(result)
    expect(addToast).not.toHaveBeenCalledWith(avisoSinServidor)
    expect(guardarTarjetaEnHistorial).toHaveBeenCalledTimes(1)
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(leerPendientes('ABC').p1).toMatchObject({ 10: 4, 18: 5 })
  })

  it('el cierre responde P0002 (otro la cerró entre medio): el respaldo sin subir del individual sale del banner y se guarda', async () => {
    localStorage.setItem('golfers_score_ABC_p1', JSON.stringify({ scores: { 12: 6 }, timestamp: Date.now(), sincronizado: false, codigoRonda: 'ABC', jugadorId: 'p1' }))
    finalizarRondaLibre.mockResolvedValueOnce({ finalizada: false, error: { code: 'P0002' } })
    const { result } = montar()
    await finalizar(result)
    expect(contarHoyosPendientes()).toBe(0)
    expect(leerRespaldoPendiente('ABC', 'p1')).toEqual({ 12: 6 })
  })

  it('el envío de Finalizar responde P0002 (otro la cerró): el respaldo sin subir del individual sale del banner y se guarda', async () => {
    localStorage.setItem('golfers_score_ABC_p1', JSON.stringify({ scores: { 12: 6 }, timestamp: Date.now(), sincronizado: false, codigoRonda: 'ABC', jugadorId: 'p1' }))
    rechazaA('p1', 'P0002')
    const { result } = montar()
    await finalizar(result)
    // P3-1 del #763: el silencio de Finalizar tapaba el P0002; ahora se avisa que ya estaba finalizada.
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining(AVISO_RONDA_YA_FINALIZADA))
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(contarHoyosPendientes()).toBe(0)
    expect(leerRespaldoPendiente('ABC', 'p1')).toEqual({ 12: 6 })
  })

  it('ya cerrada al leerla: el respaldo sale del banner aunque el historial falle', async () => {
    localStorage.setItem('golfers_score_ABC_p1', JSON.stringify({ scores: { 12: 6 }, timestamp: Date.now(), sincronizado: false, codigoRonda: 'ABC', jugadorId: 'p1' }))
    lecturas.length = 0
    lecturas.push('finalizada')
    guardarTarjetaEnHistorial.mockResolvedValueOnce({ status: 'error', id: null, tarjeta: {}, error: new Error('x') })
    const { result } = montar()
    await finalizar(result)
    expect(contarHoyosPendientes()).toBe(0)
    expect(leerRespaldoPendiente('ABC', 'p1')).toEqual({ 12: 6 })
    expect(result.current.fin.finalizing).toBe(false)
  })

  it('una excepción en medio de Finalizar no deja la pantalla en "Finalizando" para siempre', async () => {
    finalizarRondaLibre.mockRejectedValueOnce(new Error('boom'))
    const { result } = montar()
    await finalizar(result)
    expect(result.current.fin.finalizing).toBe(false)
    expect(addToast).toHaveBeenCalledWith(avisoSinServidor)
    expect(push).not.toHaveBeenCalled()
  })

  it('inverso: sin respuesta del servidor no cierra ni guarda historial, y avisa', async () => {
    saveRondaLibreScores.mockImplementation(async () => ({ error: { code: 'SIN_RESPUESTA' } }))
    const { result } = montar()
    await finalizar(result)
    expect(addToast).toHaveBeenCalledWith(avisoSinServidor)
    expect(guardarTarjetaEnHistorial).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
  })
})

// PR #763, vuelta 7: la cola de golpes rechazados no pisa una corrección del marcador.
describe('golpes rechazados y correcciones del marcador', () => {
  it('se rechaza un envío y el marcador corrige el hoyo antes de la respuesta: queda su corrección', async () => {
    let soltar: (() => void) | undefined
    saveRondaLibreScores.mockImplementation(async (_c, a) => {
      if (a.jugadorId !== 'p2') return { error: null }
      await new Promise<void>(r => { soltar = r })
      return { error: { code: 'P0004' } }
    })
    const { result } = montar()
    let envio: Promise<unknown> | undefined
    act(() => { envio = result.current.save.saveAllScores({ p2: { 10: 5, 11: 3 } }) })
    await waitFor(() => expect(soltar).toBeDefined())
    act(() => { result.current.save.handleScoreChange('p2', 11, 1) })
    soltar!()
    await act(async () => { await envio })
    expect(leerPendientes('ABC').p2).toEqual({ 11: 4 })
    expect(leerRechazados('ABC').p2).toEqual({ 10: 5 })
  })

  it('el reintento de Finalizar no pisa un hoyo con un valor pendiente más nuevo', async () => {
    apartarRechazados('ABC', 'p2', { 10: 5 })
    localStorage.setItem('ronda_grupo_pendientes_ABC', JSON.stringify({ p2: { 10: 6 } }))
    const { result } = montar()
    await act(async () => { await result.current.save.saveAllScores(undefined, { reintentarRechazados: true }) })
    const beto = saveRondaLibreScores.mock.calls.filter(c => c[1].jugadorId === 'p2')
    expect(beto).toHaveLength(1)
    expect((beto[0][1] as unknown as { delta: Record<string, number> }).delta).toEqual({ 10: 6 })
  })

  it('aceptado el hoyo con otro valor, el rechazado de ese hoyo se olvida', async () => {
    apartarRechazados('ABC', 'p2', { 10: 5 })
    const { result } = montar()
    await act(async () => { await result.current.save.saveAllScores({ p2: { 10: 6 } }) })
    expect(leerRechazados('ABC')).toEqual({})
  })

  it('corregir un hoyo de una tarjeta rechazada olvida el valor rechazado', () => {
    localStorage.setItem('ronda_grupo_rechazados_ABC', JSON.stringify({ p2: { 11: 9 } }))
    const { result } = montar()
    act(() => { result.current.save.handleScoreChange('p2', 11, 1) })
    expect(leerRechazados('ABC')).toEqual({})
  })

  it('scramble: Finalizar reenvía la tarjeta rechazada del EQUIPO que sigue en la ronda', async () => {
    localStorage.setItem('ronda_grupo_rechazados_ABC', JSON.stringify({ 'eq:e1': { 10: 4 } }))
    const equipo = { id: 'e1', nombre: 'Los Azules', jugadorIds: ['p1', 'p2'], jugadorNombres: ['Ana', 'Beto'], scores: {} } as never
    const { result } = montar(ronda, [equipo])
    await act(async () => { await result.current.save.saveAllScores(undefined, { reintentarRechazados: true }) })
    expect(saveRondaEquiposScores).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ equipoId: 'e1', delta: { 10: 4 } }))
  })
})

// Revisión Fable 3ª vuelta (PR2 anotador único): scramble / foursome de torneo con la tarjeta COMPLETA. El envío no
// lleva golpes (cola vacía), así que nada rebota: sin la compuerta, la pantalla vieja iba al historial y cerraba la ronda.
describe('Finalizar: compuerta del anotador en una tarjeta de torneo', () => {
  const llena = Object.fromEntries(back9.map(h => [h, PAR[h]]))
  const equipo = { id: 'e1', nombre: 'Padre-Hijo', jugadorIds: ['p1', 'p2'], jugadorNombres: ['Ana', 'Beto'], scores: llena } as never
  const tarjetaDeTorneo = {
    ...rondaCompleta, formato_juego: 'scramble', admin_mode: true, admin_user_id: 'u1', anotador_turno: 1, grupos_de_torneo: [{ id: 'g1' }],
  } as never
  const vigente = (v: Partial<AnotadorVigente>): AnotadorVigente => ({ admin_mode: true, admin_user_id: 'u1', anotador_turno: 1, anotadores_previos: [], tardios_usados_at: null, ...v })

  function montarTorneo(turnoPintado: number | null = 1) {
    const releer = vi.fn()
    const r = renderHook(() => {
      const [scores, setScores, scoresRef] = useEstadoConRef<Record<string, Record<number, number>>>({})
      const save = useGrupoScoreSave({ ronda: tarjetaDeTorneo, codigo: 'ABC', currentHole: 18, setScores, scoresRef, parMap: PAR, teamEquipos: [equipo] })
      const fin = useFinalizeGrupo({
        ronda: tarjetaDeTorneo, codigo: 'ABC', hoyos: back9, scores, setScores, parMap: PAR, teamEquipos: [equipo],
        completarEquiposConPar: ((e: unknown) => e) as never, matchResult: null, authUserId: 'u1', enviarPendientes: save.saveAllScores,
        anotadorDeLaTarjeta: { turnoPintado, alCambiarElAnotador: releer },
      })
      return { save, fin }
    })
    return { ...r, releer }
  }

  it('turno del servidor mayor que el pintado (A→B→A): no guarda historial, no cierra, avisa y relee', async () => {
    leerAnotadorVigente.mockResolvedValue(vigente({ anotador_turno: 3 }))
    const { result, releer } = montarTorneo(1)
    await finalizar(result)
    expect(leerAnotadorVigente).toHaveBeenCalled()
    expect(saveRondaEquiposScores).not.toHaveBeenCalled()
    expect(guardarTarjetaEnHistorial).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: AVISO_FINALIZAR_OTRO_ANOTADOR.title }))
    expect(releer).toHaveBeenCalledTimes(1)
    expect(result.current.fin.finalizing).toBe(false)
  })

  it('la anota otra cuenta: tampoco cierra', async () => {
    leerAnotadorVigente.mockResolvedValue(vigente({ admin_user_id: 'u9', anotador_turno: 2 }))
    const { result } = montarTorneo(1)
    await finalizar(result)
    expect(guardarTarjetaEnHistorial).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
  })

  it('sin respuesta al leer el anotador: «sin servidor», no cierra', async () => {
    leerAnotadorVigente.mockResolvedValue(null)
    const { result } = montarTorneo(1)
    await finalizar(result)
    expect(addToast).toHaveBeenCalledWith(avisoSinServidor)
    expect(guardarTarjetaEnHistorial).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
  })

  it('el mismo anotador con el turno pintado: cierra', async () => {
    leerAnotadorVigente.mockResolvedValue(vigente({}))
    const { result } = montarTorneo(1)
    await finalizar(result)
    expect(finalizarRondaLibre).toHaveBeenCalledTimes(1)
    expect(push).toHaveBeenCalledWith('/ronda-libre/ABC?finished=true')
  })
})

// Revisión Fable (tardíos, 1ª vuelta): Finalizar reenvía la tarjeta COMPLETA de la pantalla (`scores || delta` en el
// servidor). Si el organizador usó un hoyo que llegó tarde y esta pantalla no lo muestra, lo pisaba con lo viejo.
describe('Finalizar: tardíos que usó el organizador (sello tardios_usados_at)', () => {
  const SELLO = '2026-12-04T15:00:00+00:00'
  // Tarjeta de torneo individual: Ana (anotadora) y Beto; el anotador anterior mandó el 11 de Beto en 6 y el
  // organizador lo usó. La pantalla vieja de Ana lo tenía en 3 (vacío → par al rellenar, o un valor viejo).
  const tarjeta = {
    ...rondaCompleta, admin_mode: true, admin_user_id: 'u1', anotador_turno: 1, grupos_de_torneo: [{ id: 'g1' }],
  } as never
  const vigente = (v: Partial<AnotadorVigente>): AnotadorVigente =>
    ({ admin_mode: true, admin_user_id: 'u1', anotador_turno: 1, anotadores_previos: [], tardios_usados_at: SELLO, ...v })
  function montarConPantalla(pantalla: Record<string, Record<number, number>>, selloPintado: string | null) {
    const repintar = vi.fn(async () => {})
    const r = renderHook(() => {
      const [scores, setScores, scoresRef] = useEstadoConRef<Record<string, Record<number, number>>>(pantalla)
      const save = useGrupoScoreSave({ ronda: tarjeta, codigo: 'ABC', currentHole: 18, setScores, scoresRef, parMap: PAR, teamEquipos: [] })
      const fin = useFinalizeGrupo({
        ronda: tarjeta, codigo: 'ABC', hoyos: back9, scores, setScores, parMap: PAR, teamEquipos: [],
        completarEquiposConPar: ((e: unknown) => e) as never, matchResult: null, authUserId: 'u1', enviarPendientes: save.saveAllScores,
        anotadorDeLaTarjeta: { turnoPintado: 1, selloPintado, alCambiarElAnotador: vi.fn(), alUsarseTardios: repintar },
      })
      return { save, fin }
    })
    return { ...r, repintar }
  }
  const llena = (h11: number) => Object.fromEntries(back9.map(h => [h, h === 11 ? h11 : PAR[h]]))

  it('pantalla pintada antes del uso: no envía, no cierra, avisa y repinta', async () => {
    leerAnotadorVigente.mockResolvedValue(vigente({}))
    const { result, repintar } = montarConPantalla({ p1: llena(3), p2: llena(3) }, null)
    await finalizar(result)
    expect(saveRondaLibreScores).not.toHaveBeenCalled()
    expect(guardarTarjetaEnHistorial).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: AVISO_FINALIZAR_TARDIOS_USADOS.title, message: AVISO_FINALIZAR_TARDIOS_USADOS.message }))
    expect(repintar).toHaveBeenCalledTimes(1)
    expect(result.current.fin.finalizing).toBe(false)
  })

  it('con el anotador único apagado igual corta: lo usado vale con las reglas de siempre', async () => {
    leerAnotadorVigente.mockResolvedValue(vigente({ admin_mode: false }))
    const { result, repintar } = montarConPantalla({ p1: llena(3), p2: llena(3) }, null)
    await finalizar(result)
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(repintar).toHaveBeenCalledTimes(1)
  })

  it('tras el repintado (sello pintado = el del servidor): cierra y lo que reenvía es lo usado, no lo viejo', async () => {
    leerAnotadorVigente.mockResolvedValue(vigente({}))
    // La pantalla repintada: BD manda (Beto 11 = 6, lo usado).
    const { result, repintar } = montarConPantalla({ p1: llena(3), p2: llena(6) }, SELLO)
    await finalizar(result)
    expect(repintar).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).toHaveBeenCalledTimes(1)
    const deBeto = saveRondaLibreScores.mock.calls.filter(([, a]) => a.jugadorId === 'p2')
    expect(deBeto.length).toBeGreaterThan(0)
    for (const [, a] of deBeto) expect((a as unknown as { delta: Record<number, number> }).delta[11]).toBe(6)
    // El cierre manda el sello pintado: el servidor lo compara bajo lock.
    expect(finalizarRondaLibre).toHaveBeenCalledWith(expect.anything(), 'ABC', expect.objectContaining({ selloTardios: SELLO }))
  })

  it('el organizador los usa entre la compuerta y el cierre (P0005): no navega, avisa y repinta', async () => {
    leerAnotadorVigente.mockResolvedValue(vigente({}))
    finalizarRondaLibre.mockResolvedValueOnce({ finalizada: false, error: { code: 'P0005', details: 'tardios_usados' } })
    const { result, repintar } = montarConPantalla({ p1: llena(3), p2: llena(6) }, SELLO)
    await finalizar(result)
    expect(finalizarRondaLibre).toHaveBeenCalledTimes(1)
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: AVISO_FINALIZAR_TARDIOS_USADOS.title }))
    expect(repintar).toHaveBeenCalledTimes(1)
    expect(push).not.toHaveBeenCalled()
    expect(result.current.fin.finalizing).toBe(false)
    // Se registra: la tarjeta propia pudo entrar al historial con los valores de antes (el reintento da `duplicada`).
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({
      level: 'warning', context: 'score_grupo_finalize.tardios_usados', meta: { codigo: 'ABC' },
    }))
  })

  it('los usa mientras sale el envío: la 2ª lectura (antes del historial) corta, no guarda historial ni cierra y repinta', async () => {
    const MAS_NUEVO = '2026-12-04T15:00:05+00:00'
    leerAnotadorVigente.mockResolvedValueOnce(vigente({})).mockResolvedValue(vigente({ tardios_usados_at: MAS_NUEVO }))
    const { result, repintar } = montarConPantalla({ p1: llena(3), p2: llena(6) }, SELLO)
    await finalizar(result)
    expect(saveRondaLibreScores).toHaveBeenCalled()
    expect(leerAnotadorVigente).toHaveBeenCalledTimes(2)
    expect(guardarTarjetaEnHistorial).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: AVISO_FINALIZAR_TARDIOS_USADOS.title }))
    expect(repintar).toHaveBeenCalledTimes(1)
    expect(push).not.toHaveBeenCalled()
    expect(result.current.fin.finalizing).toBe(false)
  })

  it('sin señal en la 2ª lectura: «sin servidor», ni historial ni cierre (los golpes ya subieron; reintentar cierra)', async () => {
    leerAnotadorVigente.mockResolvedValueOnce(vigente({})).mockResolvedValue(null)
    const { result } = montarConPantalla({ p1: llena(3), p2: llena(6) }, SELLO)
    await finalizar(result)
    expect(guardarTarjetaEnHistorial).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: AVISO_FINALIZAR_SIN_SERVIDOR.title }))
  })
})
