import { describe, it, expect } from 'vitest'
import { courseGenderOf, etiquetaDelTee, fichaDelGenero, genderVariantKey, genderVariantIds, normalizeGender, type CourseVariantRow } from './gender-variant'

describe('normalizeGender — token exacto, nunca primera letra', () => {
  it('acepta las formas del catálogo y del wizard', () => {
    for (const v of ['M', 'm', 'Masculino', 'male', 'Hombre', 'VARONES', 'Caballeros']) expect(normalizeGender(v)).toBe('M')
    for (const v of ['F', 'f', 'Femenino', 'female', 'Mujer', 'DAMAS', ' dama ']) expect(normalizeGender(v)).toBe('F')
  })
  it("'mixed'/'mixto' NO es masculino; vacío y desconocido → null", () => {
    expect(normalizeGender('mixed')).toBeNull()
    expect(normalizeGender('mixto')).toBeNull()
    expect(normalizeGender('')).toBeNull()
    expect(normalizeGender(null)).toBeNull()
    expect(normalizeGender('X')).toBeNull()
  })
})

const catalog: CourseVariantRow[] = [
  { id: 'lv', nombre: 'C.G. Los Leones - Los Leones (VARONES)', fedegolf_club_id: 5 },
  { id: 'ld', nombre: 'C.G. Los Leones - Los Leones (DAMAS)', fedegolf_club_id: 5 },
  { id: 'pv', nombre: 'Club De Polo - Club de Polo (VARONES)', fedegolf_club_id: 9 },
  { id: 'otro', nombre: 'Club de Golf Los Leones', fedegolf_club_id: null },
  { id: 'xd', nombre: 'Otro Club - Los Leones (DAMAS)', fedegolf_club_id: 7 },
]

describe('courseGenderOf', () => {
  it('reconoce los marcadores', () => {
    expect(courseGenderOf('X - Y (VARONES)')).toBe('M')
    expect(courseGenderOf('X - Y (Caballeros)')).toBe('M')
    expect(courseGenderOf('X - Y (damas)')).toBe('F')
    expect(courseGenderOf('Club de Golf Los Leones')).toBeNull()
  })
})

describe('genderVariantKey', () => {
  it('iguala las dos variantes del mismo club', () => {
    expect(genderVariantKey(catalog[0].nombre, 5)).toBe(genderVariantKey(catalog[1].nombre, 5))
  })
  it('distingue clubes distintos con el mismo nombre de cancha', () => {
    expect(genderVariantKey(catalog[1].nombre, 5)).not.toBe(genderVariantKey(catalog[4].nombre, 7))
  })
})

describe('genderVariantIds', () => {
  it('devuelve la cancha primero y luego su pareja', () => {
    expect(genderVariantIds(['lv'], catalog).get('lv')).toEqual(['lv', 'ld'])
    expect(genderVariantIds(['ld'], catalog).get('ld')).toEqual(['ld', 'lv'])
  })
  it('sin pareja o sin marcador devuelve solo la cancha', () => {
    const m = genderVariantIds(['pv', 'otro', 'desconocida'], catalog)
    expect(m.get('pv')).toEqual(['pv'])
    expect(m.get('otro')).toEqual(['otro'])
    expect(m.get('desconocida')).toEqual(['desconocida'])
  })
})

describe('marcadores de género en otras formas', () => {
  it('reconoce marcador sin paréntesis (misma regla que courseGenderMarker)', () => {
    expect(courseGenderOf('Club X - Cancha DAMAS')).toBe('F')
    expect(genderVariantKey('Club X - Cancha DAMAS', 1)).toBe(genderVariantKey('Club X - Cancha (VARONES)', 1))
  })
})

describe('etiquetaDelTee — LB-24: las dos cartas en una sola lista', () => {
  const todos = [
    { id: 'v-rojo', nombre: 'rojo', genero: 'M' },
    { id: 'v-azul', nombre: 'azul', genero: 'M' },
    { id: 'd-rojo', nombre: 'rojo', genero: 'F' },
  ]
  it('nombre repetido con otro género → se distingue', () => {
    expect(etiquetaDelTee(todos[2], todos)).toBe('rojo · Damas')
    expect(etiquetaDelTee(todos[0], todos)).toBe('rojo · Varones')
  })
  it('nombre único → tal cual', () => expect(etiquetaDelTee(todos[1], todos)).toBe('azul'))
  it('sin género → tal cual', () => expect(etiquetaDelTee({ id: 'x', nombre: 'rojo' }, todos)).toBe('rojo'))
})

describe('fichaDelGenero — la ficha del género de quien juega (#1055)', () => {
  const V = { id: 'v', nombre: 'C.G. Las Brisas De Santo Domingo - Sur - Norte (VARONES)' }
  const D = { id: 'd', nombre: 'C.G. Las Brisas De Santo Domingo - Sur - Norte (DAMAS)' }

  it('un varón en una ronda sobre la ficha DAMAS juega la VARONES, y una dama sobre la VARONES la DAMAS', () => {
    expect(fichaDelGenero(D, V, 'M')).toBe(V)
    expect(fichaDelGenero(V, D, 'F')).toBe(D)
  })

  it('con la ficha ya del género, la misma', () => {
    expect(fichaDelGenero(V, D, 'M')).toBe(V)
    expect(fichaDelGenero(D, V, 'F')).toBe(D)
  })

  it('sin género o sin hermana no se adivina: la ficha tal cual', () => {
    expect(fichaDelGenero(D, V, null)).toBe(D)
    expect(fichaDelGenero(D, null, 'M')).toBe(D)
    expect(fichaDelGenero(D, undefined, 'M')).toBe(D)
  })

  it('una hermana que no es del género pedido no se toma', () => {
    const otra = { id: 'x', nombre: 'Cancha sin marcador' }
    expect(fichaDelGenero(D, otra, 'M')).toBe(D)
  })
})
