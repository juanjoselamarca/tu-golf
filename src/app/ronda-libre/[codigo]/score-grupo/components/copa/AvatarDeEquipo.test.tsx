import { describe, it, expect, afterEach } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { SCORER_THEME } from '@/components/ronda/scorer-theme'
import { EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import { AvatarDeEquipo } from './AvatarDeEquipo'

afterEach(cleanup)

describe('AvatarDeEquipo', () => {
  it('iniciales con el anillo del color de su equipo, 44 px', () => {
    const { container } = render(<AvatarDeEquipo nombre="Agustín Pérez" lado="A" theme={SCORER_THEME} />)
    const a = container.firstElementChild as HTMLElement
    expect(a.textContent).toBe('AP')
    expect(a.style.border).toContain(EQUIPO_DE_COPA.A.relleno)
    expect(a.style.width).toBe('40px')
    expect(a.getAttribute('aria-hidden')).toBe('true')
  })

  it('sin lado conocido: anillo neutro', () => {
    const { container } = render(<AvatarDeEquipo nombre="Cristián Ross" lado={null} theme={SCORER_THEME} />)
    const a = container.firstElementChild as HTMLElement
    expect(a.style.border).toContain(SCORER_THEME.buttonBorder)
    expect(a.dataset.lado).toBe('ninguno')
  })
})
