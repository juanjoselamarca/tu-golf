/**
 * Columna de `course_holes` donde la ingesta guarda las yardas de un tee, y emparejamiento del tee de la API con el de
 * la base. Hay cuatro columnas (negras, azul, blanco, rojo) y el catálogo tiene más colores: el que no tiene columna
 * devuelve null y sus yardas no se guardan. Antes dorado y amarillo caían en `yardaje_blanco` y pisaban al blanco en 18
 * fichas (se anulan en la migración 20261222180000). Lo usan los tres scripts de ingesta.
 */
import { teeNoExisteParaElGenero } from '../../golf/courses/tee-solo-damas'

export type ColumnaDeYardaje = 'yardaje_negras' | 'yardaje_azul' | 'yardaje_blanco' | 'yardaje_rojo'

const contiene = (nombre: string, claves: readonly string[]) => claves.some((c) => nombre.includes(c))

const COLORES: readonly (readonly [ColumnaDeYardaje, readonly string[]])[] = [
  ['yardaje_negras', ['champ', 'tiger', 'black', 'negr', 'campe']],
  ['yardaje_azul', ['blue', 'azul']],
  ['yardaje_blanco', ['white', 'blanc']],
  ['yardaje_rojo', ['red', 'roj']],
]

export function columnaDeYardajeDelTee(nombreDelTee: string): ColumnaDeYardaje | null {
  const n = nombreDelTee.toLowerCase()
  // Primero los que no tienen columna: «Gold Championship» es el dorado, no el negro.
  if (contiene(n, ['gold', 'dorad', 'yellow', 'amarill'])) return null
  const colores = COLORES.filter(([, claves]) => contiene(n, claves)).map(([columna]) => columna)
  // Un tee combinado («Blue/White») no es de ninguno de los dos: sus yardas pisarían las del tee de un solo color.
  if (colores.length > 1) return null
  // «Ladies» dice quién lo juega, no el color: vale rojo solo si el nombre no trae otro.
  return colores[0] ?? (n.includes('ladies') ? 'yardaje_rojo' : null)
}

/**
 * Alias → nombre canónico de `course_tees.nombre` (migración 030). Un nombre compuesto o desconocido vuelve en
 * minúsculas, para que el emparejamiento por substring siga funcionando. Amarillo no es dorado: `tee-resolver.ts` y
 * `tee-colors.ts` los tratan como dos tees.
 */
export function nombreCanonico(s: string): string {
  const lower = s.toLowerCase().trim()
  if (['negras', 'negro', 'negra', 'black', 'championship', 'campeonato'].includes(lower)) return 'negras'
  if (['azul', 'azules', 'blue'].includes(lower)) return 'azul'
  if (['blanco', 'blanca', 'blancas', 'white'].includes(lower)) return 'blanco'
  if (['rojo', 'roja', 'rojas', 'red', 'ladies'].includes(lower)) return 'rojo'
  if (['dorado', 'dorada', 'gold'].includes(lower)) return 'dorado'
  if (['amarillo', 'amarilla', 'amarillas', 'yellow'].includes(lower)) return 'amarillo'
  return lower
}

type Avisar = (mensaje: string) => void

/**
 * Los tees de la API que se guardan en `course_tees`, con su género. La tabla se escribe por (`course_id`, `nombre`) y el
 * nombre no lleva género: de los que repiten nombre canónico («Red» y «Ladies», o el «White» de varones y el de damas)
 * se queda el primero, varones antes que damas, y se avisa del otro; el segundo le pisaría rating y slope. El rojo de la
 * lista de varones no existe (`tee-solo-damas.ts`): se descarta antes, para que no le quite el lugar al de damas.
 */
export function teesParaGuardar<T extends { tee_name: string }>(
  tees: { male?: readonly T[] | null; female?: readonly T[] | null },
  avisar: Avisar,
): { tee: T; nombre: string; genero: 'M' | 'F' }[] {
  const vistos = new Map<string, string>()
  const con = (lista: readonly T[] | null | undefined, genero: 'M' | 'F') =>
    (lista ?? []).map((tee) => ({ tee, nombre: nombreCanonico(tee.tee_name), genero }))
  return [...con(tees.male, 'M'), ...con(tees.female, 'F')].filter(({ tee, nombre, genero }) => {
    if (teeNoExisteParaElGenero(nombre, genero)) return false
    const cual = `«${tee.tee_name}» (${genero})`
    const anterior = vistos.get(nombre)
    if (anterior === undefined) { vistos.set(nombre, cual); return true }
    avisar(`  ⚠️ ${cual} se salta: ya se guarda ${anterior} como ${nombre}`)
    return false
  })
}

/**
 * Qué tee llena cada columna de yardas. Dos tees de nombre distinto pueden compartirla («Black» y «Tiger»): se queda el
 * primero y se avisa del otro.
 */
export function teePorColumna<T extends { tee_name: string }>(tees: readonly T[], avisar: Avisar): Map<ColumnaDeYardaje, T> {
  const porColumna = new Map<ColumnaDeYardaje, T>()
  for (const tee of tees) {
    const columna = columnaDeYardajeDelTee(tee.tee_name)
    if (columna === null) continue
    const anterior = porColumna.get(columna)
    if (anterior === undefined) porColumna.set(columna, tee)
    else avisar(`  ⚠️ yardas de «${tee.tee_name}» sin guardar: ${columna} ya es de «${anterior.tee_name}»`)
  }
  return porColumna
}

/** Las yardas del hoyo de índice `i`, por columna, listas para `course_holes`. */
export function yardasDelHoyo(
  porColumna: ReadonlyMap<ColumnaDeYardaje, { holes?: readonly { yardage: number }[] | null }>,
  i: number,
): Partial<Record<ColumnaDeYardaje, number>> {
  const yardas: Partial<Record<ColumnaDeYardaje, number>> = {}
  for (const [columna, tee] of porColumna) {
    const hoyo = tee.holes?.[i]
    if (hoyo) yardas[columna] = hoyo.yardage
  }
  return yardas
}

/** Id del tee de la base que corresponde al de la API: por nombre exacto, por nombre contenido o por columna. */
export function emparejarTee(teesBd: readonly { id: string; nombre: string }[], teeApi: { tee_name: string }): string | null {
  const api = nombreCanonico(teeApi.tee_name)
  // El exacto gana aunque venga después: con «dorado damas» y «dorado» en la base, «Gold» es el segundo.
  const exacto = teesBd.find((t) => nombreCanonico(t.nombre) === api)
  if (exacto) return exacto.id
  const contenido = teesBd.find((t) => {
    const bd = nombreCanonico(t.nombre)
    return api.includes(bd) || bd.includes(api)
  })
  if (contenido) return contenido.id
  const columna = columnaDeYardajeDelTee(teeApi.tee_name)
  // Sin columna no hay color que comparar: null === null emparejaría un dorado con cualquier tee desconocido.
  if (columna === null) return null
  return teesBd.find((t) => columnaDeYardajeDelTee(t.nombre) === columna)?.id ?? null
}
