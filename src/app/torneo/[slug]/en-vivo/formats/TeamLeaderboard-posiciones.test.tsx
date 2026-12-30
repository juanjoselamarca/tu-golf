import { describe, it, expect, afterEach } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import TeamLeaderboard from './TeamLeaderboard'
import type { LiveTeam } from '../types'
import { rankTeamsWithCountback } from '@/golf/leaderboard/team-tiebreak'

const t = (id: string, vs_par: number, thru: number, clave_empate?: string | null): LiveTeam => ({
  id, name: id, players: [], team_scores_per_hole: [], team_total: 0, vs_par, thru, clave_empate,
})
const filas = () =>
  Array.from(document.querySelectorAll('tbody tr')).map((tr) => {
    const celdas = tr.querySelectorAll('td')
    return `${celdas[0]?.textContent} ${celdas[1]?.textContent}`
  })

afterEach(cleanup)

describe('TeamLeaderboard del torneo en vivo — posiciones con empate', () => {
  it('respeta el orden del motor y su clave: mismo vs par en cancha = T2/T2; el que no salió, —', () => {
    render(<TeamLeaderboard holeCount={18} teams={[
      t('A', -1, 9, '0#0'), t('C', 1, 12, '1#0'), t('B', 1, 9, '1#0'), t('D', 3, 9, '2#0'), t('Sin salir', 0, 0, null),
    ]} />)
    expect(filas()).toEqual(['1 A', 'T2 C', 'T2 B', '4 D', '— Sin salir'])
  })

  it('scramble cerrado, dos equipos empatados que separa el countback: 1 y 2, igual que el podio', () => {
    const hoyosA = [4, 4, 4, 4, 4, 4, 3, 3, 3]
    const hoyosB = [3, 3, 3, 4, 4, 4, 4, 4, 4]
    const motor = rankTeamsWithCountback(
      [{ id: 'B', vs: -3, hoyos: hoyosB }, { id: 'A', vs: -3, hoyos: hoyosA }],
      { mode: 'lower_wins', desempate: 'ultimos_hoyos', identidad: (t) => ({ nombre: t.id, id: t.id }), primaryScore: (x) => x.vs, holeScores: (x) => x.hoyos, holesPlayed: (x) => x.hoyos.length },
    )
    render(<TeamLeaderboard holeCount={9} teams={motor.map((m) => t(m.id, m.vs, 9, m.claveEmpate))} />)
    expect(filas()).toEqual(['1 A', '2 B'])
  })

  it('respuesta cacheada sin clave_empate: cae a comparar vs par', () => {
    render(<TeamLeaderboard holeCount={18} teams={[t('A', -1, 9), t('C', 1, 12), t('B', 1, 9), t('Sin salir', 0, 0)]} />)
    expect(filas()).toEqual(['1 A', 'T2 C', 'T2 B', '— Sin salir'])
  })
})

describe('TeamLeaderboard — la tabla dice cómo se desempata (UX LB P1)', () => {
  const linea = () => document.querySelector('table + p')?.textContent ?? null
  it('dos parejas con el mismo neto en posiciones distintas (countback): la línea, con los segmentos del motor (9 hoyos)', () => {
    const hoyosA = [4, 4, 4, 4, 4, 4, 3, 3, 3]
    const hoyosB = [3, 3, 3, 4, 4, 4, 4, 4, 4]
    const motor = rankTeamsWithCountback(
      [{ id: 'B', vs: -3, hoyos: hoyosB }, { id: 'A', vs: -3, hoyos: hoyosA }],
      { mode: 'lower_wins', desempate: 'ultimos_hoyos', identidad: (t) => ({ nombre: t.id, id: t.id }), primaryScore: (x) => x.vs, holeScores: (x) => x.hoyos, holesPlayed: (x) => x.hoyos.length },
    )
    render(<TeamLeaderboard holeCount={9} teams={motor.map((m) => ({ ...t(m.id, m.vs, 9, m.claveEmpate), modo: 'neto' as const }))} />)
    expect(filas()).toEqual(['1 A', '2 B'])
    expect(linea()).toBe('Empate en neto: desempata el neto de los últimos 6 y 3 hoyos de la tarjeta, después el del último y luego hoyo a hoyo desde el primero. Los golpes se restan hoyo a hoyo por stroke index.')
  })
  it('sin empates, o empate en cancha que comparte la posición (T2): no hay línea', () => {
    render(<TeamLeaderboard holeCount={18} teams={[t('A', -1, 9, '0#0'), t('C', 1, 12, '1#0'), t('B', 1, 9, '1#0')]} />)
    expect(filas()).toEqual(['1 A', 'T2 C', 'T2 B'])
    expect(linea()).toBeNull()
    cleanup()
    render(<TeamLeaderboard holeCount={9} teams={[t('A', -2, 9, '0#0'), t('B', 1, 9, '1#0')]} />)
    expect(linea()).toBeNull()
  })
  it('equipos que no salieron (sin hoyos) no cuentan como empate', () => {
    render(<TeamLeaderboard holeCount={9} teams={[t('A', -1, 9, '0#0'), t('X', 0, 0, null), t('Y', 0, 0, null)]} />)
    expect(linea()).toBeNull()
  })
})
