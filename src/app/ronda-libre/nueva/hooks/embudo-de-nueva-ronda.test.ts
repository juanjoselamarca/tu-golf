import { describe, it, expect } from 'vitest'
import { avanzarEmbudo, datosParaRondaCreada, embudoNuevo, type FotoDeLaPantalla } from './embudo-de-nueva-ronda'

const foto = (over: Partial<FotoDeLaPantalla> = {}): FotoDeLaPantalla => ({
  variante: 'clasica', enPaso2: false, lista: true, tieneRecientes: false, hayCancha: false, canchaPrecargada: false, hayOtroJugador: false, ...over,
})
const T0 = 1_000_000
const nuevo = () => embudoNuevo('v1', T0)
const abierto = () => avanzarEmbudo(nuevo(), foto(), T0).estado

describe('avanzarEmbudo', () => {
  it('mientras carga no hay eventos ni corre el tiempo', () => {
    const r = avanzarEmbudo(nuevo(), foto({ lista: false }), T0)
    expect(r.eventos).toEqual([])
    expect(r.estado.abiertaEn).toBeNull()
  })

  it('al quedar usable: abierta, con la visita y si trae recientes', () => {
    const r = avanzarEmbudo(nuevo(), foto({ tieneRecientes: true }), T0)
    expect(r.eventos).toEqual([{
      nombre: 'nueva_ronda_abierta', datos: { visita_id: 'v1', variante: 'clasica', tiene_recientes: true, segundos_de_carga: 0 },
    }])
  })

  it('sin saber qué pantalla tocó no se da por abierta; al saberlo sale con la suya, y la espera no cuenta como carga', () => {
    const lista = avanzarEmbudo(nuevo(), foto({ variante: null, hayCancha: true }), T0 + 1000)
    expect(lista.eventos).toEqual([])
    expect(datosParaRondaCreada(lista.estado, T0 + 4000).segundos_desde_abrir).toBe(3)
    const r = avanzarEmbudo(lista.estado, foto({ variante: 'dos-pasos', hayCancha: true }), T0 + 3000)
    expect(r.eventos.map(e => e.nombre)).toEqual(['nueva_ronda_abierta', 'nueva_ronda_cancha_elegida'])
    expect(r.eventos[0].datos).toMatchObject({ variante: 'dos-pasos', segundos_de_carga: 1 })
  })

  it('paso 2 abierto: una vez por visita, con sus segundos y sin nada más', () => {
    const r = avanzarEmbudo(abierto(), foto({ enPaso2: true }), T0 + 9000)
    expect(r.eventos).toEqual([{ nombre: 'nueva_ronda_paso_2_abierto', datos: { visita_id: 'v1', segundos: 9 } }])
    expect(avanzarEmbudo(r.estado, foto({ enPaso2: true }), T0 + 12_000).eventos).toEqual([])
  })

  it('rondas sin leer: tiene_recientes null, no false', () => {
    const r = avanzarEmbudo(nuevo(), foto({ tieneRecientes: null }), T0)
    expect(r.eventos[0].datos.tiene_recientes).toBeNull()
  })

  it('la carga se cuenta aparte: lo que esperó va en abierta y no en los segundos de los pasos', () => {
    const cargando = avanzarEmbudo(nuevo(), foto({ lista: false }), T0 + 2000).estado
    const r = avanzarEmbudo(cargando, foto(), T0 + 5000)
    expect(r.eventos[0].datos).toEqual({ visita_id: 'v1', variante: 'clasica', tiene_recientes: false, segundos_de_carga: 5 })
    const paso = avanzarEmbudo(r.estado, foto({ hayCancha: true }), T0 + 8000)
    expect(paso.eventos[0].datos.segundos).toBe(3)
    expect(datosParaRondaCreada(paso.estado, T0 + 15_000).segundos_desde_abrir).toBe(10)
  })

  it('cancha elegida por el usuario: precargada false y los segundos desde abrir', () => {
    const r = avanzarEmbudo(abierto(), foto({ hayCancha: true }), T0 + 12_400)
    expect(r.eventos).toEqual([{ nombre: 'nueva_ronda_cancha_elegida', datos: { visita_id: 'v1', precargada: false, segundos: 12 } }])
  })

  it('cancha puesta por la pantalla: precargada true', () => {
    const r = avanzarEmbudo(abierto(), foto({ hayCancha: true, canchaPrecargada: true }), T0 + 20)
    expect(r.eventos[0].datos).toEqual({ visita_id: 'v1', precargada: true, segundos: 0 })
  })

  it('primer jugador además del creador: sus segundos', () => {
    const r = avanzarEmbudo(abierto(), foto({ hayOtroJugador: true }), T0 + 30_000)
    expect(r.eventos).toEqual([{ nombre: 'nueva_ronda_jugador_agregado', datos: { visita_id: 'v1', segundos: 30 } }])
  })

  it('cada paso una sola vez, aunque se borre y se vuelva a poner', () => {
    let { estado } = avanzarEmbudo(abierto(), foto({ hayCancha: true, hayOtroJugador: true }), T0 + 1000)
    const despues = [foto(), foto({ hayCancha: true }), foto({ hayOtroJugador: true }), foto({ lista: false })]
    for (const f of despues) {
      const r = avanzarEmbudo(estado, f, T0 + 2000)
      expect(r.eventos).toEqual([])
      estado = r.estado
    }
  })

  it('el reloj del teléfono corregido hacia atrás no da segundos negativos', () => {
    const r = avanzarEmbudo(abierto(), foto({ hayCancha: true }), T0 - 60_000)
    expect(r.eventos[0].datos.segundos).toBe(0)
  })
})

describe('datosParaRondaCreada', () => {
  it('la visita y los segundos desde abrir', () => {
    expect(datosParaRondaCreada(abierto(), T0 + 45_000)).toEqual({ visita_id: 'v1', segundos_desde_abrir: 45 })
  })
  it('sin haber abierto: segundos null', () => {
    expect(datosParaRondaCreada(nuevo(), T0)).toEqual({ visita_id: 'v1', segundos_desde_abrir: null })
  })
})
