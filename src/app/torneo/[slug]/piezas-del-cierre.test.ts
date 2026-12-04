import { describe, expect, it } from 'vitest'
import { piezasDelCierre } from './piezas-del-cierre'

describe('piezasDelCierre', () => {
  it('un torneo que no es copa queda idéntico: podio y resultados solo cerrado, tabla siempre', () => {
    for (const enJuego of [true, false]) {
      expect(piezasDelCierre({ cerrado: true, enJuego, esCopa: false })).toEqual({ copa: false, copaEnJuego: false, podio: true, tabla: true })
      expect(piezasDelCierre({ cerrado: false, enJuego, esCopa: false })).toEqual({ copa: false, copaEnJuego: false, podio: false, tabla: true })
    }
  })

  it('una copa cerrada: la copa final en vez del podio individual por gross y de la tabla individual', () => {
    expect(piezasDelCierre({ cerrado: true, enJuego: false, esCopa: true })).toEqual({ copa: true, copaEnJuego: false, podio: false, tabla: false })
  })

  it('una copa en juego: la copa en vivo, nunca la tabla individual por golpes', () => {
    expect(piezasDelCierre({ cerrado: false, enJuego: true, esCopa: true })).toEqual({ copa: false, copaEnJuego: true, podio: false, tabla: false })
  })

  it('una copa por jugar: ni copa ni tabla individual (la ficha es la tarjeta del evento)', () => {
    expect(piezasDelCierre({ cerrado: false, enJuego: false, esCopa: true })).toEqual({ copa: false, copaEnJuego: false, podio: false, tabla: false })
  })
})
