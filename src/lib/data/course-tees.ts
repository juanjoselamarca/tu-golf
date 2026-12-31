/**
 * Capa de datos para `course_tees` (catálogo oficial de tees por cancha).
 *
 * La LÓGICA de resolución (qué CR/slope corresponde a un color+hoyos) vive en
 * `src/golf/courses/tee-resolver.ts` (pura, testeada). Acá solo el acceso a BD.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { colorSoloDelOtroGenero, resolveRatings, teesDelColor, type TeeRow, type ResolvedRatings } from '@/golf/courses/tee-resolver'
import type { MitadDeLaCancha } from '@/golf/core/hoyos-jugados'
import type { CourseTees } from '@/golf/courses/category-tee-options'
import { courseGenderOf, genderVariantIds, type CourseVariantRow } from '@/golf/courses/gender-variant'
import { COURSE_TEE_COLUMNS, type CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import { elegirTeePorNombre, esTeeRojo, sinRojoDeVarones, teeNoExisteParaElGenero, teesConRojoDeDamas, tieneRojoPropio } from '@/golf/courses/tee-solo-damas'

/** Cliente mínimo (sirve anon, ssr o service role). */
type MinimalClient = Pick<SupabaseClient, 'from'>

/** Columnas de `courses` que necesita `genderVariantIds`. Fuente única del SELECT. */
export const COURSE_VARIANT_COLUMNS = 'id, nombre, fedegolf_club_id'

/**
 * Tees (columnas canónicas de `CourseTeeRow`) de la variante de género HERMANA
 * de una cancha FedeGolf: la fila DAMAS de una VARONES y viceversa. Vacío si la
 * cancha no tiene marcador de género o no tiene pareja — y en ese caso NO va a
 * la BD.
 *
 * Existe porque el torneo apunta a UNA fila y `resolvePlayerTee` elige el tee
 * del género del jugador entre las dos: sin los tees de la hermana, una
 * jugadora en un torneo VARONES recibe el rating masculino de su tee.
 *
 * Camino de GATE/BOARD: un error de la BD se PROPAGA. Degradarlo a `[]` haría
 * que el handicap de las jugadoras cambie en silencio entre dos refresh.
 */
export async function getSiblingVariantTees(
  supabase: MinimalClient,
  course: CourseVariantRow,
): Promise<CourseTeeRow[]> {
  return (await teesHermanosConFicha(supabase, course)).map(({ course_id: _id, ...tee }) => tee as CourseTeeRow)
}

/** Como `getSiblingVariantTees`, pero cada tee con la ficha hermana de la que sale (`course_id`). */
async function teesHermanosConFicha(
  supabase: MinimalClient,
  course: CourseVariantRow,
): Promise<Array<CourseTeeRow & { course_id: string }>> {
  if (!course.nombre || !courseGenderOf(course.nombre) || course.fedegolf_club_id == null) return []

  // UNA query: los tees de todas las fichas del club, con su ficha embebida
  // (`courses!inner` permite filtrar por una columna de la ficha). Esto corre
  // en el camino caliente de cada board y de cada `upsert_score`; dos viajes
  // en serie (fichas del club → tees) eran latencia pura.
  const { data, error } = await supabase
    .from('course_tees')
    .select(`${COURSE_TEE_COLUMNS}, course_id, courses!inner(${COURSE_VARIANT_COLUMNS})`)
    .eq('courses.fedegolf_club_id', course.fedegolf_club_id)
  if (error) throw new Error(`course_tees (variantes de género): ${error.message}`)

  type Row = CourseTeeRow & { course_id: string; courses: CourseVariantRow | null }
  const rows = ((data ?? []) as unknown as Row[]).filter((r) => r.courses)

  const catalog = new Map<string, CourseVariantRow>([[course.id, course]])
  for (const r of rows) if (r.courses && !catalog.has(r.courses.id)) catalog.set(r.courses.id, r.courses)

  const siblings = new Set(
    (genderVariantIds([course.id], [...catalog.values()]).get(course.id) ?? []).filter((id) => id !== course.id),
  )
  if (siblings.size === 0) return []

  return rows
    .filter((r) => siblings.has(r.course_id))
    // Orden determinista (ficha, nombre): `resolvePlayerTee` toma "el primero"
    // entre iguales, y PostgREST no garantiza orden sin ORDER BY.
    .sort((a, b) => a.course_id.localeCompare(b.course_id) || a.nombre.localeCompare(b.nombre))
    .map(({ courses: _c, ...tee }) => ({ ...tee, deOtraCarta: true }) as CourseTeeRow & { course_id: string })
}

