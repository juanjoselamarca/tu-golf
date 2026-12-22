/**
 * `resolverEnvioDelCierre`: lo que dice el envío de pendientes antes de Finalizar o «Terminar mi equipo». Tarjeta de
 * torneo que cambió de anotador en pleno cierre: no se cierra con la pantalla de antes.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { compuertaDelAnotador, resolverEnvioDelCierre } from './cierre-compartido'
import { AVISO_FINALIZAR_OTRO_ANOTADOR } from '@/components/ronda/finalizar-copy'
import { marcarPendientes } from '@/lib/ronda/score-storage'

const addToast = vi.fn()
vi.mock('@/hooks/useToast', () => ({ addToast: (...a: unknown[]) => addToast(...a) }))
vi.mock('@/lib/ronda/helpers', async (orig) => ({ ...(await orig<typeof import('@/lib/ronda/helpers')>()), haptic: vi.fn() }))

const leerAnotadorVigente = vi.fn()
vi.mock('@/lib/data/anotador-de-tarjeta', async (orig) => ({
  ...(await orig<typeof import('@/lib/data/anotador-de-tarjeta')>()),
  leerAnotadorVigente: (...a: unknown[]) => leerAnotadorVigente(...a),
}))

const COD = 'CIE1'
const ronda = { id: 'r1', codigo: COD, ronda_libre_jugadores: [{ id: 'p1', nombre: 'Uno' }] } as never
const ctx = (avisarSinServidor = vi.fn()) => ({ ronda, teamEquipos: [], codigo: COD, avisarSinServidor })

beforeEach(() => { localStorage.clear(); addToast.mockClear(); leerAnotadorVigente.mockReset() })

describe('resolverEnvioDelCierre', () => {
  it('sin novedades: sigue', () => {
    expect(resolverEnvioDelCierre({ estado: 'ronda_abierta', rechazadas: [] }, ctx())).toBe('sigue')
    expect(addToast).not.toHaveBeenCalled()
  })

  it('la tarjeta la anota otro (centinela: cola entregada como tardía, sin rechazadas): corta y lo avisa', () => {
    const avisar = vi.fn()
    expect(resolverEnvioDelCierre({ estado: 'ronda_abierta', rechazadas: [], otroAnotador: true }, ctx(avisar))).toBe('corta')
    expect(addToast).toHaveBeenCalledTimes(1)
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: AVISO_FINALIZAR_OTRO_ANOTADOR.title }))
    expect(avisar).not.toHaveBeenCalled()
  })

  it('tarjeta ajena (también rechazada): corta con el aviso del anotador, no con «no se guardaron»', () => {
    expect(resolverEnvioDelCierre({ estado: 'ronda_abierta', rechazadas: [{ id: 'p1', code: 'P0003' }], otroAnotador: true }, ctx())).toBe('corta')
    expect(addToast).toHaveBeenCalledTimes(1)
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: AVISO_FINALIZAR_OTRO_ANOTADOR.title }))
  })

  it('la ronda cerrada (P0002) gana: la tarjeta sigue al historial', () => {
    expect(resolverEnvioDelCierre({ estado: 'ronda_cerrada', rechazadas: [], otroAnotador: true }, ctx())).toBe('cerrada')
  })

  it('quedó cola sin enviar: corta con «sin servidor»', () => {
    marcarPendientes(COD, 'p1', { 1: 4 })
    const avisar = vi.fn()
    expect(resolverEnvioDelCierre({ estado: 'ronda_abierta', rechazadas: [] }, ctx(avisar))).toBe('corta')
    expect(avisar).toHaveBeenCalledTimes(1)
  })
})

describe('compuertaDelAnotador', () => {
  const sb = {} as never
  const torneo = { id: 'r1', admin_mode: true, admin_user_id: 'u1', anotador_turno: 2, grupos_de_torneo: [{ id: 'g1' }] } as never
  const vig = (v: object) => ({ admin_mode: true, admin_user_id: 'u1', anotador_turno: 2, anotadores_previos: [], ...v })

  it('ronda libre, Timba o un celular por equipo (sin admin_mode de torneo): sigue sin leer nada', async () => {
    for (const r of [{ id: 'r1' }, { id: 'r1', admin_mode: true }, { id: 'r1', admin_mode: false, grupos_de_torneo: [{ id: 'g' }] }]) {
      expect(await compuertaDelAnotador(sb, r as never, { authUserId: 'u1', turnoPintado: 0, avisarSinServidor: vi.fn() })).toBe('sigue')
    }
    expect(leerAnotadorVigente).not.toHaveBeenCalled()
  })

  it('mismo anotador y mismo turno: sigue', async () => {
    leerAnotadorVigente.mockResolvedValue(vig({}))
    expect(await compuertaDelAnotador(sb, torneo, { authUserId: 'u1', turnoPintado: 2, avisarSinServidor: vi.fn() })).toBe('sigue')
  })

  it('turno vigente distinto del pintado, u otra cuenta: corta, avisa y relee', async () => {
    for (const v of [vig({ anotador_turno: 3 }), vig({ admin_user_id: 'u9' })]) {
      leerAnotadorVigente.mockResolvedValue(v)
      const releer = vi.fn()
      expect(await compuertaDelAnotador(sb, torneo, { authUserId: 'u1', turnoPintado: 2, avisarSinServidor: vi.fn(), alCambiarElAnotador: releer })).toBe('corta')
      expect(releer).toHaveBeenCalledTimes(1)
    }
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: AVISO_FINALIZAR_OTRO_ANOTADOR.title }))
  })

  it('sin turno pintado usa el de la ronda cargada', async () => {
    leerAnotadorVigente.mockResolvedValue(vig({ anotador_turno: 3 }))
    expect(await compuertaDelAnotador(sb, torneo, { authUserId: 'u1', turnoPintado: null, avisarSinServidor: vi.fn() })).toBe('corta')
  })

  it('sin respuesta: avisa «sin servidor» y corta', async () => {
    leerAnotadorVigente.mockResolvedValue(null)
    const avisar = vi.fn()
    expect(await compuertaDelAnotador(sb, torneo, { authUserId: 'u1', turnoPintado: 2, avisarSinServidor: avisar })).toBe('corta')
    expect(avisar).toHaveBeenCalledTimes(1)
  })
})
