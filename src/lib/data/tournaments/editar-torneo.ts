// src/lib/data/tournaments/editar-torneo.ts
//
// Datos de «Editar torneo» (`/organizador/[slug]/editar`): la lectura del torneo y sus canchas para el formulario, y
// el guardado. Antes vivían inline en la página y en el formulario (regla "el que toca, ordena", al sumar el hoyo de
// salida del Padre-Hijo del LB Open).

import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'
import { isMatchPlayFormat, resolveFormatoJuego } from '@/golf/formats'
import { hoyoDeSalidaEfectivo, type HoyoDeSalidaDelTorneo } from '@/golf/torneo/tarjeta-del-grupo'
import { formatosParaElegirAlEditar } from '@/golf/torneo/edicion-del-torneo'
import { modoDeJuego } from '@/golf/core/rules'
import { hcpPctEfectivo, type FormatoParaHcpPct } from '@/golf/core/playing-handicap'
import { displayTees } from './hoja-salida'
import { remapearTeesPorCambioDeCancha } from './remapear-tees-por-cancha'

type Cliente = Pick<SupabaseClient, 'from'>

export interface CanchaParaEditar { id: string; nombre: string; ciudad: string | null }

export interface TorneoDelFormularioDeEdicion {
  id: string; name: string; slug: string
  /** Formato REAL (`resolveFormatoJuego`): el que juega el motor, aunque `format` diga otro. */
  format: string
  hole_count: number
  /** `tournaments.hoyo_inicio` (1 o 10). */
  hoyo_inicio: number | null
  /** `modo_juego` ('neto' | 'gross'): se muestra, no se edita acá. */
  modo_juego: string | null
  date_start: string | null
  /** Fecha de la última ronda. En un torneo de una ronda es `date_start` y se mueve con ella. */
  date_end: string | null
  total_rounds: number | null
  /** Fecha de la ronda 2 (`tournament_rounds`): la primera no puede quedar después. null con una ronda. */
  fecha_ronda_2: string | null
  /** Cómo se asignan los tees (`tournaments.tees`), en palabras (`displayTees`). null si no hay. */
  tees_etiqueta: string | null
  cover_image_url: string | null; courses: { id: string; nombre: string } | null
  organizer_id: string
  status?: string
  /** Hay golpes en `hole_scores` (tarjetas individuales). */
  has_scores: boolean
  /** Categorías del torneo (en una copa, sus dos equipos). Solo se muestran. */
  categorias: Array<{ id: string; name: string }>
}

const SELECT_TORNEO =
  'id, name, slug, format, formato_juego, modo_juego, hole_count, hoyo_inicio, date_start, date_end, total_rounds, tees, cover_image_url, organizer_id, status, courses(id, nombre)'

/** El torneo del formulario, o null si no existe. El dueño lo valida la página. */
export async function leerTorneoParaEditar(supabase: Cliente, slug: string): Promise<TorneoDelFormularioDeEdicion | null> {
  const { data, error } = await supabase.from('tournaments').select(SELECT_TORNEO).eq('slug', slug).maybeSingle()
  if (error) {
    // Un fallo de lectura no es «no existe»: sin esto la página rebotaba al dashboard sin rastro.
    await captureError(error, { context: 'torneo.editar.leer', meta: { slug } })
    return null
  }
  if (!data) return null
  const t = data as unknown as Omit<TorneoDelFormularioDeEdicion, 'has_scores' | 'categorias' | 'fecha_ronda_2' | 'tees_etiqueta'>
    & { formato_juego: string | null; tees: string | null }

  const [hasScores, categorias, fechaRonda2] = await Promise.all([
    torneoTieneGolpes(supabase, t.id), leerCategorias(supabase, t.id),
    (t.total_rounds ?? 1) > 1 ? leerFechaDeLaRonda2(supabase, t.id) : Promise.resolve(null),
  ])
  const { formato_juego, tees, ...resto } = t
  return {
    ...resto, format: resolveFormatoJuego({ formato_juego, format: t.format }), has_scores: hasScores, categorias,
    fecha_ronda_2: fechaRonda2, tees_etiqueta: tees ? displayTees(tees) : null,
  }
}

