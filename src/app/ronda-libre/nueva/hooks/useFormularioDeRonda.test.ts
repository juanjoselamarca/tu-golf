// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { RondaReciente } from '@/lib/data/ronda-libre-nueva'
import { FORMATO_SKINS } from '@/golf/formats/skins/clave'
import { FORMATO_PERSONALIZADO } from '@/golf/formats/personalizado/config'

// Plan del usuario: lo controla cada test. El hook real lee la suscripción.
const acceso = vi.hoisted(() => ({ loading: false, pro: false }))
vi.mock('@/hooks/useAccesoNeto', () => ({
  useAccesoNeto: () => ({ loading: acceso.loading, puedeUsar: () => acceso.pro }),
}))

import { ID_DEL_CREADOR, teeDelRival, useFormularioDeRonda } from './useFormularioDeRonda'

const rondaVieja = (over: Partial<RondaReciente> = {}): RondaReciente => ({
  course_name: 'Club de Golf Los Leones', cancha: { club: 'C.G. Los Leones', recorrido: null }, course_id: null, tees: 'blanco', holes: 18, hoyo_inicio: 1, recorridos: [],
  formato_juego: 'match_play', modo_juego: 'neto', fecha: '2026-09-01', equiposDeClub: null, skins: null, jugadores: [
    { nombre: 'Juanjo', handicap: 12.4, tees: null, esCreador: true, perfilId: null },
    { nombre: 'Nico', handicap: 8.1, tees: 'azul', esCreador: false, perfilId: null },
  ],
  ...over,
})

beforeEach(() => {
  acceso.loading = false
  acceso.pro = false
})

describe('useFormularioDeRonda — modo según plan', () => {
  it('free: Stroke Play Neto → Match Play queda en Gross y con el Neto bloqueado', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.setModo('neto'))
    expect(result.current.modo).toBe('neto') // stroke play neto es libre
    expect(result.current.netoBloqueado).toBe(false)

    act(() => result.current.elegirFormato('match_play'))
    expect(result.current.modo).toBe('gross')
    expect(result.current.netoBloqueado).toBe(true)
  })

  it('free: volver a Stroke Play recupera el Neto que había pedido', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.setModo('neto'))
    act(() => result.current.elegirFormato('match_play'))
    act(() => result.current.elegirFormato('stroke_play'))
    expect(result.current.modo).toBe('neto')
  })

  it('free: repetir un Match Play Neto viejo arma un Match Play Gross', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.repetirRonda(rondaVieja()))
    expect(result.current.formato).toBe('match_play')
    expect(result.current.modo).toBe('gross')
  })

  it('free: Match Play Gross es libre y se respeta', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.elegirFormato('match_play'))
    act(() => result.current.setModo('gross'))
    expect(result.current.modo).toBe('gross')
  })

  it('Pro: Match Play Neto se respeta, al elegirlo y al repetir', () => {
    acceso.pro = true
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.elegirFormato('match_play'))
    act(() => result.current.setModo('neto'))
    expect(result.current.modo).toBe('neto')
    expect(result.current.netoBloqueado).toBe(false)

    const otro = renderHook(() => useFormularioDeRonda())
    act(() => otro.result.current.repetirRonda(rondaVieja()))
    expect(otro.result.current.modo).toBe('neto')
  })

  it('mientras el plan carga no se bloquea ni se corrige; al resolver free cae a Gross', () => {
    acceso.loading = true
    const { result, rerender } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.repetirRonda(rondaVieja()))
    expect(result.current.modo).toBe('neto')
    expect(result.current.netoBloqueado).toBe(false)

    acceso.loading = false
    rerender()
    expect(result.current.modo).toBe('gross')
    expect(result.current.netoBloqueado).toBe(true)
  })

  it('un modo_juego desconocido en una ronda vieja no se copia', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.repetirRonda(rondaVieja({ formato_juego: 'stroke_play', modo_juego: 'raro' })))
    expect(result.current.modo).toBe('gross')
  })
})

