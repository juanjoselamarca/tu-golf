// src/lib/data/nuevo-torneo.ts
//
// Lecturas de la pantalla «Nuevo torneo» (`/organizador/nuevo`): canchas con su aptitud, borradores recientes,
// torneos previos para duplicar y, en un «Evento de dos formatos», el primer torneo del evento. Sacadas de la página
// (el que toca, ordena) al sumar el evento.

import type { SupabaseClient } from '@supabase/supabase-js'
import {
  aptitudDeCatalogo,
  fetchTeesParaAptitud,
  COLUMNAS_APTITUD_COURSES,
  type CourseRowParaAptitud,
} from '@/lib/data/course-aptitud'
import { borradorSinTocar, nombreDelBorrador } from '@/lib/draft/borrador-sin-tocar'
import { modoSinElegir } from '@/golf/tournament-modo'
import type { TournamentConfig } from '@/lib/draft/types'
import { captureError } from '@/lib/error-tracking'
import { MAX_FILAS_POSTGREST } from './postgrest-limites'
import { hoyEnChile } from '@/lib/fecha-chile'
import { TORNEO_SIN_EMPEZAR_STATUSES, torneoSinEmpezar } from '@/golf/tournament-status'
import type { CourseOption, DraftSummary, TournamentSummary } from '@/app/organizador/nuevo/types'
import { fetchEventoDelTorneo, fueraDeEventos, type EventoDelOrganizador, type EventoDosFormatos } from '@/lib/data/torneos-dos-formatos'

export interface DatosDelNuevoTorneo {
  courses: CourseOption[]
  drafts: DraftSummary[]
  /** Un borrador suyo que abrió y no tocó: «Crear torneo» lo reutiliza en vez de crear otro. */
  borradorEnBlancoId: string | null
  tournaments: TournamentSummary[]
  /**
   * Sus torneos que pueden ser el torneo 1 de un evento nuevo («Ya lo creé»): sin empezar, de hoy en adelante (en
   * Chile) y que no están en otro evento. Al elegir uno ya unido, el paso 2 lo rechazaba recién al final.
   */
  libresParaEvento: TournamentSummary[]
  /**
   * La cancha de su último torneo creado (sin demos), si sigue en el catálogo: el paso «Cancha» la propone con la
   * píldora «sugerido» (diseño v4). Null si nunca organizó o no se pudo leer (entonces se busca, como antes).
   */
  canchaHabitualId: string | null
}

type FichaDelTorneoRow = CourseRowParaAptitud & {
  nombre: string
  ciudad: string | null
  fuente: string | null
  fedegolf_club_id: number | null
  activa: boolean | null
  parent_id: string | null
}

/**
 * El catálogo entero de canchas, paginado: PostgREST corta en `MAX_FILAS_POSTGREST` sin avisar y un `.range()` mayor no
 * lo levanta (194 fichas en dic-2026: lejos, pero una cancha que falta no se puede elegir). Orden por nombre e id (único)
 * para que las páginas no se pisen. Con error devuelve lo leído hasta ahí y lo reporta: el selector sigue buscando por
 * su cuenta.
 */
async function fetchCatalogoDelTorneo(supabase: SupabaseClient): Promise<FichaDelTorneoRow[]> {
  const out: FichaDelTorneoRow[] = []
  for (let desde = 0; ; desde += MAX_FILAS_POSTGREST) {
    const { data, error } = await supabase
      .from('courses')
      .select(`id, nombre, ciudad, fuente, fedegolf_club_id, activa, parent_id, ${COLUMNAS_APTITUD_COURSES}`)
      .order('nombre')
      .order('id')
      .range(desde, desde + MAX_FILAS_POSTGREST - 1)
    if (error) {
      void captureError(error, { context: 'nuevo-torneo.catalogo' })
      return out
    }
    const pagina = (data ?? []) as unknown as FichaDelTorneoRow[]
    out.push(...pagina)
    if (pagina.length < MAX_FILAS_POSTGREST) return out
  }
}

/**
 * Las canchas que se ofrecen al crear y al editar un torneo (paso «Cancha»): el catálogo con lo que arma los recorridos
 * del club y la aptitud de cada ficha. par_total + course_rating viajan en la MISMA consulta del catálogo: el
 * guardarrail no agrega un round-trip.
 */