/** Fecha de la ronda 2. Un fallo no bloquea: se valida contra `date_end` (la última ronda). */
async function leerFechaDeLaRonda2(supabase: Cliente, torneoId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('tournament_rounds').select('date').eq('tournament_id', torneoId).eq('round_number', 2).maybeSingle()
  if (error) {
    await captureError(error, { context: 'torneo.editar.ronda-2', meta: { torneoId } })
    return null
  }
  return (data as { date: string | null } | null)?.date ?? null
}

/** Nombres de las categorías (equipos de la copa). Un fallo no bloquea la edición: la fila no se muestra. */
async function leerCategorias(supabase: Cliente, torneoId: string): Promise<Array<{ id: string; name: string }>> {
  const { data, error } = await supabase.from('categories').select('id, name').eq('tournament_id', torneoId)
  if (error) {
    await captureError(error, { context: 'torneo.editar.categorias', meta: { torneoId } })
    return []
  }
  return (data as Array<{ id: string; name: string }> | null) ?? []
}

/**
 * ¿El torneo ya tiene golpes anotados? hole_scores no tiene tournament_id: se cuenta por la tarjeta
 * (rounds.tournament_id). Con head: true, data viene siempre null; lo que vale es count. Sin saber si hay golpes se
 * asume que SÍ: se bloquean los hoyos en vez de dejar cambiarlos en un torneo jugado.
 */
export async function torneoTieneGolpes(supabase: Cliente, torneoId: string): Promise<boolean> {
  const { count, error } = await supabase
    .from('hole_scores')
    .select('id, rounds!inner(tournament_id)', { count: 'exact', head: true })
    .eq('rounds.tournament_id', torneoId)
  if (error) {
    await captureError(error, { context: 'torneo.editar.contar-golpes', meta: { torneoId } })
    return true
  }
  return (count ?? 0) > 0
}

/** Canchas que se ofrecen: solo fichas vigentes (la manual archivada por «FedeGolf manda» no, LB-21). */
export async function leerCanchasParaEditar(supabase: Cliente): Promise<CanchaParaEditar[]> {
  const { data } = await supabase
    .from('courses')
    .select('id, nombre, ciudad')
    .eq('activa', true)
    .is('canonical_course_id', null)
    .order('nombre')
  return (data as CanchaParaEditar[] | null) ?? []
}

export interface EdicionDelTorneo {
  name: string
  courseId: string
  format: string
  /** 'neto' | 'gross'. Se escribe con la estructura (solo en borrador sin golpes). */
  modo: string
  holeCount: number
  hoyoInicio: number | null | undefined
  coverImageUrl: string | null
  dateStart: string
  /** Rondas del torneo: con una sola, la fecha de término es la misma de inicio. */
  totalRounds: number | null | undefined
  /** Nombres de los equipos de la copa (categorías). Se escriben con la estructura. */
  equipos?: Array<{ id: string; name: string }>
}

/**
 * Lo que la pantalla mostró fijo. Lo fijo NO viaja en el UPDATE: si otra pestaña inicia el torneo, guardar el nombre
 * no puede reescribir su formato, hoyos o cancha con los valores que la pantalla tenía cargados.
 */
export interface CandadosDeLaEdicion { estructuraBloqueada: boolean; canchaBloqueada: boolean }

/** Estados en que se puede escribir cada parte. El guard va en el UPDATE (`.in('status', …)`), no solo en la pantalla. */
export const ESTADOS_QUE_EDITAN_LA_ESTRUCTURA = ['draft'] as const
export const ESTADOS_QUE_EDITAN_LA_CANCHA = ['draft', 'open'] as const

