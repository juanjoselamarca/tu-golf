import { describe, it, expect } from 'vitest'
import { estadoFedegolf, indiceFedegolfVigente, textoActualizado } from './estado-vinculo'
import { FEDEGOLF_SIN_VINCULO, type FedegolfStatus } from '@/lib/data/perfil'

const st = (extra: Partial<FedegolfStatus>): FedegolfStatus => ({ ...FEDEGOLF_SIN_VINCULO, ...extra })

describe('estadoFedegolf', () => {
  it('cada estado', () => {
    expect(estadoFedegolf(FEDEGOLF_SIN_VINCULO, null)).toEqual({ estado: 'no_vinculado' })
    expect(estadoFedegolf(st({ requiereReconexion: true, ultimoIndice: 12.1, ultimoSync: 'x' }), 5))
      .toEqual({ estado: 'requiere_reconexion', ultimoIndice: 12.1, ultimoSync: 'x', sinIndiceDesde: null })
    expect(estadoFedegolf(st({ vinculado: true, ultimoIndice: 12.1, sinIndiceDesde: '2026-12-01T10:00:00Z' }), 5))
      .toEqual({ estado: 'sin_indice_vigente', ultimoIndice: 12.1, desde: '2026-12-01T10:00:00Z' })
    expect(estadoFedegolf(st({ vinculado: true, ultimoIndice: 12.1 }), 0).estado).toBe('vinculado_sin_tarjetas')
    expect(estadoFedegolf(st({ vinculado: true, ultimoIndice: 12.1, ultimoSync: 'x' }), 3))
      .toEqual({ estado: 'vinculado', indice: 12.1, ultimoSync: 'x' })
  })

  it('precedencia: reconexión > sin índice vigente > sin tarjetas', () => {
    expect(estadoFedegolf(st({ requiereReconexion: true, sinIndiceDesde: 'x' }), 0)).toMatchObject({ estado: 'requiere_reconexion', sinIndiceDesde: 'x' })
    expect(estadoFedegolf(st({ vinculado: true, sinIndiceDesde: 'x' }), 0).estado).toBe('sin_indice_vigente')
  })

  it('tarjetas sin leer (null) no se afirma "sin tarjetas"', () => {
    expect(estadoFedegolf(st({ vinculado: true }), null).estado).toBe('vinculado')
  })
})

describe('textoActualizado', () => {
  // 9-dic-2026 00:30 en Chile (UTC-3) = 03:30 UTC.
  const AHORA = new Date('2026-12-09T03:30:00Z')

  it('días calendario de Chile, no horas', () => {
    // 8-dic 23:50 en Chile: hace 40 minutos, pero fue AYER.
    expect(textoActualizado('2026-12-09T02:50:00Z', AHORA)).toBe('Actualizado ayer')
    expect(textoActualizado('2026-12-09T03:10:00Z', AHORA)).toBe('Actualizado hoy')
    expect(textoActualizado('2026-12-06T15:00:00Z', AHORA)).toBe('Actualizado hace 3 días')
    expect(textoActualizado('2026-11-20T15:00:00Z', AHORA)).toBe('Actualizado el 20 nov')
  })

  it('sin fecha o fecha inválida: null', () => {
    expect(textoActualizado(null, AHORA)).toBeNull()
    expect(textoActualizado('basura', AHORA)).toBeNull()
  })

  it('con sinIndiceDesde nunca dice "hoy" aunque el sync sea de hoy', () => {
    const t = textoActualizado('2026-12-09T03:10:00Z', AHORA, '2026-12-03T15:00:00Z')
    expect(t).toBe('Sin índice vigente desde el 3 dic')
    expect(t).not.toMatch(/hoy/)
  })
})

describe('indiceFedegolfVigente', () => {
  it('vigente: vinculado y reconexión con índice vigente; no vigente: sin_indice_vigente y reconexión con sinIndiceDesde', () => {
    const e = (s: Partial<FedegolfStatus>) => indiceFedegolfVigente(estadoFedegolf(st({ ultimoIndice: 12.1, ...s }), 3))
    expect(e({ vinculado: true })).toBe(12.1)
    expect(e({ requiereReconexion: true })).toBe(12.1)
    expect(e({ requiereReconexion: true, sinIndiceDesde: '2026-11-20T12:00:00Z' })).toBeNull()
    expect(e({ vinculado: true, sinIndiceDesde: '2026-11-20T12:00:00Z' })).toBeNull()
    expect(indiceFedegolfVigente({ estado: 'no_vinculado' })).toBeNull()
  })
})