describe('useFormularioDeRonda — quién anota se deriva del formato', () => {
  it('Stroke Play solo: nadie que anotar por nadie, se pregunta y por defecto cada uno en su celular', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    expect(result.current.preguntaQuienAnota).toBe(true)
    expect(result.current.llevaElScoreDelGrupo).toBe(false)
    expect(result.current.rivales).toEqual([])
    expect(result.current.rivalesEnJuego).toEqual([])
  })

  it('"Yo, por todos" viene marcada, pero solo pesa cuando hay alguien más con nombre', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    expect(result.current.anotaPorTodos).toBe(true)
    act(() => result.current.agregarRival())
    // Una fila en blanco no es gente: solo, la ronda va a su propio scorer (R4794T).
    expect(result.current.llevaElScoreDelGrupo).toBe(false)
    act(() => result.current.actualizarRival(0, 'nombre', 'Nico'))
    expect(result.current.llevaElScoreDelGrupo).toBe(true)
    expect(result.current.rivalesConNombre.map(r => r.nombre)).toEqual(['Nico'])
  })

  it('"cada uno en su celular" cierra las filas que siguen en blanco', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.agregarRival())
    act(() => result.current.elegirQuienAnota(false))
    expect(result.current.llevaElScoreDelGrupo).toBe(false)
    expect(result.current.rivales).toEqual([])
  })

  it('"cada uno en su celular" guarda a los rivales escritos pero no los manda a la ronda', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.agregarRival({ nombre: 'Nico' }))
    act(() => result.current.elegirQuienAnota(false))
    expect(result.current.rivales.map(r => r.nombre)).toEqual(['Nico'])
    expect(result.current.rivalesEnJuego).toEqual([])
    expect(result.current.rivalesConNombre).toEqual([])

    act(() => result.current.elegirQuienAnota(true))
    expect(result.current.rivalesEnJuego.map(r => r.nombre)).toEqual(['Nico'])
  })

  it('Match Play y Stableford no preguntan: anota uno y el rival ya está abierto', () => {
    for (const formato of ['match_play', 'stableford'] as const) {
      const { result } = renderHook(() => useFormularioDeRonda())
      act(() => result.current.elegirFormato(formato))
      expect(result.current.preguntaQuienAnota).toBe(false)
      expect(result.current.llevaElScoreDelGrupo).toBe(true)
      expect(result.current.rivales).toHaveLength(1)
      expect(result.current.equipos).toEqual([])
    }
  })
})

describe('useFormularioDeRonda — «Cada uno» no queda pegado sin nadie más', () => {
  it('Cada uno → Match Play → quitar al rival → Stroke Play: vuelve a «La llevo yo» y se puede agregar', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.agregarRival({ nombre: 'Pedro' }))
    act(() => result.current.elegirQuienAnota(false))
    act(() => result.current.elegirFormato('match_play'))
    act(() => result.current.quitarRival(0))
    act(() => result.current.elegirFormato('stroke_play'))
    expect(result.current.anotaPorTodos).toBe(true)
    expect(result.current.llevaElScoreDelGrupo).toBe(false)
  })

  it('con gente, lo elegido se conserva al cambiar de formato', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.agregarRival({ nombre: 'Pedro' }))
    act(() => result.current.elegirQuienAnota(false))
    act(() => result.current.elegirFormato('stableford'))
    expect(result.current.anotaPorTodos).toBe(false)
  })
})

