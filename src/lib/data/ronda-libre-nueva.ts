/**
 * Acceso a datos del asistente "Nueva ronda libre".
 *
 * Existe para sacar los `supabase.from(...)` de `app/ronda-libre/nueva/page.tsx`
 * (regla "el que toca, ordena"). La página ya no sabe de tablas: pide conceptos.
 */

import { createClient } from '@/lib/supabase'
import { captureError } from '@/lib/error-tracking'
import { leerCartaDeVarones } from '@/lib/data/carta-de-varones'
import { canchaCanonica, type CanchaCanonica } from '@/lib/data/courses'
import { teesQueOfreceLaRondaLibre, type TeeDeLaRondaLibre } from '@/lib/data/course-tees'
import type { CartaParaComparar } from '@/golf/courses/carta-de-varones'
import { sinRojoDeVarones, teeNoExisteParaElGenero } from '@/golf/courses/tee-solo-damas'
import { TEE_SUGERIDO_POR_DEFECTO } from '@/golf/courses/tees-de-recorridos'
import { leerGeneroDelPerfil } from '@/lib/data/perfil'
import { leerGenerosDePerfilesCon } from '@/lib/data/generos-de-perfil-lectura'
import { stripGenderMarker } from '@/golf/courses/course-name'
import { fichaDelGenero, normalizeGender, type CourseGender } from '@/golf/courses/gender-variant'
import { ordenarPorColor } from '@/golf/courses/opciones-de-tee'
import { esEquipoDeClub, type HandicapOrigen } from '@/golf/ronda-libre/equipos-de-club'
import { esFormatoSkins, type ConfigSkins } from '@/golf/formats/skins'
import { leerReglasSkins } from '@/golf/ronda-libre/skins-del-scorer'
import { canchaDeLaRonda, type CanchaDeLaRonda, type FichaDeLaRonda } from '@/golf/courses/club-oficial'
import { unoODeLista } from '@/lib/data/postgrest-embebido'
import { esColumnaAusente } from '@/lib/data/pg-errors'
import { indiceFueraDeLaRonda, type FilaConHcpAMano } from '@/golf/ronda-libre/hcp-a-mano'

export interface PerfilCreador {
  nombre: string
  indice: number | null
  /** `profiles.genero`: el asistente no le sugiere a un varón un tee que no existe para él (`teeSugerido`). */
  genero: string | null
}

export interface RondaReciente {
  course_name: string
  /**
   * Cómo se nombra la cancha en la lista: el club oficial FedeGolf (nunca recortado) y su recorrido, sacados de la
   * ficha (`courses.nombre`), no de `course_name`: hay rondas guardadas solo con el recorrido («Sur - Norte»).
   */
  cancha: CanchaDeLaRonda
  course_id: string | null
  /** El id con que quedó guardada, si `course_id` es otra ficha de la misma cancha: con ese la recuerda el navegador. */
  course_id_guardado?: string
  tees: string
  holes: number
  /** Hoyo de salida: en una ronda de 9 dice qué vuelta se jugó (1 = la primera, 10 = la segunda). */
  hoyo_inicio: number
  /** Los nueves jugados, en orden, en una cancha de recorridos (27/36 hoyos); vacío en las demás. */
  recorridos: string[]
  formato_juego: string | null
  modo_juego: string | null
  fecha: string
  jugadores: JugadorReciente[]
  /**
   * Nombres de los equipos de una ronda de equipos de club (scramble rápido), en orden; `null` si la ronda no
   * lo fue. Solo los nombres: el hándicap del club no se repite (cambia de un torneo a otro).
   */
  equiposDeClub: string[] | null
  /**
   * Las reglas de un Skins (modo, pozo, empate del último hoyo, validación y puntos especiales), para repetirlo igual
   * entre los mismos amigos; `null` si la ronda no fue un Skins o sus reglas no se pueden leer. Los ids de los
   * jugadores no se repiten: la ronda nueva los asigna al crear.
   */
  skins: ConfigSkins | null
}