/**
 * Los tees de la cancha PRIMERO y los de su variante de género después: el
 * orden que `resolvePlayerTee` necesita para que, sin género conocido, gane la
 * fila del torneo. Una sola función para el board, el scorer y el servidor.
 */
export async function getTeesWithGenderVariants(
  supabase: MinimalClient,
  course: CourseVariantRow,
  ownTees: CourseTeeRow[],
): Promise<CourseTeeRow[]> {
  const siblingTees = await getSiblingVariantTees(supabase, course)
  return siblingTees.length > 0 ? [...ownTees, ...siblingTees] : ownTees
}

/**
 * Los tees que se pueden elegir en un torneo de esa cancha: los propios (del más largo al más corto) y después los de
 * la carta hermana (LB-24: FedeGolf publica DAMAS y VARONES aparte, así se puede elegir «rojo · Damas»). Es la lista
 * de la asignación de tees del panel y del campo «Tee de salida» del invitado. Un error LANZA.
 */
export async function getTeesElegiblesDelTorneo(supabase: MinimalClient, courseId: string | null): Promise<CourseTeeRow[]> {
  if (!courseId) return []
  const [{ data, error }, { data: course, error: cErr }] = await Promise.all([
    supabase
      .from('course_tees')
      .select(COURSE_TEE_COLUMNS)
      .eq('course_id', courseId)
      // Sin yardaje publicado, al final: con el orden por defecto «Dorado» salía antes que «Negras».
      .order('yardaje_total', { ascending: false, nullsFirst: false })
      .order('rating', { ascending: false, nullsFirst: false }),
    supabase.from('courses').select(COURSE_VARIANT_COLUMNS).eq('id', courseId).maybeSingle(),
  ])
  if (error || cErr) throw error ?? cErr
  const propios = (data ?? []) as unknown as CourseTeeRow[]
  return course ? getTeesWithGenderVariants(supabase, course as never, propios) : propios
}

/** Columnas reales de course_tees usadas por el resolver. */
const TEE_COLUMNS = 'nombre, genero, rating, slope, front_course_rating, front_slope_rating, back_course_rating, back_slope_rating'

/** Carga los tees de una cancha. Devuelve [] si no hay course_id o falla la query. */
export async function getTeesForCourse(
  supabase: SupabaseClient,
  courseId: string | null | undefined,
): Promise<TeeRow[]> {
  if (!courseId) return []
  const { data } = await supabase
    .from('course_tees')
    .select(TEE_COLUMNS)
    .eq('course_id', courseId)
  return (data as TeeRow[] | null) ?? []
}

/**
 * Resuelve CR/slope reales para una ronda contra el catálogo `course_tees`.
 * Devuelve `null` si no hay course_id, no hay tees, o el color no matchea con
 * confianza → el caller usa su fallback (valor del archivo) sin inventar.
 *
 * `genero` ('M'/'F', de `profiles.genero`) desambigua tees del mismo color por
 * género. Si no se conoce o el color queda ambiguo (entre géneros o loops), el
 * resolver devuelve null (no adivina).
 */
export async function resolveTeeRatingsForCourse(
  supabase: SupabaseClient,
  courseId: string | null | undefined,
  teeColor: string | null | undefined,
  holesPlayed: number | null | undefined,
  genero?: string | null,
  mitad: MitadDeLaCancha = 'front',
): Promise<RatingsDeLaFicha | null> {
  if (!courseId) return null
  const tees = await getTeesForCourse(supabase, courseId)
  return resolverRatingsDeLaFicha(tees, courseId, teeColor, holesPlayed, genero ?? null, lectorDeCartaHermana(supabase), mitad)
}