export async function fetchCanchasDelTorneo(supabase: SupabaseClient): Promise<CourseOption[]> {
  const [courseRows, teesRes] = await Promise.all([fetchCatalogoDelTorneo(supabase), fetchTeesParaAptitud(supabase)])
  // Aptitud de cada cancha precalculada en el servidor. Al cliente le viaja el
  // veredicto (2 booleanos + mensaje), no los ratings crudos de las ~477 filas
  // de course_tees: sólo necesita saber si puede elegirla y por qué no.
  const aptitudes = aptitudDeCatalogo(courseRows, teesRes)
  return courseRows.map((c) => ({
    id: c.id,
    nombre: c.nombre,
    ciudad: c.ciudad,
    // El club FedeGolf y la fuente arman los recorridos del club en el paso «Cancha» (`recorridosDelClub`).
    fuente: c.fuente,
    fedegolfClubId: c.fedegolf_club_id,
    // Una ficha dada de baja o un recorrido hijo de 9 h no se ofrecen como recorrido del club (`recorridosDelClub`).
    activa: c.activa !== false,
    parTotal: c.par_total,
    esRecorridoHijo: c.parent_id != null,
    aptitud: aptitudes.get(c.id),
  }))
}

export async function fetchDatosDelNuevoTorneo(supabase: SupabaseClient, userId: string): Promise<DatosDelNuevoTorneo> {
  const [courses, draftsRes, tournamentsRes, sinEmpezarRes, eventosRes, habitualRes] = await Promise.all([
    fetchCanchasDelTorneo(supabase),
    supabase
      .from('tournament_drafts')
      .select('id, updated_at, config, tournament_draft_collaborators(user_id), tournament_draft_share_tokens(token)')
      .eq('owner_id', userId)
      .eq('status', 'draft')
      .order('updated_at', { ascending: false })
      // Holgado: los en blanco no se listan y se muestran 5.
      .limit(20),
    supabase
      .from('tournaments')
      .select('id, name, slug, format, date_start')
      .eq('organizer_id', userId)
      .order('date_start', { ascending: false })
      .limit(5),
    supabase
      .from('tournaments')
      .select('id, name, slug, format, date_start')
      .eq('organizer_id', userId)
      .eq('es_demo', false)
      .in('status', [...TORNEO_SIN_EMPEZAR_STATUSES])
      .or(`date_start.is.null,date_start.gte.${hoyEnChile()}`)
      .order('date_start', { ascending: true })
      .order('id')
      // Holgado: los que ya están en un evento se descartan después, y el selector muestra hasta 20.
      .limit(200),
    supabase.from('torneos_dos_formatos').select('torneo_primero, torneo_segundo').eq('organizer_id', userId),
    supabase
      .from('tournaments')
      .select('course_id')
      .eq('organizer_id', userId)
      .eq('es_demo', false)
      .not('course_id', 'is', null)
      .order('created_at', { ascending: false })
      .order('id')
      .limit(1),
  ])

  const enBlanco = (draftsRes.data ?? []).filter((d) => borradorSinTocar(d.config))
  // Con un coorganizador (o un link para invitarlo) no se reutiliza: el torneo nuevo nacería con un administrador que no se eligió.
  const cuantos = (filas: unknown) => (Array.isArray(filas) ? filas.length : 0)
  // Uno en blanco de antes trae Gross marcado: tampoco, el modo se elige.
  const soloSuyo = enBlanco.find((d) => modoSinElegir(d.config as TournamentConfig) && cuantos(d.tournament_draft_collaborators) <= 1 && cuantos(d.tournament_draft_share_tokens) === 0)
  const borradorEnBlancoId = (soloSuyo?.id as string | undefined) ?? null
  const drafts: DraftSummary[] = (draftsRes.data ?? [])
    .filter((d) => !enBlanco.includes(d))
    .slice(0, 5)
    .map((d) => ({
      id: d.id as string,
      name: nombreDelBorrador(d.config),
      updated_at: d.updated_at as string,
    }))

  const aResumen = (t: Record<string, unknown>): TournamentSummary => ({
    id: t.id as string,
    name: (t.name as string) ?? '',
    format: (t.format as string) ?? '',
    date_start: (t.date_start as string) ?? '',
    slug: (t.slug as string) ?? '',
  })
  const tournaments: TournamentSummary[] = (tournamentsRes.data ?? []).map(aResumen)

  // Sin poder leer sus eventos no se ofrece ninguno: mejor sin la opción que ofrecer uno ya unido.
  if (sinEmpezarRes.error || eventosRes.error) {
    void captureError(sinEmpezarRes.error ?? eventosRes.error, { context: 'nuevo-torneo.libresParaEvento' })
  }
  const libresParaEvento = eventosRes.error
    ? []
    : fueraDeEventos((sinEmpezarRes.data ?? []).map(aResumen), (eventosRes.data ?? []) as EventoDelOrganizador[])
        .filter((t) => t.slug)
        .slice(0, 20)

  // Sin poder leerla no se propone nada: el organizador busca la cancha, como siempre.
  if (habitualRes.error) void captureError(habitualRes.error, { context: 'nuevo-torneo.canchaHabitual', level: 'warning' })
  const canchaHabitualId = canchaHabitualDelCatalogo((habitualRes.data ?? [])[0]?.course_id, courses)

  return { courses, drafts, borradorEnBlancoId, tournaments, libresParaEvento, canchaHabitualId }
}

