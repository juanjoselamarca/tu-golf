// @vitest-environment node
/**
 * Íconos de la PWA, medidos en píxeles (reporte e9951b72, Android 15-dic-2026).
 *
 * El splash de la app instalada y el ícono grande de las notificaciones mostraban
 * el logo redondo sobre un CUADRADO BLANCO: el SVG del manifest traía un <rect>
 * blanco a sangre. Android pinta el ícono `any` tal cual (splash, notificación),
 * así que sus esquinas tienen que ser transparentes. El ícono `maskable` es el que
 * Android recorta en el launcher: navy a sangre y el logo dentro de la zona segura
 * (círculo de radio 40 % del lado, spec W3C de manifest).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { LOGO_GOLFERS } from '@/lib/constants'

const PUBLIC = path.join(process.cwd(), 'public')
const LADO = 192

type Icono = { src: string; purpose?: string; type?: string }
const manifest = JSON.parse(readFileSync(path.join(PUBLIC, 'manifest.json'), 'utf8')) as {
  background_color: string
  icons: Icono[]
}

async function pixeles(src: string) {
  const { data } = await sharp(path.join(PUBLIC, src.replace(/^\//, '')))
    .resize(LADO, LADO)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  return (x: number, y: number) => {
    const i = (y * LADO + x) * 4
    return [data[i], data[i + 1], data[i + 2], data[i + 3]]
  }
}

function hexARgb(hex: string) {
  const n = parseInt(hex.replace('#', ''), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

const ESQUINAS: Array<[number, number]> = [[0, 0], [LADO - 1, 0], [0, LADO - 1], [LADO - 1, LADO - 1]]

describe('íconos de la PWA', () => {
  const swDefault = /const DEFAULT_ICON = '([^']+)'/.exec(readFileSync(path.join(PUBLIC, 'sw.js'), 'utf8'))?.[1]

  it('los íconos `any`, el de las notificaciones y el logo de la app no traen fondo opaco en las esquinas', async () => {
    const anys = manifest.icons.filter((i) => (i.purpose ?? 'any').split(' ').includes('any')).map((i) => i.src)
    expect(anys.length).toBeGreaterThan(0)
    expect(swDefault).toBeTruthy()
    for (const src of new Set([...anys, swDefault!, LOGO_GOLFERS])) {
      const px = await pixeles(src)
      for (const [x, y] of ESQUINAS) expect({ src, x, y, alfa: px(x, y)[3] }).toEqual({ src, x, y, alfa: 0 })
    }
  })

  it('hay un ícono maskable: navy a sangre fuera de la zona segura y el logo dentro de ella', async () => {
    const maskables = manifest.icons.filter((i) => (i.purpose ?? '').split(' ').includes('maskable'))
    expect(maskables.length).toBeGreaterThan(0)
    const fondo = hexARgb(manifest.background_color)
    for (const { src } of maskables) {
      const px = await pixeles(src)
      const c = (LADO - 1) / 2
      const radioSeguro = LADO * 0.4
      let distintosDentro = 0
      for (let y = 0; y < LADO; y++) {
        for (let x = 0; x < LADO; x++) {
          const [r, g, b, a] = px(x, y)
          const igualFondo = a === 255 && Math.abs(r - fondo[0]) <= 2 && Math.abs(g - fondo[1]) <= 2 && Math.abs(b - fondo[2]) <= 2
          if (Math.hypot(x - c, y - c) > radioSeguro) expect({ src, x, y, igualFondo }).toEqual({ src, x, y, igualFondo: true })
          else if (!igualFondo) distintosDentro++
        }
      }
      // El logo (G+) se ve dentro de la zona segura: no es un cuadrado navy vacío.
      expect(distintosDentro).toBeGreaterThan(LADO * LADO * 0.03)
    }
  })
})
