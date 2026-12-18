import { describe, expect, it } from 'vitest'
import { resolvePlayerTee, type CourseTeeRow } from './resolve-player-tee'
import { faltaElTeeDelHcp } from './jugadores-sin-tee'
import { teeAFijarAlCambiarDeCategoria, teeDelInscrito, teePropioVuelveASugerido, teesPorConfirmar, type InscritoParaTee } from './tee-sugerido'

// C.G. Los Leones (tarjeta del club): fila VARONES con su rojo/M, y la fila DAMAS hermana con rojo/F y blanco/F
// (en el catálogo, blanco V y blanco D tienen rating distinto: el de la jugadora es el de DAMAS).
const varones: CourseTeeRow[] = [
  { id: 'negras-m', nombre: 'Negras', rating: 73.8, slope: 140, yardaje_total: 6810, genero: 'M' },
  { id: 'azul-m', nombre: 'Azul', rating: 71.9, slope: 132, yardaje_total: 6573, genero: 'M' },
  { id: 'blanco-m', nombre: 'Blanco', rating: 69.9, slope: 125, yardaje_total: 5950, genero: 'M' },
  { id: 'rojo-m', nombre: 'Rojo', rating: 67.1, slope: 118, yardaje_total: 5240, genero: 'M' },
]
const damas: CourseTeeRow[] = [
  { id: 'blanco-f', nombre: 'Blanco', rating: 76.0, slope: 138, yardaje_total: 5950, genero: 'F', deOtraCarta: true },
  { id: 'rojo-f', nombre: 'Rojo', rating: 72.4, slope: 128, yardaje_total: 5240, genero: 'F', deOtraCarta: true },
]
const courseTees = [...varones, ...damas]

const torneo = (tees: string | null) => ({ tournamentTeesGlobal: tees, courseTees })

const inscrito = (o: Partial<InscritoParaTee> & { id: string }): InscritoParaTee => ({
  status: 'approved', tee_id: null, genero: null, categories: null, ...o,
})

