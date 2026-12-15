// Genera public/regalos/<clave>.webp (1350×675) desde src/lib/regalos.json.
// Uso: node scripts/regalos/crear-imagen.mjs <clave>
import { readFileSync, writeFileSync, mkdtempSync, copyFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { ICONOS } from './iconos.mjs'

const clave = process.argv[2]
const regalos = JSON.parse(readFileSync('src/lib/regalos.json', 'utf8'))
const r = regalos[clave]
if (!r) { console.error(`No hay regalo "${clave}" en src/lib/regalos.json. Hay: ${Object.keys(regalos).join(', ')}`); process.exit(1) }

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const texto = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>')
const icono = (k) => {
  if (!ICONOS[k]) throw new Error(`Ícono desconocido "${k}". Hay: ${Object.keys(ICONOS).join(', ')}`)
  return `<svg viewBox="0 0 24 24" fill="none" stroke="#C4992A" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONOS[k]}</svg>`
}

const dir = mkdtempSync(path.join(tmpdir(), 'regalo-'))
copyFileSync('public/eventos/galeria/09-fairway-luz-tarde.webp', path.join(dir, 'foto.webp'))
writeFileSync(path.join(dir, 'logo.svg'), readFileSync('public/icon.svg', 'utf8').replace(/<rect[^>]*\/>/, ''))
const puntos = r.tarjeta.puntos.map((p) => `<div class="i">${icono(p.icono)}<span>${texto(p.texto)}</span></div>`).join('\n')
const html = readFileSync('scripts/regalos/tarjeta.html', 'utf8')
  .replace('{{SALUDO}}', () => esc(r.tarjeta.saludo)).replace('{{NOMBRE}}', () => esc(r.tarjeta.nombre)).replace('{{PUNTOS}}', () => puntos)
writeFileSync(path.join(dir, 'tarjeta.html'), html)

const b = await chromium.launch()
const p = await b.newPage({ viewport: { width: 1350, height: 675 } })
await p.goto('file:///' + path.join(dir, 'tarjeta.html').replace(/\\/g, '/'))
await p.evaluate(() => document.fonts.ready)
await p.waitForTimeout(500)
// Sin red, Google Fonts no carga y la imagen saldría con letra genérica: mejor no generarla.
const fuentes = await p.evaluate(() => document.fonts.check('700 96px "Playfair Display"') && document.fonts.check('500 48px "DM Sans"'))
if (!fuentes) { await b.close(); console.error('No cargaron las fuentes (¿sin internet?). No se generó la imagen.'); process.exit(1) }
const png = await p.screenshot()
await b.close()
rmSync(dir, { recursive: true, force: true })

const destino = path.join('public', r.imagen)
const info = await sharp(png).webp({ quality: 82 }).toFile(destino)
console.log(`Listo: ${destino} (${Math.round(info.size / 1024)} KB). Ábrela y revísala antes de subirla.`)
