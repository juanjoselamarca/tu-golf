import { describe, it, expect, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { SCORER_THEME } from '@/components/ronda/scorer-theme'
import { FilaDeAnotacion } from './FilaDeAnotacion'

afterEach(cleanup)

function fila(nombre: string, golpesQueRecibe: number) {
  return render(
    <FilaDeAnotacion
      nombre={nombre} golpesQueRecibe={golpesQueRecibe} numero="5" golpes={5} sinGolpesQueAnotar={false}
      resaltado={false} pending={false} onChange={() => {}} theme={SCORER_THEME}
    />,
  )
}

/** ¿Algún ancestro de `el` (hasta la fila) recorta lo que se le sale? */
function dentroDeUnRecorte(el: HTMLElement): boolean {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (p.style.overflow === 'hidden' || p.style.webkitLineClamp) return true
  }
  return false
}

describe('FilaDeAnotacion: los puntos de golpe nunca se recortan con el nombre (Fable 10-dic P1)', () => {
  it('apellido largo compuesto con 2 golpes: los dos puntos se dibujan fuera del bloque del nombre', () => {
    fila('Juan Subercaseaux-Errázuriz', 2)
    const puntos = screen.getByRole('img', { name: 'Recibe 2 golpes' })
    expect(puntos.children).toHaveLength(2)
    const nombre = screen.getByTestId('nombre-de-la-fila')
    expect(nombre.textContent).toBe('Juan Subercaseaux-Errázuriz')
    expect(nombre.contains(puntos)).toBe(false)
    expect(dentroDeUnRecorte(puntos)).toBe(false)
    // Hermanos en una fila flex: el nombre cede ancho (minWidth 0), los puntos no (flex 0 0 auto).
    expect(nombre.style.minWidth).toBe('0px')
    expect((puntos.parentElement as HTMLElement).style.flex).toBe('0 0 auto')
    expect(nombre.parentElement).toBe(puntos.parentElement?.parentElement)
  })

  it('una sola palabra larga (sin espacios) también deja los puntos fuera del recorte', () => {
    fila('Subercaseaux-Errázuriz', 1)
    const puntos = screen.getByRole('img', { name: 'Recibe 1 golpe' })
    expect(dentroDeUnRecorte(puntos)).toBe(false)
  })

  it('sin golpes no hay puntos y el nombre va entero', () => {
    fila('Max Undurraga', 0)
    expect(screen.queryByRole('img')).toBeNull()
    expect(screen.getByTestId('nombre-de-la-fila').textContent).toBe('Max Undurraga')
  })
})
