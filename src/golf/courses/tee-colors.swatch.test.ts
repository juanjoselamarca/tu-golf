import { describe, it, expect } from 'vitest'
import { swatchDeTee, TEE_COLOR_OPTIONS } from './tee-colors'

const de = (color: string) => TEE_COLOR_OPTIONS.find((o) => o.color === color)!.swatch

describe('swatchDeTee', () => {
  it('singular, plural, femenino y con recorridos dan el mismo color', () => {
    for (const n of ['Azul', 'Azules', 'azul_norte_sur']) expect(swatchDeTee(n)?.swatch).toBe(de('azul'))
    for (const n of ['Rojo', 'Rojas', 'roja']) expect(swatchDeTee(n)?.swatch).toBe(de('rojo'))
    for (const n of ['Negro', 'Negras']) expect(swatchDeTee(n)?.swatch).toBe(de('negro'))
  })
  it('el blanco trae borde para no desaparecer sobre fondo claro', () => {
    expect(swatchDeTee('Blancas')?.border).toBeTruthy()
  })
  it('colores fuera del perfil y desconocidos', () => {
    expect(swatchDeTee('Amarillas')?.swatch).toBe('#eab308')
    expect(swatchDeTee('Verdes')?.swatch).toBe('#16a34a')
    expect(swatchDeTee('Campeonato')).toBeNull()
    expect(swatchDeTee(null)).toBeNull()
  })
})
