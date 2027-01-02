// Las capturas de `e2e/captura-portada-organizar.spec.ts` → las imágenes de la portada (`public/home/organizar/`).
//   node scripts/home/pantallas-de-organizar.mjs
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'

const DE = join('.claude', 'capturas-portada')
const A = join('public', 'home', 'organizar')
const PANTALLAS = ['formato-0', 'formato-1', 'panel-4', 'panel-5', 'panel-6', 'panel-7', 'panel-8']

mkdirSync(A, { recursive: true })
await Promise.all(PANTALLAS.map(async (nombre) => {
  const { size } = await sharp(join(DE, `${nombre}.png`)).webp({ quality: 82 }).toFile(join(A, `${nombre}.webp`))
  console.log(`${nombre}.webp ${Math.round(size / 1024)} KB`)
}))
