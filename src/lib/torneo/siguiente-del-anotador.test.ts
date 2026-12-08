import { describe, it, expect } from 'vitest'
import { siguientePasoDelAnotador, ETIQUETA_ELEGIR_QUE_ANOTAR, ETIQUETA_VOLVER_AL_EVENTO } from './siguiente-del-anotador'

const RYDER = { slug: 'lb-ryder', status: 'in_progress' }
const PH = { slug: 'lb-ph', status: 'in_progress' }
const tarjetaPH = { torneoSlug: 'lb-ph', grupos: ['P3 Undurraga', 'P4 Prieto'], href: '/ronda-libre/PH3/score-grupo' }

describe('siguientePasoDelAnotador: lo que ve el anotador en el en vivo del evento', () => {
  it('terminó el Ryder y tiene el Padre-Hijo en curso: su siguiente tarjeta es la acción principal', () => {
    expect(siguientePasoDelAnotador({ tarjetas: [tarjetaPH], torneos: [RYDER, PH], eventoSlug: 'lb-open', torneoQueMira: 'lb-ryder', vieneDeFinalizar: true }))
      .toEqual({ tipo: 'anotar', href: '/ronda-libre/PH3/score-grupo', etiqueta: 'Anotar P3 Undurraga y P4 Prieto' })
  })
  it('también sin venir de finalizar (mira el en vivo entre hoyos): la tarjeta que anota', () => {
    expect(siguientePasoDelAnotador({ tarjetas: [tarjetaPH], torneos: [RYDER, PH], eventoSlug: 'lb-open', torneoQueMira: 'lb-ryder', vieneDeFinalizar: false })?.tipo).toBe('anotar')
  })
  it('sin otra tarjeta, recién finalizada la última: «Volver al evento» a la portada', () => {
    expect(siguientePasoDelAnotador({ tarjetas: [], torneos: [RYDER, PH], eventoSlug: 'lb-open', torneoQueMira: 'lb-ryder', vieneDeFinalizar: true }))
      .toEqual({ tipo: 'volver', href: '/evento/lb-open', etiqueta: ETIQUETA_VOLVER_AL_EVENTO })
  })
  it('una tarjeta que quedó en curso en un torneo ya cerrado no se ofrece', () => {
    const cerrado = [RYDER, { slug: 'lb-ph', status: 'completed' }]
    expect(siguientePasoDelAnotador({ tarjetas: [tarjetaPH], torneos: cerrado, eventoSlug: 'lb-open', torneoQueMira: 'lb-ryder', vieneDeFinalizar: true })?.tipo).toBe('volver')
    expect(siguientePasoDelAnotador({ tarjetas: [tarjetaPH], torneos: cerrado, eventoSlug: 'lb-open', torneoQueMira: 'lb-ryder', vieneDeFinalizar: false })).toBeNull()
  })
  it('el espectador (sin tarjetas, sin venir de finalizar) no ve nada', () => {
    expect(siguientePasoDelAnotador({ tarjetas: [], torneos: [RYDER, PH], eventoSlug: 'lb-open', torneoQueMira: 'lb-ryder', vieneDeFinalizar: false })).toBeNull()
  })
  it('dos tarjetas anotables: la del torneo que mira; si ninguna es suya, a elegir en la portada (nunca la más nueva a ciegas)', () => {
    const tarjetaRyder = { torneoSlug: 'lb-ryder', grupos: ['Match 4'], href: '/ronda-libre/RY4/score-grupo' }
    expect(siguientePasoDelAnotador({ tarjetas: [tarjetaPH, tarjetaRyder], torneos: [RYDER, PH], eventoSlug: 'lb-open', torneoQueMira: 'lb-ryder', vieneDeFinalizar: true }))
      .toEqual({ tipo: 'anotar', href: '/ronda-libre/RY4/score-grupo', etiqueta: 'Anotar Match 4' })
    const otraPH = { torneoSlug: 'lb-ph', grupos: ['P5 Ross'], href: '/ronda-libre/PH5/score-grupo' }
    expect(siguientePasoDelAnotador({ tarjetas: [tarjetaPH, otraPH], torneos: [RYDER, PH], eventoSlug: 'lb-open', torneoQueMira: 'lb-ryder', vieneDeFinalizar: true }))
      .toEqual({ tipo: 'elegir', href: '/evento/lb-open?portada=1', etiqueta: ETIQUETA_ELEGIR_QUE_ANOTAR })
  })
})
