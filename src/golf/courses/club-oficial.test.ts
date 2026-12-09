import { describe, it, expect } from 'vitest'
import { clubOficial, monogramaDelClub } from './club-oficial'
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
    expect(monogramaDelClub('Prince Of Wales C.C.')).toBe('PO')
    expect(monogramaDelClub('The Lakes Barceló Golf Course')).toBe('LB')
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

  it('una palabra da sus 2 primeras letras; vacío da vacío', () => {
    expect(monogramaDelClub('Iquique C.C.')).toBe('IQ')
    expect(monogramaDelClub('')).toBe('')
    expect(monogramaDelClub(null)).toBe('')
  })
})
