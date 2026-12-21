import { describe, it, expect } from 'vitest'
import { componenteDelLeaderboard, varianteDelBorrador } from './componente-del-leaderboard'
import { isTeamFormat } from '@/golf/formats'

describe('componenteDelLeaderboard', () => {
  it('individual: stroke play, stableford, sin formato y desconocido', () => {
    for (const f of ['stroke_play', 'stableford', null, undefined, '', 'otro']) expect(componenteDelLeaderboard(f)).toBe('individual')
  })
  it('equipos: exactamente los formatos de equipo (la ficha reemplazó `isTeamFormat` por esto)', () => {
    for (const f of ['stroke_play', 'stableford', 'match_play', 'best_ball', 'scramble', 'foursome']) {
      expect(componenteDelLeaderboard(f) === 'equipos').toBe(isTeamFormat(f))
      expect(componenteDelLeaderboard(f, { copa: true }) === 'equipos').toBe(isTeamFormat(f))
    }
  })
  it('match play: copa manda; sin copa, uno contra uno por defecto o llaves', () => {
    expect(componenteDelLeaderboard('match_play', { copa: true, bracketMode: 'round_robin' })).toBe('copa')
    expect(componenteDelLeaderboard('match_play')).toBe('uno_contra_uno')
    expect(componenteDelLeaderboard('match_play', { bracketMode: null })).toBe('uno_contra_uno')
    expect(componenteDelLeaderboard('match_play', { bracketMode: 'single_elimination' })).toBe('llaves')
    expect(componenteDelLeaderboard('match_play', { bracketMode: 'round_robin' })).toBe('llaves')
  })
  it('un borrador de match play llega al en vivo como copa (tarjetas de grupo); el resto, sin variante', () => {
    expect(varianteDelBorrador({ format: 'match_play' })).toEqual({ copa: true })
    expect(varianteDelBorrador({ format: 'stableford' })).toEqual({})
  })
})
