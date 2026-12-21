// src/lib/data/torneos-dos-formatos.ts
//
// «Torneo dos formatos»: lectura y escritura del vínculo entre dos torneos (tabla `torneos_dos_formatos`,
// migración 20261204100000). Reglas puras en `src/golf/torneo/dos-formatos.ts`.
//
// La tabla puede no existir todavía en prod (la migración se aplica al aprobar `migraciones-prod`, después de que
// Vercel publica el código): toda lectura la trata como «sin vínculo» para que el panel y la ficha sigan iguales.

import { clubSinRecorrido } from '@/golf/courses/club-oficial'
import type { SupabaseClient } from '@supabase/supabase-js'
import { inscribeElComite, mismaFechaDeInicio, pestanasDelEvento, portadaCompartible, type EnEvento, type EventoDelEnVivo, type TorneoDeLaPortada } from '@/golf/torneo/dos-formatos'
import { captureError } from '@/lib/error-tracking'
import { isMatchPlayFormat, resolveFormatoJuego } from '@/golf/formats'
import { ladosDeLaCopa } from '@/lib/data/tournaments/copa'
import { insertarConSlugLimpio } from '@/lib/data/tournaments/slug-torneo'
import type { EventoDeLaLista } from '@/golf/torneo/eventos-en-lista'
import { esTablaAusente } from '@/lib/data/pg-errors'
import { rutaDelEvento } from '@/golf/torneo/entrada-del-evento'
import { ownedOrMemberFilter } from '@/lib/data/tournaments/access'
import { TORNEO_SIN_EMPEZAR_STATUSES, torneoSinEmpezar } from '@/golf/tournament-status'

export const TORNEO_DE_LA_PORTADA_SELECT =
  'id, slug, name, status, formato_juego, format, modo_juego, hole_count, hoyo_inicio, total_rounds, date_start, date_end, course_name, organizer_id, cover_image_url, courses(nombre, fedegolf_club_id)'

const EVENTO_SELECT = 'id, slug, nombre, organizer_id, torneo_primero, torneo_segundo'

export interface TorneoDelEvento extends TorneoDeLaPortada {
  date_start: string | null
  date_end: string | null
  course_name: string | null
  organizer_id: string
  courses?: { nombre: string | null; fedegolf_club_id?: number | null } | null
  /** La foto que sube el organizador al armar el torneo (`tournaments.cover_image_url`). */
  cover_image_url?: string | null
}

export interface EventoDosFormatos {
  id: string
  slug: string
  nombre: string
  organizer_id: string
  primero: TorneoDelEvento
  segundo: TorneoDelEvento
}

interface FilaEvento {
  id: string
  slug: string
  nombre: string
  organizer_id: string
  torneo_primero: string
  torneo_segundo: string
}

// `fotoDelEvento` vive en un módulo puro (lo usan componentes de cliente, como el panel del evento).
import { fotoDelEvento } from '@/lib/eventos/galeria-de-portada'
export { fotoDelEvento }

/** Nombre de la cancha para mostrar: la del catálogo y, si no hay, el texto libre del torneo. */
export function canchaDelTorneo(t: Pick<TorneoDelEvento, 'courses' | 'course_name'>): string | null {
  return t.courses?.nombre?.trim() || t.course_name?.trim() || null
}

/** El club del torneo como lo publica FedeGolf, entero («C.G. Los Leones»), sin el recorrido (`clubSinRecorrido`, la
 *  fuente única); con el id FedeGolf de la cancha cuando lo hay. null sin cancha. */
export function clubDelTorneo(t: Pick<TorneoDelEvento, 'courses' | 'course_name'>): string | null {
  const nombre = canchaDelTorneo(t)
  return nombre ? clubSinRecorrido(nombre, { clubIdFedegolf: t.courses?.fedegolf_club_id ?? null }) || null : null
}