/**
 * Ratings de un tee y, si salieron de la carta hermana, la ficha (`fichaDeLosHoyos`) de la que se leen el par y el SI
 * (tope de doble bogey, par total del CH). Ausente = los de la propia ficha.
 */
export type RatingsDeLaFicha = ResolvedRatings & { fichaDeLosHoyos?: string }

/**
 * La carta hermana de una ficha para un recálculo: sus tees, la ficha de la que salen (`fichaId`, null si no hay
 * exactamente una) y si esa ficha tiene hoyos cargados. Lanza si una lectura falla.
 */
export interface CartaHermana { tees: CourseTeeRow[]; fichaId: string | null; tieneHoyos: boolean }
export type LectorDeCartaHermana = (courseId: string) => Promise<CartaHermana>

/** Lector de la carta hermana con caché por ficha (un lote de tarjetas lee cada hermana una sola vez). */
export function lectorDeCartaHermana(supabase: MinimalClient): LectorDeCartaHermana {
  const cache = new Map<string, Promise<CartaHermana>>()
  return (courseId) => {
    let p = cache.get(courseId)
    if (!p) { p = cartaHermana(supabase, courseId); cache.set(courseId, p) }
    return p
  }
}

async function cartaHermana(supabase: MinimalClient, courseId: string): Promise<CartaHermana> {
  const { data: course, error } = await supabase.from('courses').select(COURSE_VARIANT_COLUMNS).eq('id', courseId).maybeSingle()
  if (error) throw new Error(`courses (carta hermana): ${error.message}`)
  const filas = course ? await teesHermanosConFicha(supabase, course as CourseVariantRow) : []
  const fichas = [...new Set(filas.map((t) => t.course_id))]
  const fichaId = fichas.length === 1 ? fichas[0] : null
  let tieneHoyos = false
  if (fichaId) {
    const { count, error: errorHoyos } = await supabase.from('course_holes').select('id', { count: 'exact', head: true }).eq('course_id', fichaId)
    if (errorHoyos) throw new Error(`course_holes (carta hermana): ${errorHoyos.message}`)
    tieneHoyos = (count ?? 0) > 0
  }
  return { tees: filas.map(({ course_id: _id, ...tee }) => tee as CourseTeeRow), fichaId, tieneHoyos }
}

/**
 * CR/slope de un color en una ficha, con los tees de la ficha YA cargados (`getTeesForCourse`). Fuente única para
 * importar, coach, recálculo de tarjetas y banner del tee habitual.
 *
 * Igual que `resolveRatings`, salvo dos casos que buscan en la carta hermana. Uno: un color que en esta ficha solo
 * tiene rating del otro género (`colorSoloDelOtroGenero`, #1236): el del jugador está en la hermana o no existe, y
 * entonces no hay rating (sin diferencial). Otro: el rojo de una jugadora (o sin género) en una ficha sin rojo propio (la ficha
 * VARONES de FedeGolf: su fila rojo/M no existe, `tee-solo-damas.ts`): ese rojo es el de la carta de DAMAS hermana,
 * con su rating real. A un varón no se le busca: aquí el rojo siempre es implícito (el tee habitual del perfil, o el
 * color de una tarjeta importada, que viene del rojo/M inexistente de FedeGolf y no de alguien que eligió
 * «Rojo · Damas»). La regla completa, en la cabecera de `tee-solo-damas.ts`. Una lectura fallida de la hermana da
 * null: no se inventa un rating.
 *
 * Cuando el rating sale de la hermana, `fichaDeLosHoyos` es esa ficha: el par y el SI de la tarjeta (tope de doble
 * bogey, CH) se leen de ella, no de la VARONES (en 12 de las 65 parejas difieren). Sin una única ficha hermana con
 * hoyos cargados: null (la tarjeta queda sin resolver).
 */
