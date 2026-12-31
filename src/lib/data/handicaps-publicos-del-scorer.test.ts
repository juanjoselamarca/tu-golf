// Scorer sin sesión: los hándicaps que toma de la respuesta pública `/live` (decisión 28-dic: el espectador ve todo).
import { describe, it, expect } from 'vitest'
import { handicapsPublicosDelScorer, esNoCoincide, mismaTarjeta } from './ronda-libre-scorer'
import { SIN_INDICE, type loadRondaLibre } from './ronda-libre-live-api'

const conPerfil = { id: 'p1', user_id: 'u1', handicap: null, handicap_de_inscripcion: false }
const sinIndice = { id: 'p2', user_id: 'u2', handicap: null, handicap_de_inscripcion: false }
const invitado = { id: 'p3', user_id: null, handicap: 18.2, handicap_de_inscripcion: false }
const ronda = (formato_juego = 'stroke_play', jugadores = [conPerfil, sinIndice, invitado], extra: Record<string, unknown> = {}) => ({
  codigo: 'ABC123', course_id: 'c1', tees: 'azul', holes: 18, hoyo_inicio: 1, recorridos: null, hcp_pct: 100,
  modo_juego: 'neto', formato_juego, ronda_libre_jugadores: jugadores, ...extra,
}) as unknown as Parameters<typeof handicapsPublicosDelScorer>[0]

/** `/live` ya armado de la misma ronda: course handicap de todos (el sin índice, con el de índice 0) y `sinIndice`. */
const respuesta = (extra: Record<string, unknown> = {}, deLaRonda = ronda()) => (async () => ({
  status: 'ok',
  // El CDN la entrega con los jugadores en otro orden: no es otra ronda.
  ronda: { ...deLaRonda, ronda_libre_jugadores: [...deLaRonda.ronda_libre_jugadores].reverse() },
  courseHcpMap: { p1: 9, p2: 2, p3: 19 },
  displayHcpMap: { p1: 10, p3: 20 },
  sinIndice: ['p2'],
  vista: { soloBruto: false },
  ...extra,
})) as unknown as typeof loadRondaLibre

/** El resultado cuando hay neto (falla el test si no lo hay). */
const conNeto = (h: Awaited<ReturnType<typeof handicapsPublicosDelScorer>>) => {
  if (!h || esNoCoincide(h)) throw new Error(`sin neto: ${String(h)}`)
  return h
}