describe('useFormularioDeRonda — formatos por equipo (R4794T, 07-nov-2026)', () => {
  it('elegir Scramble arma Equipo 1 con el creador y UN compañero en blanco, sin preguntar nada', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.elegirFormato('scramble'))
    expect(result.current.preguntaQuienAnota).toBe(false)
    expect(result.current.llevaElScoreDelGrupo).toBe(true)
    expect(result.current.rivales).toHaveLength(1)
    expect(result.current.equipos).toEqual([
      { nombre: 'Equipo 1', miembros: [ID_DEL_CREADOR, result.current.rivales[0].id] },
    ])
  })

  it('volver de Scramble a Stroke Play apaga el modo de grupo y borra el compañero en blanco', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.elegirFormato('scramble'))
    act(() => result.current.elegirFormato('stroke_play'))
    expect(result.current.llevaElScoreDelGrupo).toBe(false)
    expect(result.current.rivales).toEqual([])
    expect(result.current.equipos).toEqual([])
  })

  it('volver a Stroke Play con un compañero escrito lo conserva y deja "yo anoto por todos"', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.elegirFormato('scramble'))
    act(() => result.current.actualizarRival(0, 'nombre', 'Nico'))
    act(() => result.current.elegirFormato('stroke_play'))
    expect(result.current.anotaPorTodos).toBe(true)
    expect(result.current.llevaElScoreDelGrupo).toBe(true)
    expect(result.current.rivales.map(r => r.nombre)).toEqual(['Nico'])
    expect(result.current.equipos).toEqual([])
  })

  it('"+ Agregar equipo rival" abre un segundo equipo con dos tarjetas en blanco', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.elegirFormato('scramble'))
    act(() => result.current.agregarEquipoRival())
    expect(result.current.rivales).toHaveLength(3)
    expect(result.current.equipos.map(e => e.miembros.length)).toEqual([2, 2])
    expect(result.current.equipos[1].nombre).toBe('Equipo 2')
    expect(result.current.equipos[1].miembros).toEqual(result.current.rivales.slice(1).map(r => r.id))
  })

  it('"+ Agregar compañero" suma al equipo pedido; con 4 en un solo equipo no cabe el rival', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.elegirFormato('scramble'))
    act(() => result.current.agregarRival(undefined, 0))
    act(() => result.current.agregarRival(undefined, 0))
    expect(result.current.rivales).toHaveLength(3)
    expect(result.current.equipos).toHaveLength(1)
    expect(result.current.equipos[0].miembros).toHaveLength(4)

    act(() => result.current.agregarEquipoRival())
    expect(result.current.equipos).toHaveLength(1)
    act(() => result.current.agregarRival(undefined, 0))
    expect(result.current.rivales).toHaveLength(3)
  })

  it('un jugador reciente ocupa la tarjeta en blanco del equipo en vez de sumar otra', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.elegirFormato('scramble'))
    const idEnBlanco = result.current.rivales[0].id
    act(() => result.current.agregarRival({ nombre: 'Nico', handicap: 8.1, tees: 'azul' }))
    expect(result.current.rivales).toHaveLength(1)
    expect(result.current.rivales[0]).toMatchObject({ id: idEnBlanco, nombre: 'Nico' })
    expect(result.current.equipos[0].miembros).toEqual([ID_DEL_CREADOR, idEnBlanco])
  })

  it('quitar al único compañero deja al creador solo en Equipo 1; quitar el último del rival borra el equipo', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.elegirFormato('scramble'))
    act(() => result.current.agregarEquipoRival())
    act(() => result.current.quitarRival(0))
    expect(result.current.equipos[0].miembros).toEqual([ID_DEL_CREADOR])

    act(() => result.current.quitarRival(0))
    act(() => result.current.quitarRival(0))
    expect(result.current.rivales).toEqual([])
    expect(result.current.equipos).toEqual([{ nombre: 'Equipo 1', miembros: [ID_DEL_CREADOR] }])
  })

  it('quitar un equipo se lleva a su gente; el equipo del creador no se quita', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.elegirFormato('scramble'))
    act(() => result.current.agregarEquipoRival())
    act(() => result.current.quitarEquipo(0))
    expect(result.current.equipos).toHaveLength(2)
    act(() => result.current.quitarEquipo(1))
    expect(result.current.equipos).toHaveLength(1)
    expect(result.current.rivales).toHaveLength(1)
  })

  it('mover al compañero en un Scramble 2+2 lo intercambia: el creador no queda solo; renombrar sólo toca el nombre', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.elegirFormato('scramble'))
    act(() => result.current.agregarEquipoRival())
    const [compañero, rival1, rival2] = result.current.rivales.map(r => r.id)
    act(() => result.current.moverAlEquipo(compañero))
    expect(result.current.equipos[0].miembros).toEqual([ID_DEL_CREADOR, rival2])
    expect(result.current.equipos[1].miembros).toEqual([rival1, compañero])

    act(() => result.current.renombrarEquipo(1, 'Los Cóndores'))
    expect(result.current.equipos[1].nombre).toBe('Los Cóndores')
    expect(result.current.equipos[1].miembros).toHaveLength(2)
  })

  it('Foursome 2+2 (los dos equipos llenos): mover cambia las parejas en vez de no hacer nada', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.elegirFormato('foursome'))
    act(() => result.current.agregarEquipoRival())
    const [compañero, rival1, rival2] = result.current.rivales.map(r => r.id)
    act(() => result.current.moverAlEquipo(compañero))
    expect(result.current.equipos.map(e => e.miembros)).toEqual([[ID_DEL_CREADOR, rival2], [rival1, compañero]])
    act(() => result.current.moverAlEquipo(rival1))
    expect(result.current.equipos.map(e => e.miembros)).toEqual([[ID_DEL_CREADOR, rival1], [rival2, compañero]])
  })

  it('con un solo equipo no hay a dónde mover a nadie', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.elegirFormato('scramble'))
    const antes = result.current.equipos
    act(() => result.current.moverAlEquipo(result.current.rivales[0].id))
    expect(result.current.equipos).toEqual(antes)
  })

  it('quitar el equipo al que se movió el creador lo devuelve al primero en vez de sacarlo de la ronda', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.elegirFormato('scramble'))
    act(() => result.current.agregarEquipoRival())
    const [compañero, , rival2] = result.current.rivales.map(r => r.id)
    act(() => result.current.moverAlEquipo(ID_DEL_CREADOR))
    expect(result.current.equipos[1].miembros).toContain(ID_DEL_CREADOR)
    expect(result.current.equipos[0].miembros).toEqual([rival2, compañero])

    act(() => result.current.quitarEquipo(1))
    expect(result.current.equipos).toHaveLength(1)
    expect(result.current.equipos[0].miembros).toEqual([ID_DEL_CREADOR, rival2, compañero])
    expect(result.current.rivales.map(r => r.id)).toEqual([compañero, rival2])
  })

  it('cambiar de Scramble a Best Ball conserva los equipos armados; a Foursome con 3 los rearma', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.elegirFormato('scramble'))
    act(() => result.current.agregarEquipoRival())
    act(() => result.current.renombrarEquipo(0, 'Nosotros'))
    const antes = result.current.equipos
    act(() => result.current.elegirFormato('best_ball'))
    expect(result.current.equipos).toEqual(antes)

    act(() => result.current.quitarRival(2))
    expect(result.current.equipos.map(e => e.miembros.length)).toEqual([2, 1])
    act(() => result.current.elegirFormato('foursome'))
    expect(result.current.equipos.map(e => e.miembros.length)).toEqual([2, 1])
    expect(result.current.equipos[0].nombre).toBe('Nosotros')
  })

  it('repetir una ronda de 4 en Scramble reparte 2+2, con todo cargado', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.repetirRonda(rondaVieja({
      formato_juego: 'scramble', modo_juego: 'gross',
      jugadores: [
        { nombre: 'Juanjo', handicap: 12.4, tees: null, esCreador: true, perfilId: null },
        { nombre: 'Nico', handicap: 8.1, tees: 'azul', esCreador: false, perfilId: null },
        { nombre: 'Pedro', handicap: 20, tees: null, esCreador: false, perfilId: null },
        { nombre: 'Max', handicap: 5, tees: null, esCreador: false, perfilId: null },
      ],
    })))
    expect(result.current.llevaElScoreDelGrupo).toBe(true)
    const [nico, pedro, max] = result.current.rivales.map(r => r.id)
    expect(result.current.equipos).toEqual([
      { nombre: 'Equipo 1', miembros: [ID_DEL_CREADOR, nico] },
      { nombre: 'Equipo 2', miembros: [pedro, max] },
    ])
  })

  it('repetir trae el género: un varón no hereda ni conserva el Rojo, una dama sí', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    const jugador = (nombre: string, genero: string | null, tees: string | null) =>
      ({ nombre, handicap: 10, tees, esCreador: false, perfilId: nombre, genero })
    act(() => result.current.repetirRonda(rondaVieja({
      formato_juego: 'stroke_play', tees: 'rojo',
      jugadores: [jugador('Ana', 'F', 'rojo'), jugador('Nico', 'M', 'rojo'), jugador('Pedro', 'M', null)],
    })))
    expect(result.current.rivales.map(r => [r.tees, r.genero])).toEqual([['rojo', 'F'], [null, 'M'], [null, 'M']])
    expect(result.current.rivales.map(r => teeDelRival(r, result.current.tees))).toEqual(['rojo', null, null])
    expect(result.current.problemaDelFormulario?.titulo).toBe('Falta un tee')
  })

  it('una tarjeta sin nombre dentro de un equipo pide el nombre, no "asignar a un equipo"', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.elegirFormato('scramble'))
    expect(result.current.problemaDelFormulario?.detalle).toBe('Escribe el nombre del jugador que falta.')

    act(() => result.current.agregarEquipoRival())
    expect(result.current.problemaDelFormulario?.detalle).toBe('Escribe el nombre de los 3 jugadores que faltan.')

    act(() => result.current.rivales.forEach((r, i) => result.current.actualizarRival(i, 'nombre', `Rival ${i}`)))
    expect(result.current.problemaDelFormulario).toBeNull()
  })

  it('en Stroke Play una tarjeta en blanco no pide nombre: no hay equipos que la esperen', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.agregarRival({ nombre: 'Nico' }))
    act(() => result.current.agregarRival())
    expect(result.current.rivalesEnJuego.some(r => !r.nombre.trim())).toBe(true)
    expect(result.current.problemaDelFormulario).toBeNull()
  })

  it('repetir una ronda de 2 en Scramble arma un solo equipo', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.repetirRonda(rondaVieja({ formato_juego: 'scramble', modo_juego: 'gross' })))
    expect(result.current.rivales.map(r => r.nombre)).toEqual(['Nico'])
    expect(result.current.equipos).toEqual([
      { nombre: 'Equipo 1', miembros: [ID_DEL_CREADOR, result.current.rivales[0].id] },
    ])
  })
})

