import { describe, it, expect } from 'vitest'
import { canchaOficial, clubOficial, clubSinRecorrido, monogramaDelClub } from './club-oficial'
import { FEDEGOLF_CLUBES } from './clubes-fedegolf'
import { FEDEGOLF_CLUBES as REEXPORTADO } from '@/lib/fedegolf/types'
import { formaDelClub } from './course-name'

describe('clubOficial', () => {
  it('las variantes de Los Leones dan el nombre oficial', () => {
    for (const n of ['Club de Golf Los Leones', 'C.G. Los Leones - Los Leones (VARONES)', 'Los Leones']) {
      expect(clubOficial(n)).toEqual({ nombre: 'C.G. Los Leones', recorrido: null, esFederado: true })
    }
  })

  it('La Dehesa no es Lomas De La Dehesa', () => {
    expect(clubOficial('Club de Golf La Dehesa').nombre).toBe('C.G. La Dehesa')
    expect(clubOficial('Club Golf Lomas De La Dehesa').nombre).toBe('C.G. Lomas De La Dehesa')
    expect(clubOficial('C.G. Lomas De La Dehesa / Lomas de La Dehesa (VARONES)')).toEqual({
      nombre: 'C.G. Lomas De La Dehesa', recorrido: null, esFederado: true,
    })
  })

  it('Cachagua no es Costa Cachagua', () => {
    expect(clubOficial('Cachagua').nombre).toBe('C.G. Cachagua')
    expect(clubOficial('Costa Cachagua').nombre).toBe('C.G. Costa Cachagua')
  })

  it('separa el recorrido del club', () => {
    expect(clubOficial('C.G. Las Brisas De Santo Domingo / Norte - Este (VARONES)')).toEqual({
      nombre: 'C.G. Las Brisas De Santo Domingo', recorrido: 'Norte - Este', esFederado: true,
    })
    expect(clubOficial('Club De Golf Las Brisas De Santo Domingo ~ Sur-Este').recorrido).toBe('Sur-Este')
  })

  it('sin igualdad exacta no adivina: devuelve el literal sin género', () => {
    expect(clubOficial('The Lakes Barceló Golf Course')).toEqual({
      nombre: 'The Lakes Barceló Golf Course', recorrido: null, esFederado: false,
    })
    expect(clubOficial('Leones del Norte (DAMAS)')).toEqual({ nombre: 'Leones del Norte', recorrido: null, esFederado: false })
    expect(clubOficial(null)).toEqual({ nombre: '', recorrido: null, esFederado: false })
  })

  it('homónimos: la igualdad es estricta (artículos y números cuentan)', () => {
    // canonicalOrdered dropea "7" y "los": los dos quedaban en "rios" y se confundían.
    expect(clubOficial('Los Ríos')).toEqual({ nombre: 'Los Ríos', recorrido: null, esFederado: false })
    expect(clubOficial('7 Rios').nombre).toBe('C.G. 7 Rios')
    expect(clubOficial('Leones')).toEqual({ nombre: 'Leones', recorrido: null, esFederado: false })
    expect(clubOficial('Iquique Country Club').nombre).toBe('Iquique C.C.')
    expect(clubOficial('Club Golf Valle Escondido').nombre).toBe('C.G. Valle Escondido')
  })

  it('cancha conocida NO federada: literal sin género, aunque el nombre iguale a un club del catálogo', () => {
    expect(clubOficial('Los Leones (VARONES)', { noFederada: true })).toEqual({
      nombre: 'Los Leones', recorrido: null, esFederado: false,
    })
    expect(clubOficial('Bahía Coique', { noFederada: true, clubIdFedegolf: null }).esFederado).toBe(false)
  })

  it('cancha del extranjero: literal, nunca un club chileno parecido', () => {
    expect(clubOficial('Real Club de Golf Las Brisas - Marbella')).toEqual({
      nombre: 'Real Club de Golf Las Brisas - Marbella', recorrido: null, esFederado: false,
    })
    expect(clubOficial('La Serena Golf Club, Florida').esFederado).toBe(false)
  })

  it('con id FedeGolf manda el id', () => {
    expect(clubOficial('Cancha rara', { clubIdFedegolf: 5 })).toEqual({ nombre: 'C.G. Los Leones', recorrido: null, esFederado: true })
    expect(clubOficial('C.G. Las Brisas De Chicureo - La Montana (VARONES)', { clubIdFedegolf: 6 })).toEqual({
      nombre: 'C.G. Las Brisas De Chicureo', recorrido: 'La Montana', esFederado: true,
    })
    // El nombre apunta a otro club: no se mezcla, se usa el del id sin recorrido.
    expect(clubOficial('C.G. La Dehesa - Norte', { clubIdFedegolf: 7 })).toEqual({ nombre: 'C.G. Lomas De La Dehesa', recorrido: null, esFederado: true })
    // Id desconocido: cae a la regla por nombre.
    expect(clubOficial('Los Leones', { clubIdFedegolf: 9999 }).nombre).toBe('C.G. Los Leones')
  })

  it('el catálogo no tiene dos clubes con la misma forma normalizada', () => {
    const formas = FEDEGOLF_CLUBES.map(c => formaDelClub(c.nombre))
    expect(formas.every(f => f.length > 0)).toBe(true)
    expect(new Set(formas).size).toBe(formas.length)
  })

  it('lib/fedegolf re-exporta la misma lista', () => {
    expect(REEXPORTADO).toBe(FEDEGOLF_CLUBES)
  })
})

