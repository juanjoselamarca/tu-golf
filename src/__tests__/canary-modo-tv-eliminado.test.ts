// @vitest-environment node
/**
 * CANARIO — el Modo TV se eliminó (Juanjo 10-dic-2026): ni la pantalla /torneo/[slug]/tv ni el botón del en vivo.
 *
 * Un link viejo a /torneo/<slug>/tv tiene que caer en el en vivo del torneo (redirect de next.config.js), nunca en un
 * 404 ni en una pantalla rota. Si alguien vuelve a crear la carpeta `tv`, la ruta tapa el redirect: falla acá.
 */
import { describe, it, expect } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'

const RAIZ = path.resolve(__dirname, '../..')

describe('Modo TV eliminado', () => {
  it('el link viejo /torneo/<slug>/tv redirige al en vivo del torneo', async () => {
    const config = await (await import('../../next.config.js')).default('phase-production-server', { defaultConfig: {} })
    expect(typeof config.redirects).toBe('function')
    const reglas = await config.redirects!()
    expect(reglas).toContainEqual({ source: '/torneo/:slug/tv', destination: '/torneo/:slug/en-vivo', permanent: false })
  })

  it('no queda la ruta /tv (taparía el redirect) ni el modo TV del en vivo', () => {
    expect(fs.existsSync(path.join(RAIZ, 'src/app/torneo/[slug]/tv'))).toBe(false)
    expect(fs.existsSync(path.join(RAIZ, 'src/app/torneo/[slug]/en-vivo/TVMode.tsx'))).toBe(false)
  })
})
