import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { REGALOS, altDeRegalo, regaloPorClave } from './regalos'

const ICONOS = readFileSync(path.resolve(process.cwd(), 'scripts/regalos/iconos.mjs'), 'utf8')

describe('regalos', () => {
  it.each(Object.entries(REGALOS))('%s: imagen en /public, textos y aviso completos', (clave, r) => {
    expect(r.imagen).toBe(`/regalos/${clave}.webp`)
    expect(existsSync(path.resolve(process.cwd(), 'public', r.imagen.slice(1)))).toBe(true)
    for (const t of [r.mensaje, r.aviso.titulo, r.aviso.texto, r.aviso.boton, r.tarjeta.saludo, r.tarjeta.nombre]) {
      expect(t.trim().length).toBeGreaterThan(0)
    }
    // Android corta el botón largo y el título pasado de ~50 caracteres.
    expect(r.aviso.boton.length).toBeLessThanOrEqual(20)
    expect(r.aviso.titulo.length).toBeLessThanOrEqual(50)
    expect(r.tarjeta.puntos.length).toBeGreaterThan(0)
    expect(r.tarjeta.puntos.length).toBeLessThanOrEqual(4)
    for (const p of r.tarjeta.puntos) expect(ICONOS).toContain(`${p.icono}:`)
  })

  it('el texto alternativo sale de la tarjeta (no se copia a mano de otro regalo)', () => {
    expect(altDeRegalo(REGALOS.cristobal)).toBe(
      'Gracias, Cris. Usuario #32. Top 3 % en rondas en C.G. Los Leones. Beta de las nuevas modalidades. 12 meses de Golfers+ Pro gratis.',
    )
  })

  it('una clave desconocida o heredada de Object no es un regalo', () => {
    expect(regaloPorClave('nadie')).toBeNull()
    expect(regaloPorClave('toString')).toBeNull()
    expect(regaloPorClave('cristobal')?.imagen).toBe('/regalos/cristobal.webp')
  })
})
