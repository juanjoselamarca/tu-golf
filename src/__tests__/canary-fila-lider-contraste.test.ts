/**
 * Canario — la fila del líder de los tableros (`--leader-row-bg`, diseño v26 · TableroPH) existe en los dos temas y
 * todo el texto que va encima pasa AA 4.5:1 (neto 17px bold, gross, thru, posición y nombre). Antes el token no
 * estaba declarado: la fila no se resaltaba y nadie medía el verde / ámbar del neto sobre ella.
 */
import { describe, expect, it } from 'vitest'
import { bloqueDeTema, compositar, contraste, cuerpoDeBloque, parse, token } from './helpers/tokens-css'

const TEXTOS_SOBRE_LA_FILA = ['--status-live-fg', '--score-bogey-fg', '--text', '--text-2', '--text-3', '--brand-on-bg']

describe('canario: fila del líder con contraste AA', () => {
  it('--leader-row-bg y --score-bogey-fg están declarados en :root (no dependen de [data-theme])', () => {
    const root = cuerpoDeBloque(':root')
    expect(token(root, '--leader-row-bg')).toBeTruthy()
    expect(token(root, '--score-bogey-fg')).toBeTruthy()
  })

  it.each(['light', 'dark'] as const)('cada texto sobre la fila del líder pasa 4.5:1 en tema %s', (tema) => {
    const bloque = bloqueDeTema(tema)
    const fondo = compositar(parse(token(bloque, '--leader-row-bg')), parse(token(bloque, '--bg-surface')))
    for (const nombre of TEXTOS_SOBRE_LA_FILA) {
      const ratio = contraste(parse(token(bloque, nombre)), fondo)
      expect(ratio, `tema ${tema}: ${nombre} sobre --leader-row-bg = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5)
    }
  })
})
