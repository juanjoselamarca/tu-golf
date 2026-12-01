import { describe, expect, it } from 'vitest'
import { piezasDelCierre } from './piezas-del-cierre'

describe('piezasDelCierre', () => {
  it('un torneo que no es copa queda idéntico: podio y resultados solo cerrado, tabla siempre', () => {
    expect(piezasDelCierre({ cerrado: true, esCopa: false })).toEqual({ copa: false, podio: true, tabla: true })
    expect(piezasDelCierre({ cerrado: false, esCopa: false })).toEqual({ copa: false, podio: false, tabla: true })
  })

  it('una copa cerrada: la copa en vez del podio individual por gross y de la tabla individual', () => {
    expect(piezasDelCierre({ cerrado: true, esCopa: true })).toEqual({ copa: true, podio: false, tabla: false })
  })

  it('una copa en juego no cambia la ficha (su marcador vive en el en vivo)', () => {
    expect(piezasDelCierre({ cerrado: false, esCopa: true })).toEqual({ copa: false, podio: false, tabla: true })
  })
})
