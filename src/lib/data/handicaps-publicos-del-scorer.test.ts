// Scorer sin sesión: los hándicaps que toma de la respuesta pública `/live` (decisión 28-dic: el espectador ve todo).
import { describe, it, expect } from 'vitest'
import { handicapsPublicosDelScorer } from './ronda-libre-scorer'
import { SIN_INDICE, type loadRondaLibre } from './ronda-libre-live-api'

const conPerfil = { id: 'p1', user_id: 'u1', handicap: null, handicap_de_inscripcion: false }
const sinIndice = { id: 'p2', user_id: 'u2', handicap: null, handicap_de_inscripcion: false }
const invitado = { id: 'p3', user_id: null, handicap: 18.2, handicap_de_inscripcion: false }
const ronda = (formato_juego: string, jugadores = [conPerfil, sinIndice, invitado]) => ({
  codigo: 'ABC123', modo_juego: 'neto', formato_juego, ronda_libre_jugadores: jugadores,
}) as unknown as Parameters<typeof handicapsPublicosDelScorer>[0]

/** `/live` ya armado: course handicap de todos (el sin índice, con el de índice 0) y `sinIndice`. */
const respuesta = (extra: Record<string, unknown> = {}) => (async () => ({
  status: 'ok',
  courseHcpMap: { p1: 9, p2: 2, p3: 19 },
  displayHcpMap: { p1: 10, p3: 20 },
  sinIndice: ['p2'],
  vista: { soloBruto: false },
  ...extra,
})) as unknown as typeof loadRondaLibre

describe('handicapsPublicosDelScorer', () => {
  it('stroke play neto: toma lo que puntúa de `/live`; quien no tiene índice juega con 0 golpes', async () => {
    const h = await handicapsPublicosDelScorer(ronda('stroke_play'), respuesta())
    expect(h?.hcpMap).toEqual({ p1: 9, p2: 0, p3: 19 })
    // El HCP de la columna: el del perfil (leído en el servidor) se ve; el sin índice dice «sin índice», no se oculta.
    expect(h?.hcpAMostrar('p1')).toBe(10)
    expect(h?.hcpAMostrar('p2')).toBe(SIN_INDICE)
    expect(h?.hcpAMostrar('p3')).toBe(20)
  })
  it('match play neto: el sin índice queda como lo puntúa la ronda (solo neto individual va con 0)', async () => {
    const h = await handicapsPublicosDelScorer(ronda('match_play', [conPerfil, sinIndice]), respuesta())
    expect(h?.hcpMap).toEqual({ p1: 9, p2: 2 })
  })
  it('el servidor no pudo armar el neto (`vista.soloBruto`) → null: el scorer queda en bruto y relee', async () => {
    expect(await handicapsPublicosDelScorer(ronda('stroke_play'), respuesta({ vista: { soloBruto: true }, courseHcpMap: {} }))).toBeNull()
  })
  it('sin señal, 503 o ronda no encontrada → null, nunca 0 golpes', async () => {
    for (const status of ['transient', 'error', 'not_found']) {
      expect(await handicapsPublicosDelScorer(ronda('stroke_play'), (async () => ({ status })) as unknown as typeof loadRondaLibre)).toBeNull()
    }
  })
  it('respuesta del CDN sin un jugador de la tarjeta (recién agregado) → null: no lo puntúa con 0', async () => {
    expect(await handicapsPublicosDelScorer(ronda('stroke_play'), respuesta({ courseHcpMap: { p1: 9, p2: 2 } }))).toBeNull()
  })
})
