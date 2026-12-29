// src/lib/data/tournaments/editar-torneo.ts
//
// Datos de «Editar torneo» (`/organizador/[slug]/editar`): la lectura del torneo y sus canchas para el formulario, y
// el guardado. Antes vivían inline en la página y en el formulario (regla "el que toca, ordena", al sumar el hoyo de
// salida del Padre-Hijo del LB Open).

import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'
import { resolveFormatoJuego } from '@/golf/formats'
import { hoyoDeSalidaEfectivo, type HoyoDeSalidaDelTorneo } from '@/golf/torneo/tarjeta-del-grupo'
import { modoDeJuego } from '@/golf/core/rules'
import type { Desempate } from '@/golf/core/desempate'
import { desempateParaGuardar } from '@/golf/torneo/desempate-del-torneo'
import { TORNEO_SIN_CERRAR_STATUSES, TORNEO_SIN_EMPEZAR_STATUSES } from '@/golf/tournament-status'
import { consultarInscritosAprobados } from './inscritos-aprobados'
import { hayTarjetasArmadas, type GruposConTarjeta } from '@/golf/torneo/edicion-del-torneo'
import { displayTees } from './hoja-salida'

type Cliente = Pick<SupabaseClient, 'from'>

export interface TorneoDelFormularioDeEdicion {
  id: string; name: string; slug: string
  /** Formato REAL (`resolveFormatoJuego`): el que juega el motor, aunque `format` diga otro. */
  format: string
  /** `tournaments.bracket_mode` (viene con el `*`; ausente si la base no tiene la columna): con llave el formato queda fijo. */
  bracket_mode?: string | null
  hole_count: number
  /** `tournaments.hoyo_inicio` (1 o 10). */
  hoyo_inicio: number | null
  /** `modo_juego` ('neto' | 'gross'). */
  modo_juego: string | null
  /** `tournaments.hcp_pct` CRUDO (lo guardado, aunque el torneo sea gross: volver a neto lo recupera). */
  hcp_pct: number | null
  date_start: string | null
  /** Fecha de la última ronda. En un torneo de una ronda es `date_start` y se mueve con ella. */
  date_end: string | null
  total_rounds: number | null
  /** Fecha de la ronda 2 (`tournament_rounds`): la primera no puede quedar después. null con una ronda. */
  fecha_ronda_2: string | null
  /** Cómo se asignan los tees (`tournaments.tees`), en palabras (`displayTees`). null si no hay. */
  tees_etiqueta: string | null
  cover_image_url: string | null; courses: { id: string; nombre: string; fedegolf_club_id?: number | null } | null
  organizer_id: string
  status?: string
  /** Hay golpes en `hole_scores` (tarjetas individuales). */
  has_scores: boolean
  /**
   * Los grupos con su tarjeta (`ronda_libre_id`), para `hcpPctEditable`: un inicio que falló a medias puede dejar
   * tarjetas armadas con el torneo sin empezar. null si no se pudo leer (el % se muestra fijo).
   */
  grupos: Array<{ ronda_libre_id: string | null }> | null
  /** Categorías del torneo (en una copa, sus dos equipos). Solo se muestran. */
  categorias: Array<{ id: string; name: string }>
  /**
   * Inscritos aprobados (`INSCRITO_APROBADO_STATUS`), para la hoja de cambios (`hojaDeCambios`). null si no se pudo
   * contar: la hoja se abre igual.
   */
  inscritos: number | null
  /** `tournaments.first_tee_time` («HH:MM» o null = la de la app): la primera salida del paso «Lo básico». */
  first_tee_time: string | null
  /**
   * `tournaments.stableford_points`. AUSENTE (la clave no viene) si la base todavía no tiene la columna: la pantalla
   * entonces no manda null (nombrarla rompería el guardado); una tabla propia sí viaja y el guardado falla a la vista.
   */
  stableford_points?: unknown
  /** `tournaments.desempate`. AUSENTE (la clave no viene) si la base no tiene la columna: la opción no se muestra. */
  desempate?: string | null
}

