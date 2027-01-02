// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { JugadorDelPaso2 } from '../../hooks/usePasoDeJugadores'
import { AvisosDeIndice } from './AvisosDeIndice'
import { FilaDelJugador } from './FilaDelJugador'

const nico: JugadorDelPaso2 = {
  id: 'r1', nombre: 'Nico', esCreador: false, conCuenta: true, genero: 'M', indice: null, hcpManual: null, hcp: null, sinHcp: false, tee: 'blanco', telefono: null,
}
const fila = (over: Partial<JugadorDelPaso2>) => render(<ul><FilaDelJugador jugador={{ ...nico, ...over }} neto nombreDelTee="Blanco" hayTees onAbrir={() => {}} /></ul>)
afterEach(cleanup)

describe('el cuadro del HCP', () => {
  it('sin índice lo pide; en una carta donde no le serviría, «—»', () => {
    fila({})
    expect(screen.getByText('Índice')).toBeTruthy()
    cleanup()
    fila({ sinHcp: true })
    expect(screen.queryByText('Índice')).toBeNull()
    expect(screen.getByText('—')).toBeTruthy()
  })
})

describe('AvisosDeIndice', () => {
  it('«Poner índice» solo si a alguien le sirve', () => {
    const onPonerIndice = vi.fn()
    render(<AvisosDeIndice avisos={[{ id: 'r1', texto: 'Nico juega gross.' }]} onPonerIndice={onPonerIndice} />)
    screen.getByRole('button', { name: 'Poner índice' }).click()
    expect(onPonerIndice).toHaveBeenCalledWith('r1')
    cleanup()
    render(<AvisosDeIndice avisos={[{ id: null, texto: 'Nico juega gross.' }]} onPonerIndice={onPonerIndice} />)
    expect(screen.getByText('Nico juega gross.')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
