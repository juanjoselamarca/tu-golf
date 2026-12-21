import { describe, it, expect } from 'vitest'
import { createInitialConfig } from '@/lib/draft/initial-config'
import {
  avisoTrasCrear,
  configJuntoAlPrimero,
  nombreDelEvento,
  parametrosDelEvento,
  pasoDelEvento,
  rutaDelPrimerTorneo,
  rutaDelSegundoTorneo,
  type EventoNuevo,
} from './evento-nuevo'

const RYDER = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'lb-ryder-x1',
  name: 'Ryder',
  course_id: 'c-leones',
  date_start: '2026-12-10',
  hole_count: 9 as const,
  hoyo_inicio: 1,
  formato_juego: 'match_play',
  format: null,
}

describe('nombreDelEvento', () => {
  it('recorta los bordes y deja el resto como lo escribió (igual que la tarjeta del panel)', () => {
    expect(nombreDelEvento('  LB  Open 2026 ')).toBe('LB  Open 2026')
  })
  it('vacío, ausente o demasiado largo: null (el editor sigue como un torneo normal)', () => {
    expect(nombreDelEvento('   ')).toBeNull()
    expect(nombreDelEvento(undefined)).toBeNull()
    expect(nombreDelEvento(null)).toBeNull()
    expect(nombreDelEvento('x'.repeat(81))).toBeNull()
  })
})

describe('rutas del evento', () => {
  it('el nombre viaja codificado y se recupera igual (tildes, &, espacios)', () => {
    const nombre = 'Copa Ñuñoa & Amigos'
    const url = new URL(rutaDelSegundoTorneo(nombre, RYDER.slug), 'http://x')
    expect(url.pathname).toBe('/organizador/nuevo')
    expect(url.searchParams.get('evento')).toBe(nombre)
    expect(url.searchParams.get('eventoCon')).toBe(RYDER.slug)
    expect(new URL(rutaDelPrimerTorneo(nombre), 'http://x').searchParams.get('evento')).toBe(nombre)
  })

  it('parametrosDelEvento: nada fuera de un evento; el nombre y, en el segundo, el primero', () => {
    expect(parametrosDelEvento(null)).toBe('')
    const p1 = new URLSearchParams(parametrosDelEvento({ paso: 'primero', nombre: 'LB Open' }).slice(1))
    expect([...p1.keys()]).toEqual(['evento'])
    const p2 = new URLSearchParams(parametrosDelEvento({ paso: 'segundo', nombre: 'LB Open', primero: RYDER }).slice(1))
    expect(p2.get('evento')).toBe('LB Open')
    expect(p2.get('eventoCon')).toBe(RYDER.slug)
  })

  it('pasoDelEvento', () => {
    const e1: EventoNuevo = { paso: 'primero', nombre: 'LB' }
    const e2: EventoNuevo = { paso: 'segundo', nombre: 'LB', primero: RYDER }
    expect(pasoDelEvento(e1)).toBe('Torneo 1 de 2')
    expect(pasoDelEvento(e2)).toBe('Torneo 2 de 2')
  })
})

describe('configJuntoAlPrimero', () => {
  it('la ronda 1 toma la cancha, la fecha y los hoyos del primero; la fecha de inicio es la de la ronda 1', () => {
    const config = createInitialConfig()
    const p = configJuntoAlPrimero(RYDER, config)
    expect(p.date_start).toBe('2026-12-10')
    expect(p.rounds?.[0]).toMatchObject({ round_number: 1, course_id: 'c-leones', hole_count: 9, date: '2026-12-10' })
    // El hoyo de salida no se copia (depende del formato de cada torneo) y nada más del torneo cambia.
    expect(p.rounds?.[0].hoyo_inicio).toBeUndefined()
    expect(Object.keys(p).sort()).toEqual(['date_start', 'rounds'])
  })

  it('un primero sin cancha ni fecha no borra lo que el borrador ya tenía', () => {
    const config = createInitialConfig()
    config.rounds[0] = { ...config.rounds[0], course_id: 'c-otra', date: '2026-12-11' }
    const p = configJuntoAlPrimero({ ...RYDER, course_id: null, date_start: null, hole_count: 18 }, config)
    expect(p.date_start).toBeUndefined()
    expect(p.rounds?.[0]).toMatchObject({ course_id: 'c-otra', date: '2026-12-11', hole_count: 18 })
  })
})

describe('avisoTrasCrear', () => {
  it('primero: dice que va 1 de 2 y que sigue el segundo', () => {
    expect(avisoTrasCrear({ paso: 'primero', nombre: 'LB Open' }).titulo).toBe('Torneo 1 de 2 creado')
  })
  it('segundo unido: el evento quedó armado; sin unir, solo «Torneo creado» (el panel ofrece la unión)', () => {
    const ev: EventoNuevo = { paso: 'segundo', nombre: 'LB Open', primero: RYDER }
    expect(avisoTrasCrear(ev, true).titulo).toBe('«LB Open» quedó armado')
    expect(avisoTrasCrear(ev, false).titulo).toBe('Torneo creado')
  })
  it('torneo suelto: «Torneo creado»', () => {
    expect(avisoTrasCrear(null)).toEqual({ titulo: 'Torneo creado' })
  })
})
