import { describe, it, expect } from 'vitest'
import { chipDeFormato, enCanchaDelTorneo, esClasificacionBruta, filasDeLaTarjeta, publicaPuntos, scoreDeLaFila, separarPorTorneo } from './feed-en-vivo'
import { COPY_CHIP_BRUTO, COPY_CLASIFICACION_BRUTA, COPY_SCORE_BRUTO } from '@/lib/vista-publica-copy'

const strokeGross = { formato_juego: 'stroke_play', muestra_puntos: false, clasificacion_bruta: false }
const strokeNeto = { formato_juego: 'stroke_play', muestra_puntos: false, clasificacion_bruta: true }
const stabGross = { formato_juego: 'stableford', muestra_puntos: true, clasificacion_bruta: false }
const stabNeto = { formato_juego: 'stableford', muestra_puntos: false, clasificacion_bruta: true }
const scrambleNeto = { formato_juego: 'scramble', muestra_puntos: false, clasificacion_bruta: true }

describe('feed /en-vivo — chip de formato', () => {
  it('ronda gross: el formato a secas', () => {
    expect(chipDeFormato(strokeGross)).toBe('Stroke Play')
    expect(chipDeFormato(stabGross)).toBe('Stableford')
  })

  it('ronda neto: la modalidad REAL (neto) más "· en gross", porque lo que viaja es la clasificación gross', () => {
    expect(chipDeFormato(strokeNeto)).toBe('Stroke Play Neto · en gross')
    expect(chipDeFormato(stabNeto)).toBe('Stableford Neto · en gross')
    expect(chipDeFormato(scrambleNeto)).toBe('Scramble Neto · en gross')
  })

  it('el chip usa el copy canónico de la vista pública, no un literal suelto', () => {
    expect(chipDeFormato(strokeNeto)).toBe(`Stroke Play Neto · ${COPY_CHIP_BRUTO}`)
    // Misma idea que la cabecera del board ("Clasificación bruta"), en la forma corta que cabe en el chip.
    expect(COPY_CLASIFICACION_BRUTA).toBe('Clasificación gross')
  })
})

describe('feed /en-vivo — score de la fila', () => {
  it('stroke play gross: el vs par sin etiqueta', () => {
    expect(scoreDeLaFila(strokeGross, { vsPar: 7, stablefordPts: null })).toEqual({ etiqueta: null, valor: '+7' })
    expect(scoreDeLaFila(strokeGross, { vsPar: 0, stablefordPts: null })).toEqual({ etiqueta: null, valor: 'E' })
  })

  it('stroke play NETO: el vs par es bruto y lo dice ("Gross +7"); el par también ("Gross E")', () => {
    expect(scoreDeLaFila(strokeNeto, { vsPar: 7, stablefordPts: null })).toEqual({ etiqueta: COPY_SCORE_BRUTO, valor: '+7' })
    expect(scoreDeLaFila(strokeNeto, { vsPar: 0, stablefordPts: null })).toEqual({ etiqueta: 'Gross', valor: 'E' })
    expect(scoreDeLaFila(strokeNeto, { vsPar: -2, stablefordPts: null })).toEqual({ etiqueta: 'Gross', valor: '-2' })
  })

  it('Stableford gross: puntos con unidad, sin etiqueta (no dependen del handicap)', () => {
    expect(scoreDeLaFila(stabGross, { vsPar: 4, stablefordPts: 19 })).toEqual({ etiqueta: null, valor: '19 pts' })
    expect(scoreDeLaFila(stabGross, { vsPar: 4, stablefordPts: 0 })).toEqual({ etiqueta: null, valor: '0 pts' })
  })

  it('Stableford gross sin puntos en la fila (no debería pasar): cae al vs par, nunca a "null pts"', () => {
    expect(scoreDeLaFila(stabGross, { vsPar: 4, stablefordPts: null })).toEqual({ etiqueta: null, valor: '+4' })
  })

  it('Stableford NETO llega sin puntos: golpes brutos y lo dice ("Gross +4")', () => {
    expect(scoreDeLaFila(stabNeto, { vsPar: 4, stablefordPts: null })).toEqual({ etiqueta: 'Gross', valor: '+4' })
    expect(publicaPuntos(stabNeto)).toBe(false)
  })

  it('scramble neto (fila por equipo): "Gross" delante del vs par del equipo', () => {
    expect(scoreDeLaFila(scrambleNeto, { vsPar: -3, stablefordPts: null })).toEqual({ etiqueta: 'Gross', valor: '-3' })
  })
})

describe('feed /en-vivo — respuesta cacheada de antes de `clasificacion_bruta`', () => {
  it('Stableford sin puntos se sigue sabiendo bruto; stroke play sin el campo, no (no hay cómo saberlo)', () => {
    expect(esClasificacionBruta({ formato_juego: 'stableford', muestra_puntos: false })).toBe(true)
    expect(esClasificacionBruta({ formato_juego: 'stableford', muestra_puntos: true })).toBe(false)
    expect(esClasificacionBruta({ formato_juego: 'stroke_play', muestra_puntos: false })).toBe(false)
    expect(chipDeFormato({ formato_juego: 'stableford', muestra_puntos: false })).toBe('Stableford Neto · en gross')
  })

  it('el campo del servidor manda sobre la deducción', () => {
    expect(esClasificacionBruta({ formato_juego: 'stableford', muestra_puntos: false, clasificacion_bruta: false })).toBe(false)
    expect(esClasificacionBruta({ formato_juego: 'stroke_play', clasificacion_bruta: true })).toBe(true)
  })
})

