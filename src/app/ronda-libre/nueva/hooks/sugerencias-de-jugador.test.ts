import { teeIgualODelMismoColor } from '@/golf/courses/tees-de-recorridos'
import { describe, expect, it } from 'vitest'
import type { RondaReciente } from '@/lib/data/ronda-libre-nueva'
import {
  cuentaQueCalza,
  jugadoresFrecuentes,
  jugadoresRecordados,
  normalizarNombre,
  RECORDADOS_SIN_ESCRIBIR,
  sugerenciasDeJugador,
  SUGERENCIAS_MAXIMAS,
} from './sugerencias-de-jugador'

const ronda = (jugadores: RondaReciente['jugadores']): RondaReciente => ({
  course_name: 'C.G. Los Leones', cancha: { club: 'C.G. Los Leones', recorrido: null }, course_id: 'c1', tees: 'blanco', holes: 18, hoyo_inicio: 1,
  formato_juego: 'stroke_play', modo_juego: 'neto', fecha: '2026-12-20', jugadores, equiposDeClub: null, skins: null,
} as RondaReciente)

const j = (nombre: string, extra: Partial<RondaReciente['jugadores'][number]> = {}) => ({
  nombre, handicap: 16, tees: 'blanco', esCreador: false, perfilId: null, ...extra,
})

const todos = (t: string) => t.toLowerCase()
const vacio = new Set<string>()

describe('jugadoresRecordados', () => {
  it('uno por nombre, con los datos de la ronda más reciente, sin el creador', () => {
    const r = jugadoresRecordados([
      ronda([j('Juan Pérez', { esCreador: true }), j('Rodrigo Silva', { handicap: 15.2, tees: 'azul' })]),
      ronda([j('rodrigo  silva', { handicap: 18 }), j('María Paz', { tees: 'rojo' })]),
    ], todos)
    expect(r.map(x => [x.nombre, x.indice, x.tee])).toEqual([['Rodrigo Silva', 15.2, 'azul'], ['María Paz', 16, 'rojo']])
  })

  it('un tee que no existe en la cancha de hoy no se arrastra: hereda el de la ronda', () => {
    const [r] = jugadoresRecordados([ronda([j('Rodrigo', { tees: 'dorado' })])], t => teeIgualODelMismoColor(['azul', 'blanco'], t))
    expect(r.tee).toBeNull()
  })

  it('en una cancha de nueves conserva su color aunque hoy sea otra combinación', () => {
    const lista = ['azul_norte_este', 'blanco_norte_este']
    const [r] = jugadoresRecordados([ronda([j('Rodrigo', { tees: 'azul_norte_sur' })])], t => teeIgualODelMismoColor(lista, t))
    expect(r.tee).toBe('azul_norte_este')
  })

  it('conserva la cuenta del jugador si la tenía', () => {
    const [r] = jugadoresRecordados([ronda([j('Diego Aguirre', { perfilId: 'p-diego' })])], todos)
    expect(r).toMatchObject({ perfilId: 'p-diego', clave: 'p-diego' })
  })
})

describe('jugadoresFrecuentes — «Has jugado con»', () => {
  const nombres = (rondas: RondaReciente[]) => jugadoresFrecuentes(rondas, todos).map(x => x.nombre)

  it('primero con quien más juega; con las mismas rondas, el más reciente; sin el creador', () => {
    expect(nombres([
      ronda([j('Yo', { esCreador: true }), j('Nueva')]),
      ronda([j('Yo', { esCreador: true }), j('Reciente'), j('Pedro')]),
      ronda([j('Yo', { esCreador: true }), j('pedro'), j('Nico')]),
      ronda([j('Yo', { esCreador: true }), j('PEDRO'), j('Nico')]),
    ])).toEqual(['Pedro', 'Nico', 'Nueva', 'Reciente'])
  })

  it('cuenta rondas, no apariciones: un nombre repetido en la misma ronda vale una', () => {
    expect(nombres([ronda([j('Nico')]), ronda([j('Juan'), j('Juan')]), ronda([j('Nico')])])).toEqual(['Nico', 'Juan'])
  })

  it('lleva el índice y el tee de la última vez, con el tee que tiene la cancha de hoy', () => {
    const rondas = [
      ronda([j('Rodrigo', { handicap: 15.2, tees: 'azul_norte_sur' })]),
      ronda([j('Rodrigo', { handicap: 18, tees: 'blanco' }), j('Ana', { tees: 'dorado' })]),
    ]
    const hoy = ['azul_norte_este', 'blanco_norte_este']
    expect(jugadoresFrecuentes(rondas, t => teeIgualODelMismoColor(hoy, t)).map(x => [x.nombre, x.indice, x.tee]))
      .toEqual([['Rodrigo', 15.2, 'azul_norte_este'], ['Ana', 16, null]])
  })

  it('una cuenta es una sola persona aunque haya cambiado de nombre', () => {
    const r = jugadoresFrecuentes([
      ronda([j('Diego Aguirre', { perfilId: 'p1' })]), ronda([j('Nico')]), ronda([j('Diego A.', { perfilId: 'p1' })]),
    ], todos)
    expect(r.map(x => [x.clave, x.nombre])).toEqual([['p1', 'Diego Aguirre'], ['nico', 'Nico']])
  })

  it('el Rojo es solo de damas: no se le recuerda a un varón; a una dama y a quien no se le sabe el género, sí', () => {
    const r = jugadoresFrecuentes([ronda([
      j('Diego', { perfilId: 'p1', genero: 'M', tees: 'rojo' }), j('Ana', { perfilId: 'p2', genero: 'F', tees: 'rojo' }),
      j('Cris', { tees: 'rojo' }), j('Max', { perfilId: 'p3', genero: 'M', tees: 'azul' }),
    ])], todos)
    expect(r.map(x => [x.nombre, x.tee, x.genero])).toEqual([
      ['Diego', null, 'M'], ['Ana', 'rojo', 'F'], ['Cris', 'rojo', null], ['Max', 'azul', 'M'],
    ])
  })

  it('es la misma gente que se sugiere al escribir, en otro orden', () => {
    const rondas = [ronda([j('Nueva')]), ronda([j('Pedro')]), ronda([j('Pedro')])]
    expect(jugadoresRecordados(rondas, todos).map(x => x.nombre)).toEqual(['Nueva', 'Pedro'])
    expect(nombres(rondas)).toEqual(['Pedro', 'Nueva'])
  })
})