describe('teeDelInscrito', () => {
  it('tee elegido por el organizador: confirmado, el mismo que usa el motor', () => {
    const r = teeDelInscrito(inscrito({ id: 'j5', tee_id: 'negras-m', genero: 'M' }), torneo('Azul'))
    expect(r).toMatchObject({ estado: 'confirmado', tee: { id: 'negras-m' } })
  })

  it('sin tee propio, la categoría lo sugiere (Team Sr. → Blanco)', () => {
    const r = teeDelInscrito(
      inscrito({ id: 'j2', genero: 'M', categories: { default_tee_color: 'Blanco', gender: null } }), torneo('Azul'))
    expect(r).toMatchObject({ estado: 'sugerido', origen: 'category', tee: { id: 'blanco-m' }, teeIdAConfirmar: 'blanco-m' })
  })

  it('sin tee propio ni de categoría, sugiere el del torneo', () => {
    const r = teeDelInscrito(inscrito({ id: 'j1', genero: 'M' }), torneo('Azul'))
    expect(r).toMatchObject({ estado: 'sugerido', origen: 'global', tee: { id: 'azul-m' } })
  })

  it('damas y varones, misma cancha: el tee del torneo «Blanco» a una jugadora es el blanco de DAMAS', () => {
    const r = teeDelInscrito(inscrito({ id: 'j4', genero: 'F' }), torneo('Blanco'))
    expect(r).toMatchObject({ estado: 'sugerido', tee: { id: 'blanco-f', rating: 76.0 }, teeIdAConfirmar: 'blanco-f' })
  })

  it('la categoría Damas da el género cuando la inscripción no lo congeló', () => {
    const r = teeDelInscrito(
      inscrito({ id: 'j6', categories: { default_tee_color: 'Rojo', gender: 'F' } }), torneo('Azul'))
    expect(r).toMatchObject({ estado: 'sugerido', origen: 'category', tee: { id: 'rojo-f' } })
  })

  it('torneo con tees manuales y sin categoría: no hay sugerido, hay que elegir', () => {
    expect(teeDelInscrito(inscrito({ id: 'j9' }), torneo('manual'))).toEqual({ estado: 'sin_tee' })
    expect(teeDelInscrito(inscrito({ id: 'j9' }), torneo(null))).toEqual({ estado: 'sin_tee' })
  })

  it('tee_id de otra cancha (se cambió la cancha): no cuenta como confirmado, cae a la sugerencia', () => {
    const r = teeDelInscrito(inscrito({ id: 'j3', tee_id: 'tee-de-otra-cancha', genero: 'M' }), torneo('Azul'))
    expect(r).toMatchObject({ estado: 'sugerido', origen: 'global', tee: { id: 'azul-m' } })
  })

  it('cancha sin tees cargados: nada que sugerir ni que confirmar', () => {
    const r = teeDelInscrito(inscrito({ id: 'j1' }), { tournamentTeesGlobal: 'Azul', courseTees: [] })
    expect(r).toEqual({ estado: 'sin_tee' })
  })

  it('un tee sin rating o slope es «sin tee», igual que para el gate de inicio (`faltaElTeeDelHcp`): ni se sugiere ni se da por confirmado', () => {
    const sinRating: CourseTeeRow[] = [{ id: 'azul-m', nombre: 'Azul', rating: null as unknown as number, slope: 132, yardaje_total: 6573, genero: 'M' }]
    const t = { tournamentTeesGlobal: 'Azul', courseTees: sinRating }
    expect(teeDelInscrito(inscrito({ id: 'a', genero: 'M' }), t).estado).toBe('sin_tee')
    expect(teeDelInscrito(inscrito({ id: 'a', genero: 'M', tee_id: 'azul-m' }), t).estado).toBe('sin_tee')
    expect(faltaElTeeDelHcp({ genero: 'M' }, sinRating, 'Azul')).toBe(true)
  })

  it('varón con el rojo del torneo: sin tee (el rojo es solo de damas), ni rojo/M ni rojo/F', () => {
    expect(teeDelInscrito(inscrito({ id: 'v', genero: 'M' }), torneo('Rojo')).estado).toBe('sin_tee')
    expect(faltaElTeeDelHcp({ genero: 'M' }, courseTees, 'Rojo')).toBe(true)
    expect(teeDelInscrito(inscrito({ id: 'd', genero: 'F' }), torneo('Rojo'))).toMatchObject({ estado: 'sugerido', tee: { id: 'rojo-f' } })
  })

  it('nunca por prefijo: «Rojo» no toma «Rojo Damas»', () => {
    const conPrefijo: CourseTeeRow[] = [
      { id: 'rojo-damas', nombre: 'Rojo Damas', rating: 72.4, slope: 128, yardaje_total: 5240, genero: 'F' },
      { id: 'rojo', nombre: 'Rojo', rating: 67.1, slope: 118, yardaje_total: 5240, genero: 'F' },
    ]
    const r = teeDelInscrito(inscrito({ id: 'j1', genero: 'F' }), { tournamentTeesGlobal: 'Rojo', courseTees: conPrefijo })
    expect(r).toMatchObject({ estado: 'sugerido', tee: { id: 'rojo' } })
  })

  // El invariante de «Confirmar»: guardar el id sugerido deja al jugador en EXACTAMENTE el mismo tee (mismo rating y
  // slope, mismo HCP). Si no, confirmar le cambiaría el hándicap en silencio.
  it.each([
    ['varón, tee del torneo', inscrito({ id: 'a', genero: 'M' }), 'Azul'],
    ['dama, tee del torneo compartido', inscrito({ id: 'b', genero: 'F' }), 'Blanco'],
    ['dama, rojo de su categoría', inscrito({ id: 'c', categories: { default_tee_color: 'Rojo', gender: 'F' } }), 'Azul'],
    ['invitado sin género', inscrito({ id: 'd' }), 'Rojo'],
    ['varón, blanco (existe M y F)', inscrito({ id: 'e', genero: 'M' }), 'Blanco'],
  ])('confirmar no cambia el tee: %s', (_, p, global) => {
    const r = teeDelInscrito(p, torneo(global))
    if (r.estado !== 'sugerido') throw new Error('se esperaba sugerido')
    const despues = teeDelInscrito({ ...p, tee_id: r.teeIdAConfirmar }, torneo(global))
    expect(despues.estado).toBe('confirmado')
    expect(despues.estado === 'confirmado' && despues.tee).toEqual(r.tee)
    // Y es el mismo tee que el motor resuelve antes y después.
    const motor = (tee_id: string | null) => resolvePlayerTee({
      playerTeeId: tee_id, categoryDefaultTeeColor: p.categories?.default_tee_color ?? null, tournamentTeesGlobal: global,
      courseTees, playerGender: p.genero === 'F' || p.categories?.gender === 'F' ? 'F' : p.genero === 'M' ? 'M' : null,
    }).tee
    expect(motor(r.teeIdAConfirmar)).toEqual(motor(null))
  })
})