describe('monogramaDelClub', () => {
  it('2 iniciales sin el tipo de club', () => {
    expect(monogramaDelClub('C.G. Los Leones')).toBe('LL')
    expect(monogramaDelClub('C.G. Las Brisas De Chicureo')).toBe('LB')
    expect(monogramaDelClub('C.G. Las Brisas De Santo Domingo')).toBe('LB')
    expect(monogramaDelClub('C.G. Lomas De La Dehesa')).toBe('LD')
    expect(monogramaDelClub('Club de Golf Los Leones')).toBe('LL')
    expect(monogramaDelClub('C.G.P. El Principal')).toBe('EP')
    expect(monogramaDelClub('Prince Of Wales C.C.')).toBe('PW')
    expect(monogramaDelClub('The Lakes Barceló Golf Course')).toBe('LB')
  })

  it('una palabra de tipo de club se lleva preposiciones y conjunciones, nunca artículos', () => {
    expect(monogramaDelClub('Club De Polo y Equitacion S.C.')).toBe('PE')
    expect(monogramaDelClub('Country Club La Posada')).toBe('LP')
    expect(monogramaDelClub('Club La Serena')).toBe('LS')
    expect(monogramaDelClub('Club de Polo y Equitación')).toBe('PE')
    expect(monogramaDelClub('C.G. Los Leones')).toBe('LL')
  })

  it('nombre crudo: club / golf / country sueltos no aportan inicial', () => {
    expect(monogramaDelClub('Club Golf Lomas De La Dehesa')).toBe('LD')
    expect(monogramaDelClub('Club de Golf La Dehesa (VARONES)')).toBe('LD')
    expect(monogramaDelClub('Marbella Country Club')).toBe('MA')
    expect(monogramaDelClub('Quinteros Golf C.C.')).toBe('QU')
    expect(monogramaDelClub('Golf Club Santa Augusta')).toBe('SA')
  })

  it('choque conocido (decisión de producto pendiente): La Dehesa y Lomas De La Dehesa dan ambos LD', () => {
    expect(monogramaDelClub('C.G. La Dehesa')).toBe('LD')
    expect(monogramaDelClub('C.G. Lomas De La Dehesa')).toBe('LD')
  })

  it('solo palabras de tipo ("Club de Golf" a secas): sus iniciales, nunca vacío', () => {
    expect(monogramaDelClub('Club de Golf')).toBe('CG')
    expect(monogramaDelClub('Club de Golf (VARONES)')).toBe('CG')
    expect(monogramaDelClub('Golf')).toBe('GO')
  })

  it('una palabra da sus 2 primeras letras; vacío da vacío', () => {
    expect(monogramaDelClub('Iquique C.C.')).toBe('IQ')
    expect(monogramaDelClub('')).toBe('')
    expect(monogramaDelClub(null)).toBe('')
  })
})

/** Monograma esperado de cada club del catálogo FedeGolf (52). Un club nuevo obliga a fijar el suyo. */
const MONOGRAMA_ESPERADO: Record<string, string> = {
  'A.A. Antofagasta': 'AN',
  'C.C. Bellavista': 'BE',
  'C.C. Coya': 'CO',
  'C.C. Granadilla': 'GR',
  'C.C. La Posada': 'LP',
  'C.C. Osorno': 'OS',
  'C.C. Pan De Azucar': 'PA',
  'C.G. 7 Rios': '7R',
  'C.G. Angostura': 'AN',
  'C.G. Bahia Coique': 'BC',
  'C.G. Barquito Chanaral': 'BC',
  'C.G. Cachagua': 'CA',
  'C.G. Costa Cachagua': 'CC',
  'C.G. El Alba': 'EA',
  'C.G. Huinganal': 'HU',
  'C.G. La Dehesa': 'LD',
  'C.G. La Serena': 'LS',
  'C.G. Las Araucarias': 'LA',
  'C.G. Las Brisas De Chicureo': 'LB',
  'C.G. Las Brisas De Santo Domingo': 'LB',
  'C.G. Lomas De La Dehesa': 'LD',
  'C.G. Los Leones': 'LL',
  'C.G. Los Lirios Rancagua': 'LL',
  'C.G. Mapocho': 'MA',
  'C.G. Papudo': 'PA',
  'C.G. Rinconada De Chillan': 'RC',
  'C.G. Rio Blanco': 'RB',
  'C.G. Rio Lluta': 'RL',
  'C.G. Rio Loa': 'RL',
  'C.G. Rocas De Santo Domingo': 'RS',
  'C.G. Santa Augusta': 'SA',
  'C.G. Sport Frances': 'SF',
  'C.G. Tocopilla': 'TO',
  'C.G. Valle Escondido': 'VE',
  'C.G.P. El Principal': 'EP',
  'C.N.C. Las Salinas': 'LS',
  'C.N.C. Tumbes': 'TU',
  'Cancha Internacional': 'CI',
  'Club De Polo y Equitacion S.C.': 'PE',
  'Hacienda Chicureo C.G.': 'HC',
  'Hacienda Santa Martina': 'HS',
  'Iquique C.C.': 'IQ',
  'Magallanes G.C.': 'MA',
  'Marbella C.C.': 'MA',
  'Marina Golf Rapel': 'MR',
  'Nevados de Villarica': 'NV',
  'Nueva Frontera C.C.': 'NF',
  'Patagonia Virgin Frutillar': 'PV',
  'Prince Of Wales C.C.': 'PW',
  'Quinteros Golf C.C.': 'QU',
  'Talca C.C.': 'TA',
  'Valdivia G.C.': 'VA',
}

