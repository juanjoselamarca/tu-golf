import { describe, it, expect } from 'vitest'
import { nombreVisibleDelTee, ordenarDeLargoACorto, teesParaElegir, textoDelTeePorDefecto, type TeeElegible } from './opciones-de-tee'

// Los tees de C.G. Los Leones como los trae el catálogo (las dos cartas, en el orden del panel): minúsculas, unos con
// yardaje y otros sin él. Es la lista de la foto del reporte.
const leones: TeeElegible[] = [
  { id: 'neg', nombre: 'negras', genero: 'M', yardaje_total: 7132, rating: 75.1 },
  { id: 'azu', nombre: 'azul', genero: 'M', yardaje_total: 6902, rating: 73.3 },
  { id: 'bla', nombre: 'blanco', genero: 'M', yardaje_total: 6440, rating: 71.6 },
  { id: 'rojM', nombre: 'rojo', genero: 'M', yardaje_total: null, rating: 68.2 },
  { id: 'dor', nombre: 'dorado', genero: 'M', yardaje_total: null, rating: 70.1 },
  { id: 'rojF', nombre: 'rojo', genero: 'F', yardaje_total: null, rating: 74.8 },
]

describe('teesParaElegir — formato único, de largo a corto, Varones y Damas aparte', () => {
  it('con las dos cartas: Varones y después Damas, cada tee con mayúscula y sin yardas ni slope', () => {
    const grupos = teesParaElegir(leones)
    expect(grupos.map((g) => g.titulo)).toEqual(['Varones', 'Damas'])
    // Sin el rojo de Varones: el rojo es solo de damas (tee-solo-damas.ts, decisión 18-dic).
    expect(grupos[0].opciones.map((o) => o.etiqueta)).toEqual(['Negras', 'Azul', 'Blanco', 'Dorado'])
    expect(grupos[1].opciones.map((o) => o.etiqueta)).toEqual(['Rojo'])
    for (const g of grupos) for (const o of g.opciones) expect(o.etiqueta).not.toMatch(/yd|slope|\d/)
  })

  it('el rojo de Varones no se ofrece; el que se guarda es el de Damas', () => {
    const [varones, damas] = teesParaElegir(leones)
    expect(varones.opciones.find((o) => o.etiqueta === 'Rojo')).toBeUndefined()
    expect(damas.opciones[0].tee.id).toBe('rojF')
  })

  it('con una sola carta: un grupo sin título; nombres repetidos llevarían el sufijo', () => {
    const soloVarones = leones.filter((t) => t.genero === 'M')
    const grupos = teesParaElegir(soloVarones)
    expect(grupos).toHaveLength(1)
    expect(grupos[0].titulo).toBeNull()
    expect(grupos[0].opciones.map((o) => o.etiqueta)).toEqual(['Negras', 'Azul', 'Blanco', 'Dorado'])
  })

  it('los tees sin género van al final, sin título, cuando hay dos cartas', () => {
    const grupos = teesParaElegir([...leones, { id: 'x', nombre: 'verde', genero: null, yardaje_total: 5000 }])
    expect(grupos.map((g) => g.titulo)).toEqual(['Varones', 'Damas', null])
    expect(grupos[2].opciones.map((o) => o.etiqueta)).toEqual(['Verde'])
  })

  it('no pierde ni duplica tees (salvo el rojo de Varones, que no existe)', () => {
    const ids = teesParaElegir(leones).flatMap((g) => g.opciones.map((o) => o.tee.id))
    expect([...ids].sort()).toEqual(leones.filter((t) => t.id !== 'rojM').map((t) => t.id).sort())
  })

  it('«Rojo» y «Rojo Damas» (nombres con prefijo común) siguen siendo dos opciones distintas', () => {
    const tees = [
      { id: 'r', nombre: 'Rojo', genero: 'F', yardaje_total: 5600 },
      { id: 'rd', nombre: 'Rojo Damas', genero: 'F', yardaje_total: 5400 },
    ]
    const [g] = teesParaElegir(tees)
    expect(g.opciones.map((o) => [o.tee.id, o.etiqueta])).toEqual([['r', 'Rojo'], ['rd', 'Rojo Damas']])
  })
})

describe('ordenarDeLargoACorto', () => {
  it('yardaje primero; sin yardaje, por rating; empate, por nombre', () => {
    expect(ordenarDeLargoACorto(leones).map((t) => t.id)).toEqual(['neg', 'azu', 'bla', 'rojF', 'dor', 'rojM'])
    const sinNada = [{ id: 'b', nombre: 'b' }, { id: 'a', nombre: 'a' }]
    expect(ordenarDeLargoACorto(sinNada).map((t) => t.id)).toEqual(['a', 'b'])
  })
  it('no muta la lista original', () => {
    const copia = [...leones]
    ordenarDeLargoACorto(leones)
    expect(leones).toEqual(copia)
  })
})

describe('nombreVisibleDelTee', () => {
  it('mayúscula y sufijo de carta solo si el nombre se repite en la otra', () => {
    expect(nombreVisibleDelTee(leones[5], leones)).toBe('Rojo · Damas')
    expect(nombreVisibleDelTee(leones[3], leones)).toBe('Rojo · Varones')
    expect(nombreVisibleDelTee(leones[4], leones)).toBe('Dorado')
  })
  it('canchas de 27 hoyos: «azul_norte_sur» → «Azul · norte / sur»', () => {
    const t = { id: 'a', nombre: 'azul_norte_sur', genero: 'M' }
    expect(nombreVisibleDelTee(t, [t])).toBe('Azul · norte / sur')
  })
})

describe('textoDelTeePorDefecto — dice qué tee se aplica, nunca «hereda»', () => {
  it('del torneo', () => {
    expect(textoDelTeePorDefecto({ tee: leones[2], source: 'global' }, leones)).toBe('El del torneo (Blanco)')
  })
  it('de la categoría, con sufijo de carta si hace falta', () => {
    expect(textoDelTeePorDefecto({ tee: leones[5], source: 'category' }, leones)).toBe('El de su categoría (Rojo · Damas)')
  })
  it('sin tee que aplicar', () => {
    expect(textoDelTeePorDefecto({ tee: null, source: 'none' }, leones)).toBe('Sin tee asignado')
  })
})

describe('teesParaElegir — un tee sin rating o slope no se puede elegir (cuenta como «sin tee»)', () => {
  it('marca elegible solo a los que tienen rating Y slope, en las dos formas de la lista', () => {
    const tees: TeeElegible[] = [
      { id: 'a', nombre: 'Azul', genero: 'M', yardaje_total: 6500, rating: 71.9, slope: 132 },
      { id: 'b', nombre: 'Blanco', genero: 'M', yardaje_total: 6000, rating: 69.9, slope: null },
      { id: 'n', nombre: 'Negro', genero: 'M', yardaje_total: 6800, rating: null, slope: 140 },
    ]
    const elegibles = (gs: ReturnType<typeof teesParaElegir>) => gs.flatMap((g) => g.opciones.map((o) => [o.tee.id, o.elegible]))
    expect(elegibles(teesParaElegir(tees))).toEqual([['n', false], ['a', true], ['b', false]])
    const conDamas = [...tees, { id: 'r', nombre: 'Rojo', genero: 'F', yardaje_total: 5200, rating: 72.4, slope: 128 }]
    expect(elegibles(teesParaElegir(conDamas))).toEqual([['n', false], ['a', true], ['b', false], ['r', true]])
  })
})