describe('teesPorConfirmar', () => {
  it('los aprobados con tee sugerido, con el id a guardar; ni los confirmados, ni los sin tee, ni los retirados', () => {
    const players = [
      inscrito({ id: 'j1', genero: 'M' }),
      inscrito({ id: 'j2', genero: 'F' }),
      inscrito({ id: 'j5', tee_id: 'negras-m', genero: 'M' }),
      inscrito({ id: 'wd', genero: 'M', status: 'withdrawn' }),
      inscrito({ id: 'pend', genero: 'M', status: 'pending' }),
    ]
    expect(teesPorConfirmar(players, torneo('Blanco'))).toEqual([
      { playerId: 'j1', teeId: 'blanco-m' },
      { playerId: 'j2', teeId: 'blanco-f' },
    ])
  })

  it('con tees manuales nadie tiene sugerido: lista vacía (no se confirma nada a ciegas)', () => {
    expect(teesPorConfirmar([inscrito({ id: 'j1' })], torneo('manual'))).toEqual([])
  })
})

describe('teePropioVuelveASugerido (cambio de equipo con el tee ya confirmado)', () => {
  const jr = { default_tee_color: 'Azul', gender: null }
  const sr = { default_tee_color: 'Blanco', gender: null }
  const t = torneo(null)
  const ANTES_DE_INICIAR = true
  const EN_JUEGO = false

  it('confirmó el azul que le sugería Team Jr. y pasa a Team Sr.: vuelve a sugerido (le toca el blanco)', () => {
    const antes = inscrito({ id: 'j1', genero: 'M', tee_id: 'azul-m', categories: jr })
    expect(teePropioVuelveASugerido(antes, { ...antes, categories: sr }, t, ANTES_DE_INICIAR)).toBe(true)
  })

  it('jugadora: confirmó el rojo de DAMAS que le sugería su equipo y cambia a uno con blanco: vuelve a sugerido', () => {
    const antes = inscrito({ id: 'j6', genero: 'F', tee_id: 'rojo-f', categories: { default_tee_color: 'Rojo', gender: null } })
    expect(teePropioVuelveASugerido(antes, { ...antes, categories: sr }, t, ANTES_DE_INICIAR)).toBe(true)
  })

  it('el organizador le eligió negras a mano (distinto de la sugerencia): se respeta', () => {
    const antes = inscrito({ id: 'j5', genero: 'M', tee_id: 'negras-m', categories: jr })
    expect(teePropioVuelveASugerido(antes, { ...antes, categories: sr }, t, ANTES_DE_INICIAR)).toBe(false)
  })

  it('el equipo nuevo le sugiere el mismo tee: sigue confirmado', () => {
    const antes = inscrito({ id: 'j1', genero: 'M', tee_id: 'azul-m', categories: jr })
    expect(teePropioVuelveASugerido(antes, { ...antes, categories: { default_tee_color: 'Azul', gender: null } }, t, ANTES_DE_INICIAR)).toBe(false)
  })

  it('sin tee propio no hay nada que limpiar', () => {
    const antes = inscrito({ id: 'j1', genero: 'M', categories: jr })
    expect(teePropioVuelveASugerido(antes, { ...antes, categories: sr }, t, ANTES_DE_INICIAR)).toBe(false)
  })

  it('antes de iniciar, pasa a «Sin equipo» en un torneo sin tee: se limpia y queda «Elegir tee» (no se arrastra el del equipo anterior)', () => {
    const antes = inscrito({ id: 'j1', genero: 'M', tee_id: 'azul-m', categories: jr })
    const despues = { ...antes, categories: null }
    expect(teePropioVuelveASugerido(antes, despues, t, ANTES_DE_INICIAR)).toBe(true)
    expect(teeDelInscrito({ ...despues, tee_id: null }, t).estado).toBe('sin_tee')
  })

  it('en juego, pasa a «Sin equipo» en un torneo sin tee: el tee confirmado se respeta (su tarjeta ya juega con él)', () => {
    const antes = inscrito({ id: 'j1', genero: 'M', tee_id: 'azul-m', categories: jr })
    expect(teePropioVuelveASugerido(antes, { ...antes, categories: null }, t, EN_JUEGO)).toBe(false)
  })

  it('antes de iniciar, en dos pasos Jr → Sin equipo → Sr: termina con el blanco de Team Sr. sugerido, no con el azul congelado', () => {
    const enJr = inscrito({ id: 'j1', genero: 'M', tee_id: 'azul-m', categories: jr })
    const sinEquipo = { ...enJr, categories: null }
    expect(teePropioVuelveASugerido(enJr, sinEquipo, t, ANTES_DE_INICIAR)).toBe(true)
    const sinEquipoLimpio = { ...sinEquipo, tee_id: null }
    const enSr = { ...sinEquipoLimpio, categories: sr }
    expect(teePropioVuelveASugerido(sinEquipoLimpio, enSr, t, ANTES_DE_INICIAR)).toBe(false)
    expect(teeDelInscrito(enSr, t)).toEqual(expect.objectContaining({ estado: 'sugerido', teeIdAConfirmar: 'blanco-m' }))
  })

  it('pasa a «Sin equipo» con tee del torneo distinto: vuelve a sugerido con el del torneo', () => {
    const antes = inscrito({ id: 'j1', genero: 'M', tee_id: 'azul-m', categories: jr })
    expect(teePropioVuelveASugerido(antes, { ...antes, categories: null }, torneo('Blanco'), ANTES_DE_INICIAR)).toBe(true)
  })
})