async function armarEvento(supabase: SupabaseClient, fila: FilaEvento): Promise<EventoDosFormatos | null> {
  const { data, error } = await supabase
    .from('tournaments')
    .select(TORNEO_DE_LA_PORTADA_SELECT)
    .in('id', [fila.torneo_primero, fila.torneo_segundo])
  if (error) throw new Error(error.message)
  const torneos = (data ?? []) as unknown as TorneoDelEvento[]
  const primero = torneos.find(t => t.id === fila.torneo_primero)
  const segundo = torneos.find(t => t.id === fila.torneo_segundo)
  // La RLS de la fila exige leer los dos torneos; si uno no llegó (carrera con un cambio de estado), no hay portada.
  if (!primero || !segundo) return null
  const lados = await ladosDeLasCopas(supabase, [primero, segundo])
  return {
    id: fila.id, slug: fila.slug, nombre: fila.nombre, organizer_id: fila.organizer_id,
    primero: { ...primero, lados: lados.get(primero.id) ?? null },
    segundo: { ...segundo, lados: lados.get(segundo.id) ?? null },
  }
}

/**
 * Los dos lados de cada torneo del evento que se juega como copa (match play con dos categorías, `ladosDeLaCopa`):
 * solo sirven para acortar su nombre («Ryder Junior vs Senior» → «Ryder»). Si la lectura falla, sin lados: el nombre
 * se muestra entero, nunca se cae la portada por esto.
 */
async function ladosDeLasCopas(supabase: SupabaseClient, torneos: TorneoDelEvento[]): Promise<Map<string, readonly [string, string]>> {
  const lados = new Map<string, readonly [string, string]>()
  const copas = torneos.filter(t => isMatchPlayFormat(resolveFormatoJuego(t))).map(t => t.id)
  if (copas.length === 0) return lados
  try {
    const { data, error } = await supabase.from('categories').select('id, name, tournament_id').in('tournament_id', copas)
    if (error) throw error
    const filas = (data ?? []) as Array<{ id: string; name: string; tournament_id: string }>
    for (const id of copas) {
      const l = ladosDeLaCopa(filas.filter(c => c.tournament_id === id))
      if (l) lados.set(id, [l.A.nombre, l.B.nombre])
    }
  } catch (error) {
    void captureError(error, { context: 'evento.lados_de_la_copa', level: 'warning' })
  }
  return lados
}

/**
 * La portada por su slug, con lo que el que consulta puede ver: un anónimo solo la recibe con los dos torneos
 * públicos (RLS). `null` = no existe o no es visible para él. Un error de la base lanza (no es un «no existe»).
 */
export async function fetchPortadaPorSlug(supabase: SupabaseClient, slug: string): Promise<EventoDosFormatos | null> {
  const { data, error } = await supabase.from('torneos_dos_formatos').select(EVENTO_SELECT).eq('slug', slug).maybeSingle()
  if (esTablaAusente(error)) return null
  if (error) throw new Error(error.message)
  if (!data) return null
  return armarEvento(supabase, data as FilaEvento)
}

/** El evento en que está un torneo (arriba o abajo), o `null`. Para el panel del organizador. */
export async function fetchEventoDelTorneo(supabase: SupabaseClient, torneoId: string): Promise<EventoDosFormatos | null> {
  const { data, error } = await supabase
    .from('torneos_dos_formatos')
    .select(EVENTO_SELECT)
    .or(`torneo_primero.eq.${torneoId},torneo_segundo.eq.${torneoId}`)
    .maybeSingle()
  if (esTablaAusente(error)) return null
  if (error) throw new Error(error.message)
  if (!data) return null
  return armarEvento(supabase, data as FilaEvento)
}

/**
 * Solo el slug del evento en que está el torneo, o `null` si no es parte de uno (o la tabla aún no existe). Liviano:
 * lo pide el scorer para que «Salir» lleve a la portada del evento. Un error de la base se propaga.
 */
export async function fetchSlugDelEventoDelTorneo(supabase: Pick<SupabaseClient, 'from'>, torneoId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('torneos_dos_formatos')
    .select('slug')
    .or(`torneo_primero.eq.${torneoId},torneo_segundo.eq.${torneoId}`)
    .maybeSingle()
  if (esTablaAusente(error)) return null
  if (error) throw new Error(error.message)
  return (data as { slug?: string | null } | null)?.slug ?? null
}

