import { createElement } from 'react'
import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import GlobalFooter, { footerVisible } from './GlobalFooter'

vi.mock('next/navigation', () => ({ usePathname: () => '/' }))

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

describe('GlobalFooter', () => {
  it('leaves room for the fixed bottom nav so it does not cover the footer', () => {
    const { container } = render(createElement(GlobalFooter))
    expect(container.querySelector('footer')?.style.paddingBottom).toBe('var(--bottom-nav-height)')
  })
})
