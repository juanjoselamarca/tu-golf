/**
 * Canario — el texto de error de formulario usa los tokens de error y pasa AA.
 *
 * Dos mitades, porque una sola no alcanza:
 *
 *  1. ESTRUCTURA: las superficies de error auditadas no pueden volver a `var(--double)`
 *     (es color de score, espejo de GARMIN_COLORS) ni a los literales rojos escritos a
 *     mano `rgba(239,68,68,…)` / `#b91c1c`. Eso caza la regresión por copiar-pegar.
 *
 *  2. CONTRASTE REAL: calcula el contraste de `--error-fg` COMPOSITANDO el alpha de
 *     `--error-bg` sobre `--bg` del tema, en claro y en oscuro. Sin compositar, un
 *     rgba() se mide contra sí mismo y cualquier color "pasa".
 *
 * La mitad 2 es la que discrimina de verdad: si alguien cambia el valor del token a un
 * rojo que no llega a 4.5:1, la mitad 1 sigue verde y ésta se pone roja.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { bloqueDeTema, compositar, contraste, parse, token } from './helpers/tokens-css'

const raiz = join(__dirname, '..', '..')

/** Superficies de error auditadas la noche del 01-nov-2026 (fuera de zona crítica). */
const ARCHIVOS = [
  'src/app/organizador/nuevo/components/StartModal.tsx',
  'src/app/organizador/nuevo/DraftFooter.tsx',
  'src/app/organizador/nuevo/DraftPreviewModal.tsx',
  'src/components/DefaultTeeBanner.tsx',
  'src/app/organizador/[slug]/jugadores/components/InscribirPlayerForm.tsx',
  'src/app/recuperar/RecuperarForm.tsx',
]

/** Literales rojos escritos a mano que estos archivos usaban antes del arreglo. */
const LITERALES_PROHIBIDOS: Array<[string, RegExp]> = [
  ['--double como color de texto', /color:\s*'var\(--double\)'/],
  ['rojo #EF4444 a mano', /rgba\(\s*239\s*,\s*68\s*,\s*68/],
  ['#b91c1c (valor del tema claro) hardcodeado', /'#b91c1c'/i],
  ['#854d0e (valor del tema claro) hardcodeado', /'#854d0e'/i],
]

describe('canario: texto de error con tokens y contraste AA', () => {
  it('ningún archivo auditado vuelve a --double ni a literales rojos a mano', () => {
    const reincidentes: string[] = []
    for (const rel of ARCHIVOS) {
      const src = readFileSync(join(raiz, rel), 'utf8')
      for (const [motivo, patron] of LITERALES_PROHIBIDOS) {
        if (patron.test(src)) reincidentes.push(`${rel} → ${motivo}`)
      }
    }
    expect(
      reincidentes,
      `Usar --error-fg / --error-bg / --error-border:\n${reincidentes.join('\n')}`,
    ).toEqual([])
  })

  it('los archivos auditados consumen los tokens de error', () => {
    const sinTokens = ARCHIVOS.filter(
      (rel) => !/var\(--error-(fg|bg|border)\)/.test(readFileSync(join(raiz, rel), 'utf8')),
    )
    expect(
      sinTokens,
      `Estos archivos deberían consumir los tokens de error: ${sinTokens.join(', ')}`,
    ).toEqual([])
  })

  it.each(['light', 'dark'] as const)(
    '--error-fg sobre --error-bg compositado en --bg pasa AA 4.5:1 en tema %s',
    (tema) => {
      const bloque = bloqueDeTema(tema)
      const fondo = parse(token(bloque, '--bg'))
      const tinte = parse(token(bloque, '--error-bg'))
      const texto = parse(token(bloque, '--error-fg'))

      // La superficie real que ve el ojo: el tinte translúcido aplanado sobre el fondo.
      const ratio = contraste(texto, compositar(tinte, fondo))

      expect(
        ratio,
        `tema ${tema}: --error-fg ${token(bloque, '--error-fg')} sobre --error-bg ` +
          `compositado = ${ratio.toFixed(2)}:1 (piso AA 4.5:1)`,
      ).toBeGreaterThanOrEqual(4.5)
    },
  )

  it('--double NO habría pasado AA en oscuro (el piso de arriba discrimina)', () => {
    // Prueba de que el umbral mide algo real: el color que se sacó reprueba.
    const oscuro = bloqueDeTema('dark')
    const superficie = compositar(parse(token(oscuro, '--error-bg')), parse(token(oscuro, '--bg')))
    const doble = parse(token(bloqueDeTema('light'), '--double'))
    expect(contraste(doble, superficie)).toBeLessThan(4.5)
  })
})
