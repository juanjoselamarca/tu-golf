import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import type { FilaDelEquipoPropuesto } from '../../hooks/equiposPropuestos'
import { EquiposPropuestos } from './EquiposPropuestos'

const fila = (n: number, o: Partial<FilaDelEquipoPropuesto> = {}): FilaDelEquipoPropuesto => ({
  id: `nuevo:${n}`, nombre: `Pareja ${n}`, jugadores: `Jugador ${2 * n - 1} y Jugador ${2 * n}`, hora: '08:30',
  anota: `Anota: Jugador ${2 * n - 1}`, cifra: '5.4', trio: false, ...o,
})

function montar(o: Partial<Parameters<typeof EquiposPropuestos>[0]> = {}) {
  const props = {
    abierto: true, onCerrar: vi.fn(), onCambiar: vi.fn(), onUsar: vi.fn(), ocupado: false, conHcp: true, errorDeHcp: false,
    onReintentarHcp: vi.fn(), sinEquipo: [] as string[], unidad: { uno: 'pareja', varios: 'parejas' }, trio: null,
    resumen: { titulo: 'Cerró la inscripción: 4 de 4.', detalle: 'Armamos 2 parejas con su salida.' },
    filas: [fila(1), fila(2, { cifra: '12' })],
    ...o,
  }
  render(<EquiposPropuestos {...props} />)
  return props
}

describe('EquiposPropuestos (pantalla 12)', () => {
  it('par: resumen, equipos con jugadores, HCP, salida y anotador; Cambiar y Usar', () => {
    const p = montar()
    const d = screen.getByRole('dialog', { name: 'Equipos' })
    expect(d.textContent).toContain('Cerró la inscripción: 4 de 4.')
    const filas = within(d).getAllByTestId('equipo-propuesto')
    expect(filas[0].textContent).toContain('Jugador 1 y Jugador 2')
    expect(filas[0].textContent).toContain('Sale 08:30 · Anota: Jugador 1')
    expect(filas[1].textContent).toContain('12')
    fireEvent.click(screen.getByRole('button', { name: 'Usar estos equipos' }))
    expect(p.onUsar).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar' }))
    expect(p.onCambiar).toHaveBeenCalledTimes(1)
  })

  it('mejor bola (sin HCP de equipo): no va la columna HCP', () => {
    montar({ conHcp: false })
    expect(screen.queryByText('HCP')).toBeNull()
  })

  it('impar sin elegir: aviso rojo, «Sin pareja», un solo botón apagado hasta responder la pregunta', () => {
    const elegir = vi.fn()
    const p = montar({
      sinEquipo: ['Jugador 5'],
      trio: { aprobados: 5, nombre: 'Jugador 5', conOficial: true, eleccion: null, equipo: null, elegir },
    })
    expect(screen.getByTestId('sin-equipo').textContent).toContain('Sin pareja')
    expect(screen.queryByRole('button', { name: 'Cambiar' })).toBeNull()
    const usar = screen.getByRole('button', { name: 'Usar estos equipos' }) as HTMLButtonElement
    expect(usar.disabled).toBe(true)
    fireEvent.click(usar)
    expect(p.onUsar).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('trio-sumar'))
    expect(elegir).toHaveBeenCalledWith('trio')
    fireEvent.click(screen.getByTestId('trio-esperar'))
    expect(elegir).toHaveBeenCalledWith('esperar')
  })

  it('impar con trío elegido: se puede usar y cambiar la respuesta', () => {
    const elegir = vi.fn()
    montar({ trio: { aprobados: 5, nombre: 'Jugador 5', conOficial: true, eleccion: 'trio', equipo: 'Pareja 2', elegir } })
    expect((screen.getByRole('button', { name: 'Usar estos equipos' }) as HTMLButtonElement).disabled).toBe(false)
    expect(document.body.textContent).toContain('Jugador 5 juega en Pareja 2, de\u00a03.')
    // Dos «Cambiar» confundían: el de la línea del trío es «Cambiar respuesta»; el del pie sigue siendo «Cambiar».
    expect(screen.getByTestId('trio-cambiar').textContent).toBe('Cambiar respuesta')
    expect(screen.getAllByRole('button', { name: 'Cambiar' })).toHaveLength(1)
    fireEvent.click(screen.getByTestId('trio-cambiar'))
    expect(elegir).toHaveBeenCalledWith(null)
  })

  it('el equipo de 3 lleva la marca «· de 3»; las parejas no', () => {
    montar({ filas: [fila(1), fila(2, { jugadores: 'Jugador 3, Jugador 4 y Jugador 5', trio: true })] })
    const marcas = screen.getAllByTestId('marca-del-trio')
    expect(marcas).toHaveLength(1)
    expect(screen.getAllByTestId('equipo-propuesto')[1].textContent).toContain('Pareja 2 · de 3')
  })

  it('lector de pantalla: la cifra, «sin dato» si es «—» y «leyendo» mientras se lee', () => {
    montar({ filas: [fila(1), fila(2, { cifra: '—' }), fila(3, { cifra: '' })] })
    const sr = Array.from(document.querySelectorAll('.sr-only')).map((e) => e.textContent)
    expect(sr).toEqual([', HCP 5.4', ', HCP sin dato', ', HCP leyendo'])
  })

  it('mientras se escribe «Usar»: la pregunta del trío no se puede tocar ni dice «Sumando…» (elegir no escribe)', () => {
    const elegir = vi.fn()
    montar({ ocupado: true, sinEquipo: ['Jugador 5'], trio: { aprobados: 5, nombre: 'Jugador 5', conOficial: true, eleccion: null, equipo: null, elegir } })
    expect(document.body.textContent).not.toContain('Sumando')
    fireEvent.click(screen.getByTestId('trio-sumar'))
    fireEvent.click(screen.getByTestId('trio-esperar'))
    expect(elegir).not.toHaveBeenCalled()
  })

  it('impar con «esperar» elegido: lo dice y «Cambiar respuesta» vuelve a la pregunta', () => {
    const elegir = vi.fn()
    montar({ sinEquipo: ['Jugador 5'], trio: { aprobados: 5, nombre: 'Jugador 5', conOficial: true, eleccion: 'esperar', equipo: null, elegir } })
    expect(document.body.textContent).toContain('Esperamos a un jugador más: lo inscribes tú o entra con el link.')
    expect(screen.queryByTestId('trio-sumar')).toBeNull()
    const cambiar = screen.getByTestId('trio-cambiar')
    expect(cambiar.textContent).toBe('Cambiar respuesta')
    fireEvent.click(cambiar)
    expect(elegir).toHaveBeenCalledWith(null)
  })

  it('sin HCP leído: ofrece reintentar', () => {
    const p = montar({ errorDeHcp: true })
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(p.onReintentarHcp).toHaveBeenCalledTimes(1)
  })
})
