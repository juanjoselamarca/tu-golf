// src/lib/data/courses.ts
//
// Ids de cancha guardados FUERA de la base (favoritos y recientes en localStorage, la última ronda que se repite)
// envejecen: «FedeGolf manda» (LB-21) archivó la ficha manual de Los Leones, La Dehesa y Lomas y la redirigió a la
// VARONES FedeGolf (`canonical_course_id`). Este módulo es la fuente única para llevar esos ids a la ficha vigente.

import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'
import { courseGenderOf, fichaDelGenero, genderVariantIds, type CourseGender } from '@/golf/courses/gender-variant'
import { sinRojoDeVarones } from '@/golf/courses/tee-solo-damas'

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
  /** Hay más de una variante del otro género y `hermana` es solo la de menor id: quien no pueda equivocarse de cancha no la usa. */
  hermanaAmbigua?: boolean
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
/**
 * `senal`: la del plazo del que llama (`conPlazoCancelable`). Una lectura que falla PORQUE se abortó no se reporta:
 * el que llama ya reporta el plazo vencido una sola vez.
 */
export interface OpcionesDeLectura { senal?: AbortSignal }

/** `fichaDelJugador`: con `lanzarSiFalla`, una lectura fallida LANZA en vez de leerse como «no hay ficha» (#1236). */
export interface OpcionesFichaDelJugador extends OpcionesDeLectura { lanzarSiFalla?: boolean }

