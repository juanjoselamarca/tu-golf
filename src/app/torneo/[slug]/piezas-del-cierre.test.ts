import { describe, expect, it } from 'vitest'
import type { EstadoDelTorneo } from '@/golf/tournament-live-status'
import { piezasDelCierre } from './piezas-del-cierre'

const ESTADOS: EstadoDelTorneo[] = ['borrador', 'por_jugar', 'en_curso', 'finalizado', 'vencido']
const NADA = { copa: false, copaEnJuego: false, copaPorJugar: false, podio: false, tabla: false }

describe('piezasDelCierre', () => {
  it('un torneo que no es copa queda idéntico: podio y resultados solo cerrado, tabla siempre', () => {
    expect(piezasDelCierre({ cerrado: true, estado: 'finalizado', esCopa: false })).toEqual({ ...NADA, podio: true, tabla: true })
    for (const estado of ESTADOS) {
      expect(piezasDelCierre({ cerrado: false, estado, esCopa: false })).toEqual({ ...NADA, tabla: true })
    }
  })

  it('una copa cerrada: la copa final en vez del podio individual por gross y de la tabla individual', () => {
    expect(piezasDelCierre({ cerrado: true, estado: 'finalizado', esCopa: true })).toEqual({ ...NADA, copa: true })
  })

  it('una copa en juego: la copa en vivo, nunca la tabla individual por golpes', () => {
    expect(piezasDelCierre({ cerrado: false, estado: 'en_curso', esCopa: true })).toEqual({ ...NADA, copaEnJuego: true })
  })

  it('una copa finalizada por fecha y sin cerrar: la copa al día (antes la ficha quedaba en blanco)', () => {
    expect(piezasDelCierre({ cerrado: false, estado: 'finalizado', esCopa: true })).toEqual({ ...NADA, copaEnJuego: true })
  })

  it('una copa vencida (pasó la fecha sin iniciarse): la copa al día, no una ficha vacía', () => {
    expect(piezasDelCierre({ cerrado: false, estado: 'vencido', esCopa: true })).toEqual({ ...NADA, copaEnJuego: true })
  })

  it('una copa por jugar o en borrador: la tarjeta del evento, ni copa ni tabla individual', () => {
    for (const estado of ['por_jugar', 'borrador'] as const) {
      expect(piezasDelCierre({ cerrado: false, estado, esCopa: true })).toEqual({ ...NADA, copaPorJugar: true })
    }
  })

  it('ningún estado deja la ficha sin contenido: siempre hay copa, copa al día, tarjeta del evento o tabla', () => {
    for (const estado of ESTADOS) {
      for (const esCopa of [true, false]) {
        // Cerrado (closed/published) solo existe finalizado.
        for (const cerrado of estado === 'finalizado' ? [true, false] : [false]) {
          const p = piezasDelCierre({ cerrado, estado, esCopa })
          const contenidos = [p.copa, p.copaEnJuego, p.copaPorJugar, p.tabla].filter(Boolean)
          expect(contenidos, `${estado} · copa ${esCopa} · cerrado ${cerrado}`).toHaveLength(1)
        }
      }
    }
  })
})