describe('filasDeLaTarjeta — orden y posiciones con empate', () => {
  const j = (nombre: string, vsPar: number, holesCompleted = 9, stablefordPts: number | null = null) =>
    ({ nombre, vsPar, holesCompleted, stablefordPts })
  const ver = (filas: { jugador: { nombre: string }; posicion: string | null }[]) =>
    filas.map((f) => `${f.posicion ?? '—'} ${f.jugador.nombre}`)

  it('el caso que lo destapó: Diego y María en Gross +14 son T2 y T2 (no 2 y 3 por el nombre)', () => {
    const filas = filasDeLaTarjeta(strokeGross, [j('María', 14), j('Pedro', 17), j('Ana', 10), j('Diego', 14)])
    expect(ver(filas)).toEqual(['1 Ana', 'T2 Diego', 'T2 María', '4 Pedro'])
  })

  it('sin hoyos jugados: al final y sin posición; con nadie empezado, nadie tiene posición', () => {
    expect(ver(filasDeLaTarjeta(strokeGross, [j('Zoe', 0, 0), j('Beto', 2)]))).toEqual(['1 Beto', '— Zoe'])
    expect(ver(filasDeLaTarjeta(strokeGross, [j('Beto', 0, 0), j('Ana', 0, 0)]))).toEqual(['— Ana', '— Beto'])
  })

  it('todos empatados: T1 para todos, ordenados por nombre', () => {
    expect(ver(filasDeLaTarjeta(strokeGross, [j('Carla', 3), j('Ana', 3), j('Beto', 3)]))).toEqual(['T1 Ana', 'T1 Beto', 'T1 Carla'])
  })

  it('Stableford con puntos: más puntos primero y empate por puntos (el vs par no cuenta)', () => {
    const stab = { formato_juego: 'stableford', muestra_puntos: true }
    const filas = filasDeLaTarjeta(stab, [j('Ana', 5, 9, 18), j('Beto', 1, 9, 20), j('Carla', 9, 9, 18)])
    expect(ver(filas)).toEqual(['1 Beto', 'T2 Ana', 'T2 Carla'])
  })
})

describe('separarPorTorneo', () => {
  const ronda = (id: string, torneo: { slug: string; nombre: string; formato?: string } | null, inicio: string, totalJugadores = 4, maxHolesCompleted = 0) =>
    ({ id, torneo, formato_juego: 'match_play', course_name: 'C.G. Los Leones', inicio, totalJugadores, maxHolesCompleted })

  it('una copa de 6 matches es UNA tarjeta; las rondas libres siguen sueltas', () => {
    const ryder = { slug: 'lb-ryder', nombre: 'LB Ryder Cup' }
    const rondas = [
      ronda('libre', null, '2026-12-12T12:00:00Z'),
      ...['m1', 'm2', 'm3', 'm4', 'm5', 'm6'].map((id, i) => ronda(id, ryder, `2026-12-12T11:0${i}:00Z`, i < 4 ? 2 : 4)),
    ]
    const { torneos, sueltas } = separarPorTorneo(rondas)
    expect(sueltas.map((r) => r.id)).toEqual(['libre'])
    expect(torneos).toEqual([{
      slug: 'lb-ryder', nombre: 'LB Ryder Cup', formato_juego: 'match_play', course_name: 'C.G. Los Leones',
      enCancha: 6, jugadores: 16, inicio: '2026-12-12T11:00:00Z', empezado: false,
    }])
  })

  it('el formato es el del torneo, no el de su primera tarjeta (un grupo impar de la copa anota en stroke play)', () => {
    const ryder = { slug: 'lb-ryder', nombre: 'LB Ryder Cup', formato: 'match_play' }
    const impar = { ...ronda('g7', ryder, 'x', 3), formato_juego: 'stroke_play' }
    expect(separarPorTorneo([impar, ronda('m1', ryder, 'x')]).torneos[0].formato_juego).toBe('match_play')
  })

  it('empezado en cuanto un match jugó un hoyo', () => {
    const ryder = { slug: 'lb-ryder', nombre: 'LB Ryder Cup' }
    const { torneos } = separarPorTorneo([ronda('m1', ryder, 'x', 2, 0), ronda('m2', ryder, 'x', 2, 3)])
    expect(torneos[0].empezado).toBe(true)
  })

  it('dos torneos del mismo evento son dos tarjetas, en el orden del feed', () => {
    const { torneos } = separarPorTorneo([
      ronda('a', { slug: 'ph', nombre: 'Padre e Hijo' }, '2026-12-12T13:00:00Z'),
      ronda('b', { slug: 'ryder', nombre: 'Ryder' }, '2026-12-12T11:00:00Z'),
      ronda('c', { slug: 'ph', nombre: 'Padre e Hijo' }, '2026-12-12T12:00:00Z'),
    ])
    expect(torneos.map((t) => [t.slug, t.enCancha])).toEqual([['ph', 2], ['ryder', 1]])
  })
})

describe('enCanchaDelTorneo', () => {
  it('matches en match play, grupos en el resto, con singular', () => {
    expect(enCanchaDelTorneo({ formato_juego: 'match_play', enCancha: 6 })).toBe('6 matches en cancha')
    expect(enCanchaDelTorneo({ formato_juego: 'match_play', enCancha: 1 })).toBe('1 match en cancha')
    expect(enCanchaDelTorneo({ formato_juego: 'scramble', enCancha: 8 })).toBe('8 grupos en cancha')
    expect(enCanchaDelTorneo({ formato_juego: 'stroke_play', enCancha: 1 })).toBe('1 grupo en cancha')
    expect(enCanchaDelTorneo({ formato_juego: 'match_play', enCancha: 6, empezado: false })).toBe('6 matches')
  })
})
