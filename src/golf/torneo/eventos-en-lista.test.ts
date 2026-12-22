import { describe, it, expect } from 'vitest'
import { agruparEnEventos, type EventoDeLaLista } from './eventos-en-lista'
import { rutaDeLaPortadaParaRevisar } from './entrada-del-evento'

const t = (id: string) => ({ id, name: `T ${id}` })
const LB: EventoDeLaLista = { id: 'e1', slug: 'lb-open-abc', nombre: 'LB Open 2026', torneo_primero: 'ryder', torneo_segundo: 'ph' }

describe('agruparEnEventos', () => {
  it('sin eventos, la lista queda igual (cada torneo suelto, mismo orden)', () => {
    const items = agruparEnEventos([t('a'), t('b')], [])
    expect(items).toEqual([{ tipo: 'torneo', torneo: t('a') }, { tipo: 'torneo', torneo: t('b') }])
  })

  it('los dos torneos del evento van juntos en UN item, en el orden de la portada aunque la lista los traiga al revés', () => {
    const items = agruparEnEventos([t('ph'), t('x'), t('ryder')], [LB])
    expect(items).toEqual([
      { tipo: 'evento', evento: LB, torneos: [t('ryder'), t('ph')] },
      { tipo: 'torneo', torneo: t('x') },
    ])
  })

  it('el evento ocupa el lugar del primero de sus torneos que aparece en la lista', () => {
    const items = agruparEnEventos([t('x'), t('ryder'), t('y'), t('ph')], [LB])
    expect(items.map(i => (i.tipo === 'evento' ? `evento:${i.evento.id}` : i.torneo.id))).toEqual(['x', 'evento:e1', 'y'])
  })

  it('si solo uno de sus torneos está en la lista (Mi Golf no muestra el cerrado), el evento va igual con ese', () => {
    const items = agruparEnEventos([t('ph')], [LB])
    expect(items).toEqual([{ tipo: 'evento', evento: LB, torneos: [t('ph')] }])
  })

  it('un evento sin torneos en la lista no aparece', () => {
    expect(agruparEnEventos([t('x')], [LB])).toEqual([{ tipo: 'torneo', torneo: t('x') }])
  })

  it('dos eventos distintos no se mezclan', () => {
    const otro: EventoDeLaLista = { id: 'e2', slug: 'otro', nombre: 'Otro', torneo_primero: 'a', torneo_segundo: 'b' }
    const items = agruparEnEventos([t('a'), t('ryder'), t('b'), t('ph')], [LB, otro])
    expect(items).toEqual([
      { tipo: 'evento', evento: otro, torneos: [t('a'), t('b')] },
      { tipo: 'evento', evento: LB, torneos: [t('ryder'), t('ph')] },
    ])
  })
})

describe('rutaDeLaPortadaParaRevisar', () => {
  it('la portada con ?portada=1 (el organizador la ve aunque anote)', () => {
    expect(rutaDeLaPortadaParaRevisar('lb-open-abc')).toBe('/evento/lb-open-abc?portada=1')
  })
})
