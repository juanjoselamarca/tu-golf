import { describe, expect, it } from 'vitest'
import {
  combinacionAlCambiarIda, combinacionAlCombinar, recorridosDelClub, seOfreceEnTorneo, vueltaPosible, type FichaDelCatalogo,
} from './recorridos-del-club'

const ROCAS = 'C.G. Rocas De Santo Domingo'
function ficha(id: string, recorrido: string, club = ROCAS, clubId = 17, genero = 'VARONES'): FichaDelCatalogo {
  return { id, nombre: `${club} - ${recorrido} (${genero})`, fuente: 'fedegolf', fedegolfClubId: clubId }
}

// El catálogo de Rocas tal como está en la base (18-dic): 2 canchas de 18 y las 6 combinaciones de 3 nueves.
const CATALOGO: FichaDelCatalogo[] = [
  ficha('antigua', 'Antigua'), ficha('antigua-d', 'Antigua', ROCAS, 17, 'DAMAS'), ficha('nueva', 'Nueva'),
  ficha('ab', 'Azul - Blanca'), ficha('ab-d', 'Azul - Blanca', ROCAS, 17, 'DAMAS'), ficha('ar', 'Azul - Roja'),
  ficha('ba', 'Blanca - Azul'), ficha('br', 'Blanca - Roja'), ficha('ra', 'Roja - Azul'), ficha('rb', 'Roja - Blanca'),
  // Otro club y el modelo de recorridos de ronda libre (padre manual + hijos sin tees): no entran.
  { id: 'leones', nombre: 'C.G. Los Leones - Los Leones (VARONES)', fuente: 'fedegolf', fedegolfClubId: 4 },
  { id: 'padre', nombre: 'Club de Golf Rocas de Santo Domingo', fuente: 'manual', fedegolfClubId: null },
  { id: 'hijo-azul', nombre: 'Club de Golf Rocas de Santo Domingo - Azul', fuente: 'golfcourseapi', fedegolfClubId: null },
]

describe('recorridosDelClub', () => {
  it('Rocas: Antigua y Nueva, los nueves Azul/Blanca/Roja y sus 6 combinaciones; 5 recorridos', () => {
    const r = recorridosDelClub(CATALOGO, 'nueva')!
    expect(r.club).toBe(ROCAS)
    expect(r.canchas).toEqual([{ nombre: 'Antigua', id: 'antigua' }, { nombre: 'Nueva', id: 'nueva' }])
    expect(r.nueves).toEqual(['Azul', 'Blanca', 'Roja'])
    expect(r.combinaciones).toHaveLength(6)
    expect(r.cuantos).toBe(5)
    expect(r.eleccion).toEqual({ tipo: 'cancha', nombre: 'Nueva' })
  })

  it('una combinación elegida: Front 9 = primer nueve del nombre, Back 9 = el segundo', () => {
    expect(recorridosDelClub(CATALOGO, 'br')!.eleccion).toEqual({ tipo: 'combinar', ida: 'Blanca', vuelta: 'Roja' })
  })

  it('la ficha de damas cuenta como la misma elección, y las fichas que se ofrecen son las de varones', () => {
    const r = recorridosDelClub(CATALOGO, 'ab-d')!
    expect(r.eleccion).toEqual({ tipo: 'combinar', ida: 'Azul', vuelta: 'Blanca' })
    expect(r.combinaciones.find((c) => c.ida === 'Azul' && c.vuelta === 'Blanca')!.id).toBe('ab')
    expect(recorridosDelClub(CATALOGO, 'antigua-d')!.canchas[0].id).toBe('antigua')
  })

  it('un club de un solo recorrido, una cancha sin club FedeGolf o una que no está: null (tarjeta de siempre)', () => {
    expect(recorridosDelClub(CATALOGO, 'leones')).toBeNull()
    expect(recorridosDelClub(CATALOGO, 'padre')).toBeNull()
    expect(recorridosDelClub(CATALOGO, 'hijo-azul')).toBeNull()
    expect(recorridosDelClub(CATALOGO, 'no-existe')).toBeNull()
    expect(recorridosDelClub(CATALOGO, null)).toBeNull()
  })

  it('combinaciones que no forman un juego limpio de nueves (Marbella) se ofrecen como canchas con su nombre', () => {
    const M = 'Marbella C.C.'
    const marbella = [
      ficha('m1', 'Andes Pro - Pacifico Norte', M, 20), ficha('m2', 'Pacifico Norte - Sur', M, 20),
      ficha('m3', 'Pacifico Sur - Andes Pro', M, 20),
    ]
    const r = recorridosDelClub(marbella, 'm2')!
    expect(r.nueves).toEqual([])
    expect(r.combinaciones).toEqual([])
    expect(r.canchas.map((c) => c.nombre)).toEqual(['Andes Pro - Pacifico Norte', 'Pacifico Norte - Sur', 'Pacifico Sur - Andes Pro'])
    expect(r.cuantos).toBe(3)
    expect(r.eleccion).toEqual({ tipo: 'cancha', nombre: 'Pacifico Norte - Sur' })
  })

  it('solo combinaciones (Brisas): sin canchas de 18, 3 recorridos', () => {
    const B = 'C.G. Las Brisas De Santo Domingo'
    const pares = [['Este', 'Norte'], ['Este', 'Sur'], ['Norte', 'Este'], ['Norte', 'Sur'], ['Sur', 'Este'], ['Sur', 'Norte']]
    const r = recorridosDelClub(pares.map(([a, b]) => ficha(`${a}${b}`, `${a} - ${b}`, B, 16)), 'NorteSur')!
    expect(r.canchas).toEqual([])
    expect(r.nueves).toEqual(['Este', 'Norte', 'Sur'])
    expect(r.cuantos).toBe(3)
  })
})