/** Un jugador de una ronda anterior, con lo que hace falta para volver a sumarlo sin retipear. */
export interface JugadorReciente {
  nombre: string
  /** Índice con que jugó esa ronda; el usuario lo puede corregir. */
  handicap: number | null
  /** Tee con que jugó; `null` = jugó desde el tee de la ronda. */
  tees: string | null
  /** El creador de la ronda (quien la está repitiendo). */
  esCreador: boolean
  /** Cuenta Golfers+ del jugador (`ronda_libre_jugadores.user_id`); `null` = invitado. */
  perfilId: string | null
  /**
   * `profiles.genero`; `null` o ausente = no se sabe, y sin él no se le puede negar el Rojo a un varón. Solo se conoce si
   * la fila guardó la cuenta (`perfilId`): los que se unieron por el link y las rondas anteriores a #581. Los rivales que
   * escribe el creador quedan con `user_id` null, aunque tengan cuenta.
   */
  genero?: string | null
}

/** Fila hija de `courses`: cada recorrido de una cancha 27/36h. */
interface HijoDeCancha {
  id: string
  loop_nombre: string | null
  par_total: number | null
}

/** Un recorrido de 9 (o más) hoyos dentro de una cancha multi-loop. */
export interface CourseLoop {
  recorrido: string
  holes: number
  par: number
}

export interface CourseDetails {
  par_total: number | null
  course_rating: number | null
  slope_rating: number | null
  has_holes: boolean
  /** El nombre de la cancha en la base y su club, para mostrar el oficial: el elegido puede ser solo el recorrido. */
  ficha: FichaDeLaRonda
}

export type CourseTee = TeeDeLaRondaLibre

/** Todo lo que el asistente necesita saber de una cancha, en una sola pasada. */
export interface SetupDeCancha {
  details: CourseDetails | null
  tees: CourseTee[]
  loops: CourseLoop[]
  /**
   * La carta de DAMAS hermana no se pudo leer: faltaría «Rojo · Damas» en `tees`. No es «no existe»: a quien juega desde el
   * Rojo no se le cambia el tee, y su ronda espera la lectura (`useNuevaRonda`). A los demás no los afecta.
   */
  rojoSinLeer?: true
}

export const SETUP_DE_CANCHA_VACIO: SetupDeCancha = { details: null, tees: [], loops: [] }

/**
 * Nombre e índice del creador. `fallback` cubre al usuario recién registrado
 * cuyo `profiles.name` todavía está vacío.
 */
export async function fetchPerfilCreador(
  userId: string,
  fallback: string,
): Promise<PerfilCreador> {
  const supabase = createClient()
  const { data } = await supabase
    .from('profiles')
    .select('name, indice, genero')
    .eq('id', userId)
    .single()

  return {
    nombre: data?.name || fallback,
    indice: data?.indice ?? null,
    genero: (data?.genero as string | null | undefined) ?? null,
  }
}

interface FilaDeEquipoReciente {
  nombre: string
  handicap_origen: HandicapOrigen | null
}

/** Los nombres de los equipos si la ronda fue de equipos de club; si no, `null`. */
export function equiposDeClubDeLaRonda(equipos: readonly FilaDeEquipoReciente[] | null | undefined): string[] | null {
  if (!equipos || equipos.length === 0 || !equipos.every(esEquipoDeClub)) return null
  return equipos.map(e => e.nombre)
}

interface FilaDeJugadorReciente extends FilaConHcpAMano {
  nombre: string
  user_id: string | null
  tees: string | null
}

/**
 * Las columnas de la ronda que se repite, con y sin las del HCP a mano (base sin la migración 20261230120000). Literales
 * enteros a propósito: los canarios de `ronda_libre_jugadores` (GRANT de la sesión, marca de inscripción) leen el
 * embebido del fuente.
 */
const RONDA_RECIENTE_CON_HCP_A_MANO = 'course_name, course_id, ficha:courses!rondas_libres_course_id_fkey(nombre, fedegolf_club_id), tees, holes, hoyo_inicio, recorridos, formato_juego, modo_juego, reglas_juego, fecha, ronda_libre_jugadores(nombre, user_id, handicap, tees, hcp_a_mano, indice_propio), ronda_equipos(nombre, handicap_origen)'
const RONDA_RECIENTE = 'course_name, course_id, ficha:courses!rondas_libres_course_id_fkey(nombre, fedegolf_club_id), tees, holes, hoyo_inicio, recorridos, formato_juego, modo_juego, reglas_juego, fecha, ronda_libre_jugadores(nombre, user_id, handicap, tees), ronda_equipos(nombre, handicap_origen)'
/** Una ronda tal como la lee `fetchRondasRecientes` (el select va con o sin las columnas del HCP a mano). */
interface FilaDeRondaReciente {
  course_name: string
  course_id: string | null
  ficha: unknown
  tees: string | null
  holes: number
  hoyo_inicio: number | null
  recorridos: unknown
  formato_juego: string | null
  modo_juego: string | null
  reglas_juego: unknown
  fecha: string
  ronda_libre_jugadores: unknown
  ronda_equipos: unknown
}

