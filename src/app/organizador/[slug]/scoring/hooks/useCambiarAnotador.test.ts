// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'

const cambiar = vi.fn()
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
const toast = vi.fn()
vi.mock('@/hooks/useToast', () => ({ addToast: (...a: unknown[]) => toast(...a) }))
vi.mock('@/lib/data/tournaments/cambiar-anotador', () => ({ cambiarAnotadorDeGrupo: (...a: unknown[]) => cambiar(...a) }))

import {
  ADVERTENCIA_CON_ANOTADOR, ADVERTENCIA_POR_EQUIPOS_SIN_ANOTADOR, ADVERTENCIA_SIN_ANOTADOR_FIJO, ADVERTENCIA_SIN_NADIE,
  MENSAJE_OTRO_CAMBIO, RELECTURA_SIN_SENAL_MS, advertenciaDelCambio, avisoDelCambioConLaHojaCerrada, linkDeWhatsappAlAnotador,
  textoListoAhoraAnota, textoMandarLinkA, tituloCambioFallido, tituloSinSenal, mensajeEsperaOtroGrupo, opcionesDeAnotador, useCambiarAnotador,
  whatsappDelAnotadorVigente, estadoDelSinSenal, nombreDelNuevoAnotador,
} from './useCambiarAnotador'
import { conAnotador } from './useTarjetasDeGrupo'

const ORG = 'u-org'
const tarjeta: TarjetaDeGrupo = {
  grupoId: 'g1', nombre: 'Grupo 1', teeTime: null, rondaId: 'r1', codigo: 'ABC', cerrada: false, esDemo: false,
  jugadores: ['Juan', 'Pedro'], cuentas: [{ userId: 'u-juan', nombre: 'Juan' }, { userId: 'u-pedro', nombre: 'Pedro' }],
  cuentasDeLaSalida: [{ userId: 'u-juan', nombre: 'Juan', grupo: null }, { userId: 'u-pedro', nombre: 'Pedro', grupo: null }],
  formatoJuego: 'match_play', adminMode: true, anotador: { userId: 'u-juan', nombre: 'Juan' },
}

function montar(tarjetas: TarjetaDeGrupo[] = [tarjeta]) {
  const onCambiado = vi.fn()
  const onDesactualizado = vi.fn()
  const h = renderHook((p: { tarjetas: TarjetaDeGrupo[] }) => useCambiarAnotador({ tarjetas: p.tarjetas, userId: ORG, onCambiado, onDesactualizado }), { initialProps: { tarjetas } })
  return { ...h, onCambiado, onDesactualizado }
}

beforeEach(() => { cambiar.mockReset(); toast.mockReset() })

describe('opcionesDeAnotador', () => {
  it('primero el organizador (Tomar la tarjeta), después los jugadores con cuenta; marca quién anota ahora', () => {
    expect(opcionesDeAnotador(tarjeta, ORG)).toEqual([
      { userId: ORG, nombre: 'Yo', grupo: null, esYo: true, anotaAhora: false },
      { userId: 'u-juan', nombre: 'Juan', grupo: null, esYo: false, anotaAhora: true },
      { userId: 'u-pedro', nombre: 'Pedro', grupo: null, esYo: false, anotaAhora: false },
    ])
  })

  it('el organizador que juega en el grupo no se repite; sin cuentas queda solo él; sin sesión, nadie', () => {
    const conOrg = { ...tarjeta, cuentasDeLaSalida: [{ userId: ORG, nombre: 'Org', grupo: null }], anotador: { userId: ORG, nombre: 'Org' } }
    expect(opcionesDeAnotador(conOrg, ORG)).toEqual([{ userId: ORG, nombre: 'Yo', grupo: null, esYo: true, anotaAhora: true }])
    expect(opcionesDeAnotador({ ...tarjeta, cuentasDeLaSalida: [], anotador: null }, ORG)).toHaveLength(1)
    expect(opcionesDeAnotador(tarjeta, null)).toEqual([])
  })

  it('Ryder: también los jugadores con cuenta del otro match de la salida, con su grupo', () => {
    const t = { ...tarjeta, cuentasDeLaSalida: [...tarjeta.cuentasDeLaSalida, { userId: 'u-ana', nombre: 'Ana', grupo: 'Match 2' }] }
    expect(opcionesDeAnotador(t, ORG).at(-1)).toEqual({ userId: 'u-ana', nombre: 'Ana', grupo: 'Match 2', esYo: false, anotaAhora: false })
  })
})

describe('advertenciaDelCambio', () => {
  it('sin anotador fijo el cambio es irreversible y se dice; con anotador, el que anotaba deja de anotar', () => {
    expect(advertenciaDelCambio({ adminMode: false, anotador: null, formatoJuego: 'stroke_play' })).toEqual({ texto: ADVERTENCIA_SIN_ANOTADOR_FIJO, irreversible: true })
    expect(advertenciaDelCambio({ adminMode: false, anotador: null, formatoJuego: 'scramble' })).toEqual({ texto: ADVERTENCIA_POR_EQUIPOS_SIN_ANOTADOR, irreversible: true })
    expect(advertenciaDelCambio(tarjeta)).toEqual({ texto: ADVERTENCIA_CON_ANOTADOR, irreversible: false })
    expect(advertenciaDelCambio({ ...tarjeta, anotador: null })).toEqual({ texto: ADVERTENCIA_SIN_NADIE, irreversible: false })
  })
})

