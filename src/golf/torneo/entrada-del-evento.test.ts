import { describe, it, expect } from 'vitest'
import { entradaDelTorneo, etiquetaAnotar, ofrecerEntrarParaAnotar, type TorneoDeLaEntrada } from './entrada-del-evento'

// 10-dic-2026 al mediodía en Chile (UTC-3).
const DIA = new Date('2026-12-10T15:00:00Z')
const ANTES = new Date('2026-12-01T15:00:00Z')
const DESPUES = new Date('2026-12-20T15:00:00Z')

const RYDER: TorneoDeLaEntrada = { slug: 'lb-ryder', name: 'Ryder Junior vs Senior', status: 'in_progress', date_start: '2026-12-10', organizer_id: 'org' }
const TARJETA = { torneoSlug: 'lb-ryder', grupo: 'Match 2', href: '/ronda-libre/ABC123/score-grupo' }
const OTRA = { torneoSlug: 'lb-padre-hijo', grupo: 'Salida 1', href: '/ronda-libre/XYZ999/score-grupo' }

describe('entradaDelTorneo', () => {
  it('espectador anónimo con el torneo en juego: la tarjeta lleva a «Ver en vivo», sin anotar ni panel', () => {
    const e = entradaDelTorneo(RYDER, DIA, null, [TARJETA])
    expect(e.estado).toBe('en_curso')
    expect(e.ficha).toBeNull()
    expect(e.anotar).toEqual([])
    expect(e.verEnVivo).toEqual({ href: '/torneo/lb-ryder/en-vivo', etiqueta: 'Ver en vivo' })
    expect(e.panel).toBeNull()
  })

  it('con sesión y sin rol: igual que el espectador', () => {
    const e = entradaDelTorneo(RYDER, DIA, 'u-cualquiera', [])
    expect(e.verEnVivo?.href).toBe('/torneo/lb-ryder/en-vivo')
    expect(e.anotar).toEqual([])
    expect(e.panel).toBeNull()
  })

  it('anotador: «Anotar Match 2» a su tarjeta y la tarjeta sigue llevando al en vivo', () => {
    const e = entradaDelTorneo(RYDER, DIA, 'u-anota', [TARJETA, OTRA])
    expect(e.anotar).toEqual([{ href: '/ronda-libre/ABC123/score-grupo', etiqueta: 'Anotar Match 2' }])
    expect(e.verEnVivo?.href).toBe('/torneo/lb-ryder/en-vivo')
    expect(e.panel).toBeNull()
  })

  it('la tarjeta de otro torneo del evento no aparece en este', () => {
    const e = entradaDelTorneo(RYDER, DIA, 'u-anota', [OTRA])
    expect(e.anotar).toEqual([])
  })

  it('organizador: «Panel de <torneo>» en cualquier estado, incluso en borrador', () => {
    expect(entradaDelTorneo(RYDER, DIA, 'org', []).panel).toEqual({ href: '/organizador/lb-ryder/jugadores', etiqueta: 'Panel de Ryder Junior vs Senior' })
    const borrador = entradaDelTorneo({ ...RYDER, status: 'draft' }, ANTES, 'org', [])
    expect(borrador.panel?.href).toBe('/organizador/lb-ryder/jugadores')
    expect(borrador.ficha).toBeNull()
    expect(borrador.verEnVivo).toBeNull()
  })

  it('antes del evento (inscripciones abiertas): la tarjeta lleva a la ficha, sin «Ver en vivo»', () => {
    const e = entradaDelTorneo({ ...RYDER, status: 'open' }, ANTES, null, [])
    expect(e.estado).toBe('por_jugar')
    expect(e.ficha).toBe('/torneo/lb-ryder')
    expect(e.verEnVivo).toBeNull()
  })

  it('terminado: vuelve a la ficha con los resultados', () => {
    const e = entradaDelTorneo({ ...RYDER, status: 'closed' }, DESPUES, 'u-x', [])
    expect(e.estado).toBe('finalizado')
    expect(e.ficha).toBe('/torneo/lb-ryder')
    expect(e.verEnVivo).toBeNull()
  })

  it('tarjeta todavía en curso con el torneo ya «Finalizado» por fecha: el anotador la sigue encontrando', () => {
    const e = entradaDelTorneo(RYDER, DESPUES, 'u-anota', [TARJETA])
    expect(e.estado).toBe('finalizado')
    expect(e.anotar).toHaveLength(1)
    expect(e.ficha).toBeNull()
    expect(e.verEnVivo?.href).toBe('/torneo/lb-ryder/en-vivo')
  })

  it('sin sesión nunca hay «Anotar», aunque llegue una tarjeta', () => {
    expect(entradaDelTorneo(RYDER, DIA, null, [TARJETA]).anotar).toEqual([])
  })
})

describe('etiquetaAnotar', () => {
  it('con nombre de grupo y sin él', () => {
    expect(etiquetaAnotar(' Grupo 3 ')).toBe('Anotar Grupo 3')
    expect(etiquetaAnotar(null)).toBe('Anotar tu tarjeta')
    expect(etiquetaAnotar('  ')).toBe('Anotar tu tarjeta')
  })
})

describe('ofrecerEntrarParaAnotar', () => {
  const enJuego = entradaDelTorneo(RYDER, DIA, null, [])
  const porJugar = entradaDelTorneo({ ...RYDER, status: 'open' }, ANTES, null, [])
  it('sin sesión y con un torneo en juego: sí', () => {
    expect(ofrecerEntrarParaAnotar(null, [porJugar, enJuego])).toBe(true)
  })
  it('antes del evento: no (todavía no hay tarjetas)', () => {
    expect(ofrecerEntrarParaAnotar(null, [porJugar, porJugar])).toBe(false)
  })
  it('torneo iniciado la víspera (in_progress, fecha mañana): sí, sus tarjetas ya existen', () => {
    const vispera = entradaDelTorneo(RYDER, new Date('2026-12-09T15:00:00Z'), null, [])
    expect(vispera.estado).toBe('por_jugar')
    expect(vispera.iniciado).toBe(true)
    expect(ofrecerEntrarParaAnotar(null, [porJugar, vispera])).toBe(true)
  })
  it('con sesión: no', () => {
    expect(ofrecerEntrarParaAnotar('u1', [enJuego])).toBe(false)
  })
})
