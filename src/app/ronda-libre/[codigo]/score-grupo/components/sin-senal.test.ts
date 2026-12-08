import { describe, it, expect } from 'vitest'
import { sinSenal } from './sin-senal'

describe('sinSenal (fuente única del ícono y del aviso de conexión)', () => {
  it('golpes sin subir, un envío que falló por red o el teléfono sin red: sin señal', () => {
    expect(sinSenal({ conexion: 'ok', pendienteDeEnvio: true }, false)).toBe(true)
    expect(sinSenal({ conexion: 'sin_conexion', pendienteDeEnvio: false }, false)).toBe(true)
    expect(sinSenal({ conexion: 'ok', pendienteDeEnvio: false }, true)).toBe(true)
  })
  it('al día y con red: con señal (sin sesión no es «sin señal»: lo decide su propio aviso)', () => {
    expect(sinSenal({ conexion: 'ok', pendienteDeEnvio: false }, false)).toBe(false)
    expect(sinSenal({ conexion: 'sin_sesion', pendienteDeEnvio: false }, false)).toBe(false)
  })
})
