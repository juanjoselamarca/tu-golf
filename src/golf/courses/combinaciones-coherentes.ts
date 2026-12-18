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

/** Las columnas de `courses` que decide `esFichaAuditable`. */
export interface FilaDeCatalogoParaAuditar {
  fuente: string | null
  activa: boolean | null
  parent_id: string | null
  fedegolf_club_id: number | null
}

/**
 * ¿Entra a la auditoría de combinaciones? Ficha FedeGolf activa, de club conocido y no recorrido hijo. Fuente única
 * del canario de prod y del test del seed: los dos miran el mismo universo.
 */
export function esFichaAuditable<T extends FilaDeCatalogoParaAuditar>(f: T): f is T & { fedegolf_club_id: number } {
  return f.fuente === 'fedegolf' && f.activa === true && f.parent_id == null && f.fedegolf_club_id != null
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

/**
 * DEUDA CONOCIDA — Marbella C.C. (club 20): diferencias de orden de SI sin mayoría (cada nueve aparece 2 veces), así
 * que no se sabe cuál de las dos fichas es la buena sin la tarjeta del club. Marbella no se ofrece para combinar
 * (sus nombres no arman juego limpio: «Pacifico Norte - Sur»), y sus 4 fichas no tenían torneos al 18-dic-2026.
 * La clave es ficha + nueve + qué no calza: otro hallazgo en la misma ficha (otro nueve, o el par) es nuevo y falla.
 * Esta lista SÓLO puede achicarse: se borra la entrada en el mismo PR que corrija el dato.
 */
export const DEUDA_CONOCIDA_DE_COMBINACIONES: Readonly<Record<string, string>> = {
  '97e3e0b6-1674-465d-b846-c040c708ad27|Pacifico Norte|orden del SI': 'Marbella C.C. - Andes Pro - Pacifico Norte (VARONES)',
  'e8d35584-d229-4ca6-b568-3d420f21cece|Pacifico Norte|orden del SI': 'Marbella C.C. - Pacifico Norte - Sur (VARONES)',
  '4d4ed37f-59b1-4715-9359-5c54be5ef3eb|Andes Pro|orden del SI': 'Marbella C.C. - Andes Pro - Pacifico Norte (DAMAS)',
  '9569be55-be99-4350-a795-d8de34aa52db|Andes Pro|orden del SI': 'Marbella C.C. - Pacifico Sur - Andes Pro (DAMAS)',
}

/** Clave de un hallazgo en la deuda conocida: ficha, nueve y qué no calza. */
export function claveDeDeuda(h: Pick<NueveQueNoCalza, 'fichaId' | 'nueve' | 'que'>): string {
  return `${h.fichaId}|${h.nueve}|${h.que}`
}

/**
 * Los hallazgos contra la deuda conocida: `nuevos` (no están en la lista: hay que corregirlos) y `saldadas` (claves de
 * la lista que ya no aparecen: hay que sacarlas, la deuda solo se achica).
 */
export function contraLaDeuda(
  hallazgos: readonly NueveQueNoCalza[],
  deuda: Readonly<Record<string, string>> = DEUDA_CONOCIDA_DE_COMBINACIONES,
): { nuevos: NueveQueNoCalza[]; saldadas: string[] } {
  const vistas = new Set(hallazgos.map(claveDeDeuda))
  return {
    nuevos: hallazgos.filter((h) => !(claveDeDeuda(h) in deuda)),
    saldadas: Object.keys(deuda).filter((k) => !vistas.has(k)),
  }
}

/** Una ficha de combinación que `nuevesQueNoCalzan` no puede auditar, y por qué. */
export interface CombinacionIncompleta {
  fichaId: string
  ficha: string
  motivo: string
}

const DEL_1_AL_18 = Array.from({ length: 18 }, (_, i) => i + 1).join(',')

/**
 * Las fichas de combinación (nombre con dos nueves) cuyos hoyos no son 1..18 con par y con SI permutación de 1..18.
 * `nuevesQueNoCalzan` las salta (no puede partirlas en dos nueves comparables): sin esto, una combinación con 17 hoyos
 * o un SI nulo pasaría el canario en silencio.
 */
export function combinacionesIncompletas(fichas: readonly FichaParaAuditar[]): CombinacionIncompleta[] {
  const out: CombinacionIncompleta[] = []
  for (const f of fichas) {
    const recorrido = clubOficial(f.nombre, { clubIdFedegolf: f.fedegolfClubId }).recorrido
    if (!recorrido || !nuevesDelRecorrido(recorrido)) continue
    const numeros = f.hoyos.map((h) => h.numero).sort((a, b) => a - b).join(',')
    const si = f.hoyos.map((h) => h.strokeIndex ?? 0).sort((a, b) => a - b).join(',')
    const motivo =
      numeros !== DEL_1_AL_18 ? `hoyos ${f.hoyos.length === 0 ? 'ninguno' : numeros} en vez de 1 a 18`
      : f.hoyos.some((h) => !(h.par >= 3 && h.par <= 6)) ? 'un hoyo sin par válido'
      : si !== DEL_1_AL_18 ? 'el SI no es permutación de 1 a 18'
      : null
    if (motivo) out.push({ fichaId: f.id, ficha: f.nombre, motivo })
  }
  return out
}
