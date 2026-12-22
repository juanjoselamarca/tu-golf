import { describe, it, expect } from 'vitest'
import { esRojoDeVarones, esTeeRojo, sinRojoDeVarones, teeNoExisteParaElGenero } from './tee-solo-damas'
import { resolvePlayerTee, type CourseTeeRow } from './resolve-player-tee'
import { resolveRatings } from './tee-resolver'
import { teesParaElegir } from './opciones-de-tee'
import { categoryTeeOptions } from './category-tee-options'
import { opcionesDeTeeParaElGenero } from './tee-colors'

// Ficha VARONES de FedeGolf tal como está en prod (Las Brisas Sur-Norte): trae un rojo/M con el rating de DAMAS
// copiado. La DAMAS (carta hermana) trae el rojo/F real.
const azulM: CourseTeeRow = { id: 'azul-m', nombre: 'azul', genero: 'M', rating: 71.9, slope: 132, yardaje_total: 6200 }
const blancoM: CourseTeeRow = { id: 'blanco-m', nombre: 'blanco', genero: 'M', rating: 70.5, slope: 130, yardaje_total: 5900 }
const rojoM: CourseTeeRow = { id: 'rojo-m', nombre: 'rojo', genero: 'M', rating: 72.7, slope: 130, yardaje_total: 5200 }
const rojoF: CourseTeeRow = { id: 'rojo-f', nombre: 'rojo', genero: 'F', rating: 72.7, slope: 130, yardaje_total: 5200, deOtraCarta: true }
const fichaVarones = [azulM, blancoM, rojoM, rojoF]

describe('tee-solo-damas: el predicado', () => {
  it('reconoce el rojo en sus formas del catálogo', () => {
    for (const n of ['rojo', 'Roja', 'ROJO', 'rojo - caballeros', 'red', 'rojo_norte_sur', 'Rojos', 'Rojo Damas', 'Damas Rojo']) expect(esTeeRojo(n)).toBe(true)
    for (const n of ['rosado', 'azul', 'negras', '', null, undefined]) expect(esTeeRojo(n)).toBe(false)
  })

  it('solo el rojo de varones no existe; damas y sin género no se tocan', () => {
    expect(teeNoExisteParaElGenero('rojo', 'M')).toBe(true)
    expect(teeNoExisteParaElGenero('rojo - caballeros', 'Varones')).toBe(true)
    expect(teeNoExisteParaElGenero('rojo', 'F')).toBe(false)
    expect(teeNoExisteParaElGenero('rojo', null)).toBe(false)
    expect(teeNoExisteParaElGenero('azul', 'M')).toBe(false)
    expect(esRojoDeVarones(rojoM)).toBe(true)
    expect(esRojoDeVarones(rojoF)).toBe(false)
    expect(sinRojoDeVarones(fichaVarones).map((t) => t.id)).toEqual(['azul-m', 'blanco-m', 'rojo-f'])
  })
})

describe('resolvePlayerTee: rojo no existe para un varón', () => {
  const base = { playerTeeId: null, categoryDefaultTeeColor: null, courseTees: fichaVarones }

  it('varón con «rojo» heredado del torneo → sin tee (el gate de inicio lo pide), no el rojo/M ni el rojo/F', () => {
    expect(resolvePlayerTee({ ...base, tournamentTeesGlobal: 'rojo', playerGender: 'M' })).toEqual({ tee: null, source: 'none' })
  })

  it('varón con «rojo» de la categoría cae al tee del torneo', () => {
    const r = resolvePlayerTee({ ...base, categoryDefaultTeeColor: 'rojo', tournamentTeesGlobal: 'azul', playerGender: 'M' })
    expect(r).toEqual({ tee: azulM, source: 'global' })
  })

  it('jugadora con «rojo» → rojo/F (sin cambios)', () => {
    expect(resolvePlayerTee({ ...base, tournamentTeesGlobal: 'rojo', playerGender: 'F' })).toEqual({ tee: rojoF, source: 'global' })
  })

  it('sin género con «rojo» → el rojo real (DAMAS), nunca la fila rojo/M', () => {
    expect(resolvePlayerTee({ ...base, tournamentTeesGlobal: 'rojo', playerGender: null }).tee?.id).toBe('rojo-f')
  })

  it('un tee_id que apunta a la fila rojo/M no resuelve a esa fila', () => {
    const r = resolvePlayerTee({ ...base, playerTeeId: 'rojo-m', tournamentTeesGlobal: 'azul', playerGender: 'M' })
    expect(r).toEqual({ tee: azulM, source: 'global' })
  })

  it('casos sin rojo de varones: idénticos', () => {
    expect(resolvePlayerTee({ ...base, tournamentTeesGlobal: 'blanco', playerGender: 'M' })).toEqual({ tee: blancoM, source: 'global' })
    expect(resolvePlayerTee({ ...base, playerTeeId: 'azul-m', tournamentTeesGlobal: 'blanco', playerGender: 'M' })).toEqual({ tee: azulM, source: 'manual' })
  })
})

describe('resolveRatings (import / recálculo): rojo de varón sin rating', () => {
  it('varón con rojo → null (no el rating de damas)', () => {
    expect(resolveRatings(fichaVarones, 'rojo', 18, 'M')).toBeNull()
    expect(resolveRatings(fichaVarones, 'Red', 18, 'masculino')).toBeNull()
  })
  it('jugadora con rojo → rojo/F; varón con azul → sin cambios', () => {
    expect(resolveRatings(fichaVarones, 'rojo', 18, 'F')).toMatchObject({ cr: 72.7, slope: 130 })
    expect(resolveRatings(fichaVarones, 'azul', 18, 'M')).toMatchObject({ cr: 71.9, slope: 132 })
  })
  it('una ficha solo con la fila rojo/M no da rating a nadie', () => {
    expect(resolveRatings([azulM, rojoM], 'rojo', 18, null)).toBeNull()
  })
})

describe('selectores: rojo no se ofrece a varones', () => {
  it('panel de inscritos: la fila rojo/M no aparece; el rojo · Damas sí', () => {
    const grupos = teesParaElegir(fichaVarones)
    const ids = grupos.flatMap((g) => g.opciones.map((o) => o.tee.id))
    expect(ids).not.toContain('rojo-m')
    expect(ids).toContain('rojo-f')
    expect(grupos.find((g) => g.titulo === 'Varones')?.opciones.map((o) => o.tee.id)).toEqual(['azul-m', 'blanco-m'])
  })

  it('categoría de varones: sin rojo (ni la fila M ni un rojo sin género); damas sí lo tiene', () => {
    const cancha = { courseId: 'c', courseName: 'Las Brisas', tees: [...fichaVarones, { nombre: 'rojo', genero: null }] }
    expect(categoryTeeOptions([cancha], 'male').map((o) => o.nombre)).toEqual(['azul', 'blanco'])
    expect(categoryTeeOptions([cancha], 'female').map((o) => o.nombre)).toEqual(['rojo'])
  })

  it('perfil: a un varón no se le ofrece Rojo', () => {
    expect(opcionesDeTeeParaElGenero('M').map((o) => o.color)).toEqual(['negro', 'azul', 'blanco', 'dorado'])
    expect(opcionesDeTeeParaElGenero('F').map((o) => o.color)).toEqual(['negro', 'azul', 'blanco', 'dorado', 'rojo'])
  })
})