/** El id del otro torneo del evento en que está este, o `null` si no es parte de uno. Un error de la base se propaga. */
export async function fetchOtroTorneoDelEvento(supabase: Pick<SupabaseClient, 'from'>, torneoId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('torneos_dos_formatos')
    .select('torneo_primero, torneo_segundo')
    .or(`torneo_primero.eq.${torneoId},torneo_segundo.eq.${torneoId}`)
    .maybeSingle()
  if (esTablaAusente(error)) return null
  if (error) throw new Error(error.message)
  const par = data as { torneo_primero: string; torneo_segundo: string } | null
  if (!par) return null
  return par.torneo_primero === torneoId ? par.torneo_segundo : par.torneo_primero
}

/**
 * ¿El torneo es parte de un evento de dos formatos? `null` si no se puede saber (se reporta): la capa de datos no decide
 * hacia dónde caer. Unirse trata `null` como evento (`seUnePorSuCuenta`); la vista, como torneo suelto (`seVeComoEvento`).
 */
export async function esParteDeUnEvento(supabase: SupabaseClient, torneoId: string): Promise<EnEvento> {
  return (await eventoDeLaFicha(supabase, torneoId)).enEvento
}

/** Lo que la ficha de un torneo (`/torneo/[slug]`) necesita del evento en que está. */
export interface EventoDeLaFicha {
  /** `esParteDeUnEvento`: `null` = no se pudo leer. */
  enEvento: EnEvento
  /**
   * La portada del evento, si se puede compartir (`portadaCompartible`): quien abre el link suelto de un torneo del
   * evento ve un acceso a la portada (simulación 09-dic: la ficha no tenía camino a ella). `null` si no la hay.
   */
  portada: { href: string; nombre: string } | null
}

/** Una sola lectura para la ficha: si el torneo es de un evento y, si su portada es pública, adónde lleva. */
export async function eventoDeLaFicha(supabase: SupabaseClient, torneoId: string): Promise<EventoDeLaFicha> {
  let evento: EventoDosFormatos | null
  try {
    evento = await fetchEventoDelTorneo(supabase, torneoId)
  } catch (err) {
    void captureError(err, { context: 'torneo.ficha.evento-del-torneo', level: 'warning', meta: { torneo: torneoId } })
    return { enEvento: null, portada: null }
  }
  if (!evento) return { enEvento: false, portada: null }
  const compartible = portadaCompartible(evento.primero, evento.segundo)
  return { enEvento: true, portada: compartible ? { href: rutaDelEvento(evento.slug), nombre: evento.nombre } : null }
}

/** Un torneo del evento tal como lo necesita quien decide la siguiente tarjeta del anotador. */
export interface TorneoDelEventoEnVivo {
  id: string
  slug: string
  status: string | null
}

/** Lo que el en vivo sabe del evento: la cabecera (`EventoDelEnVivo`) y, para el anotador, su portada y sus torneos. */
export interface EventoDelEnVivoConTorneos extends EventoDelEnVivo {
  /** Slug del evento (`/evento/<slug>`). */
  slug: string
  torneos: TorneoDelEventoEnVivo[]
}

/**
 * /unirse de un torneo donde inscribe el comité (`inscribeElComite`): `null` = torneo suelto (se inscribe solo). Si no,
 * adónde mandarlo: la portada del evento si es pública (`portadaCompartible`), o `null` (lectura caída o portada aún
 * no pública: la pantalla lleva a la ficha del torneo). Sin poder leer, `sinLectura`: /unirse pide reintentar (el
 * servidor tampoco inscribe sin saberlo).
 */
export interface ComiteQueInscribe {
  /** La portada del evento si es pública; null si aún no lo es (o no se pudo leer). */
  portada: string | null
  /** No se pudo leer si el torneo es de un evento: /unirse pide reintentar (el servidor tampoco inscribe). */
  sinLectura?: true
}

export async function comiteQueInscribe(supabase: SupabaseClient, torneoId: string): Promise<ComiteQueInscribe | null> {
  let evento: EventoDosFormatos | null
  try {
    evento = await fetchEventoDelTorneo(supabase, torneoId)
  } catch (err) {
    void captureError(err, { context: 'torneo.unirse.evento-del-torneo', level: 'warning', meta: { torneo: torneoId } })
    return inscribeElComite(null) ? { portada: null, sinLectura: true } : null
  }
  if (!inscribeElComite(evento !== null) || !evento) return null
  return { portada: portadaCompartible(evento.primero, evento.segundo) ? rutaDelEvento(evento.slug) : null }
}

