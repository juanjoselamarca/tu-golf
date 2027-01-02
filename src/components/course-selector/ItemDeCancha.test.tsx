// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import type { MergedCourse } from './catalogo'
import { ItemDeCancha } from './ItemDeCancha'

const cancha = (clubName: string, displayName: string) => ({
  clubName, displayName, clubId: 1, parTotal: 72, verified: true, fuente: 'fedegolf', loops: [],
} as unknown as MergedCourse)
const texto = (c: MergedCourse, props: { conNombreOficial?: boolean; showClub?: boolean } = {}) =>
  render(<ItemDeCancha course={c} fav={false} onElegir={vi.fn()} onFavorito={vi.fn()} {...props} />).container.textContent
afterEach(cleanup)

describe('ItemDeCancha — el nombre', () => {
  it('por defecto, el recorrido y su club aparte (torneos y la pantalla de siempre)', () => {
    expect(texto(cancha('C.G. Los Leones', 'Los Leones'))).toBe('Los LeonesC.G. Los LeonesPar 72')
  })

  it('con el nombre oficial, el club una sola vez y completo; el recorrido, si no lo repite', () => {
    expect(texto(cancha('C.G. Los Leones', 'Los Leones'), { conNombreOficial: true })).toBe('C.G. Los LeonesPar 72')
    expect(texto(cancha('Club de Golf La Dehesa', 'Norte'), { conNombreOficial: true })).toBe('C.G. La Dehesa (Norte)Par 72')
  })

  it('dentro de su club sigue siendo solo el recorrido', () => {
    expect(texto(cancha('C.G. La Dehesa', 'Norte'), { conNombreOficial: true, showClub: false })).toBe('NortePar 72')
  })
})
