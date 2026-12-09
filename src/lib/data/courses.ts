// src/lib/data/courses.ts
//
// Ids de cancha guardados FUERA de la base (favoritos y recientes en localStorage, la última ronda que se repite)
// envejecen: «FedeGolf manda» (LB-21) archivó la ficha manual de Los Leones, La Dehesa y Lomas y la redirigió a la
// VARONES FedeGolf (`canonical_course_id`). Este módulo es la fuente única para llevar esos ids a la ficha vigente.

import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'
import { courseGenderOf, fichaDelGenero, genderVariantIds, type CourseGender } from '@/golf/courses/gender-variant'

type MinimalClient = Pick<SupabaseClient, 'from'>

/** Ficha de `courses` tal como la necesitan el selector y «repetir ronda». */
export interface CanchaVigente {
  id: string
  nombre: string
  par_total: number | null
  fuente: string | null
  fedegolf_club_id: number | null
}

export interface CanchaCanonica {
  /** La ficha vigente: activa y sin redirigir. */
  canonica: CanchaVigente
  /** Su variante del otro género (la DAMAS de una VARONES y viceversa), activa y sin redirigir; null si no tiene. */
  hermana: CanchaVigente | null
  /** true si el id pedido no era la ficha vigente (se siguió `canonical_course_id`). */
  redirigida: boolean
}

interface FilaCurso extends CanchaVigente {
  activa: boolean | null
  canonical_course_id: string | null
}

const COLUMNAS = 'id, nombre, par_total, fuente, fedegolf_club_id, activa, canonical_course_id'
/** Una cadena de redirecciones más larga que esto es un ciclo o un dato roto: no se resuelve. */
const MAX_SALTOS = 4

function vigente(f: FilaCurso): CanchaVigente {
  return { id: f.id, nombre: f.nombre, par_total: f.par_total, fuente: f.fuente, fedegolf_club_id: f.fedegolf_club_id }
}

/**
 * La ficha vigente de cada id: el mismo si está activa y sin redirigir; si no, la que indica `canonical_course_id`
 * (siguiendo la cadena), con su variante de género hermana. Los ids que no llevan a una ficha activa (archivada sin
 * destino, borrada) NO aparecen en el mapa: quien llama no debe volver a ofrecerlos.
 *
 * Devuelve null si la base falla (se reporta): quien llama deja sus ids como estaban, sin perder nada.
 */
export async function canchaCanonica(
  supabase: MinimalClient,
  ids: readonly string[],
): Promise<Map<string, CanchaCanonica> | null> {
  const pedidos = [...new Set(ids.filter(Boolean))]
  const out = new Map<string, CanchaCanonica>()
  if (pedidos.length === 0) return out

  const filas = new Map<string, FilaCurso>()
  let faltan = pedidos
  for (let salto = 0; faltan.length > 0 && salto <= MAX_SALTOS; salto++) {
    const { data, error } = await supabase.from('courses').select(COLUMNAS).in('id', faltan)
    if (error) {
      await captureError(error, { context: 'courses.canchaCanonica', level: 'warning', meta: { ids: pedidos.length } })
      return null
    }
    for (const f of (data ?? []) as FilaCurso[]) filas.set(f.id, f)
    faltan = [...new Set(
      [...filas.values()]
        .map((f) => f.canonical_course_id)
        .filter((c): c is string => !!c && !filas.has(c)),
    )]
  }

  const resueltas = new Map<string, FilaCurso>()
  for (const id of pedidos) {
    let f = filas.get(id)
    for (let salto = 0; f?.canonical_course_id && salto < MAX_SALTOS; salto++) f = filas.get(f.canonical_course_id)
    if (!f || f.canonical_course_id || f.activa === false) continue
    resueltas.set(id, f)
  }

  // Hermanas de género: fichas activas y sin redirigir de los mismos clubes FedeGolf.
  const clubes = [...new Set(
    [...resueltas.values()]
      .filter((f) => courseGenderOf(f.nombre) && f.fedegolf_club_id != null)
      .map((f) => f.fedegolf_club_id as number),
  )]
  const delClub: FilaCurso[] = []
  if (clubes.length > 0) {
    const { data, error } = await supabase
      .from('courses')
      .select(COLUMNAS)
      .in('fedegolf_club_id', clubes)
      .eq('activa', true)
      .is('canonical_course_id', null)
    if (error) {
      await captureError(error, { context: 'courses.canchaCanonica.hermanas', level: 'warning', meta: { clubes } })
      return null
    }
    delClub.push(...((data ?? []) as FilaCurso[]))
  }
  const catalogo = new Map<string, FilaCurso>(delClub.map((f) => [f.id, f]))
  for (const f of resueltas.values()) catalogo.set(f.id, f)
  const variantes = genderVariantIds([...new Set([...resueltas.values()].map((f) => f.id))], [...catalogo.values()])

  for (const [id, f] of resueltas) {
    const generoPropio = courseGenderOf(f.nombre)
    const hermanaId = (variantes.get(f.id) ?? [])
      .filter((v) => v !== f.id)
      .map((v) => catalogo.get(v))
      .filter((v): v is FilaCurso => !!v && courseGenderOf(v.nombre) !== generoPropio)
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))[0]
    out.set(id, { canonica: vigente(f), hermana: hermanaId ? vigente(hermanaId) : null, redirigida: f.id !== id })
  }
  return out
}

