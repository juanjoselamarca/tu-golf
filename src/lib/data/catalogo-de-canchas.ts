// src/lib/data/catalogo-de-canchas.ts
//
// Lecturas del selector de canchas (`CourseSelector`): el catálogo FedeGolf activo y la búsqueda por nombre con los
// recorridos hijos de cada resultado. Movidas tal cual desde CourseSelector.tsx al ordenarlo (PR 6 crear torneo v4).
// Ninguna ofrece una ficha archivada: ni dada de baja (`activa`) ni la que apunta a su ficha vigente
// (`canonical_course_id`, LB-21). La base ya ata las dos marcas (CHECK `courses_redirigida_inactiva`: redirigida ⇒
// inactiva; `courses_fedegolf_no_se_redirige`) y el canario `catalogo-canonicidad` las vigila: el filtro por
// `canonical_course_id` es defensa en profundidad, por si un CHECK se cae.

import { createClient } from '@/lib/supabase'
import type { CourseRow } from '@/components/course-selector/catalogo'
import { canchaDeLaFila } from '@/golf/courses/club-oficial'

const COLUMNAS = 'id, nombre, par_total, fuente, datos_verificados, fedegolf_club_id, parent_id, loop_nombre'

/** El nombre oficial de una cancha por id (también archivada: una ronda vieja la sigue apuntando). `null` si no se pudo leer. */
export async function fetchCanchaOficial(courseId: string): Promise<string | null> {
  try {
    const { data } = await createClient().from('courses').select('nombre, fedegolf_club_id').eq('id', courseId).maybeSingle()
    return canchaDeLaFila(data)
  } catch { return null }
}

/** Todas las fichas FedeGolf activas (padres e hijos: los hijos traen los recorridos). `null` si la lectura falla. */
export async function fetchCatalogoFedegolf(): Promise<CourseRow[] | null> {
  const { data } = await createClient()
    .from('courses')
    .select(COLUMNAS)
    .eq('fuente', 'fedegolf')
    .eq('activa', true)
    .is('canonical_course_id', null)
  return (data as CourseRow[] | null) ?? null
}

/**
 * Canchas activas cuyo nombre contiene `query`: solo padres (para no repetir un recorrido por cada hijo), los
 * verificados primero, máximo 15; y los hijos de esos padres, para saber sus recorridos.
 */
export async function buscarCanchasDelCatalogo(query: string): Promise<CourseRow[]> {
  const supabase = createClient()
  const { data: parents } = await supabase
    .from('courses')
    .select(COLUMNAS)
    .eq('activa', true)
    .is('canonical_course_id', null)
    .is('parent_id', null)
    .ilike('nombre', `%${query}%`)
    .order('datos_verificados', { ascending: false })
    .limit(15)

  if (!parents || parents.length === 0) return (parents as CourseRow[] | null) ?? []

  const { data: children } = await supabase
    .from('courses')
    .select(COLUMNAS)
    .in('parent_id', parents.map(p => p.id))
    .eq('activa', true)
    .is('canonical_course_id', null)
  return [...(parents as CourseRow[]), ...((children as CourseRow[]) ?? [])]
}