export async function resolverRatingsDeLaFicha(
  tees: TeeRow[],
  courseId: string,
  teeColor: string | null | undefined,
  holesPlayed: number | null | undefined,
  genero: string | null,
  leerHermana: LectorDeCartaHermana,
  /** Mitad de una tarjeta de 9 (`mitadDeLaTarjeta`): del 10 al 18 mide con el rating de la vuelta (#1274). */
  mitad: MitadDeLaCancha = 'front',
): Promise<RatingsDeLaFicha | null> {
  if (tees.length === 0) return null
  const propio = resolveRatings(tees, teeColor, holesPlayed, genero, mitad)
  if (propio || !teeColor) return propio
  const rojoDeLaHermana = esTeeRojo(teeColor) && !teeNoExisteParaElGenero(teeColor, genero) && !tieneRojoPropio(tees)
  // #1236: el color solo tiene rating del otro género en esta ficha (azul de varones para una jugadora): el suyo,
  // si existe, está en la carta hermana.
  if (!rojoDeLaHermana && (teeNoExisteParaElGenero(teeColor, genero) || !colorSoloDelOtroGenero(teesDelColor(tees, teeColor), genero))) return null
  let hermana: CartaHermana
  try {
    hermana = await leerHermana(courseId)
  } catch {
    return null
  }
  if (!hermana.fichaId || !hermana.tieneHoyos || hermana.tees.length === 0) return null
  const ratings = resolveRatings(hermana.tees as TeeRow[], teeColor, holesPlayed, genero, mitad)
  return ratings ? { ...ratings, fichaDeLosHoyos: hermana.fichaId } : null
}

/** Tees de la carta hermana (DAMAS de una VARONES y viceversa) de una ficha, por id. Vacío sin pareja. Lanza si falla. */
export async function teesDeLaCartaHermana(supabase: MinimalClient, courseId: string): Promise<CourseTeeRow[]> {
  const { data: course, error } = await supabase.from('courses').select(COURSE_VARIANT_COLUMNS).eq('id', courseId).maybeSingle()
  if (error) throw new Error(`courses (carta hermana): ${error.message}`)
  return course ? getSiblingVariantTees(supabase, course as CourseVariantRow) : []
}

/**
 * El tee de una ficha por nombre (búsqueda por prefijo, como siempre: «rojo» encuentra «rojo - damas»), para sacar
 * su rating y slope en la ronda libre y en el board. Fuente única de esa búsqueda.
 *
 * Entre las filas que empiezan igual, siempre `elegirTeePorNombre`: el nombre exacto y, si no hay, el primero por
 * nombre («green» no es «green-damas», que tiene otro slope: caso real en prod; antes era la primera fila que devolviera
 * la base). El rojo nunca es la fila rojo/M (no existe, `tee-solo-damas.ts`): si la ficha no tiene un rojo propio de
 * damas (la ficha VARONES de FedeGolf), es el rojo de la carta de DAMAS hermana, con su rating real. Devuelve el error
 * de lectura para que quien llama decida.
 */
export async function teeDeLaFichaPorNombre(
  supabase: MinimalClient,
  courseId: string,
  tee: string,
): Promise<{ data: CourseTeeRow | null; error: { message?: string; code?: string | null } | null }> {
  const teeNorm = tee.trim().toLowerCase()
  const consulta = supabase.from('course_tees').select(COURSE_TEE_COLUMNS).eq('course_id', courseId).ilike('nombre', `${teeNorm}%`)
  const { data, error } = await consulta
  if (error) return { data: null, error }
  const propios = (data ?? []) as unknown as CourseTeeRow[]
  if (!esTeeRojo(teeNorm)) return { data: elegirTeePorNombre(propios, teeNorm), error: null }
  const propio = elegirTeePorNombre(sinRojoDeVarones(propios), teeNorm)
  if (propio) return { data: propio, error: null }
  try {
    const hermanos = await teesDeLaCartaHermana(supabase, courseId)
    return { data: elegirTeePorNombre(sinRojoDeVarones(hermanos), teeNorm), error: null }
  } catch (e) {
    return { data: null, error: { message: e instanceof Error ? e.message : String(e) } }
  }
}

