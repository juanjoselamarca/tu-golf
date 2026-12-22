// Canario: los avisos de error de /organizador/[slug]/editar se leen sobre la tarjeta del panel.
//
// Hasta el 10-dic-2026 la pantalla era un hero navy forzado a `data-theme="dark"`; ahí los avisos
// usaban `var(--double)` (el rojo del doble bogey, DESIGN.md §3) y daban 3,03:1 / 3,57:1, bajo AA.
// Desde el 10-dic la pantalla sigue el estándar del panel del organizador: tokens con modo de color
// tri-state, sin hero. Desde el 19-dic (PR 11b) usa los tres pasos de crear: sin tarjeta, sobre el fondo
// de la página `var(--bg)`. El error de un campo va pelado sobre `--bg`; el error general va en un aviso
// teñido `--error-bg` (rgba) compositado sobre `--bg`. El canario fija:
//  1. que la pantalla ya no fuerza `data-theme="dark"` (si vuelve el hero, el fondo cambia y esto
//     hay que remedirlo);
//  2. que `--error-fg` alcanza AA sobre los dos fondos reales en los dos temas (el tinte, compositado);
//  3. que `var(--double)` no reaparece y que se usan los tokens de error.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const RAIZ = join(__dirname, '..', '..')
const CSS = readFileSync(join(RAIZ, 'src/app/globals.css'), 'utf8')
const FORM = readFileSync(join(RAIZ, 'src/app/organizador/[slug]/editar/EditTorneoForm.tsx'), 'utf8')
// El error de cada campo lo dibuja la pieza de crear (los pasos y el editor la comparten): entra en los guards.
const INLINE = readFileSync(join(RAIZ, 'src/app/organizador/nuevo/components/InlineFieldError.tsx'), 'utf8')

type RGB = [number, number, number]

function hexARgb(hex: string): RGB {
  const h = hex.replace('#', '').trim()
  const n = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  return [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16)) as RGB
}

/**
 * Valor de un token. Imita la cascada: en `dark` gana el bloque `[data-theme="dark"]` y,
 * si ahí no se redefine (el caso de `--double`, que es el mismo rojo en los dos temas),
 * hereda el de `:root`.
 */
function token(nombre: string, tema: 'light' | 'dark'): string {
  const corte = CSS.indexOf('[data-theme="dark"] {')
  // si se reformatea el selector, esto falla fuerte en vez de caer a los valores light
  expect(corte).toBeGreaterThan(0)
  const re = () => new RegExp(`--${nombre}:[ ]*(#[0-9a-fA-F]{3,8})`)
  const raiz = CSS.slice(0, corte).match(re())
  const oscuro = tema === 'dark' ? CSS.slice(corte).match(re()) : null
  const m = oscuro ?? raiz
  if (!m) throw new Error(`token --${nombre} (${tema}) no está en globals.css`)
  return m[1]
}

function luminancia([r, g, b]: RGB): number {
  const f = (v: number) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}

function ratio(a: RGB, b: RGB): number {
  const [l1, l2] = [luminancia(a), luminancia(b)]
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

/** Fondo de la página: el editor pinta su contenedor con `var(--bg)` (como crear). */
function fondoDeLaPagina(tema: 'light' | 'dark'): RGB {
  expect(FORM).toMatch(/background: 'var\(--bg\)'/)
  return hexARgb(token('bg', tema))
}

/** Valor rgba() de un token (mismo criterio de cascada que `token`). */
function tokenRgba(nombre: string, tema: 'light' | 'dark'): [number, number, number, number] {
  const corte = CSS.indexOf('[data-theme="dark"] {')
  expect(corte).toBeGreaterThan(0)
  const re = () => new RegExp(`--${nombre}:[ ]*rgba\\(([\\d.]+),\\s*([\\d.]+),\\s*([\\d.]+),\\s*([\\d.]+)\\)`)
  const m = (tema === 'dark' ? CSS.slice(corte).match(re()) : null) ?? CSS.slice(0, corte).match(re())
  if (!m) throw new Error(`token --${nombre} (${tema}) no es rgba() en globals.css`)
  return [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])]
}

/** Fondo del aviso de error: el tinte `--error-bg` compositado sobre la página. */
function fondoDelAvisoDeError(tema: 'light' | 'dark'): RGB {
  expect(FORM).toMatch(/background: error \? 'var\(--error-bg\)'/)
  const [r, g, b, a] = tokenRgba('error-bg', tema)
  const base = fondoDeLaPagina(tema)
  return [r, g, b].map((c, i) => Math.round(c * a + base[i] * (1 - a))) as RGB
}

describe('avisos de error de editar torneo sobre sus fondos reales', () => {
  it('la pantalla no fuerza el tema oscuro: sigue el modo de color del usuario', () => {
    expect(FORM).not.toMatch(/data-theme/)
  })

  for (const tema of ['light', 'dark'] as const) {
    it(`--error-fg alcanza AA bajo un campo, sobre la página (tema ${tema})`, () => {
      expect(INLINE).toMatch(/color: 'var\(--error-fg\)'/)
      const r = ratio(hexARgb(token('error-fg', tema)), fondoDeLaPagina(tema))
      expect(r).toBeGreaterThanOrEqual(4.5)
    })
    it(`--error-fg alcanza AA en el aviso de error, sobre el tinte compositado (tema ${tema})`, () => {
      const r = ratio(hexARgb(token('error-fg', tema)), fondoDelAvisoDeError(tema))
      expect(r).toBeGreaterThanOrEqual(4.5)
    })
  }

  // Un solo guard, y a propósito sobre el token pelado: el regex anterior exigía
  // `color: 'var(--double)'` pegado, y este archivo escribe los colores de error como
  // ternario (`fieldError('course') ? 'var(--double)' : …`). Con el viejo, agregar
  // `color: fieldError('name') ? 'var(--double)' : 'var(--text)'` dejaba el canario verde
  // y los 3,0:1 de vuelta en cancha. `--double` no tiene ningún uso legítimo en esta
  // pantalla —ni texto ni borde—, así que se prohíbe entero: el texto va a `--error-fg`
  // y el borde a `--error-border`. Hallazgo P1 de la revisión Opus del 30-oct-2026.
  it('la pantalla y el error de campo no nombran var(--double) en ninguna forma: no es un token de error', () => {
    expect(FORM).not.toMatch(/var\(--double\)/)
    expect(INLINE).not.toMatch(/var\(--double\)/)
  })

  it('y sí usa los tokens de error: --error-fg el texto, --error-border el borde', () => {
    expect(FORM).toMatch(/var\(--error-fg\)/)
    expect(FORM).toMatch(/var\(--error-border\)/)
    expect(INLINE).toMatch(/var\(--error-fg\)/)
    expect(INLINE).toMatch(/var\(--error-border\)/)
  })
})