describe('conAnotador (la tarjeta tras el cambio, por anotacionDeLaTarjeta)', () => {
  it('queda en modo anotador con el nombre si juega en el grupo', () => {
    expect(conAnotador({ ...tarjeta, adminMode: false, anotador: null }, 'u-pedro')).toMatchObject({ adminMode: true, anotador: { userId: 'u-pedro', nombre: 'Pedro' } })
    expect(conAnotador(tarjeta, ORG)).toMatchObject({ adminMode: true, anotador: { userId: ORG, nombre: null } })
  })
})

describe('useCambiarAnotador', () => {
  it('Tomar la tarjeta: manda el anotador que el panel veía, avisa al panel y cierra la hoja', async () => {
    cambiar.mockResolvedValue({ estado: 'ok', anotador: ORG })
    const h = montar()
    act(() => h.result.current.abrir('g1'))
    expect(h.result.current.tarjeta?.grupoId).toBe('g1')
    act(() => h.result.current.elegir(ORG))
    await act(() => h.result.current.confirmar())
    expect(cambiar).toHaveBeenCalledWith(expect.anything(), 'g1', ORG, 'u-juan')
    expect(h.onCambiado).toHaveBeenCalledWith('g1', ORG, null)
    expect(h.result.current.tarjeta).toBeNull()
    expect(h.result.current.envio).toEqual({ estado: 'listo' })
  })

  it('sin anotador a la vista manda esperado null', async () => {
    cambiar.mockResolvedValue({ estado: 'ok', anotador: 'u-pedro' })
    const h = montar([{ ...tarjeta, adminMode: false, anotador: null }])
    act(() => h.result.current.abrir('g1'))
    act(() => h.result.current.elegir('u-pedro'))
    await act(() => h.result.current.confirmar())
    expect(cambiar).toHaveBeenCalledWith(expect.anything(), 'g1', 'u-pedro', null)
  })

  it("'cambio': deja la hoja abierta con el aviso, borra la elección y pide recargar", async () => {
    cambiar.mockResolvedValue({ estado: 'cambio', anotador: 'u-pedro' })
    const h = montar()
    act(() => h.result.current.abrir('g1'))
    act(() => h.result.current.elegir(ORG))
    await act(() => h.result.current.confirmar())
    expect(h.result.current.envio).toEqual({ estado: 'aviso', mensaje: MENSAJE_OTRO_CAMBIO })
    expect(h.result.current.elegido).toBeNull()
    expect(h.result.current.tarjeta?.grupoId).toBe('g1')
    expect(h.onDesactualizado).toHaveBeenCalledTimes(1)
    expect(h.onCambiado).not.toHaveBeenCalled()
    // La recarga trae el anotador nuevo y la hoja lo ve.
    h.rerender({ tarjetas: [{ ...tarjeta, anotador: { userId: 'u-pedro', nombre: 'Pedro' } }] })
    expect(h.result.current.tarjeta?.anotador?.userId).toBe('u-pedro')
  })

  it('tarjeta cerrada: aviso en la hoja y recarga (el botón se va)', async () => {
    cambiar.mockResolvedValue({ estado: 'error', motivo: 'cerrada', mensaje: 'Esta tarjeta ya se cerró.' })
    const h = montar()
    act(() => h.result.current.abrir('g1'))
    act(() => h.result.current.elegir(ORG))
    await act(() => h.result.current.confirmar())
    expect(h.result.current.envio).toEqual({ estado: 'aviso', mensaje: 'Esta tarjeta ya se cerró.' })
    expect(h.onDesactualizado).toHaveBeenCalledTimes(1)
  })

  it('sin señal: aviso, conserva la elección para reintentar y recarga en silencio (el cambio pudo entrar)', async () => {
    cambiar.mockResolvedValue({ estado: 'error', motivo: 'sin_respuesta', mensaje: 'Sin señal. Prueba de nuevo.' })
    const h = montar()
    act(() => h.result.current.abrir('g1'))
    act(() => h.result.current.elegir(ORG))
    await act(() => h.result.current.confirmar())
    expect(h.result.current.elegido).toBe(ORG)
    expect(h.result.current.envio).toMatchObject({ estado: 'aviso' })
    expect(h.onDesactualizado).toHaveBeenCalledTimes(1)
  })

  it('cerrar tras un aviso recarga; cerrar sin aviso no', async () => {
    cambiar.mockResolvedValue({ estado: 'error', motivo: 'sin_permiso', mensaje: 'Solo el organizador cambia el anotador.' })
    const h = montar()
    act(() => h.result.current.abrir('g1'))
    act(() => h.result.current.cerrar())
    expect(h.onDesactualizado).not.toHaveBeenCalled()
    act(() => h.result.current.abrir('g1'))
    act(() => h.result.current.elegir(ORG))
    await act(() => h.result.current.confirmar())
    expect(h.onDesactualizado).toHaveBeenCalledTimes(1)
    act(() => h.result.current.cerrar())
    expect(h.onDesactualizado).toHaveBeenCalledTimes(2)
    expect(h.result.current.tarjeta).toBeNull()
  })

  it('la respuesta de A no cae en la hoja de B; confirmar en B mientras viaja A avisa, y después deja', async () => {
    const g2: TarjetaDeGrupo = { ...tarjeta, grupoId: 'g2', nombre: 'Grupo 2' }
    let soltar: (v: unknown) => void = () => {}
    cambiar.mockReturnValueOnce(new Promise((r) => { soltar = r }))
    const h = montar([tarjeta, g2])
    act(() => h.result.current.abrir('g1'))
    act(() => h.result.current.elegir(ORG))
    let pA: Promise<void> = Promise.resolve()
    act(() => { pA = h.result.current.confirmar() })
    act(() => h.result.current.cerrar())
    act(() => h.result.current.abrir('g2'))
    act(() => h.result.current.elegir('u-pedro'))
    await act(() => h.result.current.confirmar())
    expect(cambiar).toHaveBeenCalledTimes(1)
    expect(h.result.current.envio).toEqual({ estado: 'aviso', mensaje: mensajeEsperaOtroGrupo('Grupo 1') })
    // A vuelve con 'cambio': el panel recarga, pero la hoja de B no recibe el aviso de A ni pierde su elección.
    await act(async () => { soltar({ estado: 'cambio', anotador: 'u-pedro' }); await pA })
    expect(h.onDesactualizado).toHaveBeenCalled()
    expect(h.result.current.tarjeta?.grupoId).toBe('g2')
    expect(h.result.current.elegido).toBe('u-pedro')
    expect(h.result.current.envio).toEqual({ estado: 'listo' })
    cambiar.mockResolvedValueOnce({ estado: 'ok', anotador: 'u-pedro' })
    await act(() => h.result.current.confirmar())
    expect(cambiar).toHaveBeenLastCalledWith(expect.anything(), 'g2', 'u-pedro', 'u-juan')
    expect(h.onCambiado).toHaveBeenCalledWith('g2', 'u-pedro', null)
  })

  it('ok de A con la hoja de B abierta: aplica el cambio pero no cierra la hoja de B', async () => {
    const g2: TarjetaDeGrupo = { ...tarjeta, grupoId: 'g2', nombre: 'Grupo 2' }
    let soltar: (v: unknown) => void = () => {}
    cambiar.mockReturnValueOnce(new Promise((r) => { soltar = r }))
    const h = montar([tarjeta, g2])
    act(() => h.result.current.abrir('g1'))
    act(() => h.result.current.elegir(ORG))
    let pA: Promise<void> = Promise.resolve()
    act(() => { pA = h.result.current.confirmar() })
    act(() => h.result.current.abrir('g2'))
    await act(async () => { soltar({ estado: 'ok', anotador: ORG }); await pA })
    expect(h.onCambiado).toHaveBeenCalledWith('g1', ORG, null)
    expect(h.result.current.tarjeta?.grupoId).toBe('g2')
  })

  it('reabrir la hoja del grupo cuyo cambio viaja: se ve enviando', async () => {
    cambiar.mockReturnValueOnce(new Promise(() => {}))
    const h = montar()
    act(() => h.result.current.abrir('g1'))
    act(() => h.result.current.elegir(ORG))
    act(() => { void h.result.current.confirmar() })
    act(() => h.result.current.cerrar())
    act(() => h.result.current.abrir('g1'))
    expect(h.result.current.envio).toEqual({ estado: 'enviando' })
  })

  it('doble toque: un solo cambio; elegir al que ya anota no manda nada', async () => {
    let soltar: (v: unknown) => void = () => {}
    cambiar.mockReturnValue(new Promise((r) => { soltar = r }))
    const h = montar()
    act(() => h.result.current.abrir('g1'))
    act(() => h.result.current.elegir('u-juan'))
    await act(() => h.result.current.confirmar())
    expect(cambiar).not.toHaveBeenCalled()
    expect(h.result.current.envio).toMatchObject({ estado: 'hecho', nombre: 'Juan' })
    act(() => h.result.current.elegir(ORG))
    let p1: Promise<void> = Promise.resolve()
    let p2: Promise<void> = Promise.resolve()
    act(() => { p1 = h.result.current.confirmar(); p2 = h.result.current.confirmar() })
    expect(h.result.current.envio).toEqual({ estado: 'enviando' })
    await act(async () => { soltar({ estado: 'ok', anotador: ORG }); await Promise.all([p1, p2]) })
    expect(cambiar).toHaveBeenCalledTimes(1)
  })
  it('hoja abierta en «Sin señal» y la recarga trae al organizador: el cambio entró, la hoja NO se cierra (sin toque)', async () => {
    cambiar.mockResolvedValue({ estado: 'error', motivo: 'sin_respuesta', mensaje: 'Sin señal. Prueba de nuevo.' })
    const h = montar()
    act(() => h.result.current.abrir('g1'))
    act(() => h.result.current.elegir(ORG))
    await act(() => h.result.current.confirmar())
    expect(h.result.current.envio).toMatchObject({ estado: 'aviso', pedido: ORG })
    h.rerender({ tarjetas: [conAnotador(tarjeta, ORG)] })
    expect(h.result.current.tarjeta?.grupoId).toBe('g1')
    expect(h.result.current.elegido).toBeNull()
    expect(h.result.current.envio).toEqual({ estado: 'listo' })
    // Resuelto: reabrir no revive el aviso.
    act(() => h.result.current.cerrar())
    act(() => h.result.current.abrir('g1'))
    expect(h.result.current.envio).toEqual({ estado: 'listo' })
    expect(cambiar).toHaveBeenCalledTimes(1)
  })

  it('sin señal a un jugador y la recarga lo trae como anotador: pasa a la confirmación con WhatsApp', async () => {
    cambiar.mockResolvedValue({ estado: 'error', motivo: 'sin_respuesta', mensaje: 'Sin señal. Prueba de nuevo.' })
    const h = montar()
    act(() => h.result.current.abrir('g1'))
    act(() => h.result.current.elegir('u-pedro'))
    await act(() => h.result.current.confirmar())
    h.rerender({ tarjetas: [conAnotador(tarjeta, 'u-pedro')] })
    expect(h.result.current.envio).toMatchObject({ estado: 'hecho', nombre: 'Pedro' })
    expect(cambiar).toHaveBeenCalledTimes(1)
  })

  it('se la pasa a un jugador: la hoja queda abierta con «Listo» y el link de WhatsApp a su tarjeta', async () => {
    cambiar.mockResolvedValue({ estado: 'ok', anotador: 'u-pedro' })
    const h = montar()
    act(() => h.result.current.abrir('g1'))
    act(() => h.result.current.elegir('u-pedro'))
    await act(() => h.result.current.confirmar())
    expect(h.onCambiado).toHaveBeenCalledWith('g1', 'u-pedro', null)
    expect(h.result.current.tarjeta?.grupoId).toBe('g1')
    expect(h.result.current.envio).toEqual({ estado: 'hecho', nombre: 'Pedro', whatsapp: linkDeWhatsappAlAnotador('Pedro', 'Grupo 1', 'ABC') })
    expect(h.result.current.elegido).toBeNull()
    act(() => h.result.current.cerrar())
    expect(h.result.current.tarjeta).toBeNull()
    expect(h.onDesactualizado).not.toHaveBeenCalled()
  })

  it('sin señal con la hoja ya cerrada: el toast no afirma que no cambió, pide revisar quién anota', async () => {
    let soltar: (v: unknown) => void = () => {}
    cambiar.mockReturnValueOnce(new Promise((r) => { soltar = r }))
    const h = montar()
    act(() => h.result.current.abrir('g1'))
    act(() => h.result.current.elegir(ORG))
    let p: Promise<void> = Promise.resolve()
    act(() => { p = h.result.current.confirmar() })
    act(() => h.result.current.cerrar())
    await act(async () => { soltar({ estado: 'error', motivo: 'sin_respuesta', mensaje: 'Sin señal. Prueba de nuevo.' }); await p })
    expect(toast).toHaveBeenCalledTimes(1)
    expect(toast.mock.calls[0][0]).toEqual({ type: 'warning', title: 'Sin señal: revisa quién anota Grupo 1', duration: 8000 })
    expect(h.onDesactualizado).toHaveBeenCalledTimes(1)
  })

  it('error definitivo con la hoja ya cerrada: el toast dice que no se cambió, con el motivo', async () => {
    let soltar: (v: unknown) => void = () => {}
    cambiar.mockReturnValueOnce(new Promise((r) => { soltar = r }))
    const h = montar()
    act(() => h.result.current.abrir('g1'))
    act(() => h.result.current.elegir(ORG))
    let p: Promise<void> = Promise.resolve()
    act(() => { p = h.result.current.confirmar() })
    act(() => h.result.current.cerrar())
    await act(async () => { soltar({ estado: 'error', motivo: 'cerrada', mensaje: 'Esta tarjeta ya se cerró.' }); await p })
    expect(toast.mock.calls[0][0]).toEqual({ type: 'error', title: 'No se cambió el anotador de Grupo 1', message: 'Esta tarjeta ya se cerró.', duration: 8000 })
  })

  it('sin señal: una segunda recarga silenciosa a los 15 s (el panel no tiene polling); no se repite sola', async () => {
    vi.useFakeTimers()
    try {
      cambiar.mockResolvedValue({ estado: 'error', motivo: 'sin_respuesta', mensaje: 'Sin señal. Prueba de nuevo.' })
      const h = montar()
      act(() => h.result.current.abrir('g1'))
      act(() => h.result.current.elegir(ORG))
      await act(() => h.result.current.confirmar())
      expect(h.onDesactualizado).toHaveBeenCalledTimes(1)
      act(() => { vi.advanceTimersByTime(RELECTURA_SIN_SENAL_MS - 1) })
      expect(h.onDesactualizado).toHaveBeenCalledTimes(1)
      act(() => { vi.advanceTimersByTime(1) })
      expect(h.onDesactualizado).toHaveBeenCalledTimes(2)
      act(() => { vi.advanceTimersByTime(RELECTURA_SIN_SENAL_MS * 3) })
      expect(h.onDesactualizado).toHaveBeenCalledTimes(2)
    } finally { vi.useRealTimers() }
  })

  it('un error definitivo no programa la segunda recarga; desmontar cancela la pendiente', async () => {
    vi.useFakeTimers()
    try {
      cambiar.mockResolvedValueOnce({ estado: 'error', motivo: 'cerrada', mensaje: 'Esta tarjeta ya se cerró.' })
      const h = montar()
      act(() => h.result.current.abrir('g1'))
      act(() => h.result.current.elegir(ORG))
      await act(() => h.result.current.confirmar())
      act(() => { vi.advanceTimersByTime(RELECTURA_SIN_SENAL_MS) })
      expect(h.onDesactualizado).toHaveBeenCalledTimes(1)
      cambiar.mockResolvedValueOnce({ estado: 'error', motivo: 'sin_respuesta', mensaje: 'Sin señal. Prueba de nuevo.' })
      act(() => h.result.current.elegir(ORG))
      await act(() => h.result.current.confirmar())
      h.unmount()
      act(() => { vi.advanceTimersByTime(RELECTURA_SIN_SENAL_MS) })
      expect(h.onDesactualizado).toHaveBeenCalledTimes(2)
    } finally { vi.useRealTimers() }
  })

  it('sin señal, cerrar y reabrir: vuelve el aviso con lo pedido; si la recarga lo trae, es un éxito', async () => {
    vi.useFakeTimers()
    try {
      cambiar.mockResolvedValue({ estado: 'error', motivo: 'sin_respuesta', mensaje: 'Sin señal. Prueba de nuevo.' })
      const h = montar()
      act(() => h.result.current.abrir('g1'))
      act(() => h.result.current.elegir('u-pedro'))
      await act(() => h.result.current.confirmar())
      act(() => h.result.current.cerrar())
      act(() => h.result.current.abrir('g1'))
      expect(h.result.current.envio).toEqual({ estado: 'aviso', mensaje: 'Sin señal. Prueba de nuevo.', pedido: 'u-pedro', esperado: 'u-juan' })
      expect(h.result.current.elegido).toBe('u-pedro')
      // Vence el plazo y la recarga trae al pedido como anotador.
      act(() => { vi.advanceTimersByTime(RELECTURA_SIN_SENAL_MS) })
      h.rerender({ tarjetas: [conAnotador(tarjeta, 'u-pedro')] })
      expect(h.result.current.envio).toEqual({ estado: 'hecho', nombre: 'Pedro', whatsapp: linkDeWhatsappAlAnotador('Pedro', 'Grupo 1', 'ABC') })
      expect(cambiar).toHaveBeenCalledTimes(1)
      // Ya terminó: reabrir otra vez no revive el aviso.
      act(() => h.result.current.cerrar())
      act(() => h.result.current.abrir('g1'))
      expect(h.result.current.envio).toEqual({ estado: 'listo' })
    } finally { vi.useRealTimers() }
  })

  it('el éxito compara con lo pedido, no con la elección: elegir a otro tras «Sin señal» no tapa el cambio que entró', async () => {
    cambiar.mockResolvedValue({ estado: 'error', motivo: 'sin_respuesta', mensaje: 'Sin señal. Prueba de nuevo.' })
    const h = montar()
    act(() => h.result.current.abrir('g1'))
    act(() => h.result.current.elegir('u-pedro'))
    await act(() => h.result.current.confirmar())
    act(() => h.result.current.cerrar())
    // Con la hoja cerrada la recarga ya trajo a Pedro: reabrir lo da por hecho de inmediato.
    h.rerender({ tarjetas: [conAnotador(tarjeta, 'u-pedro')] })
    act(() => h.result.current.abrir('g1'))
    expect(h.result.current.envio).toMatchObject({ estado: 'hecho', nombre: 'Pedro' })
  })

  it('el respaldo del nombre nunca es el anotador anterior', async () => {
    cambiar.mockResolvedValue({ estado: 'ok', anotador: 'u-otro' })
    const h = montar()
    act(() => h.result.current.abrir('g1'))
    act(() => h.result.current.elegir('u-pedro'))
    await act(() => h.result.current.confirmar())
    expect(h.result.current.envio).toMatchObject({ estado: 'hecho', nombre: 'el nuevo anotador' })
  })

  it('sin señal en «Tomar la tarjeta», cerrar, la recarga lo trae y reabrir: la hoja queda abierta en listo', async () => {
    cambiar.mockResolvedValue({ estado: 'error', motivo: 'sin_respuesta', mensaje: 'Sin señal. Prueba de nuevo.' })
    const h = montar()
    act(() => h.result.current.abrir('g1'))
    act(() => h.result.current.elegir(ORG))
    await act(() => h.result.current.confirmar())
    act(() => h.result.current.cerrar())
    h.rerender({ tarjetas: [conAnotador(tarjeta, ORG)] })
    act(() => h.result.current.abrir('g1'))
    expect(h.result.current.tarjeta?.grupoId).toBe('g1')
    expect(h.result.current.envio).toEqual({ estado: 'listo' })
    expect(h.result.current.elegido).toBeNull()
    // Ya resuelto: reabrir otra vez tampoco revive el aviso.
    act(() => h.result.current.cerrar())
    act(() => h.result.current.abrir('g1'))
    expect(h.result.current.envio).toEqual({ estado: 'listo' })
    expect(cambiar).toHaveBeenCalledTimes(1)
  })

  it('sin señal y después anota otra persona (ni la que se veía ni la pedida): reabrir avisa el otro cambio, una sola vez', async () => {
    cambiar.mockResolvedValue({ estado: 'error', motivo: 'sin_respuesta', mensaje: 'Sin señal. Prueba de nuevo.' })
    const h = montar()
    act(() => h.result.current.abrir('g1'))
    act(() => h.result.current.elegir(ORG))
    await act(() => h.result.current.confirmar())
    act(() => h.result.current.cerrar())
    h.rerender({ tarjetas: [conAnotador(tarjeta, 'u-pedro')] })
    act(() => h.result.current.abrir('g1'))
    expect(h.result.current.envio).toEqual({ estado: 'aviso', mensaje: MENSAJE_OTRO_CAMBIO })
    expect(h.result.current.elegido).toBeNull()
    // Avisado: reabrir otra vez abre normal.
    act(() => h.result.current.cerrar())
    act(() => h.result.current.abrir('g1'))
    expect(h.result.current.envio).toEqual({ estado: 'listo' })
    // Aunque vuelva a anotar el que se veía al pedir, el aviso ya se descartó.
    h.rerender({ tarjetas: [tarjeta] })
    act(() => h.result.current.cerrar())
    act(() => h.result.current.abrir('g1'))
    expect(h.result.current.envio).toEqual({ estado: 'listo' })
  })

  it('sin señal y la recarga sigue mostrando al que se veía al pedir: reabrir repone el aviso', async () => {
    cambiar.mockResolvedValue({ estado: 'error', motivo: 'sin_respuesta', mensaje: 'Sin señal. Prueba de nuevo.' })
    const h = montar()
    act(() => h.result.current.abrir('g1'))
    act(() => h.result.current.elegir(ORG))
    await act(() => h.result.current.confirmar())
    act(() => h.result.current.cerrar())
    h.rerender({ tarjetas: [{ ...tarjeta }] })
    act(() => h.result.current.abrir('g1'))
    expect(h.result.current.envio).toEqual({ estado: 'aviso', mensaje: 'Sin señal. Prueba de nuevo.', pedido: ORG, esperado: 'u-juan' })
    expect(h.result.current.elegido).toBe(ORG)
  })

  it('desmontado mientras viaja un cambio sin respuesta: no programa la segunda recarga', async () => {
    vi.useFakeTimers()
    try {
      let soltar: (v: unknown) => void = () => {}
      cambiar.mockReturnValueOnce(new Promise((r) => { soltar = r }))
      const h = montar()
      act(() => h.result.current.abrir('g1'))
      act(() => h.result.current.elegir(ORG))
      let p: Promise<void> = Promise.resolve()
      act(() => { p = h.result.current.confirmar() })
      h.unmount()
      await act(async () => { soltar({ estado: 'error', motivo: 'sin_respuesta', mensaje: 'Sin señal. Prueba de nuevo.' }); await p })
      const llamadas = h.onDesactualizado.mock.calls.length
      act(() => { vi.advanceTimersByTime(RELECTURA_SIN_SENAL_MS * 2) })
      expect(h.onDesactualizado).toHaveBeenCalledTimes(llamadas)
      expect(vi.getTimerCount()).toBe(0)
    } finally { vi.useRealTimers() }
  })

  it('con la hoja abierta el error va en la hoja, no en un toast', async () => {
    cambiar.mockResolvedValue({ estado: 'cambio', anotador: 'u-pedro' })
    const h = montar()
    act(() => h.result.current.abrir('g1'))
    act(() => h.result.current.elegir(ORG))
    await act(() => h.result.current.confirmar())
    expect(toast).not.toHaveBeenCalled()
  })

  it('hoja abierta en «Sin señal» y la recarga trae a un tercero: aviso de otro cambio, sin elección; tocar no le quita la tarjeta', async () => {
    cambiar.mockResolvedValue({ estado: 'error', motivo: 'sin_respuesta', mensaje: 'Sin señal. Prueba de nuevo.' })
    const h = montar()
    act(() => h.result.current.abrir('g1'))
    act(() => h.result.current.elegir(ORG))
    await act(() => h.result.current.confirmar())
    h.rerender({ tarjetas: [conAnotador(tarjeta, 'u-pedro')] })
    expect(h.result.current.tarjeta?.grupoId).toBe('g1')
    expect(h.result.current.elegido).toBeNull()
    expect(h.result.current.envio).toEqual({ estado: 'aviso', mensaje: MENSAJE_OTRO_CAMBIO })
    await act(() => h.result.current.confirmar())
    expect(cambiar).toHaveBeenCalledTimes(1)
    // El aviso viejo no vuelve al reabrir.
    act(() => h.result.current.cerrar())
    act(() => h.result.current.abrir('g1'))
    expect(h.result.current.envio).toEqual({ estado: 'listo' })
  })

  it('hoja abierta en «Sin señal» y la recarga sigue con el que se veía: el aviso se queda', async () => {
    cambiar.mockResolvedValue({ estado: 'error', motivo: 'sin_respuesta', mensaje: 'Sin señal. Prueba de nuevo.' })
    const h = montar()
    act(() => h.result.current.abrir('g1'))
    act(() => h.result.current.elegir(ORG))
    await act(() => h.result.current.confirmar())
    h.rerender({ tarjetas: [{ ...tarjeta }] })
    expect(h.result.current.envio).toEqual({ estado: 'aviso', mensaje: 'Sin señal. Prueba de nuevo.', pedido: ORG, esperado: 'u-juan' })
    expect(h.result.current.elegido).toBe(ORG)
  })
})