describe('sugerenciasDeJugador', () => {
  const recordados = jugadoresRecordados([ronda([
    j('Rodrigo Silva'), j('Ana Rojas'), j('Pedro'), j('Max'), j('Nico'), j('Diego Aguirre', { perfilId: 'p-diego' }),
  ])], todos)

  it('con el campo vacío, los recordados que no están en la ronda', () => {
    const s = sugerenciasDeJugador({ texto: '', recordados, cuentas: [], nombresEnLaRonda: new Set(['rodrigo silva']), perfilesEnLaRonda: vacio })
    expect(s).toHaveLength(RECORDADOS_SIN_ESCRIBIR)
    expect(s.map(x => x.nombre)).not.toContain('Rodrigo Silva')
  })

  it('«ro» calza con el comienzo del nombre o de cualquier palabra, sin importar tildes ni mayúsculas', () => {
    const s = sugerenciasDeJugador({ texto: 'RO', recordados, cuentas: [], nombresEnLaRonda: vacio, perfilesEnLaRonda: vacio })
    expect(s.map(x => x.nombre)).toEqual(['Rodrigo Silva', 'Ana Rojas'])
  })

  it('recordados primero, después las cuentas; una cuenta ya listada como recordado no se repite', () => {
    const s = sugerenciasDeJugador({
      texto: 'die', recordados,
      cuentas: [{ id: 'p-diego', name: 'Diego Aguirre', indice: 8 }, { id: 'p-otro', name: 'Diego Fuentes', indice: 10 }],
      nombresEnLaRonda: vacio, perfilesEnLaRonda: vacio,
    })
    expect(s.map(x => [x.nombre, x.origen])).toEqual([['Diego Aguirre', 'reciente'], ['Diego Fuentes', 'cuenta']])
  })

  it('no propone a quien ya está en la ronda (por perfil) y no pasa del tope', () => {
    const cuentas = Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, name: `Rodrigo ${i}`, indice: null }))
    const s = sugerenciasDeJugador({ texto: 'rod', recordados: [], cuentas, nombresEnLaRonda: vacio, perfilesEnLaRonda: new Set(['p0']) })
    expect(s).toHaveLength(SUGERENCIAS_MAXIMAS)
    expect(s.map(x => x.perfilId)).not.toContain('p0')
  })
})

describe('cuentaQueCalza', () => {
  const cuentas = [{ id: 'p1', name: 'Diego Aguirre', indice: 8 }, { id: 'p2', name: 'Diegoberto Ruiz', indice: 3 }]

  it('«Diego» calza con «Diego Aguirre» (palabra completa), no con «Diegoberto»', () => {
    expect(cuentaQueCalza('diego', cuentas, vacio)?.id).toBe('p1')
  })

  it('con dos cuentas posibles no adivina', () => {
    expect(cuentaQueCalza('Diego', [...cuentas, { id: 'p3', name: 'Diego Fuentes', indice: 1 }], vacio)).toBeNull()
  })

  it('una letra no alcanza, y quien ya está en la ronda no se propone', () => {
    expect(cuentaQueCalza('d', cuentas, vacio)).toBeNull()
    expect(cuentaQueCalza('Diego', cuentas, new Set(['p1']))).toBeNull()
  })

  it('normalizarNombre quita tildes y espacios de más', () => {
    expect(normalizarNombre('  José   Pérez ')).toBe('jose perez')
  })
})
