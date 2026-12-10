/**
 * Logos de los clubes (FUENTE ÚNICA). Juanjo autorizó el 9-dic-2026 usar nombres y logos de los clubes.
 * Cada logo vive en `public/clubes/<id FedeGolf>.webp` (96 × 96, el logo ya centrado sobre su fondo, para un círculo
 * de 40 px). Se sacaron de las webs oficiales de cada club; un club sin logo aquí se muestra con su monograma.
 * Para agregar uno: el archivo en `public/clubes/` y su id en `CLUBES_CON_LOGO` (el test verifica que calcen).
 */
import { FEDEGOLF_CLUBES } from './clubes-fedegolf'
import type { ClubOficial } from './club-oficial'

/** Ids FedeGolf con logo en `public/clubes/`. */
export const CLUBES_CON_LOGO: ReadonlySet<number> = new Set([
  1, // Club De Polo y Equitacion S.C.
  3, // C.G. La Dehesa
  4, // Prince Of Wales C.C.
  5, // C.G. Los Leones
  6, // C.G. Las Brisas De Chicureo
  7, // C.G. Lomas De La Dehesa
  16, // C.G. Las Brisas De Santo Domingo
  18, // C.C. Granadilla
])

const ID_POR_NOMBRE: ReadonlyMap<string, number> = new Map(FEDEGOLF_CLUBES.map((c) => [c.nombre, c.id] as const))

export const rutaDelLogoDelClub = (id: number): string => `/clubes/${id}.webp`

/** El logo del club (ya resuelto por `clubOficial`), o null si no es federado o no tiene logo cargado. */
export function logoDelClub(club: Pick<ClubOficial, 'nombre' | 'esFederado'>): string | null {
  if (!club.esFederado) return null
  const id = ID_POR_NOMBRE.get(club.nombre)
  return id != null && CLUBES_CON_LOGO.has(id) ? rutaDelLogoDelClub(id) : null
}