describe('estadoDelSinSenal', () => {
  it('entró si anota lo pedido; vigente si sigue el que se veía; obsoleto si anota otra persona', () => {
    expect(estadoDelSinSenal({ pedido: 'a', esperado: 'b' }, 'a')).toBe('entro')
    expect(estadoDelSinSenal({ pedido: 'a', esperado: 'b' }, 'b')).toBe('vigente')
    expect(estadoDelSinSenal({ pedido: 'a', esperado: 'b' }, 'c')).toBe('obsoleto')
    // Sin anotador al pedir: sigue sin nadie = vigente; aparece un tercero = obsoleto; ya nadie anota = obsoleto.
    expect(estadoDelSinSenal({ pedido: 'a', esperado: null }, null)).toBe('vigente')
    expect(estadoDelSinSenal({ pedido: 'a', esperado: null }, 'c')).toBe('obsoleto')
    expect(estadoDelSinSenal({ pedido: 'a', esperado: 'b' }, null)).toBe('obsoleto')
  })
})

describe('copy del aviso al nuevo anotador', () => {
  it('textos exactos', () => {
    expect(textoMandarLinkA('Juan')).toBe('Mandar link a Juan por WhatsApp')
    expect(textoListoAhoraAnota('Pedro')).toBe('Listo: ahora anota Pedro')
    expect(tituloCambioFallido('Match 1')).toBe('No se cambió el anotador de Match 1')
    expect(tituloSinSenal('Match 1')).toBe('Sin señal: revisa quién anota Match 1')
  })

  it('título del toast por motivo: sin respuesta no afirma que no cambió; el error definitivo sí', () => {
    expect(avisoDelCambioConLaHojaCerrada('Match 1', true, 'Sin señal. Prueba de nuevo.'))
      .toEqual({ type: 'warning', title: 'Sin señal: revisa quién anota Match 1', duration: 8000 })
    expect(avisoDelCambioConLaHojaCerrada('Match 1', false, 'Otro cambio llegó antes. Revisa quién anota ahora.'))
      .toEqual({ type: 'error', title: 'No se cambió el anotador de Match 1', message: 'Otro cambio llegó antes. Revisa quién anota ahora.', duration: 8000 })
  })

  it('whatsappDelAnotadorVigente: el link del que anota ahora; nada si anota el organizador, nadie o falta el código', () => {
    expect(whatsappDelAnotadorVigente(tarjeta, ORG)).toEqual({ nombre: 'Juan', url: linkDeWhatsappAlAnotador('Juan', 'Grupo 1', 'ABC') })
    expect(whatsappDelAnotadorVigente(conAnotador(tarjeta, ORG), ORG)).toBeNull()
    expect(whatsappDelAnotadorVigente({ ...tarjeta, anotador: null }, ORG)).toBeNull()
    expect(whatsappDelAnotadorVigente({ ...tarjeta, codigo: null }, ORG)).toBeNull()
    expect(whatsappDelAnotadorVigente({ ...tarjeta, cuentasDeLaSalida: [], anotador: { userId: 'u-x', nombre: null } }, ORG)).toBeNull()
  })

  it('el link abre wa.me sin número, con el mensaje y la URL del scorer de grupo de esa tarjeta', () => {
    const link = linkDeWhatsappAlAnotador('Pedro', 'Match 1', 'ABC123')
    expect(link?.startsWith('https://wa.me/?text=')).toBe(true)
    const texto = decodeURIComponent(link!.slice('https://wa.me/?text='.length))
    expect(texto).toMatch(/^Pedro, ahora anotas la tarjeta de Match 1\. Ábrela aquí: https?:\/\/\S+\/ronda-libre\/ABC123\/score-grupo$/)
  })

  it('sin código de tarjeta no hay link', () => {
    expect(linkDeWhatsappAlAnotador('Pedro', 'Match 1', null)).toBeNull()
  })
})