export async function canchaCanonica(
  supabase: MinimalClient,
  ids: readonly string[],
  { senal }: OpcionesDeLectura = {},
): Promise<Map<string, CanchaCanonica> | null> {
  const pedidos = [...new Set(ids.filter(Boolean))]
  const out = new Map<string, CanchaCanonica>()
  if (pedidos.length === 0) return out

  const filas = new Map<string, FilaCurso>()
  let faltan = pedidos
  for (let salto = 0; faltan.length > 0 && salto <= MAX_SALTOS; salto++) {
    const { data, error } = await supabase.from('courses').select(COLUMNAS).in('id', faltan)
    if (error) {
      if (!senal?.aborted) await captureError(error, { context: 'courses.canchaCanonica', level: 'warning', meta: { ids: pedidos.length } })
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
      if (!senal?.aborted) await captureError(error, { context: 'courses.canchaCanonica.hermanas', level: 'warning', meta: { clubes } })
      return null
    }
    delClub.push(...((data ?? []) as FilaCurso[]))
  }
  const catalogo = new Map<string, FilaCurso>(delClub.map((f) => [f.id, f]))
  for (const f of resueltas.values()) catalogo.set(f.id, f)
  const variantes = genderVariantIds([...new Set([...resueltas.values()].map((f) => f.id))], [...catalogo.values()])

  for (const [id, f] of resueltas) {
    const generoPropio = courseGenderOf(f.nombre)
    const hermanas = (variantes.get(f.id) ?? [])
      .filter((v) => v !== f.id)
      .map((v) => catalogo.get(v))
      .filter((v): v is FilaCurso => !!v && courseGenderOf(v.nombre) !== generoPropio)
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    out.set(id, { canonica: vigente(f), hermana: hermanas[0] ? vigente(hermanas[0]) : null, hermanaAmbigua: hermanas.length > 1, redirigida: f.id !== id })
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

/** Columnas del tee que se verifica en la ficha del jugador: las que dan sus ratings de 18 y de cada nueve. */
const COLUMNAS_TEE_VERIFICADO = 'nombre, genero, rating, slope, front_course_rating, front_slope_rating, back_course_rating, back_slope_rating'

/** El tee jugado tal como está en la ficha del jugador, con rating y slope publicados. */
export interface TeeVerificado {
  nombre: string
  rating: number
  slope: number
  front_course_rating: number | null
  front_slope_rating: number | null
  back_course_rating: number | null
  back_slope_rating: number | null
}

/** Ficha del género del jugador, distinta de la de la ronda, con el tee que jugó ya verificado. */
export interface FichaDelJugador {
  ficha: CanchaVigente
  tee: TeeVerificado
}

const numeroONull = (v: unknown): number | null => (v == null ? null : Number(v))

/**
 * ¿Con qué ficha se mide la ronda de UN jugador, si no es la de la ronda? (#1055). La ronda apunta a una sola ficha
 * (la que eligió el creador con «Varones / Damas»), pero en un grupo mixto cada uno juega la de su género: WHS pide el
 * rating y el SI del género de quien juega (`fichaDelGenero`). Solo se cambia a la hermana si tiene el tee jugado
 * —UNA fila con ese nombre exacto (sin distinguir mayúsculas ni espacios), con rating Y slope publicados—, y se
 * devuelve esa fila: los ratings se leen de ella y no de una búsqueda por prefijo.
 *
 * null = se queda la ficha de la ronda: sin género, sin hermana, ya es la de su género, ficha redirigida, hermana sin
 * ese tee (o con el tee sin ratings) o una lectura que falla (`canchaCanonica` y esta lo reportan). Nunca se adivina.
 * Con `lanzarSiFalla`, la lectura que falla LANZA (tras reportarse): quien llama distingue «no hay» de «no pude leer».
 */
export async function fichaDelJugador(
  supabase: MinimalClient,
  courseId: string | null | undefined,
  genero: CourseGender | null,
  tee: string | null | undefined,
  opciones: OpcionesFichaDelJugador = {},
): Promise<FichaDelJugador | null> {
  const nombreTee = (tee ?? '').trim().toLowerCase()
  if (!courseId || !genero || !nombreTee) return null
  const canonicas = await canchaCanonica(supabase, [courseId], { senal: opciones.senal })
  if (!canonicas && opciones.lanzarSiFalla) throw new Error('no se pudo leer la ficha canónica de la cancha')
  const r = canonicas?.get(courseId)
  if (!r || r.redirigida) return null
  const ficha = fichaDelGenero(r.canonica, r.hermana, genero)
  if (ficha.id === courseId) return null
  const { data, error } = await supabase.from('course_tees').select(COLUMNAS_TEE_VERIFICADO).eq('course_id', ficha.id)
  if (error) {
    if (!opciones.senal?.aborted) await captureError(error, { context: 'courses.fichaDelJugador', level: 'warning', meta: { courseId, fichaId: ficha.id } })
    if (opciones.lanzarSiFalla) throw new Error('no se pudieron leer los tees de la ficha del jugador')
    return null
  }
  // Sin la fila rojo/M: el rojo de varones no existe (`tee-solo-damas.ts`), haya o no filas así en la base.
  const delNombre = sinRojoDeVarones((data ?? []) as unknown as Array<Partial<TeeVerificado> & { nombre: string | null; genero?: string | null }>)
    .filter((t) => (t.nombre ?? '').trim().toLowerCase() === nombreTee)
  // Dos filas con el mismo nombre en una ficha: no se sabe cuál es, no se elige.
  if (delNombre.length !== 1) return null
  const t = delNombre[0]
  // Rating y slope publicados de verdad: un 0 o un valor no numérico no es un rating (tampoco se cae a los de la cancha).
  const rating = Number(t.rating), slope = Number(t.slope)
  if (t.rating == null || t.slope == null || !Number.isFinite(rating) || !Number.isFinite(slope) || rating <= 0 || slope <= 0) return null
  return {
    ficha,
    tee: {
      nombre: t.nombre as string, rating, slope,
      // Numéricos aunque PostgREST los entregue como texto (numeric): `ratingsPublicadosDe9` descarta 0 y no finitos.
      front_course_rating: numeroONull(t.front_course_rating), front_slope_rating: numeroONull(t.front_slope_rating),
      back_course_rating: numeroONull(t.back_course_rating), back_slope_rating: numeroONull(t.back_slope_rating),
    },
  }
}

