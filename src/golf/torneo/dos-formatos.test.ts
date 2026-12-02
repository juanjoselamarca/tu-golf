import { describe, it, expect } from 'vitest'
import {
  mismaFechaDeInicio,
  bajadaDelTorneo,
  botonAbierto,
  etiquetaDeLosHoyos,
  nombreDelEventoValido,
  nombreSugeridoDelEvento,
  portadaCompartible,
  type TorneoDeLaPortada,
} from './dos-formatos'

const base: TorneoDeLaPortada = {
  id: 't1', slug: 'ryder', name: 'Ryder', status: 'open',
  formato_juego: 'match_play', modo_juego: 'neto', hole_count: 9, hoyo_inicio: 1,
}

describe('etiquetaDeLosHoyos', () => {
  it('9 por el 1 = Hoyos 1-9; 9 por el 10 en scramble = Hoyos 10-18; 18 = 18 hoyos', () => {
    expect(etiquetaDeLosHoyos(base)).toBe('Hoyos 1-9')
    expect(etiquetaDeLosHoyos({ hole_count: 9, hoyo_inicio: 10, formato_juego: 'scramble' })).toBe('Hoyos 10-18')
    expect(etiquetaDeLosHoyos({ hole_count: 18, hoyo_inicio: 10, formato_juego: 'scramble' })).toBe('18 hoyos')
    expect(etiquetaDeLosHoyos({ hole_count: null, hoyo_inicio: null, formato_juego: null })).toBe('18 hoyos')
  })
})

describe('bajadaDelTorneo', () => {
  it('formato canónico + hoyos', () => {
    expect(bajadaDelTorneo(base)).toBe('Match Play Neto · Hoyos 1-9')
    expect(bajadaDelTorneo({ ...base, formato_juego: 'scramble', hoyo_inicio: 10 })).toBe('Scramble Neto · Hoyos 10-18')
  })
  it('varias rondas lo dice', () => {
    expect(bajadaDelTorneo({ ...base, hole_count: 18, total_rounds: 2 })).toBe('Match Play Neto · 18 hoyos · 2 rondas')
  })
})

describe('botonAbierto / portadaCompartible', () => {
  it('borrador no abre; abierto, en curso, cerrado y publicado sí', () => {
    expect(botonAbierto({ status: 'draft' })).toBe(false)
    expect(botonAbierto({ status: null })).toBe(false)
    for (const s of ['open', 'in_progress', 'closed', 'published']) expect(botonAbierto({ status: s })).toBe(true)
  })
  it('se comparte solo con los dos públicos', () => {
    expect(portadaCompartible({ status: 'open' }, { status: 'open' })).toBe(true)
    expect(portadaCompartible({ status: 'open' }, { status: 'draft' })).toBe(false)
    expect(portadaCompartible({ status: 'draft' }, { status: 'open' })).toBe(false)
  })
})

describe('nombreSugeridoDelEvento', () => {
  it('prefijo común cortado en palabra y sin separadores', () => {
    expect(nombreSugeridoDelEvento('LB Open — Ryder Junior vs Senior', 'LB Open — Padre-Hijo')).toBe('LB Open')
    expect(nombreSugeridoDelEvento('LB Open 2026 Ryder', 'LB Open 2026 Padre-Hijo')).toBe('LB Open 2026')
  })
  it('no corta a mitad de palabra', () => {
    expect(nombreSugeridoDelEvento('Copa Leones Ryder', 'Copa Leonesa')).toBe('Copa')
  })
  it('sin prefijo útil usa el nombre del torneo actual', () => {
    expect(nombreSugeridoDelEvento('Ryder Junior', 'Padre-Hijo')).toBe('Ryder Junior')
    expect(nombreSugeridoDelEvento('LB Ryder', 'LB Padre')).toBe('LB Ryder')
  })
  it('nunca pasa de 80 caracteres', () => {
    expect(nombreSugeridoDelEvento('x'.repeat(120), 'y').length).toBe(80)
  })
})

describe('nombreDelEventoValido', () => {
  it('1..80 sin bordes', () => {
    expect(nombreDelEventoValido('  ')).toBe(false)
    expect(nombreDelEventoValido('LB Open')).toBe(true)
    expect(nombreDelEventoValido('a'.repeat(81))).toBe(false)
  })
})

describe('mismaFechaDeInicio', () => {
  it('compara solo el día, aunque venga con hora', () => {
    expect(mismaFechaDeInicio('2026-12-10', '2026-12-10')).toBe(true)
    expect(mismaFechaDeInicio('2026-12-10T08:00:00Z', '2026-12-10')).toBe(true)
    expect(mismaFechaDeInicio('2026-12-10', '2026-12-11')).toBe(false)
  })
  it('sin fecha nunca es la misma', () => {
    expect(mismaFechaDeInicio(null, null)).toBe(false)
    expect(mismaFechaDeInicio('2026-12-10', undefined)).toBe(false)
  })
})
