/**
 * `resolverEnvioDelCierre`: lo que dice el envío de pendientes antes de Finalizar o «Terminar mi equipo». Tarjeta de
 * torneo que cambió de anotador en pleno cierre: no se cierra con la pantalla de antes.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { resolverEnvioDelCierre } from './cierre-compartido'
import { AVISO_FINALIZAR_OTRO_ANOTADOR } from '@/components/ronda/finalizar-copy'
import { marcarPendientes } from '@/lib/ronda/score-storage'

const addToast = vi.fn()
vi.mock('@/hooks/useToast', () => ({ addToast: (...a: unknown[]) => addToast(...a) }))
vi.mock('@/lib/ronda/helpers', async (orig) => ({ ...(await orig<typeof import('@/lib/ronda/helpers')>()), haptic: vi.fn() }))

const COD = 'CIE1'
const ronda = { id: 'r1', codigo: COD, ronda_libre_jugadores: [{ id: 'p1', nombre: 'Uno' }] } as never
const ctx = (avisarSinServidor = vi.fn()) => ({ ronda, teamEquipos: [], codigo: COD, avisarSinServidor })

beforeEach(() => { localStorage.clear(); addToast.mockClear() })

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
