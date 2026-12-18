import { describe, it, expect } from 'vitest'
import {
  NOMBRE_DEL_NUEVE,
  NUEVES,
  mismaFechaDeInicio,
  bajadaDelTorneo,
  botonAbierto,
  etiquetaDeLosHoyos,
  nombreDelEventoValido,
  nombreSugeridoDelEvento,
  portadaCompartible,
  type TorneoDeLaPortada,
  nombreEnElEvento,
  pestanasDelEvento,
  seUnePorSuCuenta,
  inscribeElComite,
  ofreceHojaSoyJugador,
  seVeComoEvento,
} from './dos-formatos'

const base: TorneoDeLaPortada = {
  id: 't1', slug: 'ryder', name: 'Ryder', status: 'open',
  formato_juego: 'match_play', format: null, modo_juego: 'neto', hole_count: 9, hoyo_inicio: 1,
}

describe('etiquetaDeLosHoyos', () => {
  it('9 por el 1 = Hoyos 1-9; 9 por el 10 en scramble = Hoyos 10-18; 18 = 18 hoyos', () => {
    expect(etiquetaDeLosHoyos(base)).toBe('Hoyos 1-9')
    expect(etiquetaDeLosHoyos({ hole_count: 9, hoyo_inicio: 10, formato_juego: 'scramble' , format: null })).toBe('Hoyos 10-18')
    expect(etiquetaDeLosHoyos({ hole_count: 18, hoyo_inicio: 10, formato_juego: 'scramble' , format: null })).toBe('18 hoyos')
    expect(etiquetaDeLosHoyos({ hole_count: null, hoyo_inicio: null, formato_juego: null , format: null })).toBe('18 hoyos')
    // Formato resuelto: scramble guardado solo en `format` (formato_juego null) sale por el 10; stroke play no puede.
    expect(etiquetaDeLosHoyos({ hole_count: 9, hoyo_inicio: 10, formato_juego: null, format: 'scramble' })).toBe('Hoyos 10-18')
    expect(etiquetaDeLosHoyos({ hole_count: 9, hoyo_inicio: 10, formato_juego: null, format: 'stroke_play' })).toBe('Hoyos 1-9')
  })
  it('con la jerga de la cancha: Front 9 · Out / Back 9 · In, y un 10 que no se puede jugar dice el Front', () => {
    expect(etiquetaDeLosHoyos(base, 'jerga')).toBe('Front 9 · Out')
    expect(etiquetaDeLosHoyos({ hole_count: 9, hoyo_inicio: 10, formato_juego: 'scramble', format: null }, 'jerga')).toBe('Back 9 · In')
    expect(etiquetaDeLosHoyos({ hole_count: 9, hoyo_inicio: 10, formato_juego: 'match_play', format: null }, 'jerga')).toBe('Front 9 · Out')
    expect(etiquetaDeLosHoyos({ hole_count: 18, hoyo_inicio: 1, formato_juego: null, format: null }, 'jerga')).toBe('18 hoyos')
  })
  it('el nombre de cada nueve sale de la misma tabla que el rótulo', () => {
    expect(NOMBRE_DEL_NUEVE).toEqual({ 1: NUEVES[1].jerga, 10: NUEVES[10].jerga })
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

describe('nombreEnElEvento', () => {
  it('copa: sin el sufijo «<lado> vs <lado>» (ya está en el marcador), en cualquier orden', () => {
    expect(nombreEnElEvento('SIM LB Ryder Junior vs Senior', 'SIM LB Open 2026', ['Junior', 'Senior'])).toBe('Ryder')
    expect(nombreEnElEvento('LB Open — Ryder Senior vs. Junior', 'LB Open', ['Junior', 'Senior'])).toBe('Ryder')
    expect(nombreEnElEvento('Ryder Junior vs Senior', 'LB Open', null)).toBe('Ryder Junior vs Senior')
    // Si el nombre es solo los lados, se queda entero.
    expect(nombreEnElEvento('Junior vs Senior', 'LB Open', ['Junior', 'Senior'])).toBe('Junior vs Senior')
  })

  it('quita el nombre del evento al inicio, con su separador', () => {
    expect(nombreEnElEvento('LB Open 2026 — Ryder', 'LB Open 2026')).toBe('Ryder')
    expect(nombreEnElEvento('lb open 2026 - Padre-Hijo', 'LB Open 2026')).toBe('Padre-Hijo')
    expect(nombreEnElEvento('LB Open: Ryder Junior vs Senior', 'LB Open')).toBe('Ryder Junior vs Senior')
  })
  it('si no lo repite, o queda vacío, o corta una palabra: el nombre completo', () => {
    expect(nombreEnElEvento('Ryder Junior vs Senior', 'LB Open 2026')).toBe('Ryder Junior vs Senior')
    expect(nombreEnElEvento('LB Open', 'LB Open')).toBe('LB Open')
    // Palabra completa: «Opener» no es «Open» (solo se va «LB», que sí comparte).
    expect(nombreEnElEvento('LB Opener Ryder', 'LB Open')).toBe('Opener Ryder')
    // Palabras iniciales compartidas aunque el evento siga distinto (simulación: «SIM LB Open 2026»).
    expect(nombreEnElEvento('SIM LB Padre-Hijo', 'SIM LB Open 2026')).toBe('Padre-Hijo')
    expect(nombreEnElEvento('LB Open — ', 'LB Open')).toBe('LB Open —')
  })
})

describe('pestanasDelEvento', () => {
  it('los dos torneos en el orden de la portada, con el actual marcado', () => {
    const evento = {
      nombre: 'LB Open',
      primero: { id: 'a', slug: 'ryder', name: 'LB Open — Ryder' },
      segundo: { id: 'b', slug: 'ph', name: 'LB Open — Padre-Hijo' },
    }
    expect(pestanasDelEvento(evento, 'b')).toEqual([
      { slug: 'ryder', etiqueta: 'Ryder', actual: false },
      { slug: 'ph', etiqueta: 'Padre-Hijo', actual: true },
    ])
  })
})

describe('inscribeElComite (label «Por jugar» en vez de «Inscripciones abiertas»)', () => {
  it('evento sí → inscribe el comité; suelto → no; sin lectura (null) → se trata como evento', () => {
    expect(inscribeElComite(true)).toBe(true)
    expect(inscribeElComite(false)).toBe(false)
    expect(inscribeElComite(null)).toBe(true)
  })
})

describe('ofreceHojaSoyJugador («Soy jugador» nunca lleva a inscribirse en un evento)', () => {
  it('suelto: siempre; evento: nunca; sin lectura (null): solo si lleva a anotar', () => {
    expect(ofreceHojaSoyJugador({ enEvento: false, puedeAnotar: false })).toBe(true)
    expect(ofreceHojaSoyJugador({ enEvento: false, puedeAnotar: true })).toBe(true)
    expect(ofreceHojaSoyJugador({ enEvento: true, puedeAnotar: false })).toBe(false)
    expect(ofreceHojaSoyJugador({ enEvento: true, puedeAnotar: true })).toBe(false)
    expect(ofreceHojaSoyJugador({ enEvento: null, puedeAnotar: false })).toBe(false)
    expect(ofreceHojaSoyJugador({ enEvento: null, puedeAnotar: true })).toBe(true)
  })
})

describe('seUnePorSuCuenta (código, pestaña «Unirse» e inscribirse en la ficha)', () => {
  it('solo un torneo inscribible que no es parte de un evento', () => {
    expect(seUnePorSuCuenta({ inscribible: true, enEvento: false })).toBe(true)
    expect(seUnePorSuCuenta({ inscribible: true, enEvento: true })).toBe(false)
    expect(seUnePorSuCuenta({ inscribible: false, enEvento: false })).toBe(false)
    expect(seUnePorSuCuenta({ inscribible: false, enEvento: true })).toBe(false)
  })
  it('sin saber si es de un evento (lectura caída) no ofrece unirse: inscribe el comité', () => {
    expect(seUnePorSuCuenta({ inscribible: true, enEvento: null })).toBe(false)
    expect(seUnePorSuCuenta({ inscribible: false, enEvento: null })).toBe(false)
  })
})

describe('seVeComoEvento (neto verde / ámbar y hoja «¿Estás jugando?» en la ficha y el en vivo)', () => {
  it('solo si se sabe que es de un evento; con la lectura caída se ve como torneo suelto', () => {
    expect(seVeComoEvento(true)).toBe(true)
    expect(seVeComoEvento(false)).toBe(false)
    expect(seVeComoEvento(null)).toBe(false)
  })
})