describe('useFormularioDeRonda — jugadores recientes', () => {
  it('repetir una ronda trae a los rivales con su índice y su tee, sin el creador, anotando por todos', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    // El creador viene SEGUNDO: la base no garantiza el orden de los jugadores.
    act(() => result.current.repetirRonda(rondaVieja({
      formato_juego: 'stroke_play',
      jugadores: [
        { nombre: 'Nico', handicap: 8.1, tees: 'azul', esCreador: false, perfilId: null },
        { nombre: 'Juanjo', handicap: 12.4, tees: null, esCreador: true, perfilId: null },
        { nombre: 'Pedro', handicap: null, tees: null, esCreador: false, perfilId: null },
      ],
    })))
    expect(result.current.rivales.map(r => [r.nombre, r.handicap, r.tees])).toEqual([
      ['Nico', 8.1, 'azul'],
      ['Pedro', null, null],
    ])
    expect(result.current.llevaElScoreDelGrupo).toBe(true)
  })

  it('repetir una ronda que jugó solo queda en "cada uno en su celular"', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.repetirRonda(rondaVieja({
      formato_juego: 'stroke_play',
      jugadores: [{ nombre: 'Juanjo', handicap: 12.4, tees: null, esCreador: true, perfilId: null }],
    })))
    expect(result.current.llevaElScoreDelGrupo).toBe(false)
    expect(result.current.rivales).toEqual([])
  })

  it('un jugador reciente ocupa la tarjeta en blanco en vez de sumar otra', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.agregarRival())
    expect(result.current.rivales).toHaveLength(1)
    const idEnBlanco = result.current.rivales[0].id

    act(() => result.current.agregarRival({ nombre: 'Nico', handicap: 8.1, tees: 'azul' }))
    expect(result.current.rivales).toHaveLength(1)
    expect(result.current.rivales[0]).toMatchObject({ id: idEnBlanco, nombre: 'Nico', handicap: 8.1, tees: 'azul' })

    act(() => result.current.agregarRival({ nombre: 'Pedro', handicap: 20, tees: null }))
    expect(result.current.rivales.map(r => r.nombre)).toEqual(['Nico', 'Pedro'])
  })

  it('"+ Agregar jugador" siempre suma una tarjeta nueva, hasta el tope del formato', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.agregarRival())
    act(() => result.current.agregarRival())
    expect(result.current.rivales).toHaveLength(2)
    act(() => result.current.agregarRival())
    act(() => result.current.agregarRival())
    expect(result.current.rivales).toHaveLength(3)
  })
})

