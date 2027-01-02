import { describe, it, expect } from 'vitest'
import { copaDeEjemplo, equiposDeEjemplo, jugadoresDeEjemplo, llaveDeEjemplo, matchesDeEjemplo, HOYOS_DEL_EJEMPLO } from './datos-de-ejemplo'

const PAR = 72

describe('datos de ejemplo — 12 «Jugador N», números que cuadran', () => {
  it('individual neto: 12 jugadores, neto = gross − hándicap, vs par del neto, todos terminados', () => {
    const js = jugadoresDeEjemplo('stroke_play', 'neto', 'empate')
    expect(js).toHaveLength(12)
    expect(new Set(js.map((j) => j.name)).size).toBe(12)
    for (const j of js) {
      expect(j.name).toMatch(/^Jugador \d+$/)
      expect(j.scores_per_hole.reduce((a, b) => a + b, 0)).toBe(j.gross_total)
      expect(Number.isInteger(j.handicap_index)).toBe(true)
      expect(j.net_total).toBe(j.gross_total - j.handicap_index!)
      expect(j.vs_par).toBe(j.net_total! - PAR)
      expect(j.thru).toBe(HOYOS_DEL_EJEMPLO)
    }
    const vs = js.map((j) => j.vs_par)
    expect(vs).toEqual([...vs].sort((a, b) => a - b))
  })
  it('gross: sin neto y vs par del gross', () => {
    for (const j of jugadoresDeEjemplo('stroke_play', 'gross', 'empate')) {
      expect(j.net_total).toBeUndefined()
      expect(j.vs_par).toBe(j.gross_total - PAR)
    }
  })
  it('stableford: puntos verosímiles y ordenados de más a menos', () => {
    const js = jugadoresDeEjemplo('stableford', 'neto', 'empate')
    const pts = js.map((j) => j.points_total!)
    expect(pts).toEqual([...pts].sort((a, b) => b - a))
    for (const p of pts) { expect(p).toBeGreaterThanOrEqual(25); expect(p).toBeLessThanOrEqual(42) }
  })
  it('equipos: 6 parejas, neto = gross − golpes recibidos', () => {
    for (const f of ['best_ball', 'scramble', 'foursome'] as const) {
      const ts = equiposDeEjemplo(f, 'neto', 'empate')
      expect(ts).toHaveLength(6)
      expect(new Set(ts.flatMap((t) => t.players.map((p) => p.name))).size).toBe(12)
      for (const t of ts) {
        expect(t.vs_par).toBe(t.gross_vs_par! - t.golpes_jugados!)
        expect(t.gross_total).toBe(t.hoyos!.reduce((a, h) => a + (h.gross ?? 0), 0))
        if (f !== 'best_ball') expect(typeof t.hcp_equipo).toBe('number')
      }
    }
  })
  it('copa: los 6 matches del mockup y 3½ a 2½ de 6', () => {
    const c = copaDeEjemplo('neto', ['Team Jr.', 'Team Sr.'])
    expect(c.matches.map((m) => m.marcador)).toEqual(['2&1', 'AS', '3&2', '1 UP', '2&1', '2&1'])
    expect(c.matches.every((m) => m.estado === 'cerrado')).toBe(true)
    expect(c.marcador?.puntosEnJuego).toBe(6)
    const ladoJr = c.lados!.A.nombre === 'Team Jr.' ? 'A' : 'B'
    expect(c.marcador!.oficial[ladoJr]).toBe(3.5)
    expect(c.marcador!.decidida).toBe(ladoJr)
  })
  it('copa en gross da el mismo resultado', () => {
    expect(copaDeEjemplo('gross', ['A', 'B']).matches.map((m) => m.marcador)).toEqual(['2&1', 'AS', '3&2', '1 UP', '2&1', '2&1'])
  })
  it('uno contra uno: los mismos matches, sin equipos ni marcador', () => {
    const c = copaDeEjemplo('neto', null)
    expect(c.lados).toBeNull()
    expect(c.marcador).toBeNull()
    expect(c.matches.every((m) => m.a.lado === null && m.b.lado === null)).toBe(true)
    expect(matchesDeEjemplo('neto').map((m) => m.result)).toEqual(['2&1', 'AS', '3&2', '1 UP', '2&1', '2&1'])
  })

  // Cotas de verosimilitud por formato (revisión Fable PR 5: el scramble saturaba en −18 con cuatro empatados arriba).
  // Neto contra el par en 18 hoyos; la punta nunca empatada, que «Empate en neto» no rotule al ganador del ejemplo.
  const COTAS = {
    stroke_play: [-4, 8], best_ball: [-8, 2], scramble: [-8, -2], foursome: [0, 14],
  } as const
  it.each(Object.entries(COTAS))('%s neto: entre %j, sin empate en la punta', (format, [min, max]) => {
    const filas: Array<{ vs_par: number }> = format === 'stroke_play'
      ? jugadoresDeEjemplo('stroke_play', 'neto', 'empate')
      : equiposDeEjemplo(format as 'best_ball' | 'scramble' | 'foursome', 'neto', 'empate')
    for (const f of filas) {
      expect(f.vs_par).toBeGreaterThanOrEqual(min)
      expect(f.vs_par).toBeLessThanOrEqual(max)
    }
    expect(filas[0].vs_par).toBeLessThan(filas[1].vs_par)
  })
  it('stableford neto: la punta sin empate', () => {
    const j = jugadoresDeEjemplo('stableford', 'neto', 'empate')
    expect(j[0].points_total!).toBeGreaterThan(j[1].points_total!)
  })
})

