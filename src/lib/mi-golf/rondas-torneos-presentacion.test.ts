import { describe, it, expect } from 'vitest'
import { detalleDeFilaDeRonda, estadoEnJuegas, rotuloDeInscritos, textoSinRondasDelFiltro, torneosConErrores } from './rondas-torneos-presentacion'

describe('Rondas', () => {
  it('fila: día de la semana y día del mes (el mes está en la cabecera) + hoyos', () => {
    expect(detalleDeFilaDeRonda({ fecha: '2026-12-06', hoyos: 18 })).toBe('Domingo 6, 18 hoyos')
    expect(detalleDeFilaDeRonda({ fecha: '2026-11-04', hoyos: 9 })).toBe('Miércoles 4, 9 hoyos')
    expect(detalleDeFilaDeRonda({ fecha: '2026-11-04', hoyos: null })).toBe('Miércoles 4')
  })

  it('filtro vacío', () => {
    expect(textoSinRondasDelFiltro('9')).toBe('Sin rondas de 9 hoyos')
  })
})

describe('Torneos', () => {
  const t = { miInscripcion: 'approved', estadoDelTorneo: 'por_jugar' as const, etiquetaDias: 'Mañana', etiqueta: 'Inscripciones abiertas' }

  it('lo que apura va destacado: mañana, en N días, en vivo', () => {
    expect(estadoEnJuegas(t)).toEqual({ texto: 'Mañana', destacado: true })
    expect(estadoEnJuegas({ ...t, estadoDelTorneo: 'en_curso', etiquetaDias: null, etiqueta: 'En vivo' })).toEqual({ texto: 'En vivo', destacado: true })
  })

  it('sin días (fecha pasada sin iniciar, sin fecha): el estado del torneo, sin destacar', () => {
    expect(estadoEnJuegas({ ...t, etiquetaDias: null })).toEqual({ texto: 'Inscripciones abiertas', destacado: false })
    expect(estadoEnJuegas({ ...t, estadoDelTorneo: 'vencido', etiquetaDias: null, etiqueta: 'Sin iniciar' })).toEqual({ texto: 'Sin iniciar', destacado: false })
  })

  it('inscripción sin aprobar manda sobre la fecha', () => {
    expect(estadoEnJuegas({ ...t, miInscripcion: 'pending' })).toEqual({ texto: 'Por aprobar', destacado: false })
    expect(estadoEnJuegas({ ...t, miInscripcion: 'waitlist' })).toEqual({ texto: 'En espera', destacado: false })
  })

  it('inscritos en singular y plural', () => {
    expect(rotuloDeInscritos(1)).toBe('inscrito')
    expect(rotuloDeInscritos(12)).toBe('inscritos')
  })
})

describe('torneosConErrores', () => {
  const ok = { estado: 'ok' as const }
  it('basta una lista que no cargó; todas cargadas, no', () => {
    expect(torneosConErrores({ juegas: { ...ok, torneos: [] }, organizas: { ...ok, filas: [] }, terminados: { ...ok, torneos: [] } })).toBe(false)
    expect(torneosConErrores({ juegas: { ...ok, torneos: [] }, organizas: { ...ok, filas: [] }, terminados: { estado: 'error' } })).toBe(true)
  })
})