describe('monogramaDelClub — catálogo FedeGolf completo', () => {
  it('cada uno de los clubes del catálogo tiene su monograma fijado', () => {
    expect(FEDEGOLF_CLUBES.map(c => c.nombre).sort()).toEqual(Object.keys(MONOGRAMA_ESPERADO).sort())
    for (const c of FEDEGOLF_CLUBES) expect([c.nombre, monogramaDelClub(c.nombre)]).toEqual([c.nombre, MONOGRAMA_ESPERADO[c.nombre]])
  })

  it('choques conocidos (clubes distintos con el mismo monograma): lista explícita, decisión de producto pendiente', () => {
    const porMonograma: Record<string, string[]> = {}
    for (const c of FEDEGOLF_CLUBES) (porMonograma[monogramaDelClub(c.nombre)] ??= []).push(c.nombre)
    const choques = Object.fromEntries(Object.entries(porMonograma).filter(([, v]) => v.length > 1).sort(([a], [b]) => a.localeCompare(b)))
    expect(choques).toEqual({
      AN: ['A.A. Antofagasta', 'C.G. Angostura'],
      BC: ['C.G. Bahia Coique', 'C.G. Barquito Chanaral'],
      LB: ['C.G. Las Brisas De Chicureo', 'C.G. Las Brisas De Santo Domingo'],
      LD: ['C.G. La Dehesa', 'C.G. Lomas De La Dehesa'],
      LL: ['C.G. Los Leones', 'C.G. Los Lirios Rancagua'],
      LS: ['C.G. La Serena', 'C.N.C. Las Salinas'],
      MA: ['C.G. Mapocho', 'Magallanes G.C.', 'Marbella C.C.'],
      PA: ['C.C. Pan De Azucar', 'C.G. Papudo'],
      RL: ['C.G. Rio Lluta', 'C.G. Rio Loa'],
    })
  })
})

describe('clubSinRecorrido — cabecera del anotador (regla de producto: nombre oficial FedeGolf)', () => {
  it('club reconocido: el nombre oficial completo, sin recorrido ni género', () => {
    expect(clubSinRecorrido('C.G. Los Leones - Los Leones (VARONES)')).toBe('C.G. Los Leones')
    expect(clubSinRecorrido('Club de Golf La Dehesa — Norte')).toBe('C.G. La Dehesa')
    expect(clubSinRecorrido('C.C. Bellavista - A')).toBe('C.C. Bellavista')
    expect(clubSinRecorrido('C.G.P. El Principal (DAMAS)')).toBe('C.G.P. El Principal')
    expect(clubSinRecorrido('Marbella Country Club - Recorrido A (DAMAS)')).toBe('Marbella C.C.')
    expect(clubSinRecorrido('C.G. Las Brisas De Santo Domingo / Norte - Este (VARONES)')).toBe('C.G. Las Brisas De Santo Domingo')
  })

  it('club no reconocido: el literal sin género hasta el primer separador', () => {
    expect(clubSinRecorrido('Club de Campo Sur - A')).toBe('Club de Campo Sur')
    expect(clubSinRecorrido('Granadilla Norte')).toBe('Granadilla Norte')
    expect(clubSinRecorrido('Club de Golf')).toBe('Club de Golf')
    expect(clubSinRecorrido('')).toBe('')
    expect(clubSinRecorrido(null)).toBe('')
  })
})

describe('canchaOficial — ficha pública del torneo', () => {
  it('club oficial, sin género ni el recorrido que repite el club', () => {
    expect(canchaOficial('C.G. Los Leones - Los Leones (VARONES)')).toBe('C.G. Los Leones')
    expect(canchaOficial('Club de Golf La Dehesa')).toBe('C.G. La Dehesa')
  })
  it('con recorrido propio, lo nombra', () => {
    expect(canchaOficial('C.G. Las Brisas De Santo Domingo / Norte - Este (VARONES)')).toBe('C.G. Las Brisas De Santo Domingo · Norte - Este')
  })
  it('cancha fuera del catálogo: literal sin género; vacío si no hay nombre', () => {
    expect(canchaOficial('Cancha Inventada (DAMAS)')).toBe('Cancha Inventada')
    expect(canchaOficial(null)).toBe('')
  })
})