describe('llave de ejemplo (armarLlave, sin resultados inventados)', () => {
  it('12 jugadores en un cuadro de 16: 4 rondas con su nombre, 4 byes a los mejores, el resto sin empezar', () => {
    const llave = llaveDeEjemplo()
    expect(llave.tamano).toBe(16)
    expect(llave.campeon).toBeNull()
    expect(llave.rondas.map((r) => r.nombre)).toEqual(['Octavos', 'Cuartos', 'Semifinal', 'Final'])
    const primera = llave.rondas[0].cruces
    expect(primera).toHaveLength(8)
    const byes = primera.filter((c) => c.estado === 'bye')
    expect(byes.map((c) => c.ganador).sort()).toEqual(['ejemplo-1', 'ejemplo-2', 'ejemplo-3', 'ejemplo-4'])
    expect(primera.filter((c) => c.estado === 'sin_empezar')).toHaveLength(4)
    // Nada decidido fuera de los byes: ni un resultado ni un match inventado.
    for (const r of llave.rondas) for (const c of r.cruces) {
      expect(c.resultado).toBeNull()
      expect(c.match).toBeNull()
      if (c.decision !== 'bye') expect(c.ganador).toBeNull()
    }
    expect(primera.flatMap((c) => [c.a, c.b]).filter(Boolean).every((j) => /^Jugador \d+$/.test(j!.nombre))).toBe(true)
  })

  it('determinista: dos llamadas, la misma llave', () => {
    expect(llaveDeEjemplo()).toEqual(llaveDeEjemplo())
  })
})

describe('«Si hay empate» en el ejemplo', () => {
  const claves = (filas: readonly { clave_empate?: string | null }[]) => new Set(filas.map((f) => f.clave_empate)).size
  it('queda empate: los del mismo resultado comparten clave; al desempatar, ninguno', () => {
    const tabla = jugadoresDeEjemplo('stroke_play', 'neto', 'empate')
    expect(claves(tabla)).toBe(new Set(tabla.map((p) => p.vs_par)).size)
    expect(claves(tabla)).toBeLessThan(tabla.length) // el ejemplo sí tiene empatados
    expect(claves(jugadoresDeEjemplo('stroke_play', 'neto', 'ultimos_hoyos'))).toBe(tabla.length)
    const equipos = equiposDeEjemplo('best_ball', 'neto', 'empate')
    expect(claves(equipos)).toBe(new Set(equipos.map((t) => t.vs_par)).size)
    expect(claves(equiposDeEjemplo('best_ball', 'neto', 'ultimos_hoyos'))).toBe(equipos.length)
  })
})
