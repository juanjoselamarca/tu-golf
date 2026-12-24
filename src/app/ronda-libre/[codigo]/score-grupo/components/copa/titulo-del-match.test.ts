import { describe, expect, it } from 'vitest'
import { tituloDelMatch } from './MatchDeLaSalida'
import { hojaFinalizarGrupo } from '@/components/ronda/finalizar-copy'

describe('tituloDelMatch — un cruce de llave se llama como en la llave (Fable v2 P2-5)', () => {
  it('copa sin llave: «Match N» si el grupo trae número; si no, su nombre', () => {
    expect(tituloDelMatch('Grupo 3')).toEqual({ titulo: 'Match 3', finalizar: 'Finalizar match 3' })
    expect(tituloDelMatch('Capitanes')).toEqual({ titulo: 'Capitanes', finalizar: 'Finalizar match' })
    expect(tituloDelMatch(null)).toEqual({ titulo: 'Match', finalizar: 'Finalizar match' })
  })

  it('cruce: «Semifinal 2» y «Final» tal cual (no «Match 2»); los de la ronda 1 ya son «Match N»', () => {
    expect(tituloDelMatch('Semifinal 2', true)).toEqual({ titulo: 'Semifinal 2', finalizar: 'Finalizar Semifinal 2' })
    expect(tituloDelMatch('Cuartos 1', true).titulo).toBe('Cuartos 1')
    expect(tituloDelMatch('Final', true)).toEqual({ titulo: 'Final', finalizar: 'Finalizar match' })
    expect(tituloDelMatch('Match 4', true)).toEqual({ titulo: 'Match 4', finalizar: 'Finalizar match 4' })
  })

  it('la hoja de un cruce sin terminar nombra el cruce del botón', () => {
    const base = { esTimba: false, esSkins: false, hoyosSinJugarTimba: [], hoyosNadieJugoTimba: [], parEnPantallaTimba: null, hoyosPorMarcar: 0, resultadoMatch: null }
    const hoja = hojaFinalizarGrupo({ ...base, cruceSinTerminar: true, quedoEnElHoyo: 14, finalizarCual: tituloDelMatch('Cuartos 1', true).finalizar })
    expect(hoja.titulo).toBe('¿Cerrar Cuartos 1 sin terminar?')
  })
})
