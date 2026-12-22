import { describe, it, expect } from 'vitest'
import { componenteDelLeaderboard, torneoConLlave, varianteDelBorrador } from './componente-del-leaderboard'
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
  it('match play: la llave manda (también sobre la copa); si no, copa o uno contra uno', () => {
    expect(componenteDelLeaderboard('match_play', { copa: true, bracketMode: 'single_elimination' })).toBe('llave')
    expect(componenteDelLeaderboard('match_play', { bracketMode: 'single_elimination' })).toBe('llave')
    expect(componenteDelLeaderboard('match_play', { copa: true })).toBe('copa')
    expect(componenteDelLeaderboard('match_play', { copa: true, bracketMode: 'one_vs_one' })).toBe('copa')
    expect(componenteDelLeaderboard('match_play')).toBe('uno_contra_uno')
    expect(componenteDelLeaderboard('match_play', { bracketMode: null })).toBe('uno_contra_uno')
    expect(componenteDelLeaderboard('match_play', { bracketMode: 'one_vs_one' })).toBe('uno_contra_uno')
  })
  it('la llave es solo del match play', () => {
    expect(componenteDelLeaderboard('stableford', { bracketMode: 'single_elimination' })).toBe('individual')
    expect(componenteDelLeaderboard('best_ball', { bracketMode: 'single_elimination' })).toBe('equipos')
  })
  it('un borrador de match play llega al en vivo como copa (tarjetas de grupo); el resto, sin variante', () => {
    expect(varianteDelBorrador({ format: 'match_play' })).toEqual({ copa: true })
    expect(varianteDelBorrador({ format: 'stableford' })).toEqual({})
  })
  it('con las llaves apagadas, un borrador con llave también se ve como copa (modo efectivo)', () => {
    expect(varianteDelBorrador({ format: 'match_play', match_play_config: { bracket_mode: 'single_elimination' } as never })).toEqual({ copa: true })
  })
})

describe('torneoConLlave: un solo predicado para el servidor (arma la llave) y el cliente (la pinta)', () => {
  it('match play con bracket_mode de llave, y nada más', () => {
    expect(torneoConLlave('match_play', 'single_elimination')).toBe(true)
    expect(torneoConLlave('match_play', 'one_vs_one')).toBe(false)
    expect(torneoConLlave('match_play', null)).toBe(false)
    expect(torneoConLlave('stroke_play', 'single_elimination')).toBe(false)
    expect(torneoConLlave(null, 'single_elimination')).toBe(false)
  })
  it('el componente del leaderboard decide con el mismo predicado', () => {
    for (const [f, m] of [['match_play', 'single_elimination'], ['match_play', 'one_vs_one'], ['stroke_play', 'single_elimination']] as const) {
      expect(componenteDelLeaderboard(f, { bracketMode: m }) === 'llave').toBe(torneoConLlave(f, m))
    }
  })
})
