/**
 * Pareja de torneo con hándicap del comité (`handicap_origen` 'comite', LB Open Padre-Hijo). Revisión Fable de #933:
 * grabada como 'club' quedaba como "equipo sin jugadores" (un celular por equipo sin anotador = nadie anotaba, nombres
 * ocultos, sin historial). Es una pareja real: lo único que comparte con el club es el hándicap fijado.
 */
import { describe, it, expect } from 'vitest'
import {
  esEquipoDeClub,
  equipoQueJuega,
  handicapDeEquipoFijado,
  integrantesQueSeMuestran,
  leerHandicapOrigen,
  llevaHandicapDeClub,
  participantesDeLaRonda,
  vaSoloPorEstructura,
} from './equipos-de-club'
import { entradaAlScorerDeEquipos, equiposQueAnota, unCelularPorEquipo } from './anotador-de-equipo'
import { anotacionDeLaTarjeta } from '@/golf/torneo/tarjeta-del-grupo'

const PADRE = 'u-padre'
const HIJO = 'u-hijo'
const ORGANIZADOR = 'u-org'

// La tarjeta del grupo tal como la arma `materializeGroupScorecard` sin anotador.
const ronda = {
  formato_juego: 'scramble',
  creador_id: ORGANIZADOR,
  ...anotacionDeLaTarjeta(null),
  ronda_libre_jugadores: [{ user_id: PADRE }, { user_id: HIJO }],
}
const pareja = { id: 'E1', handicap_origen: 'comite' as const, anotador_user_id: null, jugadorIds: ['j-padre', 'j-hijo'] }

describe('handicapDeEquipoFijado — fuente única de "no se recalcula"', () => {
  it('club y comité están fijados; calculado y una lectura sin la columna, no', () => {
    expect(handicapDeEquipoFijado({ handicap_origen: 'comite' })).toBe(true)
    expect(handicapDeEquipoFijado({ handicap_origen: 'club' })).toBe(true)
    expect(handicapDeEquipoFijado({ handicap_origen: 'calculado' })).toBe(false)
    expect(handicapDeEquipoFijado({})).toBe(false)
  })

  it('leerHandicapOrigen conserva comite (antes se normalizaba a calculado) y lo desconocido es calculado', () => {
    expect(leerHandicapOrigen('comite')).toBe('comite')
    expect(leerHandicapOrigen('club')).toBe('club')
    expect(leerHandicapOrigen('otro')).toBe('calculado')
    expect(leerHandicapOrigen(null)).toBe('calculado')
  })
})

describe('pareja del comité: una pareja real, no un equipo de club', () => {
  it('no es de club ni lleva la hoja del hándicap de club', () => {
    expect(esEquipoDeClub(pareja)).toBe(false)
    expect(llevaHandicapDeClub(pareja, 'neto')).toBe(false)
  })

  it('muestra a sus jugadores y ellos juegan en ella (historial, coach, índice)', () => {
    expect(integrantesQueSeMuestran(pareja, ['Padre', 'Hijo'])).toEqual(['Padre', 'Hijo'])
    expect(vaSoloPorEstructura([pareja], 'j-padre')).toBe(false)
    expect(equipoQueJuega([pareja], 'j-hijo')).toBe(pareja)
    expect(participantesDeLaRonda(['j-padre', 'j-hijo'], [pareja])).toEqual({ jugadores: 2, equipos: 1 })
  })

  it('scramble sin anotador: no es un celular por equipo y cualquiera de los dos anota por el flujo normal', () => {
    expect(ronda.admin_mode).toBe(false)
    expect(unCelularPorEquipo(ronda, [pareja])).toBe(false)
    for (const quien of [PADRE, HIJO]) {
      expect(entradaAlScorerDeEquipos(ronda, [pareja], quien)).toBe('anota')
      expect(equiposQueAnota(ronda, [pareja], quien)).toEqual([pareja])
    }
  })

  it('con anotador del comité, el anotador entra a anotar aunque no juegue', () => {
    const conAnotador = { ...ronda, ...anotacionDeLaTarjeta('u-otro-padre') }
    expect(entradaAlScorerDeEquipos(conAnotador, [pareja], 'u-otro-padre')).toBe('anota')
  })
})