describe('handicapsPublicosDelScorer', () => {
  it('stroke play neto: toma lo que puntúa de `/live`; quien no tiene índice juega con 0 golpes', async () => {
    const h = conNeto(await handicapsPublicosDelScorer(ronda('stroke_play'), respuesta()))
    expect(h.hcpMap).toEqual({ p1: 9, p2: 0, p3: 19 })
    // El HCP de la columna: el del perfil (leído en el servidor) se ve; el sin índice dice «sin índice», no se oculta.
    expect(h.hcpAMostrar('p1')).toBe(10)
    expect(h.hcpAMostrar('p2')).toBe(SIN_INDICE)
    expect(h.hcpAMostrar('p3')).toBe(20)
  })
  it('match play neto: el sin índice queda como lo puntúa la ronda (solo neto individual va con 0)', async () => {
    const r = ronda('match_play', [conPerfil, sinIndice])
    const h = conNeto(await handicapsPublicosDelScorer(r, respuesta({}, r)))
    expect(h.hcpMap).toEqual({ p1: 9, p2: 2 })
  })
  it('el servidor no pudo armar el neto (`vista.soloBruto`) → null: el scorer queda en bruto y relee', async () => {
    // Con el mapa completo: es la guarda que evita puntuar con el hándicap de índice 0 de los de perfil.
    expect(await handicapsPublicosDelScorer(ronda('stroke_play'), respuesta({ vista: { soloBruto: true } }))).toBeNull()
  })
  it('sin señal, 503 o ronda no encontrada → null, nunca 0 golpes', async () => {
    for (const status of ['transient', 'error', 'not_found']) {
      expect(await handicapsPublicosDelScorer(ronda('stroke_play'), (async () => ({ status })) as unknown as typeof loadRondaLibre)).toBeNull()
    }
  })
  // El CDN guarda `/live` hasta ~40 s: el creador pudo corregir algo en el tee del 1 (Fable PR2 P1).
  it('respuesta armada con otros insumos que la ronda recién leída → no coincide (con la respuesta, para compararla con la ronda releída)', async () => {
    const cambios: Array<[string, ReturnType<typeof ronda>]> = [
      ['hándicap tipeado', ronda('stroke_play', [conPerfil, sinIndice, { ...invitado, handicap: 17.1 }])],
      ['tee de un jugador', ronda('stroke_play', [conPerfil, sinIndice, { ...invitado, tees: 'blanco' } as typeof invitado])],
      ['% de la ronda', ronda('stroke_play', undefined, { hcp_pct: 90 })],
      ['tee de la ronda', ronda('stroke_play', undefined, { tees: 'blanco' })],
      ['jugador recién agregado', ronda('stroke_play', [conPerfil, sinIndice])],
      ['fila reclamada por una cuenta', ronda('stroke_play', [conPerfil, sinIndice, { ...invitado, user_id: 'u3' } as unknown as typeof invitado])],
      ['HCP de la inscripción', ronda('stroke_play', [conPerfil, sinIndice, { ...invitado, handicap_de_inscripcion: true }])],
      ['9 hoyos', ronda('stroke_play', undefined, { holes: 9 })],
      ['parte en el 10', ronda('stroke_play', undefined, { hoyo_inicio: 10 })],
      ['recorridos', ronda('stroke_play', undefined, { recorridos: ['r2', 'r1'] })],
      ['otra cancha', ronda('stroke_play', undefined, { course_id: 'c2' })],
      ['modo de juego', ronda('stroke_play', undefined, { modo_juego: 'gross' })],
      ['formato', ronda('match_play')],
    ]
    for (const [cambio, anterior] of cambios) {
      const h = await handicapsPublicosDelScorer(ronda('stroke_play'), respuesta({}, anterior))
      expect(esNoCoincide(h), cambio).toBe(true)
      if (esNoCoincide(h)) expect(h.respuesta.status, cambio).toBe('ok')
    }
  })
  it('un campo ausente en un lado y null en el otro es el mismo insumo (no deja el scorer en bruto para siempre)', async () => {
    const local = ronda('stroke_play', [conPerfil, sinIndice, invitado], { recorridos: undefined })
    const publica = ronda('stroke_play', [conPerfil, sinIndice, { ...invitado, tees: null } as typeof invitado], { recorridos: null })
    expect(conNeto(await handicapsPublicosDelScorer(local, respuesta({}, publica))).hcpMap).toEqual({ p1: 9, p2: 0, p3: 19 })
  })

})

describe('mismaTarjeta', () => {
  const base = ronda('stroke_play')
  it('hándicap, % o una cuenta que reclama su fila no cambian la tarjeta', () => {
    expect(mismaTarjeta(base, ronda('stroke_play', [conPerfil, sinIndice, { ...invitado, handicap: 3 }], { hcp_pct: 85 }))).toBe(true)
    expect(mismaTarjeta(base, ronda('stroke_play', [conPerfil, sinIndice, { ...invitado, user_id: 'u3' } as unknown as typeof invitado]))).toBe(true)
  })
  it('hoyos, inicio, recorridos, cancha, tees, formato o jugadores sí', () => {
    const cambios: Array<[string, ReturnType<typeof ronda>]> = [
      ['9 hoyos', ronda('stroke_play', undefined, { holes: 9 })],
      ['parte en el 10', ronda('stroke_play', undefined, { hoyo_inicio: 10 })],
      ['recorridos', ronda('stroke_play', undefined, { recorridos: ['r2'] })],
      ['otra cancha', ronda('stroke_play', undefined, { course_id: 'c2' })],
      ['tee de la ronda', ronda('stroke_play', undefined, { tees: 'blanco' })],
      ['tee de un jugador', ronda('stroke_play', [conPerfil, sinIndice, { ...invitado, tees: 'rojo' } as typeof invitado])],
      ['formato', ronda('match_play')],
      ['modo', ronda('stroke_play', undefined, { modo_juego: 'gross' })],
      ['un jugador menos', ronda('stroke_play', [conPerfil, sinIndice])],
    ]
    for (const [cambio, otra] of cambios) expect(mismaTarjeta(base, otra), cambio).toBe(false)
  })
})
