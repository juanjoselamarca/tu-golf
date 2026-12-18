// Funciones puras del hook de «Editar torneo» (revisión Fable #1085, P2-2: nunca un código crudo en pantalla).
import { describe, it, expect, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

import { avisoDeTees, hcpPctAlAbrir, hcpPctQueViaja, mensajeDelRechazo } from './useEditarTorneo'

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

describe('hcpPctAlAbrir / hcpPctQueViaja', () => {
  it('abre con el guardado; sin valor o fuera de las opciones, con 100 (así juega)', () => {
    expect(hcpPctAlAbrir(85)).toBe(85)
    expect(hcpPctAlAbrir(null)).toBe(100)
    expect(hcpPctAlAbrir(60)).toBe(100)
  })
  it('viaja solo si se ve y cambió', () => {
    expect(hcpPctQueViaja({ seVe: true, elegido: 85, guardado: 100 })).toBe(85)
    expect(hcpPctQueViaja({ seVe: true, elegido: 100, guardado: 100 })).toBeUndefined()
    expect(hcpPctQueViaja({ seVe: false, elegido: 85, guardado: 100 })).toBeUndefined()
    // Guardado fuera de las opciones (juega al 100): elegir 100 lo deja escrito como corresponde.
    expect(hcpPctQueViaja({ seVe: true, elegido: 100, guardado: 60 })).toBe(100)
  })
})

