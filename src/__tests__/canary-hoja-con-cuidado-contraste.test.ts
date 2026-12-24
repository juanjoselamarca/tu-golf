/**
 * Canario — el botón «Cerrar sin terminar» de la hoja de Finalizar (`conCuidado`, Fable v3 P2-4) pasa AA.
 *
 * El botón es `estiloBotonDeHoja(false)` (fondo transparente) con `--error-fg`, sobre el panel de `HojaDelScorer`
 * (`--bg-surface`). Dos mitades: la estructura (si el fondo deja de ser transparente o el panel cambia de token, el
 * cálculo de abajo ya no mide lo que se ve) y el contraste real en claro y oscuro.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { bloqueDeTema, contraste, parse, token } from './helpers/tokens-css'

const raiz = join(__dirname, '..', '..')
const leer = (rel: string) => readFileSync(join(raiz, rel), 'utf8')

describe('canario: botón con cuidado de la hoja de Finalizar', () => {
  it('es el botón transparente con --error-fg sobre el panel --bg-surface', () => {
    const hoja = leer('src/components/ronda/ConfirmarFinalizarHoja.tsx')
    expect(hoja).toMatch(/\.\.\.estiloBotonDeHoja\(false\),\s*color:\s*'var\(--error-fg\)'/)
    const panel = leer('src/components/ronda/HojaDelScorer.tsx')
    expect(panel).toMatch(/background:\s*principal\s*\?\s*'var\(--brand\)'\s*:\s*'transparent'/)
    expect(panel).toMatch(/background:\s*'var\(--bg-surface\)'/)
  })

  it.each(['light', 'dark'] as const)('--error-fg sobre --bg-surface pasa AA 4.5:1 en tema %s', (tema) => {
    const bloque = bloqueDeTema(tema)
    const ratio = contraste(parse(token(bloque, '--error-fg')), parse(token(bloque, '--bg-surface')))
    expect(ratio, `tema ${tema}: ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5)
  })
})
