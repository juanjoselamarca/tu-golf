import { describe, it, expect } from 'vitest'
import { entradasDeHoy, seJuegaHoy, ETIQUETA_VER_EL_EVENTO, ETIQUETA_VER_EL_TORNEO, MAX_ENTRADAS_DE_HOY, type TorneoDeHoy } from './hoy-juegas'
import { ETIQUETA_VER_EN_VIVO } from './entrada-del-evento'

// Sábado 12-dic-2026, 09:00 en Chile (UTC−3 en verano).
const AHORA = new Date('2026-12-12T12:00:00Z')

function torneo(over: Partial<TorneoDeHoy> = {}): TorneoDeHoy {
  return {
    id: 't1', slug: 'lb-ryder', name: 'Ryder LB Open', status: 'open',
    date_start: '2026-12-12', date_end: null, evento: null, primeraSalida: null, tuSalida: null, ...over,
  }
}

describe('seJuegaHoy', () => {
  it('open con fecha de hoy: sí', () => {
    expect(seJuegaHoy(torneo(), AHORA)).toBe(true)
  })
  it('in_progress con fecha de hoy: sí', () => {
    expect(seJuegaHoy(torneo({ status: 'in_progress' }), AHORA)).toBe(true)
  })
  it('mañana o ayer: no (aunque ayer siga en curso por la gracia)', () => {
    expect(seJuegaHoy(torneo({ date_start: '2026-12-13' }), AHORA)).toBe(false)
    expect(seJuegaHoy(torneo({ date_start: '2026-12-11', status: 'in_progress' }), AHORA)).toBe(false)
  })
  it('torneo de varios días que incluye hoy: sí', () => {
    expect(seJuegaHoy(torneo({ date_start: '2026-12-11', date_end: '2026-12-13', status: 'in_progress' }), AHORA)).toBe(true)
  })
  it('borrador, cerrado o sin fecha: no', () => {
    expect(seJuegaHoy(torneo({ status: 'draft' }), AHORA)).toBe(false)
    expect(seJuegaHoy(torneo({ status: 'closed' }), AHORA)).toBe(false)
    expect(seJuegaHoy(torneo({ date_start: null }), AHORA)).toBe(false)
  })
  it('hoy es el día de Chile, no el UTC: a las 22:00 de Chile del viernes todavía no es sábado', () => {
    const viernesNoche = new Date('2026-12-12T01:00:00Z') // 22:00 del viernes 11 en Chile
    expect(seJuegaHoy(torneo(), viernesNoche)).toBe(false)
    expect(seJuegaHoy(torneo({ date_start: '2026-12-11' }), viernesNoche)).toBe(true)
  })
  it('fechas invertidas: el fin es el inicio', () => {
    expect(seJuegaHoy(torneo({ date_start: '2026-12-12', date_end: '2026-12-10' }), AHORA)).toBe(true)
  })
})

describe('entradasDeHoy', () => {
  const evento = { slug: 'lb-open-2026', nombre: 'LB Open 2026' }

  it('sin torneos hoy: vacío', () => {
    expect(entradasDeHoy([torneo({ date_start: '2026-12-20' })], AHORA)).toEqual([])
  })

  it('torneo de un evento → la portada del evento, aunque esté en juego', () => {
    const [e] = entradasDeHoy([torneo({ status: 'in_progress', evento })], AHORA)
    expect(e).toMatchObject({ nombre: 'LB Open 2026', href: '/evento/lb-open-2026', etiqueta: ETIQUETA_VER_EL_EVENTO, enJuego: true })
  })

  it('los dos torneos del evento son UNA entrada, con la salida más temprana', () => {
    const entradas = entradasDeHoy([
      torneo({ id: 'a', slug: 'ryder', evento, primeraSalida: '2026-12-12T13:30:00Z' }),
      torneo({ id: 'b', slug: 'padre-hijo', name: 'Padre-Hijo', evento, primeraSalida: '2026-12-12T11:00:00Z' }),
    ], AHORA)
    expect(entradas).toHaveLength(1)
    expect(entradas[0].salida).toEqual({ hora: '2026-12-12T11:00:00Z', propia: false })
  })

  it('con grupo asignado manda la salida del jugador, aunque el torneo parta antes', () => {
    const [e] = entradasDeHoy([
      torneo({ id: 'a', evento, primeraSalida: '2026-12-12T11:00:00Z', tuSalida: '2026-12-12T13:40:00Z' }),
      torneo({ id: 'b', slug: 'padre-hijo', evento, primeraSalida: '2026-12-12T16:00:00Z', tuSalida: '2026-12-12T17:00:00Z' }),
    ], AHORA)
    expect(e.salida).toEqual({ hora: '2026-12-12T13:40:00Z', propia: true })
  })

  it('con grupo en un torneo del evento y sin grupo aún en el otro que parte antes: «Primera salida» del otro', () => {
    const [e] = entradasDeHoy([
      torneo({ id: 'a', slug: 'ryder', evento, primeraSalida: '2026-12-12T11:00:00Z' }),
      torneo({ id: 'b', slug: 'padre-hijo', evento, primeraSalida: '2026-12-12T15:00:00Z', tuSalida: '2026-12-12T16:00:00Z' }),
    ], AHORA)
    expect(e.salida).toEqual({ hora: '2026-12-12T11:00:00Z', propia: false })
  })

  it('el mismo torneo repetido (dos inscripciones) no duplica', () => {
    expect(entradasDeHoy([torneo(), torneo()], AHORA)).toHaveLength(1)
  })

  it('torneo suelto en juego → su en vivo', () => {
    const [e] = entradasDeHoy([torneo({ status: 'in_progress' })], AHORA)
    expect(e).toMatchObject({ nombre: 'Ryder LB Open', href: '/torneo/lb-ryder/en-vivo', etiqueta: ETIQUETA_VER_EN_VIVO, enJuego: true })
  })

  it('torneo suelto sin empezar → su ficha', () => {
    const [e] = entradasDeHoy([torneo()], AHORA)
    expect(e).toMatchObject({ href: '/torneo/lb-ryder', etiqueta: ETIQUETA_VER_EL_TORNEO, enJuego: false })
  })

  it('el slug va codificado en la ruta', () => {
    const [e] = entradasDeHoy([torneo({ slug: 'copa ñandú' })], AHORA)
    expect(e.href).toBe('/torneo/copa%20%C3%B1and%C3%BA')
  })

  it('ordena por la salida más temprana; sin hora al final; tope de entradas', () => {
    const entradas = entradasDeHoy([
      torneo({ id: '1', slug: 'sin-hora', name: 'A sin hora' }),
      torneo({ id: '2', slug: 'tarde', name: 'Tarde', primeraSalida: '2026-12-12T17:00:00Z' }),
      torneo({ id: '3', slug: 'temprano', name: 'Temprano', primeraSalida: '2026-12-12T11:00:00Z' }),
      torneo({ id: '4', slug: 'otro-sin-hora', name: 'B sin hora' }),
    ], AHORA)
    expect(entradas.map(e => e.nombre)).toEqual(['Temprano', 'Tarde', 'A sin hora'].slice(0, MAX_ENTRADAS_DE_HOY))
  })

  it('una hora ilegible se ignora (no rompe el orden)', () => {
    const [e] = entradasDeHoy([torneo({ primeraSalida: 'no-es-fecha', tuSalida: 'tampoco' })], AHORA)
    expect(e.salida).toBeNull()
  })
})
