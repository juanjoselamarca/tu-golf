/**
 * Columna de `course_holes` donde la ingesta guarda las yardas de un tee, y emparejamiento del tee de la API con el de
 * la base. Hay cuatro columnas (negras, azul, blanco, rojo) y el catálogo tiene más colores: el que no tiene columna
 * devuelve null y sus yardas no se guardan. Antes dorado y amarillo caían en `yardaje_blanco` y pisaban al blanco en 10
 * canchas (se anulan en la migración 20261222180000).
 */
export type ColumnaDeYardaje = 'yardaje_negras' | 'yardaje_azul' | 'yardaje_blanco' | 'yardaje_rojo'

const contiene = (nombre: string, claves: readonly string[]) => claves.some((c) => nombre.includes(c))

export function columnaDeYardajeDelTee(nombreDelTee: string): ColumnaDeYardaje | null {
  const n = nombreDelTee.toLowerCase()
  // Primero los que no tienen columna: «Gold Championship» es el dorado, no el negro.
  if (contiene(n, ['gold', 'dorad', 'yellow', 'amarill'])) return null
  if (contiene(n, ['champ', 'tiger', 'black', 'negr', 'campe'])) return 'yardaje_negras'
  if (contiene(n, ['blue', 'azul'])) return 'yardaje_azul'
  if (contiene(n, ['white', 'blanc'])) return 'yardaje_blanco'
  if (contiene(n, ['red', 'roj', 'ladies'])) return 'yardaje_rojo'
  return null
}

/**
 * Alias → nombre canónico de `course_tees.nombre` (migración 030). Un nombre compuesto o desconocido vuelve en
 * minúsculas, para que el emparejamiento por substring siga funcionando.
 */
function nombreCanonico(s: string): string {
  const lower = s.toLowerCase().trim()
  if (['negras', 'negro', 'negra', 'black', 'championship', 'campeonato'].includes(lower)) return 'negras'
  if (['azul', 'azules', 'blue'].includes(lower)) return 'azul'
  if (['blanco', 'blanca', 'blancas', 'white'].includes(lower)) return 'blanco'
  if (['rojo', 'roja', 'rojas', 'red', 'ladies'].includes(lower)) return 'rojo'
  if (['dorado', 'dorada', 'gold', 'yellow', 'amarillo'].includes(lower)) return 'dorado'
  return lower
}

/** Id del tee de la base que corresponde al de la API: por nombre y, si no, por columna de yardaje. */
export function emparejarTee(teesBd: readonly { id: string; nombre: string }[], teeApi: { tee_name: string }): string | null {
  const api = nombreCanonico(teeApi.tee_name)
  for (const t of teesBd) {
    const bd = nombreCanonico(t.nombre)
    if (api === bd || api.includes(bd) || bd.includes(api)) return t.id
  }
  const columna = columnaDeYardajeDelTee(teeApi.tee_name)
  // Sin columna no hay color que comparar: null === null emparejaría un dorado con cualquier tee desconocido.
  if (columna === null) return null
  return teesBd.find((t) => columnaDeYardajeDelTee(t.nombre) === columna)?.id ?? null
}
