// @vitest-environment jsdom
// Simetría de la fila del cruce: los dos nombres al mismo tamaño (revisión PR 6: «Matías Vial» a 16 frente a
// «Joaquín Undurraga» a 14 en la misma fila). jsdom no hace layout: se simula con ancho por letra ∝ tamaño.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { CruceEnVivo, LlaveEnVivo } from '@/lib/data/tournaments/llave-en-vivo'
import { FilaDelCruce } from './FilaDelCruce'
import { filaDelCruce } from './llave-texto'

function layout(columna: number, letra = 0.6) {
  const tam = (el: HTMLElement) => parseFloat(el.style.fontSize) || 16
  const palabras = (el: HTMLElement) => (el.textContent ?? '').split(/\s+/).filter(Boolean).map((p) => p.length * tam(el) * letra)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(columna)
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return Math.max(columna, ...palabras(this))
  })
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return palabras(this).length * tam(this) * 1.25
  })
}
afterEach(() => { cleanup(); vi.restoreAllMocks() })

const cruce: CruceEnVivo = {
  ronda: 1, posicion: 0,
  a: { id: 'p1', nombre: 'Matías Vial', siembra: 1 },
  b: { id: 'p2', nombre: 'Joaquín Undurraga', siembra: 8 },
  ganador: null, decision: null, resultado: null, groupId: 'g1', estado: 'sin_empezar', match: null,
}
const llave: LlaveEnVivo = { tamano: 2, campeon: null, rondas: [{ ronda: 1, nombre: 'Final', cruces: [cruce] }] }

describe('FilaDelCruce: simetría de los nombres', () => {
  it('si un lado solo cabe a 14, los dos van a 14', () => {
    // «Undurraga» a 16 ≈ 86 px > 80 → 14; «Matías»/«Vial» caben a 16.
    layout(80)
    render(<FilaDelCruce fila={filaDelCruce(llave, cruce)} abierto={false} onToggle={() => {}} />)
    const tams = screen.getAllByTestId('nombre-de-la-fila').map((el) => el.dataset.tam)
    expect(tams).toEqual(['14', '14'])
  })

  it('si los dos caben a 16, los dos a 16', () => {
    layout(200)
    render(<FilaDelCruce fila={filaDelCruce(llave, cruce)} abierto={false} onToggle={() => {}} />)
    expect(screen.getAllByTestId('nombre-de-la-fila').map((el) => el.dataset.tam)).toEqual(['16', '16'])
  })
})
