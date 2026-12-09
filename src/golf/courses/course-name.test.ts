import { describe, it, expect } from 'vitest'
import { normalizeCourseName, canonicalOrdered, courseGenderMarker, nombreCortoDeLaCancha, formaDelClub, SEPARADOR_DE_RECORRIDO_RE } from './course-name'

describe('normalizeCourseName — canónica para matching', () => {
  it('quita acentos y baja a minúsculas', () => {
    expect(normalizeCourseName('Club de Golf Chicureó')).toBe(normalizeCourseName('club de golf chicureo'))
  })

  it('expande/neutraliza abreviatura C.G. == Club de Golf', () => {
    // "C.G." y "Club de Golf" deben producir la misma forma canónica
    expect(normalizeCourseName('C.G. Las Brisas'))
      .toBe(normalizeCourseName('Club de Golf Las Brisas'))
  })

  it('quita marcadores de género (VARONES/DAMAS/CABALLEROS)', () => {
    expect(normalizeCourseName('Las Brisas (VARONES)'))
      .toBe(normalizeCourseName('Las Brisas (DAMAS)'))
    expect(normalizeCourseName('Las Brisas (VARONES)'))
      .toBe(normalizeCourseName('Las Brisas'))
  })

  it('es insensible al orden de los tokens del loop (Norte-Este == Este-Norte)', () => {
    expect(normalizeCourseName('Santo Domingo Norte-Este'))
      .toBe(normalizeCourseName('Santo Domingo Este - Norte'))
  })

  it('normaliza separadores ~, -, /, . a espacio', () => {
    expect(normalizeCourseName('Rocas ~ Roja/Azul'))
      .toBe(normalizeCourseName('Rocas - Roja - Azul'))
  })

  it('CASO REAL: ronda Garmin == ficha FedeGolf tras normalizar', () => {
    const ronda   = 'Club de Golf Las Brisas de Santo Domingo ~ Norte-Este'
    const catalogo = 'C.G. Las Brisas De Santo Domingo - Este - Norte (VARONES)'
    expect(normalizeCourseName(ronda)).toBe(normalizeCourseName(catalogo))
  })

  it('canchas distintas NO colapsan a la misma forma', () => {
    expect(normalizeCourseName('Las Brisas de Santo Domingo Norte-Este'))
      .not.toBe(normalizeCourseName('Las Brisas de Chicureo El Valle'))
  })

  it('no revienta con string vacío o basura', () => {
    expect(normalizeCourseName('')).toBe('')
    expect(normalizeCourseName('   ~~~   ')).toBe('')
  })
})

describe('canonicalOrdered — sensible al orden del loop', () => {
  it('DISTINGUE Norte-Este de Este-Norte (pares hoyo-a-hoyo difieren)', () => {
    expect(canonicalOrdered('Santo Domingo Norte-Este'))
      .not.toBe(canonicalOrdered('Santo Domingo Este-Norte'))
  })

  it('CASO REAL: la ronda "Norte-Este" coincide EXACTO con la ficha "Norte - Este"', () => {
    expect(canonicalOrdered('Club de Golf Las Brisas de Santo Domingo ~ Norte-Este'))
      .toBe(canonicalOrdered('C.G. Las Brisas De Santo Domingo - Norte - Este (VARONES)'))
  })

  it('CASO REAL: la ronda "Norte-Este" NO coincide exacto con la ficha "Este - Norte"', () => {
    expect(canonicalOrdered('Club de Golf Las Brisas de Santo Domingo ~ Norte-Este'))
      .not.toBe(canonicalOrdered('C.G. Las Brisas De Santo Domingo - Este - Norte (VARONES)'))
  })

  it('sigue neutralizando C.G./género/puntuación', () => {
    expect(canonicalOrdered('C.G. Las Brisas (VARONES)'))
      .toBe(canonicalOrdered('Club de Golf Las Brisas'))
  })
})

describe('courseGenderMarker — extrae género de un nombre de catálogo', () => {
  it('detecta VARONES → V', () => {
    expect(courseGenderMarker('C.G. Las Brisas - Norte (VARONES)')).toBe('V')
  })
  it('detecta DAMAS → D', () => {
    expect(courseGenderMarker('C.G. Las Brisas - Norte (DAMAS)')).toBe('D')
  })
  it('CABALLEROS cuenta como V', () => {
    expect(courseGenderMarker('Foo (CABALLEROS)')).toBe('V')
  })
  it('sin marcador → null', () => {
    expect(courseGenderMarker('Club de Golf Chicureo')).toBeNull()
  })
})

describe('nombreCortoDeLaCancha — cabecera del anotador de la copa', () => {
  it('club sin recorrido ni género, con su tipo de club completo (regla de producto: nunca «Los Leones»)', () => {
    expect(nombreCortoDeLaCancha('C.G. Los Leones - Los Leones (VARONES)')).toBe('C.G. Los Leones')
    expect(nombreCortoDeLaCancha('Club de Golf La Dehesa — Norte')).toBe('Club de Golf La Dehesa')
    expect(nombreCortoDeLaCancha('C.C. Bellavista - A')).toBe('C.C. Bellavista')
    expect(nombreCortoDeLaCancha('C.N.C. Las Salinas')).toBe('C.N.C. Las Salinas')
    expect(nombreCortoDeLaCancha('C.G.P. El Principal (DAMAS)')).toBe('C.G.P. El Principal')
    expect(nombreCortoDeLaCancha('A.A. Antofagasta')).toBe('A.A. Antofagasta')
    expect(nombreCortoDeLaCancha('Marbella Country Club - Recorrido A (DAMAS)')).toBe('Marbella Country Club')
  })

  it('sin separador ni prefijo: el nombre tal cual (sin género); vacío no revienta', () => {
    expect(nombreCortoDeLaCancha('Granadilla')).toBe('Granadilla')
    expect(nombreCortoDeLaCancha('Club de Golf')).toBe('Club de Golf')
    expect(nombreCortoDeLaCancha('')).toBe('')
  })
})

describe('nombreCortoDeLaCancha — otros clubes', () => {
  it('«Club» suelto no se corta (Club de Campo, Club Hípico)', () => {
    expect(nombreCortoDeLaCancha('Club de Campo Sur - A')).toBe('Club de Campo Sur')
  })
})

describe('formaDelClub y separador de recorrido', () => {
  it('quita tipo de club al inicio y al final, conserva artículos y números', () => {
    expect(formaDelClub('C.G. 7 Rios')).toBe('7 rios')
    expect(formaDelClub('Los Ríos')).toBe('los rios')
    expect(formaDelClub('Club de Golf Los Leones (VARONES)')).toBe('los leones')
    expect(formaDelClub('Iquique C.C.')).toBe('iquique')
    expect(formaDelClub('C.G.P. El Principal')).toBe('el principal')
  })

  it('nombreCortoDeLaCancha corta también en " / " (mismo separador que clubOficial)', () => {
    expect(nombreCortoDeLaCancha('C.G. Las Brisas De Santo Domingo / Norte - Este (VARONES)')).toBe('C.G. Las Brisas De Santo Domingo')
    expect('a / b'.split(SEPARADOR_DE_RECORRIDO_RE)).toEqual(['a', 'b'])
    expect('Sur-Este'.split(SEPARADOR_DE_RECORRIDO_RE)).toEqual(['Sur-Este'])
  })
})