/**
 * El evento del torneo para su en vivo (cabecera oscura y pestañas), o `null` si no es parte de uno. Si no se puede
 * leer, `null` y se reporta: el en vivo sigue con su cabecera normal, nunca una pantalla de error por esto.
 */
export async function fetchEventoDelEnVivo(supabase: SupabaseClient, torneoId: string): Promise<EventoDelEnVivoConTorneos | null> {
  try {
    const evento = await fetchEventoDelTorneo(supabase, torneoId)
    if (!evento) return null
    const torneo = evento.primero.id === torneoId ? evento.primero : evento.segundo
    return {
      slug: evento.slug,
      torneos: [evento.primero, evento.segundo].map(t => ({ id: t.id, slug: t.slug, status: t.status })),
      nombre: evento.nombre,
      portadaPublica: portadaCompartible(evento.primero, evento.segundo),
      cancha: clubDelTorneo(torneo),
      foto: fotoDelEvento(evento),
      fecha: torneo.date_start?.slice(0, 10) ?? null,
      pestanas: pestanasDelEvento(evento, torneoId),
    }
  } catch (err) {
    void captureError(err, { context: 'torneo.en-vivo.evento', level: 'warning', meta: { torneo: torneoId } })
    return null
  }
}

/**
 * Los eventos que organiza (dueño, o admin de alguno de sus torneos), para juntar sus torneos en Mis Torneos y Mi Golf
 * (`agruparEnEventos`). Si no se pueden leer, ninguno (y se reporta): la lista se ve igual que antes, con los torneos
 * sueltos; nunca se cae por esto.
 */
export async function fetchEventosDelOrganizador(supabase: SupabaseClient, userId: string): Promise<EventoDeLaLista[]> {
  try {
    const { data, error } = await supabase
      .from('torneos_dos_formatos')
      .select('id, slug, nombre, torneo_primero, torneo_segundo')
      .or(await ownedOrMemberFilter(supabase, userId, ['torneo_primero', 'torneo_segundo']))
    if (esTablaAusente(error)) return []
    if (error) throw new Error(error.message)
    return (data ?? []) as EventoDeLaLista[]
  } catch (err) {
    void captureError(err, { context: 'organizador.eventos_de_la_lista', level: 'warning' })
    return []
  }
}

/**
 * Los eventos en que están estos torneos (arriba o abajo), visibles para quien lee (RLS). Para el «Hoy juegas» del
 * Inicio y la franja «en juego» de Mi Golf (quien anota en dos torneos). Si la lectura falla, lista vacía y se reporta: cada torneo se muestra suelto (su ficha o su en vivo).
 */
export async function fetchEventosDeLosTorneos(supabase: Pick<SupabaseClient, 'from'>, torneoIds: readonly string[]): Promise<EventoDeLaLista[]> {
  if (torneoIds.length === 0) return []
  try {
    const ids = torneoIds.join(',')
    const { data, error } = await supabase
      .from('torneos_dos_formatos')
      .select('id, slug, nombre, torneo_primero, torneo_segundo')
      .or(`torneo_primero.in.(${ids}),torneo_segundo.in.(${ids})`)
    if (esTablaAusente(error)) return []
    if (error) throw new Error(error.message)
    return (data ?? []) as EventoDeLaLista[]
  } catch (err) {
    void captureError(err, { context: 'inicio.eventos_de_los_torneos', level: 'warning' })
    return []
  }
}

export interface TorneoVinculable {
  id: string
  slug: string
  name: string
  status: string | null
  date_start: string | null
  /** Misma fecha que el torneo del panel: se ofrecen primero. */
  mismaFecha: boolean
}

/** Una fila de `torneos_dos_formatos` reducida a sus dos torneos. */
export type EventoDelOrganizador = { torneo_primero: string; torneo_segundo: string }

/** Los torneos que no están en ninguno de estos eventos (un torneo va en un solo evento; lo exige la base). */
export function fueraDeEventos<T extends { id: string }>(torneos: readonly T[], eventos: readonly EventoDelOrganizador[]): T[] {
  const enEvento = new Set(eventos.flatMap((e) => [e.torneo_primero, e.torneo_segundo]))
  return torneos.filter((t) => !enEvento.has(t.id))
}

/**
 * Torneos del organizador que se pueden vincular con `torneo`: suyos, distintos y que no estén ya en otro evento.
 * Primero los de la misma fecha; después del más nuevo al más viejo. Tope 50 (el selector no es un buscador).
 */