/**
 * Nombres de tee (con género) de las canchas de un torneo, junto al nombre de
 * cada cancha. Une los tees de las variantes VARONES/DAMAS de cada cancha
 * (`genderVariantIds`), porque la ronda apunta a UNA fila y los tees del otro
 * género viven en la fila hermana. Alimenta el selector "Tee por defecto" de las
 * categorías del wizard (`categoryTeeOptions`). Mantiene el orden de `courseIds`.
 */
export async function getTeeNamesForCourses(
  supabase: SupabaseClient,
  courseIds: string[],
): Promise<CourseTees[]> {
  const ids = [...new Set(courseIds.filter(Boolean))]
  if (ids.length === 0) return []

  const { data: picked, error: pErr } = await supabase
    .from('courses')
    .select('id, nombre, fedegolf_club_id')
    .in('id', ids)
  if (pErr) throw new Error(`courses: ${pErr.message}`)
  const pickedRows = (picked ?? []) as CourseVariantRow[]

  // Las variantes de género comparten club FedeGolf: basta traer ese club.
  const clubIds = [...new Set(pickedRows.map(c => c.fedegolf_club_id).filter((v): v is number => v != null))]
  let catalog = pickedRows
  if (clubIds.length > 0) {
    const { data: siblings, error: sErr } = await supabase
      .from('courses')
      .select('id, nombre, fedegolf_club_id')
      .in('fedegolf_club_id', clubIds)
    if (sErr) throw new Error(`courses (variantes): ${sErr.message}`)
    catalog = [...pickedRows, ...((siblings ?? []) as CourseVariantRow[]).filter(s => !ids.includes(s.id))]
  }

  const variants = genderVariantIds(ids, catalog)
  const allIds = [...new Set([...variants.values()].flat())]
  const { data: tees, error: tErr } = await supabase
    .from('course_tees')
    .select('course_id, nombre, genero')
    .in('course_id', allIds)
  if (tErr) throw new Error(`course_tees: ${tErr.message}`)

  const nameById = new Map(pickedRows.map(c => [c.id, c.nombre]))
  return ids.map(id => {
    const variantIds = variants.get(id) ?? [id]
    return {
      courseId: id,
      courseName: nameById.get(id) ?? 'Cancha',
      tees: variantIds.flatMap(vid =>
        (tees ?? [])
          .filter(t => t.course_id === vid)
          .map(t => ({ nombre: t.nombre as string | null, genero: t.genero as string | null })),
      ),
    }
  })
}

/** Lo que la ronda libre necesita de un tee para ofrecerlo (nombre, largo, rating y la carta de la que viene). */
export interface TeeDeLaRondaLibre {
  nombre: string
  yardaje_total: number | null
  rating: number | null
  slope: number | null
  genero?: string | null
  /** Viene de la carta hermana: el rojo de DAMAS en una ficha VARONES («Rojo · Damas»). */
  deOtraCarta?: boolean
}

/**
 * FUENTE ÚNICA de los tees que OFRECE la ronda libre de una ficha: los propios sin el rojo de varones y, si la ficha no
 * tiene rojo propio (la ficha VARONES de FedeGolf), el rojo de la carta de DAMAS hermana («Rojo · Damas»), con su
 * rating real (`teesConRojoDeDamas`). Del resto de la hermana no se ofrece nada: sin tees propios, el asistente cae a
 * los tees genéricos (la pastilla de tee de cada jugador). La hermana solo se lee cuando hace falta. Lanza si esa lectura falla.
 */
export async function teesQueOfreceLaRondaLibre(
  supabase: MinimalClient,
  courseId: string,
  propios: readonly TeeDeLaRondaLibre[],
): Promise<TeeDeLaRondaLibre[]> {
  const hermanos = tieneRojoPropio(propios) ? [] : await teesDeLaCartaHermana(supabase, courseId)
  return teesConRojoDeDamas<TeeDeLaRondaLibre>(
    propios,
    hermanos.map(t => ({ nombre: t.nombre, yardaje_total: t.yardaje_total ?? null, rating: t.rating, slope: t.slope, genero: t.genero })),
  )
}
