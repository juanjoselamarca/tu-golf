import { describe, it, expect } from 'vitest'
import { faltaSenal } from './sin-senal'

describe('faltaSenal (fuente única de «sin señal»: el ícono del scorer y el aviso de «Elige tu equipo»)', () => {
  it('teléfono sin red (aunque nada haya fallado) o un envío que falló por red: falta la señal', () => {
    expect(faltaSenal('ok', true)).toBe(true)
    expect(faltaSenal('sin_conexion', false)).toBe(true)
  })
  it('con red y al día no; sin sesión no es «sin señal» (lo dice su propio aviso)', () => {
    expect(faltaSenal('ok', false)).toBe(false)
    expect(faltaSenal('sin_sesion', false)).toBe(false)
  })
})
