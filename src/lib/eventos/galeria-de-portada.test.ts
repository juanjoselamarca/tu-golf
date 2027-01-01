import { describe, expect, it } from 'vitest'
import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { avisoFotoMuyPesada, esFotoDeLaGaleria, GALERIA_DE_PORTADA, MAX_BYTES_FOTO_DE_PORTADA, pesoEnMb, VISTA_PREVIA, vistaPreviaDeLaFoto } from './galeria-de-portada'

describe('galería de portada del evento', () => {
  it('cada foto existe en public/ y es webp', () => {
    for (const f of GALERIA_DE_PORTADA) {
      expect(f.src.endsWith('.webp')).toBe(true)
      expect(existsSync(join(process.cwd(), 'public', f.src))).toBe(true)
    }
  })
  it('cada foto tiene su vista previa para el chat, liviana (si falta: node scripts/generar-vistas-previas.mjs)', () => {
    for (const f of GALERIA_DE_PORTADA) {
      expect(statSync(join(process.cwd(), 'public', vistaPreviaDeLaFoto(f))).size).toBeLessThan(VISTA_PREVIA.maxBytes)
    }
  })
  it('sin las fotos descartadas (04, 05, 10)', () => {
    expect(GALERIA_DE_PORTADA.some((f) => /\/(04|05|10)-/.test(f.src))).toBe(false)
  })
  it('solo acepta rutas de la galería', () => {
    expect(esFotoDeLaGaleria(GALERIA_DE_PORTADA[0].src)).toBe(true)
    expect(esFotoDeLaGaleria('https://evil.example/x.webp')).toBe(false)
    expect(esFotoDeLaGaleria(null)).toBe(false)
  })
  it('aviso de peso con coma decimal y el tope de 25 MB', () => {
    expect(pesoEnMb(7.4 * 1024 * 1024)).toBe('7,4 MB')
    expect(avisoFotoMuyPesada(7.4 * 1024 * 1024)).toBe('Esa foto pesa 7,4 MB. Elige una de hasta 25 MB.')
    expect(MAX_BYTES_FOTO_DE_PORTADA).toBe(5 * 1024 * 1024)
  })
})