// `*` y no la lista: `stableford_points` (20261219120000) puede no estar todavía en la base.
const SELECT_TORNEO = '*, courses(id, nombre, fedegolf_club_id)'

/** El torneo del formulario, o null si no existe. El dueño lo valida la página. */
export async function leerTorneoParaEditar(supabase: Cliente, slug: string): Promise<TorneoDelFormularioDeEdicion | null> {
  const { data, error } = await supabase.from('tournaments').select(SELECT_TORNEO).eq('slug', slug).maybeSingle()
  if (error) {
    // Un fallo de lectura no es «no existe»: sin esto la página rebotaba al dashboard sin rastro.
    await captureError(error, { context: 'torneo.editar.leer', meta: { slug } })
    return null
  }
  if (!data) return null
  const t = data as unknown as Omit<TorneoDelFormularioDeEdicion, 'has_scores' | 'grupos' | 'categorias' | 'fecha_ronda_2' | 'tees_etiqueta' | 'inscritos'>
    & { formato_juego: string | null; tees: string | null }

  const [hasScores, grupos, categorias, fechaRonda2, inscritos] = await Promise.all([
    torneoTieneGolpes(supabase, t.id), leerEnlacesDeTarjetaDelTorneo(supabase, t.id), leerCategorias(supabase, t.id),
    (t.total_rounds ?? 1) > 1 ? leerFechaDeLaRonda2(supabase, t.id) : Promise.resolve(null),
    inscritosParaLaHojaDeCambios(supabase, t.id),
  ])
  const { formato_juego, tees, ...resto } = t
  return {
    ...resto, format: resolveFormatoJuego({ formato_juego, format: t.format }), has_scores: hasScores, grupos, categorias,
    fecha_ronda_2: fechaRonda2, tees_etiqueta: tees ? displayTees(tees) : null, inscritos,
  }
}

/**
 * Inscritos aprobados, para la hoja de cambios. null si la cuenta falla (queda registrado) o no trae número: la hoja
 * se abre igual. (`contarInscritos` de tournament-status es otra cosa: cuenta una lista ya leída.)
 */
export async function inscritosParaLaHojaDeCambios(supabase: Cliente, torneoId: string): Promise<number | null> {
  const { count, error } = await consultarInscritosAprobados(supabase, torneoId)
  if (error) {
    await captureError(error, { context: 'torneo.editar.contar-inscritos', meta: { torneoId } })
    return null
  }
  return count ?? null
}

