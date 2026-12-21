import { describe, it, expect, vi } from 'vitest'
import { elegirDesdeRevisar, irALaFila } from './irALaFila'

const destinos = (log: string[], conPropuesta = true) => ({
  irA: vi.fn((p: string) => { log.push(`irA:${p}`) }),
  editar: vi.fn(() => { log.push('editar') }),
  abrirPropuesta: conPropuesta ? vi.fn(() => { log.push('propuesta') }) : null,
})

describe('irALaFila', () => {
  it('«propuesta» abre la pantalla Matches; sin propuesta va a Grupos', () => {
    const log: string[] = []
    irALaFila('propuesta', destinos(log))
    irALaFila('propuesta', destinos(log, false))
    expect(log).toEqual(['propuesta', 'irA:grupos'])
  })

  it('«editar» va a la edición; el resto, a su pestaña', () => {
    const log: string[] = []
    irALaFila('editar', destinos(log))
    irALaFila('inscritos', destinos(log))
    expect(log).toEqual(['editar', 'irA:inscritos'])
  })
})

describe('elegirDesdeRevisar', () => {
  it('cierra la hoja de Revisar ANTES de abrir Matches', () => {
    const log: string[] = []
    elegirDesdeRevisar('propuesta', () => log.push('cerrar-hoja'), destinos(log))
    expect(log).toEqual(['cerrar-hoja', 'propuesta'])
  })

  it('sin propuesta: cierra la hoja y va a Grupos', () => {
    const log: string[] = []
    elegirDesdeRevisar('propuesta', () => log.push('cerrar-hoja'), destinos(log, false))
    expect(log).toEqual(['cerrar-hoja', 'irA:grupos'])
  })
})