/**
 * El id de cancha con que se repite una ronda: el mismo si sigue vigente; si se redirigió, la ficha canónica o su
 * hermana del género del creador (sin género, la canónica: la VARONES); si no lleva a ninguna ficha vigente, null
 * (la cancha queda por nombre, como una cancha libre). Si la base falló (`vigentes` null), el id como estaba.
 */
export function courseIdParaRepetir(
  courseId: string | null,
  vigentes: ReadonlyMap<string, CanchaCanonica> | null,
  generoCreador: CourseGender | null,
): string | null {
  if (!courseId || !vigentes) return courseId
  const r = vigentes.get(courseId)
  if (!r) return null
  if (!r.redirigida) return courseId
  return fichaDelGenero(r.canonica, r.hermana, generoCreador).id
}

/**
 * La ficha de varones de cada carta de damas que solo publica el Rojo, para repetirla con un varón. Decide `leerCartaDeVarones`,
 * la misma que la pantalla: donde no sirve (otro par, sin hoyos), la ronda se repite con su carta, que en gross se crea tal cual.
 * Solo lee si alguna ronda con un varón está en una ficha de damas. Opcional: si no se puede leer, también queda su carta.
 */
async function cartasDeVarones(
  supabase: ReturnType<typeof createClient>,
  courseIds: readonly (string | null)[],
  vigentes: ReadonlyMap<string, CanchaCanonica> | null,
): Promise<ReadonlyMap<string, string>> {
  const deDamas = new Set<string>()
  for (const r of vigentes?.values() ?? []) {
    if (r.hermanaAmbigua || !r.hermana) continue
    for (const [ficha, otra] of [[r.canonica, r.hermana], [r.hermana, r.canonica]]) {
      if (courseIds.includes(ficha.id) && fichaDelGenero(ficha, otra, 'M').id !== ficha.id) deDamas.add(ficha.id)
    }
  }
  if (deDamas.size === 0) return new Map()
  try {
    const { data, error } = await supabase.from('course_tees').select('course_id, nombre, genero, rating, slope').in('course_id', [...deDamas])
    if (error) throw error
    const tees = (data ?? []) as (CartaParaComparar['tees'][number] & { course_id: string })[]
    const pares = await Promise.all([...deDamas].map(async id => [id, await leerCartaDeVarones(supabase, id, tees.filter(t => t.course_id === id))] as const))
    return new Map(pares.flatMap(([id, suya]) => (suya ? [[id, suya] as const] : [])))
  } catch (err) {
    void captureError(err, { context: 'ronda-libre-nueva.cartas-de-varones', level: 'warning' })
    return new Map()
  }
}

/**
 * ¿Ya creó alguna ronda libre, en cualquier estado? Distinto de «no tiene rondas recientes»: esas son solo las
 * finalizadas. LANZA si la lectura falla: no saberlo no es «nunca creó una».
 */
export async function fetchYaCreoUnaRonda(userId: string): Promise<boolean> {
  const { data, error } = await createClient().from('rondas_libres').select('id').eq('creador_id', userId).limit(1)
  if (error) throw error
  return (data ?? []).length > 0
}

/**
 * Últimas rondas finalizadas del creador, para el atajo "jugar como la última vez". `null` = la lectura falló (ya se
 * reportó acá): no es lo mismo que no tener ninguna.
 */
