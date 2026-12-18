// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import { eventoRecordadoDelBorrador, olvidarEventoDelBorrador, recordarEventoDelBorrador, rutaDelBorrador, rutaDelBorradorEnSuEvento } from './evento-del-borrador'

const PRIMERO = { id: 't1', slug: 'lb-ryder', name: 'Ryder', course_id: null, date_start: null, hole_count: 9 as const, hoyo_inicio: 1, formato_juego: null, format: null }

beforeEach(() => window.localStorage.clear())

describe('evento-del-borrador', () => {
  it('recuerda el primero (solo nombre) y el segundo (con el slug del primero); olvidar lo borra', () => {
    recordarEventoDelBorrador('d1', { paso: 'primero', nombre: 'LB Open' })
    recordarEventoDelBorrador('d2', { paso: 'segundo', nombre: 'LB Open', primero: PRIMERO })
    expect(eventoRecordadoDelBorrador('d1')).toEqual({ nombre: 'LB Open' })
    expect(eventoRecordadoDelBorrador('d2')).toEqual({ nombre: 'LB Open', eventoCon: 'lb-ryder' })
    olvidarEventoDelBorrador('d2')
    expect(eventoRecordadoDelBorrador('d2')).toBeNull()
  })

  it('fuera de un evento no anota nada; un valor roto o un nombre inválido no cuenta', () => {
    recordarEventoDelBorrador('d1', null)
    expect(eventoRecordadoDelBorrador('d1')).toBeNull()
    window.localStorage.setItem('golfers:evento-del-borrador:d2', '{roto')
    window.localStorage.setItem('golfers:evento-del-borrador:d3', JSON.stringify({ nombre: '   ' }))
    expect(eventoRecordadoDelBorrador('d2')).toBeNull()
    expect(eventoRecordadoDelBorrador('d3')).toBeNull()
  })

  it('las rutas llevan el borrador y su evento', () => {
    expect(rutaDelBorradorEnSuEvento('d1', { nombre: 'LB Open', eventoCon: 'lb-ryder' })).toBe('/organizador/nuevo?draft=d1&evento=LB+Open&eventoCon=lb-ryder')
    expect(rutaDelBorrador('d1', null)).toBe('/organizador/nuevo?draft=d1')
    expect(rutaDelBorrador('d1', { paso: 'primero', nombre: 'LB Open' })).toBe('/organizador/nuevo?draft=d1&evento=LB+Open')
  })
})