export async function listarTorneosVinculables(
  supabase: SupabaseClient,
  organizerId: string,
  torneo: { id: string; date_start: string | null },
  /** Only these tournaments (an admin may link only the ones they administer); undefined = all of the owner's. */
  soloIds?: readonly string[],
): Promise<TorneoVinculable[]> {
  if (soloIds?.length === 0) return []
  const delDueno = supabase
    .from('tournaments')
    .select('id, slug, name, status, date_start')
    .eq('organizer_id', organizerId)
    .eq('es_demo', false)
    // Solo sin empezar: un evento no se separa con un torneo empezado, así que unir uno empezado o cerrado dejaría
    // al torneo nuevo atrapado para siempre (Fable 10-dic).
    .in('status', [...TORNEO_SIN_EMPEZAR_STATUSES])
    .neq('id', torneo.id)
  const [{ data: torneos, error }, { data: eventos, error: errEventos }] = await Promise.all([
    (soloIds ? delDueno.in('id', [...soloIds]) : delDueno)
      .order('date_start', { ascending: false })
      .order('id', { ascending: true })
      .limit(200),
    supabase.from('torneos_dos_formatos').select('torneo_primero, torneo_segundo').eq('organizer_id', organizerId),
  ])
  if (error) throw new Error(error.message)
  if (errEventos && !esTablaAusente(errEventos)) throw new Error(errEventos.message)
  const lista = fueraDeEventos((torneos ?? []) as Array<Omit<TorneoVinculable, 'mismaFecha'>>, (eventos ?? []) as EventoDelOrganizador[])
    .map(t => ({ ...t, mismaFecha: mismaFechaDeInicio(t.date_start, torneo.date_start) }))
  // sort estable: dentro de cada grupo se conserva el orden de la consulta.
  return lista.sort((a, b) => Number(b.mismaFecha) - Number(a.mismaFecha)).slice(0, 50)
}

/** Si los dos torneos siguen sin empezar: false si alguno visible empezó; null si no se ven los dos (lo decide `crearVinculo`). */
export async function ambosSinEmpezar(supabase: SupabaseClient, ids: readonly [string, string]): Promise<boolean | null> {
  const { data, error } = await supabase.from('tournaments').select('id, status').in('id', [...ids])
  if (error) throw new Error(error.message)
  const filas = (data ?? []) as Array<{ id: string; status: string | null }>
  if (filas.some((t) => !torneoSinEmpezar(t.status))) return false
  if (filas.length < 2) return null
  return true
}

export type ErrorDelVinculo = 'ya_vinculado' | 'torneo_ajeno' | 'tope_admins' | 'no_disponible' | 'error'

function errorDelVinculo(error: { code?: string | null; message?: string; hint?: string | null; details?: string | null }): ErrorDelVinculo {
  if (esTablaAusente(error)) return 'no_disponible'
  const texto = `${error.hint ?? ''} ${error.message ?? ''} ${error.details ?? ''}`
  if (texto.includes('torneo_ya_vinculado') || texto.includes('torneos_dos_formatos_primero_key') || texto.includes('torneos_dos_formatos_segundo_key')) {
    return 'ya_vinculado'
  }
  if (texto.includes('torneo_ajeno') || error.code === '42501') return 'torneo_ajeno'
  if (texto.includes('tope_admins')) return 'tope_admins'
  return 'error'
}

export type ResultadoDelVinculo = { ok: true; slug: string } | { ok: false; motivo: ErrorDelVinculo; detalle?: string }

/**
 * Crea el evento. `primeroId` va arriba en la portada. El slug sale del nombre (estable aunque cambie el orden): limpio si
 * está libre, con sufijo si ya existe (`insertarConSlugLimpio`).
 */
export async function crearVinculo(
  supabase: SupabaseClient,
  args: { organizerId: string; nombre: string; primeroId: string; segundoId: string; ahora?: number },
): Promise<ResultadoDelVinculo> {
  const { slug, resultado } = await insertarConSlugLimpio(
    args.nombre,
    (candidato) =>
      supabase.from('torneos_dos_formatos').insert({
        slug: candidato,
        nombre: args.nombre.trim(),
        organizer_id: args.organizerId,
        torneo_primero: args.primeroId,
        torneo_segundo: args.segundoId,
      }),
    args.ahora,
  )
  const { error } = resultado
  if (error) return { ok: false, motivo: errorDelVinculo(error), detalle: error.message }
  return { ok: true, slug }
}

