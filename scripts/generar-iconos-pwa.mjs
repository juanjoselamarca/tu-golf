#!/usr/bin/env node
// Genera los íconos PNG de la app instalada y de los avisos push a partir del diseño de
// public/icon.svg (círculo navy con la G+). Android/Chrome no usa un SVG para el splash, el
// ícono de la WebAPK ni el badge de la barra de estado: necesita PNG 192/512, un maskable a
// sangre completa y un badge monocromo. Correr de nuevo si cambia public/icon.svg:
//
//   node scripts/generar-iconos-pwa.mjs
import { readFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const fuente = readFileSync(path.join(raiz, 'public', 'icon.svg'), 'utf8')

const circulo = fuente.match(/<circle[^>]*\/>/)?.[0]
const glifos = fuente.match(/<path[^>]*\/>/g) ?? []
if (!circulo || glifos.length !== 2) {
  throw new Error('public/icon.svg cambió de forma: se esperaba 1 <circle> y 2 <path> (la G y el +)')
}
// El navy del maskable es el del círculo del logo (y el background_color del manifest, que un test ata).
const NAVY = circulo.match(/fill="([^"]+)"/)?.[1]
if (!NAVY) throw new Error('public/icon.svg: el <circle> no trae fill')

// Diseño en coordenadas 0..180 (las de icon.svg). El círculo es r=67.5 centrado en 90,90 y la G+
// ocupa x 54–126, y 69–111.
const svg = (viewBox, cuerpo) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="${viewBox}">${cuerpo}</svg>`

const variantes = [
  // purpose any: solo el círculo, recortado a su borde, transparente fuera (sin el blanco de icon.svg).
  { archivo: 'icon-192.png', lado: 192, svg: svg('22 22 136 136', circulo + glifos.join('')) },
  { archivo: 'icon-512.png', lado: 512, svg: svg('22 22 136 136', circulo + glifos.join('')) },
  // purpose maskable: navy a sangre completa. La G+ queda a ~25 % del centro, dentro de la zona
  // segura (círculo de radio 40 %), con la misma proporción glifo/círculo que el ícono original
  // cuando el launcher recorta al 80 %.
  {
    archivo: 'icon-maskable-512.png',
    lado: 512,
    svg: svg('5 5 170 170', `<rect x="0" y="0" width="180" height="180" fill="${NAVY}"/>` + glifos.join('')),
  },
  // badge: Android usa solo el canal alfa (silueta blanca sobre transparente).
  {
    archivo: 'badge-96.png',
    lado: 96,
    svg: svg('48 48 84 84', glifos.map((g) => g.replace(/fill="[^"]*"/, 'fill="#ffffff"')).join('')),
  },
]

const destino = path.join(raiz, 'public', 'icons')
mkdirSync(destino, { recursive: true })
for (const v of variantes) {
  await sharp(Buffer.from(v.svg), { density: 600 })
    .resize(v.lado, v.lado)
    .png({ compressionLevel: 9 })
    .toFile(path.join(destino, v.archivo))
  console.log(`public/icons/${v.archivo} (${v.lado}x${v.lado})`)
}
