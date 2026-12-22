import { describe, it, expect } from 'vitest'
import { abreHaciaArriba, bordeSuperiorDeLaBarraInferior } from './menu-desplegable'

describe('abreHaciaArriba', () => {
  // 390 × 844 con la barra inferior desde y = 770 (el botón central sube a 752).
  it('la última fila: hacia abajo quedaría bajo la barra → arriba', () => {
    expect(abreHaciaArriba({ top: 700, bottom: 744 }, 230, 752)).toBe(true)
  })
  it('una fila alta: cabe abajo → abajo', () => {
    expect(abreHaciaArriba({ top: 200, bottom: 244 }, 230, 752)).toBe(false)
  })
  it('no cabe ni abajo ni arriba (pantalla muy baja): abajo, como siempre', () => {
    expect(abreHaciaArriba({ top: 100, bottom: 144 }, 230, 300)).toBe(false)
  })
})

describe('bordeSuperiorDeLaBarraInferior', () => {
  const caja = (top: number, height = 10) => () => ({ top, height, bottom: top + height, left: 0, right: 0, width: 0, x: 0, y: top, toJSON: () => ({}) }) as DOMRect

  it('sin barra: el alto de la ventana', () => {
    document.body.innerHTML = ''
    expect(bordeSuperiorDeLaBarraInferior(document, { innerHeight: 844 } as Window)).toBe(844)
  })

  it('con barra: su borde, o lo que sobresale de ella (el botón central)', () => {
    document.body.innerHTML = '<nav data-navbar="bottom"><div id="fab"></div><a id="link"></a></nav>'
    const nav = document.querySelector('nav')!
    nav.getBoundingClientRect = caja(770, 74)
    document.getElementById('fab')!.getBoundingClientRect = caja(752, 56)
    document.getElementById('link')!.getBoundingClientRect = caja(772, 48)
    expect(bordeSuperiorDeLaBarraInferior(document, { innerHeight: 844 } as Window)).toBe(752)
  })
})