/**
 * Para GUARDAR una ronda o un torneo: si `courseId` es una ficha redirigida (un favorito, un borrador o un bundle de
 * antes de «FedeGolf manda»), devuelve la ficha vigente a la que lleva; si ya es vigente, no se resuelve o la base
 * falla, devuelve null y quien llama sigue con el id que recibió (la ficha vieja conserva hoyos y tees: no se pierde
 * nada). Se llama al ENTRAR a la ruta, antes de calcular nada con la cancha, para que todo (hándicaps, Skins, tees,
 * nombre) salga de la misma ficha que se guarda. Revisión Fable #948.
 *
 * PRECONDICIÓN de toda migración que redirija una ficha (canonical_course_id): los NOMBRES de tee de la ficha vieja
 * tienen que existir en la vigente. La ronda guarda el nombre del tee que eligió el cliente sobre la ficha vieja; si
 * no existe en la vigente, resolverCourseData devuelve null y el neto cae al camino por índice sin aviso. En LB-21
 * (Los Leones, La Dehesa, Lomas) se verificó por SQL que coinciden.
 */
export async function fichaVigenteParaGuardar(
  supabase: MinimalClient,
  courseId: string | null | undefined,
): Promise<CanchaVigente | null> {
  if (!courseId) return null
  const mapa = await canchaCanonica(supabase, [courseId])
  const r = mapa?.get(courseId)
  return r && r.redirigida ? r.canonica : null
}

/**
 * La ficha con que se mide la ronda de UN jugador (#1055). La ronda apunta a una sola ficha (la que eligió el creador
 * con «Varones / Damas»), pero en un grupo mixto cada uno juega la de su género: WHS pide el rating y el SI del
 * género de quien juega (`fichaDelGenero`). Solo se cambia a la hermana si tiene el tee que se jugó (por nombre
 * exacto, sin distinguir mayúsculas): sin él sus ratings saldrían de la cancha y no del tee.
 *
 * Sin género, sin hermana, con una ficha redirigida o si una lectura falla (se reporta), devuelve `courseId` tal cual:
 * nunca se adivina, y guardar sigue igual que antes.
 */
export async function fichaDelJugador(
  supabase: MinimalClient,
  courseId: string | null | undefined,
  genero: CourseGender | null,
  tee: string | null | undefined,
): Promise<string | null> {
  if (!courseId) return null
  if (!genero) return courseId
  const r = (await canchaCanonica(supabase, [courseId]))?.get(courseId)
  if (!r || r.redirigida) return courseId
  const ficha = fichaDelGenero(r.canonica, r.hermana, genero)
  if (ficha.id === courseId || !tee) return ficha.id
  const nombre = tee.trim().toLowerCase()
  const { data, error } = await supabase.from('course_tees').select('nombre').eq('course_id', ficha.id)
  if (error) {
    await captureError(error, { context: 'courses.fichaDelJugador', level: 'warning', meta: { courseId, fichaId: ficha.id } })
    return courseId
  }
  const tieneElTee = ((data ?? []) as Array<{ nombre: string | null }>).some((t) => (t.nombre ?? '').trim().toLowerCase() === nombre)
  return tieneElTee ? ficha.id : courseId
}