describe('nuevesDeVuelta', () => {
  it('Rocas completo: los mismos tres de ida y de vuelta', () => {
    expect(recorridosDelClub(CATALOGO, 'ab')!.nuevesDeVuelta).toEqual(['Azul', 'Blanca', 'Roja'])
  })

  it('BA, RA, BR, RB: Azul solo se juega de vuelta; no está en los de ida pero sí en los de vuelta, y cuenta como recorrido', () => {
    const r = recorridosDelClub([ficha('ba', 'Blanca - Azul'), ficha('ra', 'Roja - Azul'), ficha('br', 'Blanca - Roja'), ficha('rb', 'Roja - Blanca')], 'ra')!
    expect(r.nueves).toEqual(['Blanca', 'Roja'])
    expect(r.nuevesDeVuelta).toEqual(['Azul', 'Blanca', 'Roja'])
    expect(r.cuantos).toBe(3)
  })

  it('sin juego limpio de nueves no hay nueves de vuelta', () => {
    const M = 'Marbella C.C.'
    const r = recorridosDelClub([
      ficha('m1', 'Andes Pro - Pacifico Norte', M, 20), ficha('m2', 'Pacifico Norte - Sur', M, 20), ficha('m3', 'Pacifico Sur - Andes Pro', M, 20),
    ], 'm2')!
    expect(r.nueves).toEqual([])
    expect(r.nuevesDeVuelta).toEqual([])
  })
})

describe('elegir los nueves', () => {
  const r = recorridosDelClub(CATALOGO, 'antigua')!

  it('el Back 9 solo puede ser un nueve con ficha para esa combinación (nunca el mismo)', () => {
    expect(vueltaPosible(r, 'Azul', 'Azul')).toBe(false)
    expect(vueltaPosible(r, 'Azul', 'Blanca')).toBe(true)
    const marbellaLike = recorridosDelClub([
      ficha('x1', 'A - B', 'Marbella C.C.', 20), ficha('x2', 'B - A', 'Marbella C.C.', 20),
      ficha('x3', 'A - C', 'Marbella C.C.', 20), ficha('x4', 'C - A', 'Marbella C.C.', 20),
    ], 'x1')!
    expect(marbellaLike.nueves).toEqual(['A', 'B', 'C'])
    expect(vueltaPosible(marbellaLike, 'B', 'C')).toBe(false)
  })

  it('«Combinar» desde una cancha de 18 deja la primera combinación', () => {
    expect(combinacionAlCombinar(r)).toMatchObject({ ida: 'Azul', vuelta: 'Blanca', id: 'ab' })
  })

  it('cambiar el Front 9 conserva el Back 9 si la combinación existe; si no, el primero que sí', () => {
    expect(combinacionAlCambiarIda(r, 'Roja', 'Blanca')).toMatchObject({ ida: 'Roja', vuelta: 'Blanca', id: 'rb' })
    expect(combinacionAlCambiarIda(r, 'Blanca', 'Blanca')).toMatchObject({ ida: 'Blanca', vuelta: 'Azul', id: 'ba' })
    expect(combinacionAlCambiarIda(r, 'Verde', 'Blanca')).toBeNull()
  })
  it('una ficha dada de baja o un recorrido hijo no se ofrecen; la ya elegida se sigue mostrando como está', () => {
    const vieja = { ...ficha('vieja', 'Vieja'), activa: false }
    const hijo = { ...ficha('hijo-17', 'Hoyos 1-9'), esRecorridoHijo: true }
    const conBajas = [...CATALOGO, vieja, hijo]
    const r = recorridosDelClub(conBajas, 'nueva')!
    expect(r.canchas.map((c) => c.nombre)).toEqual(['Antigua', 'Nueva'])
    expect(r.cuantos).toBe(5)
    // Un borrador que ya la tenía: aparece, para que se vea lo elegido.
    const conLaVieja = recorridosDelClub(conBajas, 'vieja')!
    expect(conLaVieja.eleccion).toEqual({ tipo: 'cancha', nombre: 'Vieja' })
    expect(conLaVieja.canchas.map((c) => c.nombre)).toEqual(['Antigua', 'Nueva', 'Vieja'])
  })

  it('una combinación dada de baja no se ofrece (la de damas activa tampoco la reemplaza en la fila de varones)', () => {
    const sinBa = CATALOGO.map((f) => (f.id === 'ba' ? { ...f, activa: false } : f))
    const r = recorridosDelClub(sinBa, 'ab')!
    expect(vueltaPosible(r, 'Blanca', 'Azul')).toBe(false)
    expect(vueltaPosible(r, 'Blanca', 'Roja')).toBe(true)
  })
})

describe('seOfreceEnTorneo', () => {
  it('activa (o sin dato) y no hijo: sí; de baja o recorrido hijo: no', () => {
    expect(seOfreceEnTorneo({})).toBe(true)
    expect(seOfreceEnTorneo({ activa: true, esRecorridoHijo: false })).toBe(true)
    expect(seOfreceEnTorneo({ activa: false })).toBe(false)
    expect(seOfreceEnTorneo({ esRecorridoHijo: true })).toBe(false)
  })
})
