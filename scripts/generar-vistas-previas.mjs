// Genera las imágenes de la vista previa del link de una ronda (WhatsApp y redes): una por foto de la galería, con la
// franja de la marca. Se corre a mano cuando cambia la galería: node scripts/generar-vistas-previas.mjs
// Van hechas de antes, en JPG: satori solo entrega PNG, y una foto en PNG pesa más de lo que WhatsApp muestra.
// Sin estado ni club en la imagen: el chat la guarda y quedaría «En vivo» después de terminada. Eso va en el título.
import { mkdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { GALERIA_DE_PORTADA, VISTA_PREVIA, vistaPreviaDeLaFoto } from '../src/lib/eventos/galeria-de-portada.ts'

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..')
const enDatos = (ruta, tipo) => `data:${tipo};base64,${readFileSync(join(RAIZ, ruta)).toString('base64')}`
const letra = enDatos('src/app/fonts/dm-sans-latin.woff2', 'font/woff2')

const navegador = await chromium.launch()
const pagina = await navegador.newPage({ viewport: { width: VISTA_PREVIA.ancho, height: VISTA_PREVIA.alto } })
for (const foto of GALERIA_DE_PORTADA) {
  const { x, y } = foto.encuadre
  // La marca va al centro: en la miniatura cuadrada del chat se recortan los lados.
  await pagina.setContent(`<style>
    @font-face { font-family: 'DM Sans'; font-weight: 100 1000; src: url(${letra}) }
    body { margin: 0; height: 100vh; display: flex; flex-direction: column; font: 700 60px 'DM Sans' }
    header { height: 112px; background: #070d18; color: #fff; display: flex; align-items: center; justify-content: center; letter-spacing: -.02em }
    b { color: #D4A442 }
    main { flex: 1; background: url(${enDatos(`public${foto.src}`, 'image/webp')}) ${x * 100}% ${y * 100}% / cover }
  </style><header>Golfers<b>+</b></header><main></main>`)
  await pagina.evaluate(() => document.fonts.ready)
  const destino = join(RAIZ, 'public', vistaPreviaDeLaFoto(foto))
  mkdirSync(dirname(destino), { recursive: true })
  await pagina.screenshot({ path: destino, type: 'jpeg', quality: 80 })
  console.log(vistaPreviaDeLaFoto(foto), `${Math.round(statSync(destino).size / 1024)} KB`)
}
await navegador.close()