export async function fetchRondasRecientes(
  userId: string,
  limite = 3,
): Promise<RondaReciente[] | null> {
  const supabase = createClient()
  const leer = (columnas: string) => supabase
    .from('rondas_libres')
    .select(columnas)
    .eq('creador_id', userId)
    .eq('estado', 'finalizada')
    .order('fecha', { ascending: false })
    // Dos rondas el mismo día: la última creada es «la última ronda» con que abre la pantalla (`queSePrecarga`).
    .order('created_at', { ascending: false })
    .order('created_at', { referencedTable: 'ronda_libre_jugadores', ascending: true })
    // Mismo orden que la ronda (`fetchEquiposDeRondas`): "Equipo 2" sigue siendo el segundo.
    .order('created_at', { referencedTable: 'ronda_equipos', ascending: true })
    .order('id', { referencedTable: 'ronda_equipos', ascending: true })
    .limit(limite)
    .then(r => ({ data: r.data as FilaDeRondaReciente[] | null, error: r.error }))
  // El HCP a mano vale solo para su ronda: sin las columnas de 20261230120000 (base sin migrar) se lee como antes.
  let { data, error } = await leer(RONDA_RECIENTE_CON_HCP_A_MANO)
  if (esColumnaAusente(error, 'hcp_a_mano') || esColumnaAusente(error, 'indice_propio')) {
    ;({ data, error } = await leer(RONDA_RECIENTE))
  }

  // El atajo es opcional: sin datos la pantalla sigue sin él. Pero un error (p. ej. el embed de `ronda_equipos`
  // sin permiso o sin la columna) se reporta: callado, el atajo desaparecería para todos sin que nadie lo sepa.
  if (error) {
    void captureError(error, { context: 'ronda-libre-nueva.rondas-recientes', level: 'warning', meta: { limite } })
    return null
  }
  if (!data) return []

  // La cancha de una ronda vieja puede estar archivada (LB-21: la manual de Los Leones, La Dehesa y Lomas redirige
  // a la FedeGolf): repetirla debe abrir la ficha vigente, la del género del creador.
  const cuentasDeRivales = [...new Set(data
    .flatMap(r => r.ronda_libre_jugadores as FilaDeJugadorReciente[] | null ?? [])
    .flatMap(j => (j.user_id && j.user_id !== userId ? [j.user_id] : [])))]
  const [vigentes, genero, generosDeRivales] = await Promise.all([
    canchaCanonica(supabase, data.map(r => r.course_id).filter((id): id is string => !!id)),
    leerGeneroDelPerfil(supabase, userId),
    // Opcional: sin el género, un varón recordado hereda como cualquier invitado y el servidor le pide el tee.
    leerGenerosDePerfilesCon(supabase, cuentasDeRivales).catch((err): Map<string, string | null> => {
      void captureError(err, { context: 'ronda-libre-nueva.genero-de-rivales', level: 'warning' })
      return new Map()
    }),
  ])

  // Repetir es un tee HEREDADO: el rojo no se le vuelve a poner a un creador varón (el rojo es solo de damas,
  // `tee-solo-damas.ts`); si lo quiere, lo elige de nuevo («Rojo · Damas»).
  const sinRojoHeredado = (tee: string | null) => (teeNoExisteParaElGenero(tee, genero) ? null : tee)
  const jugadoresDe = (r: FilaDeRondaReciente) => (r.ronda_libre_jugadores as FilaDeJugadorReciente[] | null) ?? []
  const generoDe = (j: FilaDeJugadorReciente) => (j.user_id && j.user_id !== userId && generosDeRivales.get(j.user_id)) || null
  const canchas = data.map(r => ({
    id: courseIdParaRepetir(r.course_id, vigentes, normalizeGender(genero)),
    hayVaron: jugadoresDe(r).some(j => normalizeGender(j.user_id === userId ? genero : generoDe(j)) === 'M'),
  }))
  const deVarones = await cartasDeVarones(supabase, canchas.map(c => (c.hayVaron ? c.id : null)), vigentes)
  const canchaDe = (r: FilaDeRondaReciente, { id, hayVaron }: (typeof canchas)[number]) => {
    const suya = hayVaron && id ? deVarones.get(id) : undefined
    const course_id = suya ?? id
    return {
      course_name: suya ? stripGenderMarker(r.course_name) : r.course_name,
      course_id,
      ...(course_id && r.course_id && course_id !== r.course_id ? { course_id_guardado: r.course_id } : {}),
    }
  }
  return data.map((r, i) => ({
    ...canchaDe(r, canchas[i]),
    cancha: canchaDeLaRonda(r.course_name, unoODeLista(r.ficha as FichaDeLaRonda | FichaDeLaRonda[] | null)),
    tees: sinRojoHeredado(r.tees) ?? TEE_SUGERIDO_POR_DEFECTO,
    holes: r.holes,
    hoyo_inicio: r.hoyo_inicio ?? 1,
    recorridos: Array.isArray(r.recorridos) ? (r.recorridos as unknown[]).filter((x): x is string => typeof x === 'string') : [],
    formato_juego: r.formato_juego,
    modo_juego: r.modo_juego,
    fecha: r.fecha,
    jugadores: jugadoresDe(r).map(j => ({
      nombre: j.nombre,
      // El HCP a mano fue solo para esa ronda: se repite (y se sugiere) con el índice propio del jugador.
      handicap: indiceFueraDeLaRonda(j),
      tees: j.user_id === userId ? sinRojoHeredado(j.tees || null) : j.tees || null,
      esCreador: j.user_id === userId,
      perfilId: j.user_id ?? null,
      genero: generoDe(j),
    })),
    equiposDeClub: equiposDeClubDeLaRonda(r.ronda_equipos as FilaDeEquipoReciente[] | null),
    skins: esFormatoSkins(r.formato_juego) ? (leerReglasSkins(r.reglas_juego)?.config ?? null) : null,
  }))
}

