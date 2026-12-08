import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')

describe('--navbar-height', () => {
  // Navbar.tsx is protected and cannot read the CSS variable: this ties the mirror to the real height so the sticky
  // headers of /en-vivo, the Timba and the coach do not end up under the bar.
  it('matches the height of the top <nav> in Navbar', () => {
    const navbar = read('src/components/Navbar.tsx')
    const topNav = navbar.slice(navbar.indexOf('data-navbar="top"'))
    const height = topNav.slice(0, 400).match(/height: '([^']+)'/)?.[1]
    expect(height).toBeTruthy()
    expect(read('src/app/globals.css')).toContain(`--navbar-height: ${height};`)
  })
})
