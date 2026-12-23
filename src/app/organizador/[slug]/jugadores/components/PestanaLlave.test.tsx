// @vitest-environment jsdom
// Pestaña Llave (revisión PR 6): sin título que repita la pestaña, nombres enteros (nunca «…») en la hoja de decidir y
// en los retirados, y el spinner de reincorporar solo en la fila de quien se reincorpora.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'

const estado = vi.hoisted(() => ({ reincorporando: null as string | null }))
vi.mock('../hooks/useLlave', async (original) => {
  const real = await original<typeof import('../hooks/useLlave')>()
  const retirados = [
    { id: 'p3', nombre: 'Joaquín Undurraga Errázuriz', indice: 9, status: 'withdrawn' },
    { id: 'p4', nombre: 'Matías Vial', indice: 3, status: 'withdrawn' },
  ]
  const LLAVE = { tamano: 2, campeon: 'p4', rondas: [{ ronda: 1, nombre: 'Final', cruces: [{
    ronda: 1, posicion: 0, a: { id: 'p3', nombre: retirados[0].nombre, siembra: 1 }, b: { id: 'p4', nombre: 'Matías Vial', siembra: 2 },
    ganador: 'p4', decision: 'walkover', resultado: null, groupId: null, estado: 'decidido', match: null,
  }] }] }
  return {
    ...real,
    useLlave: () => ({
      datos: { llave: LLAVE, filas: [], inscritos: retirados },
      errorDeLectura: null, reintentar: vi.fn(), ocupado: estado.reincorporando ? 'reincorporar' : null,
      reincorporando: estado.reincorporando, sinEmpezar: false, enJuego: true, armada: true, siembra: [], motivoParaArmar: null,
      retirados, hayPorAvanzar: false, nombreDe: () => '', fueraDe: () => null, accionDe: () => null, decisionDe: () => 'retiro',
      armar: vi.fn(), ajuste: { orden: null, visible: false, abrir: vi.fn(), cerrar: vi.fn(), mover: vi.fn(), guardar: vi.fn() },
      decision: { fila: null, abrir: vi.fn(), cerrar: vi.fn(), confirmar: vi.fn() },
      confirmarGanador: vi.fn(), deshacer: vi.fn(), reconciliar: vi.fn(), reincorporar: vi.fn(), confirmModalProps: { isOpen: false, onConfirm: vi.fn(), onCancel: vi.fn(), title: '', description: '' },
    }),
  }
})

import { PestanaLlave } from './PestanaLlave'
import { DecidirCruceSheet } from './DecidirCruceSheet'

afterEach(() => { cleanup(); estado.reincorporando = null })

const sinCorte = (el: HTMLElement) => {
  expect(el.style.textOverflow).toBe('')
  expect(el.style.whiteSpace).not.toBe('nowrap')
  expect(el.style.overflow).not.toBe('hidden')
}

describe('PestanaLlave', () => {
  it('sin h2 «Llave»: la pestaña ya lo dice', () => {
    render(<PestanaLlave slug="s" tournamentId="T" status="in_progress" onCambio={vi.fn()} />)
    expect(screen.queryByRole('heading', { name: 'Llave' })).toBeNull()
    expect(screen.getByRole('region', { name: 'Llave' })).toBeTruthy()
  })

  it('retirados: el nombre entero, sin «…»', () => {
    render(<PestanaLlave slug="s" tournamentId="T" status="in_progress" onCambio={vi.fn()} />)
    const nombres = screen.getAllByTestId('llave-retirado-nombre')
    expect(nombres[0].textContent).toBe('Joaquín Undurraga Errázuriz')
    nombres.forEach(sinCorte)
  })

  it('reincorporar: el spinner solo en la fila de quien se reincorpora', () => {
    estado.reincorporando = 'p3'
    render(<PestanaLlave slug="s" tournamentId="T" status="in_progress" onCambio={vi.fn()} />)
    const [fila1, fila2] = screen.getAllByTestId('llave-retirado')
    expect(within(fila1).getByTestId('llave-reincorporar').getAttribute('aria-busy')).toBe('true')
    expect(within(fila2).getByTestId('llave-reincorporar').getAttribute('aria-busy')).not.toBe('true')
  })
})

describe('DecidirCruceSheet', () => {
  it('los nombres van enteros, partidos en palabras, nunca con «…»', () => {
    const fila = {
      clave: '1-0',
      cruce: { ronda: 1, posicion: 0, a: { id: 'a', nombre: 'Joaquín Undurraga Errázuriz', siembra: 1 }, b: { id: 'b', nombre: 'Matías Vial', siembra: 2 }, ganador: null, decision: null, resultado: null, groupId: 'g', estado: 'sin_terminar', match: null },
    } as never
    render(<DecidirCruceSheet fila={fila} decision="desempate" fueraDe={() => null} guardando={false} onCerrar={vi.fn()} onConfirmar={vi.fn()} />)
    const nombres = screen.getAllByTestId('decidir-nombre')
    expect(nombres.map((n) => n.textContent)).toEqual(['Joaquín Undurraga Errázuriz', 'Matías Vial'])
    nombres.forEach(sinCorte)
  })
})
