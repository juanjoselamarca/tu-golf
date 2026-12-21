import { describe, it, expect } from 'vitest'
import { hayErrorEn, SECTION_KEYS } from './section-keys'

describe('hayErrorEn', () => {
  const sin = { byPath: {}, sectionMessages: {} }
  it('sin errores: false', () => {
    expect(hayErrorEn(sin, SECTION_KEYS.inscripcion)).toBe(false)
  })
  it('mensaje debajo de la sección: true', () => {
    expect(hayErrorEn({ byPath: {}, sectionMessages: { registration: ['Cupo inválido'] } }, SECTION_KEYS.inscripcion)).toBe(true)
  })
  it('error junto a un campo de la sección: true; de otra sección: false', () => {
    expect(hayErrorEn({ byPath: { 'registration.max_players': 'X' }, sectionMessages: {} }, SECTION_KEYS.inscripcion)).toBe(true)
    expect(hayErrorEn({ byPath: { 'registrationx': 'X', name: 'Obligatorio' }, sectionMessages: { prizes: ['x'] } }, SECTION_KEYS.inscripcion)).toBe(false)
  })
})