describe('useFormularioDeRonda — agregar varios a la vez', () => {
  const TRES = [{ nombre: 'Nico', handicap: 8.1, tees: 'azul' }, { nombre: 'Pedro', handicap: 20 }, { nombre: 'Tomás', handicap: null }]
  const nombres = (f: ReturnType<typeof useFormularioDeRonda>) => f.rivales.map(r => r.nombre)
  const montar = (...pasos: ((f: ReturnType<typeof useFormularioDeRonda>) => void)[]) => {
    const { result } = renderHook(() => useFormularioDeRonda())
    for (const paso of pasos) act(() => paso(result.current))
    return result
  }
  const agregar = (f: { current: ReturnType<typeof useFormularioDeRonda> }, bases: Parameters<ReturnType<typeof useFormularioDeRonda>['agregarRivales']>[0]) => {
    let afuera: unknown
    act(() => { afuera = f.current.agregarRivales(bases) })
    return afuera
  }

  it('tres de una vez quedan los tres, en orden y con sus datos', () => {
    const f = montar()
    expect(agregar(f, TRES)).toEqual([])
    expect(nombres(f.current)).toEqual(['Nico', 'Pedro', 'Tomás'])
    expect(f.current.rivales[0]).toMatchObject({ handicap: 8.1, tees: 'azul' })
    expect(new Set(f.current.rivales.map(r => r.id)).size).toBe(3)
  })

  it('primero ocupan la fila en blanco, que conserva su id', () => {
    const f = montar(n => n.agregarRival({ nombre: 'Ana' }), n => n.agregarRival())
    const enBlanco = f.current.rivales[1].id
    agregar(f, TRES.slice(0, 2))
    expect(nombres(f.current)).toEqual(['Ana', 'Nico', 'Pedro'])
    expect(f.current.rivales[1].id).toBe(enBlanco)
  })

  it('no pasan del tope de la ronda: los que no caben vuelven a quien los agregó', () => {
    const f = montar(n => n.agregarRival({ nombre: 'Ana' }))
    expect(agregar(f, TRES)).toEqual([TRES[2]])
    expect(nombres(f.current)).toEqual(['Ana', 'Nico', 'Pedro'])
  })

  it('en Match Play entra uno solo, en la fila que ya estaba abierta', () => {
    const f = montar(n => n.elegirFormato('match_play'))
    expect(agregar(f, TRES)).toEqual(TRES.slice(1))
    expect(nombres(f.current)).toEqual(['Nico'])
  })

  it('por equipos cada uno queda en un equipo y nadie en dos', () => {
    const f = montar(n => n.elegirFormato('scramble'))
    expect(agregar(f, TRES)).toEqual([])
    expect(nombres(f.current)).toEqual(['Nico', 'Pedro', 'Tomás'])
    expect(f.current.equipos.flatMap(e => e.miembros).sort()).toEqual([ID_DEL_CREADOR, ...f.current.rivales.map(r => r.id)].sort())
  })

  describe('por equipos se arman solos', () => {
    const porNombre = (f: ReturnType<typeof useFormularioDeRonda>) =>
      f.equipos.map(e => e.miembros.map(id => (id === ID_DEL_CREADOR ? 'yo' : f.rivales.find(r => r.id === id)?.nombre)))

    it.each(['scramble', 'best_ball', 'foursome'] as const)('%s: con cuatro quedan dos parejas, sin repartir a nadie', formato => {
      const f = montar(n => n.elegirFormato(formato))
      expect(agregar(f, TRES)).toEqual([])
      expect(porNombre(f.current)).toEqual([['yo', 'Nico'], ['Pedro', 'Tomás']])
    })

    it('da lo mismo agregarlos en dos veces', () => {
      const f = montar(n => n.elegirFormato('scramble'))
      agregar(f, TRES.slice(0, 1))
      expect(porNombre(f.current)).toEqual([['yo', 'Nico']])
      agregar(f, TRES.slice(1))
      expect(porNombre(f.current)).toEqual([['yo', 'Nico'], ['Pedro', 'Tomás']])
    })

    it('tres: en Scramble van en un equipo; en Foursome, que es de a dos, el tercero abre el otro', () => {
      const s = montar(n => n.elegirFormato('scramble'))
      agregar(s, TRES.slice(0, 2))
      expect(porNombre(s.current)).toEqual([['yo', 'Nico', 'Pedro']])
      const f = montar(n => n.elegirFormato('foursome'))
      expect(agregar(f, TRES.slice(0, 2))).toEqual([])
      expect(porNombre(f.current)).toEqual([['yo', 'Nico'], ['Pedro']])
    })

    it('el que llega después de quitar a alguien entra al equipo que quedó cojo, no al que ya está completo', () => {
      const f = montar(n => n.elegirFormato('scramble'))
      agregar(f, TRES)
      act(() => f.current.quitarRival(2))
      agregar(f, [{ nombre: 'Ana' }])
      expect(porNombre(f.current)).toEqual([['yo', 'Nico'], ['Pedro', 'Ana']])
    })

    it('los cuatro se pueden juntar en un equipo contra el par y volver a repartir, con los nombres de equipo', () => {
      const f = montar(n => n.elegirFormato('scramble'))
      agregar(f, TRES)
      act(() => f.current.renombrarEquipo(0, 'Los Duros'))
      act(() => f.current.juntarEquipos())
      expect(porNombre(f.current)).toEqual([['yo', 'Nico', 'Pedro', 'Tomás']])
      expect(f.current.equipos[0].nombre).toBe('Los Duros')
      act(() => f.current.repartirEquipos())
      expect(porNombre(f.current)).toEqual([['yo', 'Nico'], ['Pedro', 'Tomás']])
    })

    it('juntos se quedan juntos: quitar a uno y sumar a otro no los vuelve a partir; separarlos u otro equipo lo olvida', () => {
      const f = montar(n => n.elegirFormato('scramble'))
      agregar(f, TRES)
      act(() => f.current.juntarEquipos())
      act(() => f.current.quitarRival(2))
      agregar(f, [{ nombre: 'Ana' }])
      expect(porNombre(f.current)).toEqual([['yo', 'Nico', 'Pedro', 'Ana']])
      act(() => f.current.elegirFormato('best_ball'))
      act(() => f.current.quitarRival(0))
      agregar(f, [{ nombre: 'Max' }])
      expect(porNombre(f.current)).toEqual([['yo', 'Pedro', 'Ana', 'Max']])

      act(() => f.current.repartirEquipos())
      act(() => f.current.quitarEquipo(1))
      agregar(f, TRES.slice(0, 2))
      expect(f.current.equipos.map(e => e.miembros.length)).toEqual([2, 2])

      act(() => f.current.juntarEquipos())
      act(() => f.current.quitarRival(2))
      act(() => f.current.quitarRival(1))
      act(() => f.current.agregarEquipoRival())
      expect(f.current.equipos).toHaveLength(2)
      act(() => f.current.quitarEquipo(1))
      agregar(f, [{ nombre: 'Leo' }, { nombre: 'Gus' }])
      expect(f.current.equipos.map(e => e.miembros.length)).toEqual([2, 2])
    })

    it('en Foursome no se juntan: un equipo es de dos', () => {
      const f = montar(n => n.elegirFormato('foursome'))
      agregar(f, TRES)
      act(() => f.current.juntarEquipos())
      expect(f.current.equipos.map(e => e.miembros.length)).toEqual([2, 2])
    })

    it('la tarjeta que abre la pantalla de siempre sigue entrando al primer equipo con cupo', () => {
      const f = montar(n => n.elegirFormato('scramble'))
      act(() => { for (const nombre of ['Ana', 'Nico', 'Pedro']) f.current.agregarRival({ nombre }) })
      expect(porNombre(f.current)).toEqual([['yo', 'Ana', 'Nico', 'Pedro']])
    })
  })

  // Varias acciones del mismo toque: cada una parte de lo que dejó la anterior, no del último render.
  describe('combinadas con otra acción en el mismo manejador', () => {
    it('agregar después de editar conserva lo editado', () => {
      const f = montar(n => n.agregarRival({ nombre: 'Ana' }))
      act(() => { f.current.actualizarRival(0, 'handicap', 15); f.current.agregarRivales([{ nombre: 'Nico' }]) })
      expect(f.current.rivales).toMatchObject([{ nombre: 'Ana', handicap: 15 }, { nombre: 'Nico' }])
    })

    it('agregar después de quitar no revive al quitado, y su cupo queda libre', () => {
      const f = montar(n => { n.agregarRivales(TRES) })
      let afuera: unknown
      act(() => { f.current.quitarRival(0); afuera = f.current.agregarRivales([{ nombre: 'Ana' }]) })
      expect(afuera).toEqual([])
      expect(nombres(f.current)).toEqual(['Pedro', 'Tomás', 'Ana'])
    })

    it('agregar después de mover a alguien de equipo respeta el movimiento', () => {
      const f = montar(n => n.elegirFormato('scramble'), n => { n.agregarRivales(TRES.slice(0, 1)) }, n => n.agregarEquipoRival())
      const antes = f.current.equipos.map(e => [...e.miembros])
      const mueve = antes[0][antes[0].length - 1]
      act(() => { f.current.moverAlEquipo(mueve); f.current.agregarRivales([{ nombre: 'Ana' }]) })
      expect(f.current.equipos[1].miembros).toContain(mueve)
      expect(f.current.equipos[0].miembros).not.toContain(mueve)
    })

    it('dos agregar, o quitar dos veces al primero: ninguno se pierde ni queda en un equipo sin estar en la ronda', () => {
      const f = montar(n => n.elegirFormato('scramble'))
      act(() => { f.current.agregarRival({ nombre: 'Ana' }); f.current.agregarRival({ nombre: 'Nico' }); f.current.agregarRival({ nombre: 'Pedro' }) })
      expect(nombres(f.current)).toEqual(['Ana', 'Nico', 'Pedro'])
      act(() => { f.current.quitarRival(0); f.current.quitarRival(0) })
      expect(nombres(f.current)).toEqual(['Pedro'])
      expect(f.current.equipos.flatMap(e => e.miembros).sort()).toEqual([ID_DEL_CREADOR, f.current.rivales[0].id].sort())
    })
  })

  it('un nombre vacío no es un jugador y sin nadie que agregar no cambia nada', () => {
    const f = montar()
    expect(agregar(f, [{ nombre: '  ' }, {}])).toEqual([])
    expect(f.current.rivales).toEqual([])
  })
})

