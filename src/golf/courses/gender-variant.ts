// src/golf/courses/gender-variant.ts
//
// FedeGolf parte cada cancha en DOS filas de `courses`:
//   "C.G. Los Leones - Los Leones (VARONES)"  → tees género 'M' (incluye rojo/M)
//   "C.G. Los Leones - Los Leones (DAMAS)"    → tees género 'F'
// Es el mismo recorrido físico con rating distinto por género (ver
// docs/ARQUITECTURA.md "Modelo de canchas"). Este módulo es la fuente única
// para emparejar sus variantes (el marcador en sí lo reconoce course-name.ts).
//
// Pendiente de migrar a esta fuente: `cleanCourseName`/`isDamas`/`isVarones`
// inline en `src/components/CourseSelector.tsx` (archivo en lista de sucios,
// rastreado en docs/REORDENAMIENTO_TRACKING.md).

import { courseGenderMarker, stripGenderMarker } from './course-name'

export type CourseGender = 'M' | 'F'

const MALE_TOKENS = new Set(['M', 'MASCULINO', 'MALE', 'HOMBRE', 'HOMBRES', 'VARON', 'VARONES', 'CABALLEROS'])
const FEMALE_TOKENS = new Set(['F', 'FEMENINO', 'FEMALE', 'MUJER', 'MUJERES', 'DAMA', 'DAMAS'])

/**
 * FUENTE ÚNICA de "¿qué género es este valor?" para `course_tees.genero`,
 * `players.genero`, `categories.gender` y `profiles.genero`. Acepta las formas
 * que aparecen en el catálogo y en el wizard ('M', 'f', 'Femenino', 'male',
 * 'Damas'…) por token EXACTO — no por primera letra: 'mixed'/'mixto' NO es
 * masculino. Cualquier otra cosa (null, '', 'mixed', 'X') es desconocido.
 */
export function normalizeGender(raw: string | null | undefined): CourseGender | null {
  const g = (raw ?? '').trim().toUpperCase()
  if (MALE_TOKENS.has(g)) return 'M'
  if (FEMALE_TOKENS.has(g)) return 'F'
  return null
}

/**
 * Género de una fila de `courses` según su marcador, en la convención de
 * `course_tees.genero` ('M' | 'F'). El reconocimiento del marcador vive en
 * `courseGenderMarker` (course-name.ts, fuente única); acá solo se traduce.
 */
export function courseGenderOf(nombre: string): CourseGender | null {
  const m = courseGenderMarker(nombre)
  return m === 'D' ? 'F' : m === 'V' ? 'M' : null
}

/**
 * Clave que comparten las variantes VARONES/DAMAS de una misma cancha:
 * club FedeGolf + nombre sin marcador de género, en minúsculas.
 */
export function genderVariantKey(nombre: string, fedegolfClubId: number | null): string {
  return `${fedegolfClubId ?? 'null'}|${stripGenderMarker(nombre).toLowerCase()}`
}

export interface CourseVariantRow {
  id: string
  nombre: string
  fedegolf_club_id: number | null
}

/**
 * Ids de todas las variantes de género de cada cancha pedida (incluida ella
 * misma). Una cancha sin marcador de género o sin pareja devuelve solo su id.
 */
export function genderVariantIds(
  courseIds: string[],
  catalog: CourseVariantRow[],
): Map<string, string[]> {
  const byId = new Map(catalog.map(c => [c.id, c]))
  const byKey = new Map<string, string[]>()
  for (const c of catalog) {
    if (!courseGenderOf(c.nombre)) continue
    const k = genderVariantKey(c.nombre, c.fedegolf_club_id)
    byKey.set(k, [...(byKey.get(k) ?? []), c.id])
  }
  const out = new Map<string, string[]>()
  for (const id of courseIds) {
    const c = byId.get(id)
    if (!c || !courseGenderOf(c.nombre)) {
      out.set(id, [id])
      continue
    }
    const siblings = byKey.get(genderVariantKey(c.nombre, c.fedegolf_club_id)) ?? [id]
    out.set(id, [id, ...siblings.filter(s => s !== id)])
  }
  return out
}

/**
 * FUENTE ÚNICA de «entre una ficha y su hermana de género, cuál juega este género». Es la misma cancha física con el
 * rating (y el SI) de cada género, y WHS pide los del género de quien juega. La hermana solo si es de ese género y la
 * ficha no; sin género conocido, sin hermana o con la ficha ya del género, la ficha tal cual: nunca se adivina.
 */
export function fichaDelGenero<T extends { nombre: string }>(
  ficha: T,
  hermana: T | null | undefined,
  genero: CourseGender | null,
): T {
  if (!genero || !hermana || courseGenderOf(ficha.nombre) === genero) return ficha
  return courseGenderOf(hermana.nombre) === genero ? hermana : ficha
}

/**
 * Nombre visible de un tee en una lista que mezcla las dos cartas (FedeGolf publica VARONES y DAMAS): si OTRO tee
 * de la lista se llama igual con otro género, se agrega «· Damas» / «· Varones» («rojo · Damas»). El género nunca
 * se pregunta: sale del tee que el organizador elige (LB-24).
 */
export function etiquetaDelTee(
  tee: { id: string; nombre: string; genero?: string | null },
  todos: ReadonlyArray<{ id: string; nombre: string; genero?: string | null }>,
): string {
  const genero = normalizeGender(tee.genero)
  if (!genero) return tee.nombre
  const nombre = tee.nombre.trim().toLowerCase()
  const repetido = todos.some(
    (t) => t.id !== tee.id && t.nombre.trim().toLowerCase() === nombre && normalizeGender(t.genero) !== genero,
  )
  return repetido ? `${tee.nombre} · ${nombreDeLaCarta(genero)}` : tee.nombre
}

/** Nombre de la carta de un género, como lo escribe FedeGolf: «Damas» / «Varones». */
export function nombreDeLaCarta(genero: CourseGender): 'Damas' | 'Varones' {
  return genero === 'F' ? 'Damas' : 'Varones'
}
