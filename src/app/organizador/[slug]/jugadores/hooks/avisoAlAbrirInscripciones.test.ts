import { describe, it, expect } from 'vitest'
import { avisoAlAbrirInscripciones, tituloAlAbrirInscripciones } from './useTournamentLifecycle'

// Simulación LB Open 09-dic: en un torneo del evento el aviso decía «Comparte el link para que se inscriban»
// mientras la misma pantalla decía «En este torneo inscribes tú a los jugadores». El comité mandaba el link y
// esperaba inscripciones que nunca llegaban (/unirse rechaza los torneos de un evento).
describe('avisoAlAbrirInscripciones', () => {
  it('torneo de un evento: manda a agregar desde la lista, nunca a compartir el link', () => {
    const aviso = avisoAlAbrirInscripciones(true)
    expect(aviso).toContain('Agregar jugador')
    expect(aviso).not.toMatch(/comparte|se inscriban/i)
  })

  it('torneo suelto: sigue pidiendo compartir el link', () => {
    expect(avisoAlAbrirInscripciones(false)).toMatch(/Comparte el link para que se inscriban/)
  })
})

describe('tituloAlAbrirInscripciones', () => {
  it('en un evento habla de la lista (como el chip «Armando lista»); suelto, de inscripciones', () => {
    expect(tituloAlAbrirInscripciones(true)).toBe('Ya puedes armar la lista')
    expect(tituloAlAbrirInscripciones(false)).toBe('Inscripciones abiertas')
  })
})