describe('teeAFijarAlCambiarDeCategoria (en juego, sin tee propio: nunca queda sin tee)', () => {
  const jr = { default_tee_color: 'Azul', gender: null }
  const sinTeeEnLaCancha = { default_tee_color: 'Dorado', gender: null }
  const t = torneo(null)

  it('juega el azul de Team Jr. y pasa a una categoría cuyo tee no está en la cancha: se le fija el azul que juega', () => {
    const antes = inscrito({ id: 'j1', genero: 'M', categories: jr })
    const despues = { ...antes, categories: sinTeeEnLaCancha }
    expect(faltaElTeeDelHcp(despues, courseTees, null)).toBe(true)
    expect(teeAFijarAlCambiarDeCategoria(antes, despues, t)).toBe('azul-m')
  })

  it('pasa a «Sin equipo» en un torneo sin tee: se le fija el que juega (la fila de DAMAS para una jugadora)', () => {
    const antes = inscrito({ id: 'j2', genero: 'F', categories: { default_tee_color: 'Rojo', gender: null } })
    expect(teeAFijarAlCambiarDeCategoria(antes, { ...antes, categories: null }, t)).toBe('rojo-f')
  })

  it('con la categoría nueva sí le calza un tee: no se fija nada (cambia al de su equipo nuevo, como hoy)', () => {
    const antes = inscrito({ id: 'j1', genero: 'M', categories: jr })
    expect(teeAFijarAlCambiarDeCategoria(antes, { ...antes, categories: { default_tee_color: 'Blanco', gender: null } }, t)).toBeNull()
  })

  it('sin categoría nueva pero con tee del torneo: lo cubre el del torneo, no se fija', () => {
    const antes = inscrito({ id: 'j1', genero: 'M', categories: jr })
    expect(teeAFijarAlCambiarDeCategoria(antes, { ...antes, categories: null }, torneo('Blanco'))).toBeNull()
  })

  it('con tee propio no se fija nada (lo decide teePropioVuelveASugerido)', () => {
    const antes = inscrito({ id: 'j1', genero: 'M', tee_id: 'negras-m', categories: jr })
    expect(teeAFijarAlCambiarDeCategoria(antes, { ...antes, categories: sinTeeEnLaCancha }, t)).toBeNull()
  })

  it('ya estaba sin tee: no hay uno que conservar', () => {
    const antes = inscrito({ id: 'j1', genero: 'M', categories: sinTeeEnLaCancha })
    expect(teeAFijarAlCambiarDeCategoria(antes, { ...antes, categories: null }, t)).toBeNull()
  })
})