/** La fila que se escribe. Pura para testearla. `hcpPctActual` es la columna de hoy (se recalcula con el modo). */
export function filaDeLaEdicion(e: EdicionDelTorneo, candados: CandadosDeLaEdicion, hcpPctActual?: number | null) {
  return {
    name: e.name,
    ...(candados.canchaBloqueada ? {} : { course_id: e.courseId }),
    ...(candados.estructuraBloqueada ? {} : {
      // `formato_juego` es la columna que manda (`resolveFormatoJuego`): se escriben las dos, como al publicar el
      // borrador. Antes solo `format`, y un cambio de formato acá no llegaba al motor.
      format: e.format,
      formato_juego: e.format,
      modo_juego: modoDeJuego(e.modo),
      // El % EFECTIVO, como al publicar: un gross o un scramble guardan 100 (la columna nunca dice algo que no se juega).
      hcp_pct: hcpPctEfectivo({ formato: e.format as FormatoParaHcpPct, modo: e.modo, hcpPct: hcpPctActual }),
      ...filaDeLosHoyos(e),
    }),
    // `tees` y `use_handicap` no se escriben: `tees` guarda el modo de asignación del wizard (por jugador, manual), y
    // el formulario ofrecía cuatro colores fijos que lo pisaban y cambiaban el tee con que se calcula el hándicap.
    cover_image_url: e.coverImageUrl,
    date_start: e.dateStart,
    // Un torneo de una ronda termina el mismo día: sin esto, mover la fecha dejaba `date_end` en la vieja y el torneo
    // seguía «en vivo» (o terminaba) según la fecha anterior. Con varias rondas, sus fechas no se tocan acá.
    ...((e.totalRounds ?? 1) <= 1 ? { date_end: e.dateStart } : {}),
  }
}

/** El estado que exige el UPDATE: el más estricto de lo que viaja. null = solo datos libres (nombre, fecha, portada). */
export function estadosQuePermitenLaEdicion(candados: CandadosDeLaEdicion): readonly string[] | null {
  if (!candados.estructuraBloqueada) return ESTADOS_QUE_EDITAN_LA_ESTRUCTURA
  if (!candados.canchaBloqueada) return ESTADOS_QUE_EDITAN_LA_CANCHA
  return null
}

export const MENSAJE_CAMBIO_DE_ESTADO = 'El torneo cambió de estado, recarga la página.'

/** Lo que el torneo tiene hoy en la base (lo lee la ruta antes de guardar). */
export interface TorneoAntesDeGuardar {
  format: string
  course_id: string | null
  hcp_pct: number | null
  total_rounds: number | null
}

export type ResultadoDeGuardarEdicion =
  | { estado: 'ok'; teesSinEquivalente: number | null }
  | { estado: 'cambio-de-estado' | 'con-golpes' | 'formato-invalido' | 'rechazado' }

/**
 * Guarda la edición. El UPDATE lleva el estado que admite lo que viaja (`estadosQuePermitenLaEdicion`) y `.select`:
 * 0 filas = el torneo cambió de estado en otra pestaña ('cambio-de-estado'), nunca un éxito mudo. Con la cancha nueva,
 * el tee de cada inscrito pasa al equivalente (`teesSinEquivalente`: cuántos quedaron sin tee; null si no se pudo
 * revisar, y queda registrado).
 */
export async function guardarEdicionDelTorneo(
  supabase: Cliente,
  torneoId: string,
  e: Omit<EdicionDelTorneo, 'totalRounds'>,
  candados: CandadosDeLaEdicion,
  antes: TorneoAntesDeGuardar,
): Promise<ResultadoDeGuardarEdicion> {
  if (!candados.estructuraBloqueada) {
    // Solo entre formatos de la misma estructura (un torneo por equipos no pasa a individual desde acá).
    if (!formatosParaElegirAlEditar(antes.format).some((f) => f.value === e.format)) return { estado: 'formato-invalido' }
    if (await torneoTieneGolpes(supabase, torneoId)) return { estado: 'con-golpes' }
  }
  const fila = filaDeLaEdicion({ ...e, totalRounds: antes.total_rounds }, candados, antes.hcp_pct)
  let q = supabase.from('tournaments').update(fila).eq('id', torneoId)
  const estados = estadosQuePermitenLaEdicion(candados)
  if (estados) q = q.in('status', [...estados])
  const { data, error } = await q.select('id')
  if (error) {
    await captureError(error, { context: 'torneo.editar.guardar', meta: { torneoId } })
    return { estado: 'rechazado' }
  }
  if ((data ?? []).length === 0) return { estado: 'cambio-de-estado' }

  // Solo los dos lados de una copa: renombrar una categoría no mueve a nadie (`players.category_id`).
  if (!candados.estructuraBloqueada && e.equipos?.length && isMatchPlayFormat(antes.format)) {
    for (const eq of e.equipos) {
      const { error: eEq } = await supabase.from('categories').update({ name: eq.name }).eq('id', eq.id).eq('tournament_id', torneoId)
      if (eEq) {
        await captureError(eEq, { context: 'torneo.editar.equipos', meta: { torneoId } })
        return { estado: 'rechazado' }
      }
    }
  }

  let teesSinEquivalente: number | null = 0
  if (!candados.canchaBloqueada && e.courseId !== antes.course_id) {
    try {
      teesSinEquivalente = await remapearTeesPorCambioDeCancha(supabase, torneoId, e.courseId)
    } catch (err) {
      await captureError(err, { context: 'torneo.editar.tees', meta: { torneoId } })
      teesSinEquivalente = null
    }
  }
  return { estado: 'ok', teesSinEquivalente }
}

