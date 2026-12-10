import { describe, it, expect, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { SCORER_THEME } from '@/components/ronda/scorer-theme'
import { FilaDeAnotacion, RotuloAbreviable, unirDetalle } from './FilaDeAnotacion'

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

describe('unirDetalle: un «·» nunca queda solo al inicio ni al final de una línea (Fable 10-dic P1)', () => {
  it('cada parte lleva su «·» pegado delante y el bloque se corre ese ancho dentro de una caja que recorta', () => {
    render(<div>{unirDetalle([<span key="a">Gross +12</span>, <span key="b">1 fuera</span>])}</div>)
    const caja = screen.getByTestId('detalle-unido')
    expect(caja.style.overflow).toBe('hidden')
    expect(caja.className).toBe('detalle-de-la-fila')
    const lista = caja.firstElementChild as HTMLElement
    expect(lista.style.flexWrap).toBe('wrap')
    const seps = screen.getAllByTestId('separador-del-detalle')
    expect(seps).toHaveLength(2)
    // El «·» de la parte que abre una línea cae en el margen negativo, fuera de la caja.
    expect(lista.style.marginLeft).toBe(`-${seps[0].style.width}`)
    for (const sep of seps) {
      expect(sep.getAttribute('aria-hidden')).toBe('true')
      // Pegado a su parte: nunca un ítem flex suelto que pueda quedar solo en una línea.
      const parte = sep.parentElement as HTMLElement
      expect(parte.parentElement).toBe(lista)
      expect(parte.style.whiteSpace).toBe('nowrap')
      expect(parte.firstElementChild).toBe(sep)
    }
    expect(lista.textContent).toBe('·Gross +12·1 fuera')
  })

  it('sin partes no dibuja nada', () => {
    expect(unirDetalle([])).toBeNull()
  })

  it('RotuloAbreviable: sin forma corta solo se esconde a la vista; el lector de pantalla lee la larga', () => {
    const { container } = render(<span><RotuloAbreviable largo="Gross" />+12</span>)
    const largo = container.querySelector('.rotulo-largo') as HTMLElement
    expect(largo.textContent).toBe('Gross ')
    expect(largo.getAttribute('aria-hidden')).toBeNull()
    expect(container.querySelector('.rotulo-corto')).toBeNull()
    expect(container.textContent).toBe('Gross +12')
  })
  it('RotuloAbreviable con forma corta: la corta es solo visual', () => {
    const { container } = render(<span><RotuloAbreviable largo="Hándicap" corto="HCP" />12</span>)
    const corto = container.querySelector('.rotulo-corto') as HTMLElement
    expect(corto.textContent).toBe('HCP ')
    expect(corto.getAttribute('aria-hidden')).toBe('true')
    expect(corto.getAttribute('title')).toBe('Hándicap')
  })
})
