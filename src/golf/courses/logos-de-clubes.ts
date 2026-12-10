/**
 * Logos de los clubes (FUENTE ÚNICA). Juanjo autorizó el 9-dic-2026 usar nombres y logos de los clubes.
 * Cada logo vive en `public/clubes/<archivo>.webp` (96 × 96, el logo ya centrado sobre su fondo, para un círculo
 * de 40 px). Se sacaron de las webs oficiales de cada club; un club sin logo aquí se muestra con su monograma.
 * - Club federado: el archivo es su id FedeGolf y el id va en `CLUBES_CON_LOGO`.
 * - Club NO federado (del extranjero, sin id FedeGolf): va en `CLUBES_NO_FEDERADOS_CON_LOGO` con los nombres con que
 *   llegan sus canchas, comparados por `formaDelClub` (la misma forma estricta con que `clubOficial` reconoce un club
 *   del catálogo: igualdad exacta, nunca subcadena).
 * El test verifica que cada archivo exista y que ningún nombre no federado choque con un club del catálogo.
 */
import { FEDEGOLF_CLUBES } from './clubes-fedegolf'
import type { ClubOficial } from './club-oficial'
import { formaDelClub, SEPARADOR_DE_RECORRIDO_RE } from './course-name'

/** Ids FedeGolf con logo en `public/clubes/`. */
export const CLUBES_CON_LOGO: ReadonlySet<number> = new Set([
  1, // Club De Polo y Equitacion S.C.
  3, // C.G. La Dehesa
  4, // Prince Of Wales C.C.
  5, // C.G. Los Leones
  6, // C.G. Las Brisas De Chicureo
  7, // C.G. Lomas De La Dehesa
  9, // Hacienda Chicureo C.G.
  16, // C.G. Las Brisas De Santo Domingo
  17, // C.G. Rocas De Santo Domingo
  18, // C.C. Granadilla
  25, // C.G. Papudo
])

/** Un club no federado con logo: su archivo en `public/clubes/` y los nombres reales con que llegan sus canchas. */
export interface ClubNoFederadoConLogo {
  archivo: string
  nombres: readonly string[]
}

/** Clubes NO federados con logo en `public/clubes/<archivo>.webp`. */
export const CLUBES_NO_FEDERADOS_CON_LOGO: readonly ClubNoFederadoConLogo[] = [
  // Lima, Perú. Garmin y la foto la traen como "Country Club La Planicie"; el catálogo de canchas, "La Planicie Golf Club".
  { archivo: 'la-planicie', nombres: ['Country Club La Planicie', 'La Planicie Golf Club'] },
  { archivo: 'los-inkas', nombres: ['Los Inkas Golf Club'] }, // Lima, Perú
  { archivo: 'lima-golf-club', nombres: ['Lima Golf Club'] }, // San Isidro, Lima, Perú
]

const ID_POR_NOMBRE: ReadonlyMap<string, number> = new Map(FEDEGOLF_CLUBES.map((c) => [c.nombre, c.id] as const))

const ARCHIVO_NO_FEDERADO_POR_FORMA: ReadonlyMap<string, string> = new Map(
  CLUBES_NO_FEDERADOS_CON_LOGO.flatMap((c) => c.nombres.map((n) => [formaDelClub(n), c.archivo] as const)),
)

export const rutaDelLogoDelClub = (archivo: number | string): string => `/clubes/${archivo}.webp`

/** Logo de un club no federado: por el nombre entero o por el club antes del recorrido ("Lima Golf Club - Hoyos 1-9"). */
function logoNoFederado(nombre: string): string | null {
  const candidatos = [nombre, nombre.split(SEPARADOR_DE_RECORRIDO_RE)[0]]
  for (const candidato of candidatos) {
    const archivo = ARCHIVO_NO_FEDERADO_POR_FORMA.get(formaDelClub(candidato))
    if (archivo) return rutaDelLogoDelClub(archivo)
  }
  return null
}

/** El logo del club (ya resuelto por `clubOficial`), o null si no tiene logo cargado. */
export function logoDelClub(club: Pick<ClubOficial, 'nombre' | 'esFederado'>): string | null {
  if (!club.esFederado) return logoNoFederado(club.nombre)
  const id = ID_POR_NOMBRE.get(club.nombre)
  return id != null && CLUBES_CON_LOGO.has(id) ? rutaDelLogoDelClub(id) : null
}
