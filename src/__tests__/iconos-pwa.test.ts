/**
 * Los íconos PNG de la app y de los avisos (scripts/generar-iconos-pwa.mjs) tienen que conservar la
 * transparencia: el bug que los originó fue un cuadro blanco alrededor del logo en Android. El test
 * decodifica los píxeles (PNG RGBA 8 bits, sin dependencias nativas) y revisa el alfa.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { inflateSync } from 'node:zlib'
import { BADGE_AVISO, ICONO_AVISO } from '@/lib/constants'

const publico = (ruta: string) => path.resolve(process.cwd(), 'public', ruta.replace(/^\//, ''))

/** Decodifica un PNG RGBA de 8 bits no entrelazado (lo que escribe sharp). */
function decodificarPng(ruta: string): { w: number; h: number; px: Uint8Array } {
  const buf = readFileSync(publico(ruta))
  let pos = 8
  let w = 0, h = 0, tipo = -1, bits = 0, entrelazado = 0
  const idat: Buffer[] = []
  while (pos < buf.length) {
    const largo = buf.readUInt32BE(pos)
    const nombre = buf.toString('ascii', pos + 4, pos + 8)
    const datos = buf.subarray(pos + 8, pos + 8 + largo)
    if (nombre === 'IHDR') {
      w = datos.readUInt32BE(0); h = datos.readUInt32BE(4)
      bits = datos[8]; tipo = datos[9]; entrelazado = datos[12]
    } else if (nombre === 'IDAT') idat.push(datos)
    pos += 12 + largo
  }
  if (bits !== 8 || tipo !== 6 || entrelazado !== 0) {
    throw new Error(`${ruta}: se esperaba PNG RGBA 8 bits sin entrelazar (bits ${bits}, tipo ${tipo})`)
  }
  const crudo = inflateSync(Buffer.concat(idat))
  const fila = w * 4
  const px = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y++) {
    const filtro = crudo[y * (fila + 1)]
    const src = y * (fila + 1) + 1
    for (let x = 0; x < fila; x++) {
      const a = x >= 4 ? px[y * fila + x - 4] : 0
      const b = y > 0 ? px[(y - 1) * fila + x] : 0
      const c = x >= 4 && y > 0 ? px[(y - 1) * fila + x - 4] : 0
      const p = a + b - c
      const pred = filtro === 0 ? 0 : filtro === 1 ? a : filtro === 2 ? b : filtro === 3 ? (a + b) >> 1
        : Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a
          : Math.abs(p - b) <= Math.abs(p - c) ? b : c
      px[y * fila + x] = (crudo[src + x] + pred) & 0xff
    }
  }
  return { w, h, px }
}

const alfa = (img: { w: number; px: Uint8Array }, x: number, y: number) => img.px[(y * img.w + x) * 4 + 3]

describe('íconos PNG de la app y los avisos', () => {
  it.each([ICONO_AVISO, '/icons/icon-512.png'])('%s: transparente en las esquinas (sin cuadro blanco)', (ruta) => {
    const img = decodificarPng(ruta)
    for (const [x, y] of [[0, 0], [img.w - 1, 0], [0, img.h - 1], [img.w - 1, img.h - 1]]) {
      expect(alfa(img, x, y)).toBe(0)
    }
    expect(alfa(img, img.w >> 1, img.h >> 1)).toBe(255)
  })

  it('maskable: opaco a sangre completa, del navy del logo y del manifest', () => {
    const img = decodificarPng('/icons/icon-maskable-512.png')
    let minAlfa = 255
    for (let i = 3; i < img.px.length; i += 4) minAlfa = Math.min(minAlfa, img.px[i])
    expect(minAlfa).toBe(255)
    const hex = '#' + Array.from(img.px.subarray(0, 3), (v) => v.toString(16).padStart(2, '0')).join('')
    const svg = readFileSync(publico('/icon.svg'), 'utf8')
    const navyLogo = svg.match(/<circle[^>]*fill="([^"]+)"/)?.[1]?.toLowerCase()
    const manifest = JSON.parse(readFileSync(publico('/manifest.json'), 'utf8')) as { background_color: string }
    expect(hex).toBe(navyLogo)
    expect(manifest.background_color.toLowerCase()).toBe(navyLogo)
  })

  it('badge: silueta blanca sobre transparente (Android usa solo el alfa)', () => {
    const img = decodificarPng(BADGE_AVISO)
    let min = 255, max = 0
    for (let i = 0; i < img.px.length; i += 4) {
      const a = img.px[i + 3]
      min = Math.min(min, a); max = Math.max(max, a)
      if (a > 0) expect([img.px[i], img.px[i + 1], img.px[i + 2]]).toEqual([255, 255, 255])
    }
    expect(min).toBe(0)
    expect(max).toBe(255)
  })
})
