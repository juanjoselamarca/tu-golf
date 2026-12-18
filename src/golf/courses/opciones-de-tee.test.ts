import { describe, it, expect } from 'vitest'
import { nombreVisibleDelTee, ordenarDeLargoACorto, ordenarPorColor, teesParaElegir, textoDelTeePorDefecto, type TeeElegible } from './opciones-de-tee'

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

describe('ordenarPorColor — selector plano: de largo a corto, Damas y Varones del mismo color juntos', () => {
  it('Los Leones: el rojo de damas no se separa del de varones ni se adelanta por su rating', () => {
    expect(ordenarPorColor(leones).map((t) => t.id)).toEqual(['neg', 'azu', 'bla', 'dor', 'rojM', 'rojF'])
  })
  it('Las Brisas (foto 18-dic): carta DAMAS propia y VARONES hermana leída por nombre', () => {
    const brisas = [
      { id: 'rF', nombre: 'rojo', genero: 'F', yardaje_total: null, rating: 72.7 },
      { id: 'az', nombre: 'azul', genero: 'M', yardaje_total: 6395, rating: 71.9, deOtraCarta: true },
      { id: 'bl', nombre: 'blanco', genero: 'M', yardaje_total: 6082, rating: 70.5, deOtraCarta: true },
      { id: 'do', nombre: 'dorado', genero: 'M', yardaje_total: 5575, rating: 67.3, deOtraCarta: true },
      { id: 'ne', nombre: 'negras', genero: 'M', yardaje_total: 6902, rating: 74, deOtraCarta: true },
      { id: 'rM', nombre: 'rojo', genero: 'M', yardaje_total: null, rating: 72.7, deOtraCarta: true },
    ]
    // Dentro del color, la carta propia (la del torneo) primero.
    expect(ordenarPorColor(brisas).map((t) => t.id)).toEqual(['ne', 'az', 'bl', 'do', 'rF', 'rM'])
  })
  // Los datos de prod (18-dic): el rojo de varones con yardaje y el rating de damas copiado; el dorado sin yardaje.
  const leonesProd = (propia: 'M' | 'F') => [
    { id: 'neg', nombre: 'negras', genero: 'M', yardaje_total: 7158, rating: 75.1, deOtraCarta: propia === 'F' },
    { id: 'rojM', nombre: 'rojo', genero: 'M', yardaje_total: 5784, rating: 74.8, deOtraCarta: propia === 'F' },
    { id: 'azu', nombre: 'azul', genero: 'M', yardaje_total: 6827, rating: 73.3, deOtraCarta: propia === 'F' },
    { id: 'bla', nombre: 'blanco', genero: 'M', yardaje_total: 6417, rating: 71.6, deOtraCarta: propia === 'F' },
    { id: 'dor', nombre: 'dorado', genero: 'M', yardaje_total: null, rating: 68.3, deOtraCarta: propia === 'F' },
    { id: 'rojF', nombre: 'rojo', genero: 'F', yardaje_total: 5784, rating: 74.8, deOtraCarta: propia === 'M' },
  ]
  it('ficha VARONES de Los Leones: el dorado sin yardaje va por su rating, y el rojo de varones antes que el de damas', () => {
    expect(ordenarPorColor(leonesProd('M')).map((t) => t.id)).toEqual(['neg', 'azu', 'bla', 'dor', 'rojM', 'rojF'])
  })
  it('ficha DAMAS de Los Leones: mismo orden de colores; dentro del rojo, primero el de la carta propia (damas)', () => {
    expect(ordenarPorColor(leonesProd('F')).map((t) => t.id)).toEqual(['neg', 'azu', 'bla', 'dor', 'rojF', 'rojM'])
  })
  it('yardaje mixto: el que no trae yardaje se ubica por rating entre los que sí; sin nada útil, al final', () => {
    const tees = [
      { nombre: 'a', genero: 'M', yardaje_total: 7000, rating: 74 },
      { nombre: 'b', genero: 'M', yardaje_total: 6000, rating: 70 },
      { nombre: 'c', genero: 'M', yardaje_total: null, rating: 72 },
      { nombre: 'd', genero: 'M', yardaje_total: null, rating: null },
      { nombre: 'e', genero: 'M', yardaje_total: null, rating: 75 },
    ]
    expect(ordenarPorColor(tees).map((t) => t.nombre)).toEqual(['e', 'a', 'c', 'b', 'd'])
  })
  it('las variantes de un color van siempre juntas y seguidas', () => {
    for (const propia of ['M', 'F'] as const) {
      const ids = ordenarPorColor(leonesProd(propia)).map((t) => t.id)
      expect(Math.abs(ids.indexOf('rojM') - ids.indexOf('rojF'))).toBe(1)
    }
  })
  it('un color solo de damas no se ubica por su rating contra los de varones', () => {
    const sinRojoVarones = leones.filter((t) => t.id !== 'rojM')
    expect(ordenarPorColor(sinRojoVarones).map((t) => t.id)).toEqual(['neg', 'azu', 'bla', 'dor', 'rojF'])
  })
  it('una lista solo de damas sí se ordena por su rating', () => {
    const damas = [
      { id: 'a', nombre: 'azul', genero: 'F', yardaje_total: null, rating: 70.1 },
      { id: 'r', nombre: 'rojo', genero: 'F', yardaje_total: null, rating: 74.8 },
    ]
    expect(ordenarPorColor(damas).map((t) => t.id)).toEqual(['r', 'a'])
  })
  it('«Rojo» y «Rojo Damas» son colores distintos; no pierde ni duplica; no muta', () => {
    const tees = [{ nombre: 'Rojo Damas', yardaje_total: 5000 }, { nombre: 'Rojo', yardaje_total: 5200 }, { nombre: 'azul', yardaje_total: 6000 }]
    const copia = [...tees]
    expect(ordenarPorColor(tees).map((t) => t.nombre)).toEqual(['azul', 'Rojo', 'Rojo Damas'])
    expect(tees).toEqual(copia)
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
