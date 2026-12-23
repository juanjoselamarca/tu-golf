// La lectura de la pestaña Llave: inscritos con su índice de la inscripción (D3) y estado; con llave, la del en vivo
// con detalle y el id de cada cruce por la clave de su fila.
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/data/indices-de-perfil', () => ({ indicesDePerfil: vi.fn() }))
vi.mock('@/lib/data/nombres-de-perfil', () => ({ nombresDePerfil: vi.fn() }))
const mockCruces = vi.fn()
vi.mock('./llave', () => ({ leerCrucesDeLaLlave: (...a: unknown[]) => mockCruces(...a) }))
const mockArmar = vi.fn()
vi.mock('./llave-en-vivo-lectura', () => ({ armarLlaveEnVivo: (...a: unknown[]) => mockArmar(...a) }))

import { leerLlaveDelPanel } from './llave-del-panel'

const jugadores = [
  { id: 'p1', user_id: null, player_name: 'Ana Pérez', handicap_at_registration: 12.4, status: 'approved', profiles: null },
  { id: 'p2', user_id: null, player_name: 'Beto Ruiz', handicap_at_registration: null, status: 'withdrawn', profiles: null },
]
function svcFalso(errorDeGrupos: { message: string } | null = null) {
  return {
    from: (tabla: string) => ({
      select: () => ({
        eq: async () => tabla === 'players'
          ? { data: jugadores, error: null }
          : { data: [{ id: 'g1', ronda_libre_id: 'r1', tournament_group_players: [] }], error: errorDeGrupos },
      }),
    }),
  } as never
}

beforeEach(() => {
  mockCruces.mockReset()
  mockArmar.mockReset().mockResolvedValue({ tamano: 2, rondas: [], campeon: null })
})

describe('leerLlaveDelPanel', () => {
  it('sin llave armada: los inscritos con su índice y estado, sin leer grupos', async () => {
    mockCruces.mockResolvedValue([])
    const r = await leerLlaveDelPanel(svcFalso(), { id: 'T', hcp_calc_mode: 'whs' })
    expect(r.llave).toBeNull()
    expect(r.filas).toEqual([])
    expect(r.inscritos).toEqual([
      { id: 'p1', nombre: 'Ana Pérez', indice: 12.4, status: 'approved' },
      { id: 'p2', nombre: 'Beto Ruiz', indice: null, status: 'withdrawn' },
    ])
    expect(mockArmar).not.toHaveBeenCalled()
  })

  it('con llave: la del en vivo CON detalle y el id de cada cruce por su clave', async () => {
    const cruces = [{ id: 'c1', ronda: 1, posicion: 0, a: 'p1', b: 'p2', groupId: 'g1' }]
    mockCruces.mockResolvedValue(cruces)
    const r = await leerLlaveDelPanel(svcFalso(), { id: 'T' })
    expect(r.filas).toBe(cruces)
    expect(r.llave).toEqual({ tamano: 2, rondas: [], campeon: null })
    const [, torneo, opciones] = mockArmar.mock.calls[0]
    expect(torneo.tournament_groups).toHaveLength(1)
    expect(opciones.conDetalle).toBe(true)
    expect(await opciones.leerCruces('T')).toBe(cruces)
  })

  it('falla la lectura de los grupos → lanza (la ruta responde 503)', async () => {
    mockCruces.mockResolvedValue([{ id: 'c1', ronda: 1, posicion: 0 }])
    await expect(leerLlaveDelPanel(svcFalso({ message: 'x' }), { id: 'T' })).rejects.toThrow('x')
  })
})