describe('otro usuario de Golfers+ en cancha (buscador)', () => {
  const T1 = '2026-12-12T11:00:00.000Z'
  const g1: TarjetaDeGrupo = { ...tarjeta, teeTime: T1, sinCuenta: [] }
  const g2: TarjetaDeGrupo = {
    ...tarjeta, grupoId: 'g2', nombre: 'Grupo 2', teeTime: '2026-12-12T11:10:00.000Z', codigo: 'DEF',
    cuentas: [{ userId: 'u-ana', nombre: 'Ana' }], cuentasDeLaSalida: [{ userId: 'u-ana', nombre: 'Ana', grupo: null }],
    sinCuenta: ['José Pérez'], anotador: { userId: 'u-ana', nombre: 'Ana' },
  }

  it('elegir a otra cuenta la agrega como opción elegida; al confirmar, el panel recibe su nombre y la hoja lo nombra', async () => {
    cambiar.mockResolvedValue({ estado: 'ok', anotador: 'u-padre' })
    const h = montar([g1, g2])
    act(() => h.result.current.abrir('g1'))
    act(() => h.result.current.elegirOtro({ id: 'u-padre', name: 'Rodrigo Ossandón' }))
    expect(h.result.current.elegido).toBe('u-padre')
    expect(opcionesDeAnotador(g1, ORG, h.result.current.otro).at(-1)).toEqual(
      { userId: 'u-padre', nombre: 'Rodrigo Ossandón', grupo: null, esYo: false, anotaAhora: false, noJuega: true },
    )
    await act(() => h.result.current.confirmar())
    expect(cambiar).toHaveBeenCalledWith(expect.anything(), 'g1', 'u-padre', 'u-juan')
    expect(h.onCambiado).toHaveBeenCalledWith('g1', 'u-padre', 'Rodrigo Ossandón')
    expect(h.result.current.envio).toEqual({ estado: 'hecho', nombre: 'Rodrigo Ossandón', whatsapp: linkDeWhatsappAlAnotador('Rodrigo Ossandón', 'Grupo 1', 'ABC') })
    expect(h.result.current.otro).toBeNull()
  })

  it('misma regla que antes de iniciar: un jugador de otra salida y el homónimo de un inscrito sin cuenta de otra salida no se pueden elegir', () => {
    const h = montar([g1, g2])
    act(() => h.result.current.abrir('g1'))
    expect(h.result.current.motivoParaNoElegir({ id: 'u-ana', name: 'Ana' })).toBe('Juega en otra salida')
    expect(h.result.current.motivoParaNoElegir({ id: 'u-jose', name: 'jose perez' })).toBe('¿Es José Pérez? Juega en Grupo 2')
    expect(h.result.current.motivoParaNoElegir({ id: 'u-padre', name: 'Rodrigo Ossandón' })).toBeNull()
    expect(h.result.current.motivoParaNoElegir({ id: 'u-pedro', name: 'Pedro' })).toBeNull()
  })

  it('el anotador vigente que no juega en la salida aparece con su nombre, como «Anota ahora»', () => {
    const t = { ...g1, anotador: { userId: 'u-padre', nombre: 'Rodrigo Ossandón' } }
    expect(opcionesDeAnotador(t, ORG).at(-1)).toEqual({ userId: 'u-padre', nombre: 'Rodrigo Ossandón', grupo: null, esYo: false, anotaAhora: true, noJuega: true })
  })

  it('el nombre del nuevo anotador sale de la salida, del buscador o del que el panel ya tiene', () => {
    expect(nombreDelNuevoAnotador(g1, 'u-pedro')).toBe('Pedro')
    expect(nombreDelNuevoAnotador(g1, 'u-padre', 'Rodrigo')).toBe('Rodrigo')
    expect(nombreDelNuevoAnotador({ ...g1, anotador: { userId: 'u-padre', nombre: 'Rodrigo' } }, 'u-padre')).toBe('Rodrigo')
    expect(nombreDelNuevoAnotador(g1, 'u-x')).toBe('el nuevo anotador')
  })
})
