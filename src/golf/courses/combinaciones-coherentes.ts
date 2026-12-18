// src/golf/courses/combinaciones-coherentes.ts
//
// ¿Calzan los nueves de las combinaciones FedeGolf de un club? Un nueve físico es el mismo en todas las fichas que lo
// juegan, como ida o como vuelta, y no cambia por género: su par hoyo a hoyo es uno solo, y el ORDEN de su stroke index
// (qué hoyo es el más difícil del nueve) también, dentro de cada género. El número del SI sí cambia con la posición
// (de ida son impares, de vuelta pares), por eso se compara el orden y no el número.
//
// Caso real que lo motivó (18-dic-2026): «C.G. Rocas De Santo Domingo - Blanca - Azul (DAMAS)» tenía cargados los
// hoyos de Roja + Blanca. Un torneo de damas en esa ficha habría jugado otro par en los 18 hoyos.
//
// Una diferencia es sospechosa, no prueba cuál ficha está mal: se informa cada aparición que no sigue a la mayoría
// (o todas, si hay empate).

import { clubOficial } from './club-oficial'
import { courseGenderOf } from './gender-variant'
import { nuevesDelRecorrido } from './recorridos-del-club'

export interface HoyoParaAuditar {
  numero: number
  par: number
  strokeIndex: number | null
}

export interface FichaParaAuditar {
  id: string
  nombre: string
  fedegolfClubId: number
  hoyos: readonly HoyoParaAuditar[]
}

export interface NueveQueNoCalza {
  fichaId: string
  ficha: string
  nueve: string
  posicion: 'ida' | 'vuelta'
  /** Qué no calza con las otras apariciones del mismo nueve. */
  que: 'par' | 'orden del SI'
  tiene: string
  esperado: string
}

interface Aparicion {
  fichaId: string
  ficha: string
  posicion: 'ida' | 'vuelta'
  genero: 'M' | 'F' | null
  par: string
  ordenSi: string | null
}

/** El orden de dificultad de un nueve: «249763185» = el hoyo 1 es el 2º más difícil del nueve, etc. */
function ordenDelSi(si: readonly (number | null)[]): string | null {
  if (si.some((v) => v == null)) return null
  const ordenados = [...(si as number[])].sort((a, b) => a - b)
  return (si as number[]).map((v) => ordenados.indexOf(v) + 1).join('')
}

/** Apariciones cuyo valor no es el de la mayoría (todas las que difieren, si no hay mayoría clara). */
function fueraDeLaMayoria(apariciones: Aparicion[], valor: (a: Aparicion) => string | null): Aparicion[] {
  const conValor = apariciones.filter((a) => valor(a) != null)
  const cuenta = new Map<string, number>()
  for (const a of conValor) cuenta.set(valor(a)!, (cuenta.get(valor(a)!) ?? 0) + 1)
  if (cuenta.size < 2) return []
  const max = Math.max(...cuenta.values())
  const mayorias = [...cuenta].filter(([, n]) => n === max)
  if (mayorias.length > 1) return conValor
  return conValor.filter((a) => valor(a) !== mayorias[0][0])
}

function esperadoDe(apariciones: Aparicion[], valor: (a: Aparicion) => string | null, distinto: string): string {
  const otros = apariciones.map(valor).filter((v): v is string => v != null && v !== distinto)
  return [...new Set(otros)].join(' o ')
}

/** Los nueves de combinaciones FedeGolf que no calzan con sus otras apariciones (en el club, en ambos géneros). */
export function nuevesQueNoCalzan(fichas: readonly FichaParaAuditar[]): NueveQueNoCalza[] {
  const porNueve = new Map<string, Aparicion[]>()
  for (const f of fichas) {
    if (f.hoyos.length !== 18) continue
    const recorrido = clubOficial(f.nombre, { clubIdFedegolf: f.fedegolfClubId }).recorrido
    const nueves = recorrido ? nuevesDelRecorrido(recorrido) : null
    if (!nueves) continue
    const hoyos = [...f.hoyos].sort((a, b) => a.numero - b.numero)
    nueves.forEach((nueve, i) => {
      const tramo = hoyos.slice(i * 9, i * 9 + 9)
      const clave = `${f.fedegolfClubId}|${nueve}`
      const lista = porNueve.get(clave) ?? []
      lista.push({
        fichaId: f.id,
        ficha: f.nombre,
        posicion: i === 0 ? 'ida' : 'vuelta',
        genero: courseGenderOf(f.nombre),
        par: tramo.map((h) => h.par).join(''),
        ordenSi: ordenDelSi(tramo.map((h) => h.strokeIndex)),
      })
      porNueve.set(clave, lista)
    })
  }

  const hallazgos: NueveQueNoCalza[] = []
  for (const [clave, apariciones] of porNueve) {
    const nueve = clave.slice(clave.indexOf('|') + 1)
    const informar = (a: Aparicion, que: NueveQueNoCalza['que'], valor: (x: Aparicion) => string | null, grupo: Aparicion[]) =>
      hallazgos.push({ fichaId: a.fichaId, ficha: a.ficha, nueve, posicion: a.posicion, que, tiene: valor(a)!, esperado: esperadoDe(grupo, valor, valor(a)!) })

    // El par no cambia por género: se comparan todas las apariciones juntas.
    const parMal = fueraDeLaMayoria(apariciones, (a) => a.par)
    for (const a of parMal) informar(a, 'par', (x) => x.par, apariciones)

    // El orden del SI, dentro de cada género (damas y varones pueden tener otro). Si el par ya no calza, ese nueve es
    // otro: no se repite el hallazgo.
    for (const genero of ['M', 'F', null] as const) {
      const grupo = apariciones.filter((a) => a.genero === genero && !parMal.includes(a))
      for (const a of fueraDeLaMayoria(grupo, (x) => x.ordenSi)) informar(a, 'orden del SI', (x) => x.ordenSi, grupo)
    }
  }
  return hallazgos
}
