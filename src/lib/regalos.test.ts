import { describe, it, expect } from 'vitest'
import { REGALOS, regaloPorClave } from './regalos'

describe('regalos', () => {
  it.each(Object.entries(REGALOS))('%s: pase, mensaje y aviso completos', (_clave, r) => {
    for (const t of [r.para, r.mensaje, r.pase.titulo, r.pase.beneficio, r.pase.detalle, r.aviso.titulo, r.aviso.texto, r.aviso.boton]) {
      expect(t.trim().length).toBeGreaterThan(0)
    }
    // Android corta el botón largo y el título pasado de ~40 caracteres en el aviso cerrado.
    expect(r.aviso.boton.length).toBeLessThanOrEqual(20)
    expect(r.aviso.titulo.length).toBeLessThanOrEqual(40)
    // El talón del pase tiene tres columnas a 390 px.
    expect(r.pase.datos.length).toBeGreaterThan(0)
    expect(r.pase.datos.length).toBeLessThanOrEqual(3)
    for (const d of r.pase.datos) {
      expect(d.etiqueta.trim().length).toBeGreaterThan(0)
      expect(d.valor.trim().length).toBeGreaterThan(0)
      expect(d.valor.length).toBeLessThanOrEqual(12)
    }
    // El nombre va a 64 px: más largo no cabe en una línea.
    expect(r.para.length).toBeLessThanOrEqual(9)
  })

  it('una clave desconocida o heredada de Object no es un regalo', () => {
    expect(regaloPorClave('nadie')).toBeNull()
    expect(regaloPorClave('toString')).toBeNull()
    expect(regaloPorClave('cristobal')?.para).toBe('Cris')
  })
})
