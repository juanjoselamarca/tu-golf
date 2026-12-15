import { describe, it, expect } from 'vitest'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { REGALOS, regaloPorClave } from './regalos'

describe('regalos', () => {
  it('cada regalo tiene su imagen en /public, texto alternativo y mensaje', () => {
    for (const [clave, r] of Object.entries(REGALOS)) {
      expect(existsSync(path.resolve(process.cwd(), 'public', r.imagen.slice(1))), clave).toBe(true)
      expect(r.alt.trim().length, clave).toBeGreaterThan(0)
      expect(r.mensaje.trim().length, clave).toBeGreaterThan(0)
    }
  })

  it('una clave desconocida o heredada de Object no es un regalo', () => {
    expect(regaloPorClave('nadie')).toBeNull()
    expect(regaloPorClave('toString')).toBeNull()
    expect(regaloPorClave('cristobal')?.imagen).toBe('/regalos/gracias-cris.webp')
  })
})