/**
 * Formato y cantidad de hoyos son la estructura del torneo: se fijan apenas deja de ser borrador (o si ya tiene golpes).
 * `has_scores` solo mira hole_scores; un scramble anota en ronda_equipos, así que el estado es el que cubre un torneo
 * en juego sin golpes individuales. La usan «Editar torneo» y el selector de hoyos del panel (Preparar).
 */
export function estructuraDelTorneoBloqueada(status: string | null | undefined, hasScores = false): boolean {
  return hasScores || (status != null && !(ESTADOS_QUE_EDITAN_LA_ESTRUCTURA as readonly string[]).includes(status))
}

/** La cancha se fija recién cuando el torneo empezó: ahí sus tarjetas ya nacieron sobre ella (LB-21). */
export function canchaDelTorneoBloqueada(status: string | null | undefined, hasScores = false): boolean {
  return hasScores || (status != null && !(ESTADOS_QUE_EDITAN_LA_CANCHA as readonly string[]).includes(status))
}

/** Las columnas de los hoyos. Un 10 que el motor no juega (18 hoyos, match play) se guarda como 1. */
export function filaDeLosHoyos(e: Pick<EdicionDelTorneo, 'holeCount' | 'hoyoInicio' | 'format'>) {
  const hoyoInicio: HoyoDeSalidaDelTorneo = hoyoDeSalidaEfectivo(e.hoyoInicio, e.holeCount, e.format)
  return { hole_count: e.holeCount, hoyo_inicio: hoyoInicio }
}

/**
 * Guarda solo los hoyos (selector «Hoyos» de Preparar). Solo en borrador y sin golpes anotados (la misma regla que
 * `estructuraDelTorneoBloqueada`): el estado va en el UPDATE, así que un torneo que otra pestaña ya abrió no cambia.
 * 'con-golpes' si ya hay golpes anotados (o no se pudo saber); 'rechazado' si la base falló o no tocó ninguna fila.
 * Solo se mira hole_scores: las tarjetas de equipo (ronda_equipos) nacen al INICIAR, así que un borrador no las tiene.
 */
export type ResultadoDeGuardarHoyos = 'ok' | 'con-golpes' | 'rechazado'

export async function guardarHoyosDelTorneo(
  supabase: Cliente,
  torneoId: string,
  e: Pick<EdicionDelTorneo, 'holeCount' | 'hoyoInicio' | 'format'>,
): Promise<ResultadoDeGuardarHoyos> {
  if (await torneoTieneGolpes(supabase, torneoId)) return 'con-golpes'
  const { data, error } = await supabase
    .from('tournaments')
    .update(filaDeLosHoyos(e))
    .eq('id', torneoId)
    .eq('status', 'draft')
    .select('id')
  if (error) {
    await captureError(error, { context: 'torneo.preparar.hoyos', meta: { torneoId } })
    return 'rechazado'
  }
  return (data ?? []).length > 0 ? 'ok' : 'rechazado'
}