/**
 * Detalles, tees y recorridos de una cancha.
 *
 * Los recorridos salen de los `courses` hijos (modelo actual) y, si no hay, de
 * la columna `recorrido` de `course_holes` (modelo legacy). Devuelve lista vacía
 * salvo que haya AL MENOS DOS recorridos jugables: con uno solo no hay nada que
 * elegir, y la UI de combinaciones no debe aparecer.
 */
/** Los tees de una cancha, del más largo al más corto (la misma lista que ofrece el asistente). */
function consultaDeTees(supabase: ReturnType<typeof createClient>, courseId: string) {
  return supabase.from('course_tees').select('nombre, yardaje_total, rating, slope, genero').eq('course_id', courseId).order('yardaje_total', { ascending: false })
}

/** Solo los tees (Editar un Skins: cada jugador elige el suyo). Lanza si la lectura falla: quien llama ofrece reintentar. */
/**
 * El género de las cuentas pedidas, para no ofrecerle a un varón el Rojo (es solo de damas). Opcional para quien lo usa:
 * sin él se ofrecen todos los tees, como a un invitado.
 */
export function fetchGenerosDeCuentas(ids: readonly string[]): Promise<Map<string, string | null>> {
  return leerGenerosDePerfilesCon(createClient(), ids)
}

export async function fetchTeesDeCancha(courseId: string): Promise<CourseTee[]> {
  const supabase = createClient()
  const { data, error } = await consultaDeTees(supabase, courseId)
  if (error) throw error
  return ordenarPorColor(await teesQueOfreceLaRondaLibre(supabase, courseId, (data as CourseTee[] | null) ?? []))
}

/** La ficha de varones con que se juega una carta de damas que solo publica el Rojo (`leerCartaDeVarones`), o null. Lanza si no se pudo leer. */
export function fetchCartaDeVarones(courseId: string, tees: readonly CourseTee[]): Promise<string | null> {
  return leerCartaDeVarones(createClient(), courseId, tees)
}