describe('useFormularioDeRonda — HCP a mano', () => {
  it('el creador y cada rival guardan su HCP a mano por separado, y null lo devuelve al índice', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.agregarRival({ nombre: 'Nico', handicap: 8.1 }))
    const nico = result.current.rivales[0].id
    act(() => result.current.ponerHcpManual(ID_DEL_CREADOR, 14))
    act(() => result.current.ponerHcpManual(nico, 9))
    expect(result.current.hcpManualDe(ID_DEL_CREADOR)).toBe(14)
    expect(result.current.hcpManualDe(nico)).toBe(9)
    // El índice escrito no se pisa: el HCP a mano es solo de esta ronda.
    expect(result.current.rivales[0].handicap).toBe(8.1)
    act(() => result.current.ponerHcpManual(nico, null))
    expect(result.current.hcpManualDe(nico)).toBeNull()
  })

  it('una fila con solo el HCP a mano no es una fila en blanco: «cada uno en su celular» no la borra', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.agregarRival())
    act(() => result.current.ponerHcpManual(result.current.rivales[0].id, 9))
    act(() => result.current.elegirQuienAnota(false))
    expect(result.current.rivales).toHaveLength(1)
  })
})

describe('useFormularioDeRonda — precargar la última ronda', () => {
  it('trae cancha, tee, hoyos, juego y hándicap, pero no a la gente', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    acceso.pro = true
    act(() => result.current.precargarUltimaRonda(rondaVieja({ course_id: 'c-1', tees: 'azul', formato_juego: 'stroke_play', modo_juego: 'neto' })))
    expect(result.current.cancha).toBe('Club de Golf Los Leones')
    expect(result.current.courseId).toBe('c-1')
    expect(result.current.tees).toBe('azul')
    expect(result.current.hoyosElegidos).toBe(18)
    expect(result.current.formato).toBe('stroke_play')
    expect(result.current.modo).toBe('neto')
    expect(result.current.rivales).toEqual([])
    expect(result.current.shotgun).toBe(false)
  })

  it('una ronda de 9 por la segunda vuelta vuelve a la segunda vuelta', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.precargarUltimaRonda(rondaVieja({ holes: 9, hoyo_inicio: 10, formato_juego: 'stroke_play' })))
    expect(result.current.hoyosElegidos).toBe(9)
    expect(result.current.mitad).toBe('back')
  })

  it('repetir una ronda de 9 por la segunda vuelta también vuelve a la segunda vuelta', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.repetirRonda(rondaVieja({ holes: 9, hoyo_inicio: 10, formato_juego: 'stroke_play' })))
    expect(result.current.hoyosElegidos).toBe(9)
    expect(result.current.mitad).toBe('back')
  })

  it('repetir no hereda la salida simultánea que estaba elegida en la pantalla', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.elegirHoyoDeSalida(7))
    expect(result.current.hoyoShotgun).toBe(7)
    act(() => result.current.repetirRonda(rondaVieja({ holes: 18, hoyo_inicio: 1, formato_juego: 'stroke_play' })))
    expect(result.current.shotgun).toBe(false)
    expect(result.current.hoyoShotgun).toBe(1)
  })

  it('un Skins o una Timba no se precargan: queda la ronda individual', () => {
    for (const formato_juego of [FORMATO_SKINS, FORMATO_PERSONALIZADO]) {
      const { result } = renderHook(() => useFormularioDeRonda())
      act(() => result.current.precargarUltimaRonda(rondaVieja({ formato_juego })))
      expect(result.current.formato).toBe('stroke_play')
    }
  })

  it('un Match Play se precarga con su rival abierto, en blanco', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.precargarUltimaRonda(rondaVieja()))
    expect(result.current.formato).toBe('match_play')
    expect(result.current.rivales.map(r => r.nombre)).toEqual([''])
  })
})

describe('useFormularioDeRonda — los nueves de la ronda repetida', () => {
  it('repetir o precargar los guarda con su cancha; elegir otra cancha a mano los suelta', () => {
    const { result } = renderHook(() => useFormularioDeRonda())
    act(() => result.current.repetirRonda(rondaVieja({ course_id: 'c1', holes: 9, recorridos: ['Sur'] })))
    expect(result.current.nuevesRepetidos).toEqual({ courseId: 'c1', recorridos: ['Sur'] })
    act(() => result.current.elegirCancha({ id: 'c2', nombre: 'Otra' }))
    expect(result.current.nuevesRepetidos).toBeNull()
    act(() => result.current.precargarUltimaRonda(rondaVieja({ course_id: 'c1', recorridos: ['Norte', 'Sur'] })))
    expect(result.current.nuevesRepetidos).toEqual({ courseId: 'c1', recorridos: ['Norte', 'Sur'] })
    act(() => result.current.limpiarCancha())
    expect(result.current.nuevesRepetidos).toBeNull()
  })
})
