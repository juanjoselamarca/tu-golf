import { describe, it, expect } from 'vitest'
import { siguientePasoDelAnotador, etiquetaAnotarVarias } from './siguiente-del-anotador'

const RYDER = { slug: 'lb-ryder', status: 'in_progress' }
const PH = { slug: 'lb-ph', status: 'in_progress' }
const tarjetaPH = { torneoSlug: 'lb-ph', grupos: ['P3 Undurraga', 'P4 Prieto'], href: '/ronda-libre/PH3/score-grupo' }
const tarjetaRyder = { torneoSlug: 'lb-ryder', grupos: ['Match 4'], href: '/ronda-libre/RY4/score-grupo' }
const otraPH = { torneoSlug: 'lb-ph', grupos: ['P5 Ross'], href: '/ronda-libre/PH5/score-grupo' }

describe('siguientePasoDelAnotador: la acción principal del anotador en el en vivo del evento', () => {
  it('terminó el Ryder y tiene el Padre-Hijo en curso: su siguiente tarjeta, directo', () => {
    expect(siguientePasoDelAnotador({ tarjetas: [tarjetaPH], torneos: [RYDER, PH], torneoQueMira: 'lb-ryder', acabaDeFinalizarAqui: true }))
      .toEqual({ tipo: 'anotar', href: '/ronda-libre/PH3/score-grupo', etiqueta: 'Anotar P3 Undurraga y P4 Prieto' })
  })
  it('anota solo el Padre-Hijo y mira el Ryder: sin botón (Juanjo 11-dic: en ese torneo no anota)', () => {
    expect(siguientePasoDelAnotador({ tarjetas: [tarjetaPH], torneos: [RYDER, PH], torneoQueMira: 'lb-ryder', acabaDeFinalizarAqui: false })).toBeNull()
    expect(siguientePasoDelAnotador({ tarjetas: [tarjetaPH, otraPH], torneos: [RYDER, PH], torneoQueMira: 'lb-ryder', acabaDeFinalizarAqui: false })).toBeNull()
  })
  it('anota solo el Padre-Hijo y mira el Padre-Hijo: su tarjeta, directo', () => {
    expect(siguientePasoDelAnotador({ tarjetas: [tarjetaPH], torneos: [RYDER, PH], torneoQueMira: 'lb-ph', acabaDeFinalizarAqui: false }))
      .toEqual({ tipo: 'anotar', href: '/ronda-libre/PH3/score-grupo', etiqueta: 'Anotar P3 Undurraga y P4 Prieto' })
  })
  it('anota en los dos y mira uno: solo la de ese torneo, nunca la del otro', () => {
    expect(siguientePasoDelAnotador({ tarjetas: [tarjetaPH, tarjetaRyder], torneos: [RYDER, PH], torneoQueMira: 'lb-ph', acabaDeFinalizarAqui: false }))
      .toEqual({ tipo: 'anotar', href: '/ronda-libre/PH3/score-grupo', etiqueta: 'Anotar P3 Undurraga y P4 Prieto' })
  })
  it('sin tarjeta que anotar no hay botón (ni «Volver al evento»: la vuelta es la de la cabecera)', () => {
    expect(siguientePasoDelAnotador({ tarjetas: [], torneos: [RYDER, PH], torneoQueMira: 'lb-ryder', acabaDeFinalizarAqui: true })).toBeNull()
  })
  it('una tarjeta que quedó en curso en un torneo ya cerrado no se ofrece', () => {
    const cerrado = [RYDER, { slug: 'lb-ph', status: 'completed' }]
    expect(siguientePasoDelAnotador({ tarjetas: [tarjetaPH], torneos: cerrado, torneoQueMira: 'lb-ryder', acabaDeFinalizarAqui: true })).toBeNull()
  })
  it('dos tarjetas, una del torneo que mira: esa, directo (nunca la más nueva a ciegas)', () => {
    expect(siguientePasoDelAnotador({ tarjetas: [tarjetaPH, tarjetaRyder], torneos: [RYDER, PH], torneoQueMira: 'lb-ryder', acabaDeFinalizarAqui: false }))
      .toEqual({ tipo: 'anotar', href: '/ronda-libre/RY4/score-grupo', etiqueta: 'Anotar Match 4' })
  })
  it('varias sin una obvia: se ofrecen ahí mismo, una por tarjeta, sin pasar por la portada (Juanjo 10-dic)', () => {
    // Recién finalizó en el torneo que mira y no le quedan ahí: todas las del evento.
    expect(siguientePasoDelAnotador({ tarjetas: [tarjetaPH, otraPH], torneos: [RYDER, PH], torneoQueMira: 'lb-ryder', acabaDeFinalizarAqui: true })).toEqual({
      tipo: 'varias',
      etiqueta: etiquetaAnotarVarias(2),
      opciones: [
        { href: '/ronda-libre/PH3/score-grupo', etiqueta: 'Anotar P3 Undurraga y P4 Prieto' },
        { href: '/ronda-libre/PH5/score-grupo', etiqueta: 'Anotar P5 Ross' },
      ],
    })
    // Varias del torneo que mira: solo esas (la del otro torneo está en su pestaña).
    const paso = siguientePasoDelAnotador({ tarjetas: [tarjetaPH, otraPH, tarjetaRyder], torneos: [RYDER, PH], torneoQueMira: 'lb-ph', acabaDeFinalizarAqui: true })
    expect(paso?.tipo === 'varias' && paso.opciones.map(o => o.href)).toEqual(['/ronda-libre/PH3/score-grupo', '/ronda-libre/PH5/score-grupo'])
    expect(JSON.stringify(paso)).not.toContain('/evento/')
  })
  it('el botón de varias dice cuántas', () => {
    expect(etiquetaAnotarVarias(6)).toBe('Anotar (6 tarjetas)')
  })
})
