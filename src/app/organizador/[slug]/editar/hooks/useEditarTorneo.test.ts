// Funciones puras del hook de «Editar torneo» (revisión Fable #1085, P2-2: nunca un código crudo en pantalla).
import { describe, it, expect, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

import { avisoDeTees, mensajeDelRechazo } from './useEditarTorneo'

describe('mensajeDelRechazo', () => {
  it('manda el mensaje del servidor', () => expect(mensajeDelRechazo(409, 'El torneo cambió de estado, recarga la página.')).toBe('El torneo cambió de estado, recarga la página.'))
  it('429 sin mensaje: texto propio, no «rate_limited»', () => {
    const m = mensajeDelRechazo(429, undefined)
    expect(m).toMatch(/Espera unos minutos/)
    expect(m).not.toMatch(/rate_limited/)
  })
  it('400 sin mensaje: texto propio, no «invalid_body»', () => expect(mensajeDelRechazo(400, undefined)).toMatch(/Revisa el formulario/))
  it('otro estado: el genérico', () => expect(mensajeDelRechazo(500, undefined)).toMatch(/No se guardó/))
})

describe('avisoDeTees', () => {
  it('0: nada que avisar', () => expect(avisoDeTees(0)).toBeNull())
  it('null: no se pudo revisar', () => expect(avisoDeTees(null)).toMatch(/No pudimos revisar/))
  it('singular y plural', () => {
    expect(avisoDeTees(1)).toMatch(/1 jugador /)
    expect(avisoDeTees(3)).toMatch(/3 jugadores/)
  })
})
