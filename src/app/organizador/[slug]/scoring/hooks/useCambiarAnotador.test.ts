// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'

const cambiar = vi.fn()
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/data/tournaments/cambiar-anotador', () => ({ cambiarAnotadorDeGrupo: (...a: unknown[]) => cambiar(...a) }))

import {
  ADVERTENCIA_CON_ANOTADOR, ADVERTENCIA_POR_EQUIPOS_SIN_ANOTADOR, ADVERTENCIA_SIN_ANOTADOR_FIJO, ADVERTENCIA_SIN_NADIE,
  MENSAJE_OTRO_CAMBIO, advertenciaDelCambio, mensajeEsperaOtroGrupo, opcionesDeAnotador, useCambiarAnotador,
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
  const h = renderHook((p: { tarjetas: TarjetaDeGrupo[] }) => useCambiarAnotador({ tarjetas: p.tarjetas, onCambiado, onDesactualizado }), { initialProps: { tarjetas } })
  return { ...h, onCambiado, onDesactualizado }
}

beforeEach(() => cambiar.mockReset())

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
    expect(opcionesDeAnotador({ ...tarjeta, cuentasDeLaSalida: [] }, ORG)).toHaveLength(1)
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
    expect(h.onCambiado).toHaveBeenCalledWith('g1', ORG)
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
    expect(h.onCambiado).toHaveBeenCalledWith('g2', 'u-pedro')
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
    expect(h.onCambiado).toHaveBeenCalledWith('g1', ORG)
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
    act(() => h.result.current.elegir(ORG))
    let p1: Promise<void> = Promise.resolve()
    let p2: Promise<void> = Promise.resolve()
    act(() => { p1 = h.result.current.confirmar(); p2 = h.result.current.confirmar() })
    expect(h.result.current.envio).toEqual({ estado: 'enviando' })
    await act(async () => { soltar({ estado: 'ok', anotador: ORG }); await Promise.all([p1, p2]) })
    expect(cambiar).toHaveBeenCalledTimes(1)
  })
})
