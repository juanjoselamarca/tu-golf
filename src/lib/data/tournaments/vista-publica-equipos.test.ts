/**
 * Torneo NETO por equipos (camino ronda libre) visto SIN sesión: desde el 28-dic (decisión de Juanjo) se ve lo
 * mismo que con sesión, el ranking neto con el hándicap del equipo. page.tsx arma los standings con `vista.modo`
 * de `vistaDelTorneo` (antes, 08-oct, el anónimo veía solo bruto).
 */
import { describe, it, expect } from 'vitest'
import { vistaDelTorneo, vistaPublica } from './vista-publica'
import { computeScrambleStandings } from '@/golf/leaderboard/team-standings'
import { scrambleResultsToLiveTeams } from '@/app/torneo/[slug]/en-vivo/scrambleTeamsToLive'
import type { ScrambleTeam } from '@/golf/formats'
import { hoyosDesdeElUno } from '@/golf/core/hoyos-jugados'

const HOLES = [
  { numero: 1, par: 4, stroke_index: 1 },
  { numero: 2, par: 4, stroke_index: 2 },
  { numero: 3, par: 4, stroke_index: 3 },
]
// A: bruto 15 con handicap alto (en neto gana). B: bruto 13, handicap 0 (en bruto gana).
const EQUIPOS: ScrambleTeam[] = [
  { id: 'A', nombre: 'Águilas', teamHandicap: 11, scores: { '1': 5, '2': 5, '3': 5 } },
  { id: 'B', nombre: 'Cóndores', teamHandicap: 0, scores: { '1': 4, '2': 5, '3': 4 } },
]
const NOMBRES = { A: ['Ana', 'Aldo'], B: ['Bea', 'Beto'] }

function equiposParaVisor(visorConSesion: boolean | 'torneo') {
  const vista = visorConSesion === 'torneo'
    ? vistaDelTorneo({ caminoRondaLibre: true, modoJuego: 'neto', formatoJuego: 'scramble' })
    : vistaPublica({ visorConSesion, caminoRondaLibre: true, modoJuego: 'neto', formatoJuego: 'scramble' })
  // Exactamente las dos llamadas de page.tsx con `vista.modo`.
  const ordered = computeScrambleStandings(EQUIPOS, HOLES, 12, 'scramble', vista.modo, 'ultimos_hoyos', hoyosDesdeElUno(3))
  return scrambleResultsToLiveTeams(ordered, NOMBRES, vista.modo)
}

describe('equipos de un torneo NETO según el visor', () => {
  it('sin sesión (la vista del torneo): el ranking NETO, igual que con sesión', () => {
    const anonimo = equiposParaVisor('torneo')
    expect(anonimo.map((t) => t.id)).toEqual(['A', 'B'])
    expect(anonimo).toEqual(equiposParaVisor(true))
    expect(anonimo.map((t) => t.gross_total)).toEqual([15, 13])
    expect(JSON.stringify(anonimo)).toMatch(/hcp_equipo/)
  })

  it('control: la vista bruta (la de antes del 28-dic) ordena por bruto — el caso discrimina', () => {
    const teams = equiposParaVisor(false)
    expect(teams.map((t) => t.id)).toEqual(['B', 'A'])
    expect(teams.map((t) => t.team_total)).toEqual([13, 15])
  })
})
