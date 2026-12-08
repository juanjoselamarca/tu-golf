import { describe, expect, it } from 'vitest'
import { footerVisible } from './GlobalFooter'

describe('footerVisible', () => {
  it('shows on the public entry and legal pages', () => {
    for (const path of ['/', '/login', '/register', '/register/', '/recuperar', '/terminos', '/privacidad', '/reembolsos']) {
      expect(footerVisible(path), path).toBe(true)
    }
  })

  it('hides inside the app, the scorers and the coach chat included', () => {
    for (const path of [
      '/dashboard', '/perfil', '/en-vivo', '/planes', '/coach/sesion/abc',
      '/torneo/copa-leones/leaderboard', '/torneo/copa-leones/score',
      '/ronda-libre/2T2C4B', '/ronda-libre/2T2C4B/score-grupo', '/login-extra',
    ]) {
      expect(footerVisible(path), path).toBe(false)
    }
  })
})