/** Cambia el nombre y/o el orden. El slug no cambia: el link ya compartido sigue sirviendo. */
export async function actualizarVinculo(
  supabase: SupabaseClient,
  args: { id: string; nombre: string; primeroId: string; segundoId: string },
): Promise<ResultadoDelVinculo> {
  const { data, error } = await supabase
    .from('torneos_dos_formatos')
    .update({ nombre: args.nombre.trim(), torneo_primero: args.primeroId, torneo_segundo: args.segundoId })
    .eq('id', args.id)
    .select('slug')
    .maybeSingle()
  if (error) return { ok: false, motivo: errorDelVinculo(error), detalle: error.message }
  if (!data) return { ok: false, motivo: 'torneo_ajeno' }
  return { ok: true, slug: (data as { slug: string }).slug }
}

/** Deshace el vínculo. Los torneos no se tocan; la portada pasa a 404. */
export async function borrarVinculo(supabase: SupabaseClient, id: string): Promise<{ ok: boolean; detalle?: string }> {
  const { error } = await supabase.from('torneos_dos_formatos').delete().eq('id', id)
  if (error) return { ok: false, detalle: error.message }
  return { ok: true }
}

/** Un torneo del vínculo tal como lo ve el panel. */
export interface TorneoDelVinculo extends Pick<TorneoDeLaPortada, 'formato_juego' | 'format' | 'hole_count' | 'hoyo_inicio'> {
  id: string
  slug: string
  name: string
  status: string | null
}

/** Contrato de GET/POST/PATCH/DELETE `/api/torneos/[slug]/dos-formatos` con el panel. */
export interface VinculoDelPanel {
  id: string
  slug: string
  nombre: string
  primero: TorneoDelVinculo
  segundo: TorneoDelVinculo
  /** Los dos torneos son públicos: el link de la portada ya sirve para cualquiera. */
  compartible: boolean
}

export interface RespuestaDosFormatos {
  vinculo: VinculoDelPanel | null
  candidatos: TorneoVinculable[]
}

/** Lo que el panel necesita del vínculo (sin datos de más). */
export function vinculoParaElPanel(e: EventoDosFormatos): VinculoDelPanel {
  const corto = (t: TorneoDelEvento): TorneoDelVinculo => ({
    id: t.id, slug: t.slug, name: t.name, status: t.status,
    // Los hoyos de cada uno: la tarjeta «Después del Ryder · Padre-Hijo · Hoyos 10-18» de Preparar (v26).
    formato_juego: t.formato_juego, format: t.format, hole_count: t.hole_count, hoyo_inicio: t.hoyo_inicio,
  })
  return {
    id: e.id,
    slug: e.slug,
    nombre: e.nombre,
    primero: corto(e.primero),
    segundo: corto(e.segundo),
    compartible: portadaCompartible(e.primero, e.segundo),
  }
}

/**
 * Primera salida de cada torneo (ISO del `tee_time` más temprano de sus grupos), por id: la hora que la portada del
 * evento muestra («Padre-Hijo · 10:30»). Torneo sin grupos con hora: sin entrada. Si la lectura falla, mapa vacío
 * (la portada se muestra igual, sin hora).
 */
export async function fetchPrimerasSalidas(supabase: SupabaseClient, torneoIds: string[]): Promise<Map<string, string>> {
  const salidas = new Map<string, string>()
  try {
    const { data, error } = await supabase
      .from('tournament_groups')
      .select('tournament_id, tee_time')
      .in('tournament_id', torneoIds)
      .not('tee_time', 'is', null)
      .order('tee_time', { ascending: true })
    if (error) throw error
    for (const g of (data ?? []) as Array<{ tournament_id: string; tee_time: string | null }>) {
      if (g.tee_time && !salidas.has(g.tournament_id)) salidas.set(g.tournament_id, g.tee_time)
    }
  } catch (error) {
    void captureError(error, { context: 'evento.portada.primeras_salidas', level: 'warning' })
    salidas.clear()
  }
  return salidas
}