/** Fecha de la ronda 2. Un fallo no bloquea: se valida contra `date_end` (la última ronda). */
export async function leerFechaDeLaRonda2(supabase: Cliente, torneoId: string): Promise<string | null> {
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
 * Los grupos del torneo con su tarjeta (`tournament_groups.ronda_libre_id`, la arma el inicio). Para `gruposFijos` /
 * `hcpPctEditable`. null si la lectura falla (queda registrado): quien la usa lo trata como «hay tarjetas».
 */
export async function leerEnlacesDeTarjetaDelTorneo(
  supabase: Cliente,
  torneoId: string,
): Promise<Array<{ ronda_libre_id: string | null }> | null> {
  const { data, error } = await supabase.from('tournament_groups').select('ronda_libre_id').eq('tournament_id', torneoId)
  if (error) {
    await captureError(error, { context: 'torneo.editar.tarjetas-de-los-grupos', meta: { torneoId } })
    return null
  }
  return (data as Array<{ ronda_libre_id: string | null }> | null) ?? []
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
  /**
   * `tournaments.hcp_pct`: viaja siempre que el control se ve (neto, formato que lo admite, torneo sin empezar); si no
   * se ve, no viaja y lo guardado no se toca. Se escribe mientras el torneo no empieza (`hcpPctEditable`, el UPDATE lo
   * exige con el estado).
   */
  hcpPct?: number
  /**
   * `tournaments.first_tee_time` («HH:MM» o null = la de la app): viaja solo si la pantalla la ofrece
   * (`primeraSalidaEditable`); se escribe con el torneo sin empezar (el UPDATE lo exige con el estado).
   */
  firstTeeTime?: string | null
  /**
   * `tournaments.stableford_points` (tabla propia, o null = la oficial). Viaja solo si la base tiene la columna o hay
   * tabla propia que guardar (la pantalla lo decide); se escribe con la estructura (borrador, sin golpes ni tarjetas).
   */
  stablefordPoints?: unknown
  /** «Si hay empate»: viaja solo si la pantalla lo ofrece; se escribe con el torneo sin cerrar (el UPDATE lo exige). */
  desempate?: Desempate
}

/**
 * Lo que la pantalla mostró fijo. Lo fijo NO viaja en el UPDATE: si otra pestaña inicia el torneo, guardar el nombre
 * no puede reescribir su formato, hoyos o cancha con los valores que la pantalla tenía cargados.
 */
export interface CandadosDeLaEdicion { estructuraBloqueada: boolean; canchaBloqueada: boolean }

/** Estados en que se puede escribir cada parte. El guard va en el UPDATE (`.in('status', …)`), no solo en la pantalla. */
export const ESTADOS_QUE_EDITAN_LA_ESTRUCTURA = ['draft'] as const
export const ESTADOS_QUE_EDITAN_LA_CANCHA = ['draft', 'open'] as const

/** La fila que se escribe. Pura para testearla. */
export function filaDeLaEdicion(e: EdicionDelTorneo, candados: CandadosDeLaEdicion) {
  return {
    name: e.name,
    ...(candados.canchaBloqueada ? {} : { course_id: e.courseId }),
    ...(candados.estructuraBloqueada ? {} : {
      // `formato_juego` es la columna que manda (`resolveFormatoJuego`): se escriben las dos, como al publicar el
      // borrador. Antes solo `format`, y un cambio de formato acá no llegaba al motor.
      format: e.format,
      formato_juego: e.format,
      modo_juego: modoDeJuego(e.modo),
      ...filaDeLosHoyos(e),
      // Los puntos Stableford son parte del formato: se fijan con él. Solo si viajan (la base puede no tener la columna).
      ...(e.stablefordPoints !== undefined ? { stableford_points: e.stablefordPoints } : {}),
    }),
    // `hcp_pct` solo si viaja (el control se ve): todos lo leen por `hcpPctDelTorneo` (gross o bola compartida → 100).
    // Si pasar a gross lo dejara en 100, volver a neto perdía en silencio el 85 % elegido.
    ...(e.hcpPct !== undefined ? { hcp_pct: e.hcpPct } : {}),
    ...(e.firstTeeTime !== undefined ? { first_tee_time: e.firstTeeTime } : {}),
    ...(e.desempate !== undefined ? { desempate: desempateParaGuardar(e) } : {}),
    // `tees` y `use_handicap` no se escriben: `tees` guarda el modo de asignación del wizard (por jugador, manual), y
    // el formulario ofrecía cuatro colores fijos que lo pisaban y cambiaban el tee con que se calcula el hándicap.
    cover_image_url: e.coverImageUrl,
    date_start: e.dateStart,
    // Un torneo de una ronda termina el mismo día: sin esto, mover la fecha dejaba `date_end` en la vieja y el torneo
    // seguía «en vivo» (o terminaba) según la fecha anterior. Con varias rondas, sus fechas no se tocan acá.
    ...((e.totalRounds ?? 1) <= 1 ? { date_end: e.dateStart } : {}),
  }
}

/**
 * El estado que exige el UPDATE: el más estricto de lo que viaja. null = solo datos libres (nombre, fecha, portada).
 * Con el hándicap de juego, el torneo sin empezar: si otra pestaña lo inició, sus tarjetas ya heredaron el % viejo.
 * Con la primera salida, también sin empezar (`primeraSalidaEditable`): `conHcpPct` cubre los dos.
 * Con «Si hay empate», el torneo sin cerrar: el resultado de uno cerrado ya se publicó.
 */
export function estadosQuePermitenLaEdicion(candados: CandadosDeLaEdicion, conHcpPct = false, conDesempate = false): readonly string[] | null {
  if (!candados.estructuraBloqueada) return ESTADOS_QUE_EDITAN_LA_ESTRUCTURA
  if (!candados.canchaBloqueada) return ESTADOS_QUE_EDITAN_LA_CANCHA
  if (conHcpPct) return TORNEO_SIN_EMPEZAR_STATUSES
  if (conDesempate) return TORNEO_SIN_CERRAR_STATUSES
  return null
}

export const MENSAJE_CAMBIO_DE_ESTADO = 'El torneo cambió de estado, recarga la página.'

/**
 * Formato y cantidad de hoyos son la estructura del torneo: se fijan apenas deja de ser borrador (o si ya tiene golpes,
 * o tarjetas armadas por un inicio que falló a medias: `hayTarjetasArmadas`; `grupos` null = no se pudo leer).
 * `has_scores` solo mira hole_scores; un scramble anota en ronda_equipos, así que el estado es el que cubre un torneo
 * en juego sin golpes individuales. La usan «Editar torneo» y el selector de hoyos del panel (Preparar).
 */
export function estructuraDelTorneoBloqueada(status: string | null | undefined, hasScores: boolean, grupos: GruposConTarjeta): boolean {
  return hasScores || hayTarjetasArmadas(grupos)
    || (status != null && !(ESTADOS_QUE_EDITAN_LA_ESTRUCTURA as readonly string[]).includes(status))
}

/**
 * La cancha se fija cuando sus tarjetas nacieron sobre ella (LB-21): al empezar, o antes si un inicio que falló a medias
 * dejó tarjetas armadas (`hayTarjetasArmadas`).
 */
export function canchaDelTorneoBloqueada(status: string | null | undefined, hasScores: boolean, grupos: GruposConTarjeta): boolean {
  return hasScores || hayTarjetasArmadas(grupos)
    || (status != null && !(ESTADOS_QUE_EDITAN_LA_CANCHA as readonly string[]).includes(status))
}

/** Las columnas de los hoyos. Un 10 que el motor no juega (18 hoyos, match play) se guarda como 1. */
export function filaDeLosHoyos(e: Pick<EdicionDelTorneo, 'holeCount' | 'hoyoInicio' | 'format'>) {
  const hoyoInicio: HoyoDeSalidaDelTorneo = hoyoDeSalidaEfectivo(e.hoyoInicio, e.holeCount, e.format)
  return { hole_count: e.holeCount, hoyo_inicio: hoyoInicio }
}

/**
 * Guarda solo los hoyos (selector «Hoyos» de Preparar). Solo en borrador y sin golpes anotados (la misma regla que
 * `estructuraDelTorneoBloqueada`): el estado va en el UPDATE, así que un torneo que otra pestaña ya abrió no cambia.
 * 'con-golpes' si ya hay golpes anotados (o no se pudo saber); 'con-tarjetas' si un inicio que falló a medias dejó
 * tarjetas armadas; 'rechazado' si la base falló o no tocó ninguna fila.
 * Solo se mira hole_scores: las tarjetas de equipo (ronda_equipos) nacen al INICIAR, así que un borrador no las tiene.
 */
export type ResultadoDeGuardarHoyos = 'ok' | 'con-golpes' | 'con-tarjetas' | 'rechazado'

export async function guardarHoyosDelTorneo(
  supabase: Cliente,
  torneoId: string,
  e: Pick<EdicionDelTorneo, 'holeCount' | 'hoyoInicio' | 'format'>,
): Promise<ResultadoDeGuardarHoyos> {
  if (await torneoTieneGolpes(supabase, torneoId)) return 'con-golpes'
  // Tarjetas de un inicio que falló a medias: nacieron con estos hoyos (una lectura fallida no se da por buena).
  const grupos = await leerEnlacesDeTarjetaDelTorneo(supabase, torneoId)
  if (grupos == null) return 'rechazado'
  if (hayTarjetasArmadas(grupos)) return 'con-tarjetas'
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
