// src/components/course-selector/catalogo.ts
//
// El catálogo del selector de canchas, en funciones puras: une las fichas VARONES/DAMAS de una misma cancha en una
// entrada, cuelga los recorridos hijos de su padre y agrupa por club (club → recorrido). Movido tal cual desde
// CourseSelector.tsx al ordenarlo (PR 6 crear torneo v4), sin cambio de comportamiento.

import type { CanchaGuardada } from '@/hooks/useCanchasGuardadas'
import { cleanCourseName, isDamas } from './nombre-cancha'

export interface CourseRow {
  id: string
  nombre: string
  par_total: number | null
  fuente: string | null
  datos_verificados: boolean | null
  fedegolf_club_id: number | null
  parent_id: string | null
  loop_nombre: string | null
}

/** A merged course = one entry per course, with both VARONES and DAMAS ids */
export interface MergedCourse {
  displayName: string
  clubName: string
  clubId: number | null
  parTotal: number | null
  verified: boolean
  varonesId: string | null
  damasId: string | null
  varonesParTotal: number | null
  damasParTotal: number | null
  fuente: string | null
  /** Loops for multi-recorrido clubs (e.g. Norte, Sur, Este) */
  loops: { name: string; id: string; par: number }[]
}

export type FavoriteCourse = CanchaGuardada

export interface ClubGroup {
  clubName: string
  clubId: number | null
  courses: MergedCourse[]
}

export type Gender = 'M' | 'F'

/** Club IDs ordered by popularity in Chilean golf */
const CLUB_POPULARITY_ORDER = [
  5, 4, 1, 3, 7, 2, 58, 9, 6, 26, 50, 10, 16, 17, 56,
  20, 21, 25, 8, 14, 18, 12, 27, 22, 19, 24,
]

/** Merge VARONES/DAMAS pairs into single entries, grouping children under parents */
export function mergeCourses(courses: CourseRow[]): MergedCourse[] {
  // Separate parents (parent_id is null) from children (parent_id is set)
  const parents = courses.filter(c => !c.parent_id)
  const children = courses.filter(c => c.parent_id)

  // Index children by parent_id
  const childrenByParent = new Map<string, CourseRow[]>()
  for (const child of children) {
    const pid = child.parent_id!
    if (!childrenByParent.has(pid)) childrenByParent.set(pid, [])
    childrenByParent.get(pid)!.push(child)
  }

  const map = new Map<string, MergedCourse>()

  for (const c of parents) {
    const { displayName, clubName } = cleanCourseName(c.nombre)
    const key = `${c.fedegolf_club_id ?? 'null'}_${displayName}`

    if (!map.has(key)) {
      map.set(key, {
        displayName,
        clubName,
        clubId: c.fedegolf_club_id,
        parTotal: c.par_total,
        verified: c.datos_verificados ?? false,
        varonesId: null,
        damasId: null,
        varonesParTotal: null,
        damasParTotal: null,
        fuente: c.fuente,
        loops: [],
      })
    }

    const entry = map.get(key)!
    if (isDamas(c.nombre)) {
      entry.damasId = c.id
      entry.damasParTotal = c.par_total
    } else {
      entry.varonesId = c.id
      entry.varonesParTotal = c.par_total
      entry.parTotal = c.par_total
    }

    if (c.datos_verificados) entry.verified = true

    // Attach children loops to this parent
    const kids = childrenByParent.get(c.id)
    if (kids && kids.length >= 2) {
      entry.loops = kids
        .filter(k => k.loop_nombre)
        .map(k => ({ name: k.loop_nombre!, id: k.id, par: k.par_total ?? 36 }))
        .sort((a, b) => a.name.localeCompare(b.name, 'es'))
    }
  }

  return Array.from(map.values())
}

/** Group merged courses by club for the two-level hierarchy (club → recorrido) */
export function groupByClub(courses: MergedCourse[]): ClubGroup[] {
  const map = new Map<string, ClubGroup>()
  for (const c of courses) {
    const key = `${c.clubId ?? 'null'}_${c.clubName || c.displayName}`
    if (!map.has(key)) {
      map.set(key, {
        clubName: c.clubName || c.displayName,
        clubId: c.clubId,
        courses: [],
      })
    }
    map.get(key)!.courses.push(c)
  }
  return Array.from(map.values())
}

// ─── Sub-components ──────────────────────────────────────────────────────────

/** Los clubes ordenados por popularidad en el golf chileno; los que no están en la lista, por nombre. */
export function ordenarPorPopularidad(groups: ClubGroup[]): ClubGroup[] {
  const popularityMap = new Map<number, number>()
  CLUB_POPULARITY_ORDER.forEach((id, idx) => popularityMap.set(id, idx))
  return groups.sort((a, b) => {
    const aIdx = a.clubId !== null ? (popularityMap.get(a.clubId) ?? 999) : 999
    const bIdx = b.clubId !== null ? (popularityMap.get(b.clubId) ?? 999) : 999
    if (aIdx !== bIdx) return aIdx - bIdx
    return a.clubName.localeCompare(b.clubName, 'es')
  })
}

/** Agrupa por club y ordena los recorridos de cada club alfabéticamente. */
export function clubesConRecorridosOrdenados(courses: MergedCourse[]): ClubGroup[] {
  const groups = groupByClub(courses)
  for (const g of groups) {
    g.courses.sort((a, b) => a.displayName.localeCompare(b.displayName, 'es'))
  }
  return groups
}

/** Club del catálogo FedeGolf: club conocido y todas sus fichas de FedeGolf. */
export function esClubFedegolf(group: ClubGroup): boolean {
  return group.clubId != null && group.courses.every((c) => c.fuente === 'fedegolf')
}

/** Clave de un club en la lista (la que decide cuál está abierto). */
export function claveDelClub(group: ClubGroup): string {
  return `${group.clubId ?? 'null'}_${group.clubName}`
}

/** Una cancha guardada (favorita o reciente) como entrada del catálogo, para elegirla. */
export function favToMerged(fav: FavoriteCourse): MergedCourse {
  return {
    ...fav,
    parTotal: fav.varonesParTotal,
    verified: true,
    loops: [],
  }
}

/** Ficha y par del género pedido; sin esa ficha, la del otro. */
export function idYParDelGenero(course: MergedCourse, g: Gender): { id: string | null; par: number | null } {
  const id = g === 'F' ? (course.damasId ?? course.varonesId) : (course.varonesId ?? course.damasId)
  const par = g === 'F' ? (course.damasParTotal ?? course.varonesParTotal) : (course.varonesParTotal ?? course.damasParTotal)
  return { id: id ?? null, par: par ?? null }
}