/** La cancha de su último torneo, solo si está en el catálogo que ve el selector (una borrada no se propone). */
export function canchaHabitualDelCatalogo(courseId: unknown, courses: readonly Pick<CourseOption, 'id'>[]): string | null {
  return typeof courseId === 'string' && courses.some((c) => c.id === courseId) ? courseId : null
}

/** El primer torneo de un «Evento de dos formatos», ya creado: el segundo se juega junto a él. */
export interface PrimerTorneoDelEvento {
  id: string
  slug: string
  name: string
  course_id: string | null
  /** `tournaments.date_start` (date, YYYY-MM-DD). */
  date_start: string | null
  hole_count: 9 | 18
  hoyo_inicio: number | null
  formato_juego: string | null
  /** Respaldo de `formato_juego` (`resolveFormatoJuego`): las etiquetas de hoyos lo necesitan. */
  format: string | null
}

/**
 * Lo que se sabe del primer torneo al abrir el segundo. Cada caso se le dice al organizador: ninguno cae callado a un
 * torneo suelto (que después no se uniría).
 */
export type LecturaDelPrimerTorneo =
  | { estado: 'ok'; primero: PrimerTorneoDelEvento }
  /** No existe o no lo organiza `userId`. */
  | { estado: 'no_encontrado' }
  /**
   * Ya es parte de otro evento (un torneo está en uno solo; lo exige la base). Puede ser este mismo con otro nombre (se
   * renombró en el panel): por eso va con el evento real, para mostrar su portada antes de sugerir deshacerlo.
   */
  | { estado: 'ya_en_otro_evento'; primero: PrimerTorneoDelEvento; evento: Pick<EventoDosFormatos, 'slug' | 'nombre'> }
  /**
   * Ya está en ESTE evento (mismo nombre): el segundo ya se creó y se unió, y se volvió atrás o se recargó la URL vieja.
   */
  | { estado: 'ya_armado'; primero: PrimerTorneoDelEvento; evento: Pick<EventoDosFormatos, 'slug' | 'nombre'> & { segundoSlug: string } }
  /** Ya empezó o terminó: un evento no se separa con un torneo empezado, así que no se une (Fable 10-dic). */
  | { estado: 'ya_empezo'; primero: PrimerTorneoDelEvento }
  /** No se pudo leer (se reporta): se puede reintentar. */
  | { estado: 'error' }

/** El primer torneo de un «Evento de dos formatos» a partir de su slug, solo si lo organiza `userId`. */
export async function fetchPrimerTorneoDelEvento(
  supabase: SupabaseClient,
  userId: string,
  slug: string,
  nombreDelEvento: string,
): Promise<LecturaDelPrimerTorneo> {
  const { data, error } = await supabase
    .from('tournaments')
    .select('id, slug, name, status, course_id, date_start, hole_count, hoyo_inicio, formato_juego, format')
    .eq('slug', slug)
    .eq('organizer_id', userId)
    .maybeSingle()
  if (error) {
    void captureError(error, { context: 'organizador.nuevo.primer_torneo_del_evento', meta: { slug } })
    return { estado: 'error' }
  }
  if (!data) return { estado: 'no_encontrado' }
  const primero: PrimerTorneoDelEvento = {
    id: data.id as string,
    slug: data.slug as string,
    name: (data.name as string) ?? '',
    course_id: (data.course_id as string | null) ?? null,
    date_start: (data.date_start as string | null) ?? null,
    hole_count: data.hole_count === 9 ? 9 : 18,
    hoyo_inicio: (data.hoyo_inicio as number | null) ?? null,
    formato_juego: (data.formato_juego as string | null) ?? null,
    format: (data.format as string | null) ?? null,
  }
  let evento: EventoDosFormatos | null
  try {
    evento = await fetchEventoDelTorneo(supabase, primero.id)
  } catch (err) {
    void captureError(err, { context: 'organizador.nuevo.evento_del_primer_torneo', meta: { slug } })
    return { estado: 'error' }
  }
  if (!evento) return torneoSinEmpezar(data.status as string | null) ? { estado: 'ok', primero } : { estado: 'ya_empezo', primero }
  if (evento.nombre === nombreDelEvento) {
    const segundo = evento.primero.id === primero.id ? evento.segundo : evento.primero
    return { estado: 'ya_armado', primero, evento: { slug: evento.slug, nombre: evento.nombre, segundoSlug: segundo.slug } }
  }
  return { estado: 'ya_en_otro_evento', primero, evento: { slug: evento.slug, nombre: evento.nombre } }
}