export async function fetchSetupDeCancha(courseId: string): Promise<SetupDeCancha> {
  const supabase = createClient()

  const [
    { data: course, error: errorDeLaCancha },
    { count: holeCount, error: errorDelConteo },
    { data: tees, error: errorDeTees },
    { data: children, error: errorDeHijos },
  ] = await Promise.all([
    supabase.from('courses').select('nombre, fedegolf_club_id, par_total, course_rating, slope_rating').eq('id', courseId).maybeSingle(),
    supabase.from('course_holes').select('*', { count: 'exact', head: true }).eq('course_id', courseId),
    consultaDeTees(supabase, courseId),
    supabase.from('courses').select('id, loop_nombre, par_total').eq('parent_id', courseId).order('loop_nombre'),
  ])
  // Una lectura que falló no es una cancha sin ese dato: sin los tees el asistente caería a los genéricos, y sin los hijos o
  // los hoyos una cancha de 27 pasaría por simple y su ronda saldría sin `recorridos`. Lanza siempre: quien llama
  // (`useSetupDeCancha`) muestra el error con «Reintentar». «Sin filas» sí es una respuesta válida.
  const errorDeLectura = errorDeTees ?? errorDeHijos ?? errorDeLaCancha ?? errorDelConteo
  if (errorDeLectura) throw errorDeLectura

  const details: CourseDetails | null = course
    ? {
        par_total: course.par_total,
        course_rating: course.course_rating,
        slope_rating: course.slope_rating,
        has_holes: (holeCount || 0) > 0,
        ficha: { nombre: course.nombre, fedegolf_club_id: course.fedegolf_club_id },
      }
    : null

  const propios = (tees as CourseTee[] | null) ?? []
  const loops = children && children.length >= 2
    ? await loopsDesdeHijos(courseId, children as HijoDeCancha[])
    : await loopsDesdeHoyos(courseId)

  let elegibles: CourseTee[]
  let rojoSinLeer = false
  try {
    elegibles = await teesQueOfreceLaRondaLibre(supabase, courseId, propios)
  } catch (err) {
    // Sin la carta hermana igual se juega: los tees propios (sin el rojo de varones); solo falta «Rojo · Damas», y se dice.
    rojoSinLeer = true
    await captureError(err, { context: 'ronda-libre.nueva.rojo-de-damas', level: 'warning', meta: { courseId } })
    elegibles = sinRojoDeVarones(propios)
  }
  return {
    details, tees: ordenarPorColor(elegibles), loops, ...(rojoSinLeer ? { rojoSinLeer: true as const } : {}),
  }
}

/** Modelo actual: cada recorrido es una fila hija de `courses`. */
async function loopsDesdeHijos(courseId: string, children: HijoDeCancha[]): Promise<CourseLoop[]> {
  const supabase = createClient()
  const { data: allChildHoles, error } = await supabase
    .from('course_holes')
    .select('course_id')
    .in('course_id', children.map(c => c.id))
  if (error) throw error

  const holeCountMap = new Map<string, number>()
  for (const h of allChildHoles ?? []) {
    holeCountMap.set(h.course_id, (holeCountMap.get(h.course_id) ?? 0) + 1)
  }

  const validos: CourseLoop[] = []
  for (const child of children) {
    const count = holeCountMap.get(child.id) ?? 0
    if (count >= 9 && child.loop_nombre) {
      validos.push({ recorrido: child.loop_nombre, holes: count, par: child.par_total ?? 36 })
    }
  }
  // Con hijos cargados, los hijos mandan: si ninguno tiene 9 hoyos, la cancha no
  // ofrece recorridos elegibles. NO se cae al modelo legacy — el padre de una
  // cancha con hijos no tiene los hoyos de los recorridos, y mezclar los dos
  // modelos haría aparecer combinaciones que el motor de scoring no sabe leer.
  return validos.length >= 2 ? ordenados(validos) : []
}

/** Modelo legacy: los recorridos viven en `course_holes.recorrido` del padre. */
async function loopsDesdeHoyos(courseId: string): Promise<CourseLoop[]> {
  const supabase = createClient()
  const { data: holeRows, error } = await supabase
    .from('course_holes')
    .select('recorrido, par')
    .eq('course_id', courseId)
  if (error) throw error

  if (!holeRows || holeRows.length === 0) return []

  const loopMap = new Map<string, { count: number; par: number }>()
  for (const h of holeRows) {
    const r = (h.recorrido as string) || 'default'
    const previo = loopMap.get(r) ?? { count: 0, par: 0 }
    loopMap.set(r, { count: previo.count + 1, par: previo.par + (h.par as number) })
  }

  const nombrados = Array.from(loopMap.entries()).filter(([nombre]) => nombre !== 'default')
  if (nombrados.length < 2) return []

  return ordenados(nombrados.map(([recorrido, d]) => ({ recorrido, holes: d.count, par: d.par })))
}

function ordenados(loops: CourseLoop[]): CourseLoop[] {
  return [...loops].sort((a, b) => a.recorrido.localeCompare(b.recorrido))
}
