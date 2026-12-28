// src/lib/data/tournaments/guardar-edicion-del-torneo.ts
//
// Guardado de «Editar torneo», del lado del servidor (lo llama `PATCH /api/torneos/[slug]/edicion`). Separado de
// `editar-torneo.ts` porque ese módulo lo importan hooks de cliente, y el remapeo de tees lee la cancha con módulos
// `server-only`.

import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'
import { isMatchPlayFormat, isStablefordFormat } from '@/golf/formats'
import { esTablaStablefordValida } from '@/golf/core/stableford-score'
import { MENSAJE_PUNTOS_PROPIOS_NO_DISPONIBLES, MENSAJE_PUNTOS_STABLEFORD_INVALIDOS } from '@/golf/tournament-config-validator'
import { esColumnaAusente } from '@/lib/data/pg-errors'
import { modoDeJuego } from '@/golf/core/rules'
import { esHcpPctValido, formatoAdmiteHcpPct } from '@/golf/core/playing-handicap'
import {
  errorDeLaFechaDeInicio, errorDeLosNombresDeEquipos, formatosParaElegirAlEditar, hayTarjetasArmadas,
} from '@/golf/torneo/edicion-del-torneo'
import { formatoConOpcionDeDesempate } from '@/golf/torneo/desempate-del-torneo'
import { torneoSinCerrar, torneoSinEmpezar } from '@/golf/tournament-status'
import { opcionesDeHoyosDelTorneo } from '@/golf/torneo/opciones-de-hoyos'
import { hoyoDeSalidaEfectivo } from '@/golf/torneo/tarjeta-del-grupo'
import {
  estadosQuePermitenLaEdicion, filaDeLaEdicion, leerFechaDeLaRonda2, leerEnlacesDeTarjetaDelTorneo, torneoTieneGolpes, type CandadosDeLaEdicion,
  type EdicionDelTorneo,
} from './editar-torneo'
import { remapearTeesPorCambioDeCancha } from './remapear-tees-por-cancha'
import { juegaConLlave } from '@/lib/draft/modos-de-match-play'
import { MOTIVO_FORMATO_FIJO_POR_LLAVE } from '@/golf/torneo/edicion-del-torneo'

type Cliente = Pick<SupabaseClient, 'from'>

/** Lo que el torneo tiene hoy en la base (lo lee la ruta antes de guardar). */
export interface TorneoAntesDeGuardar {
  format: string
  course_id: string | null
  total_rounds: number | null
  date_end: string | null
  /** `tournaments.status`: el hándicap de juego solo se cambia con el torneo sin empezar. */
  status: string | null
  /** `tournaments.modo_juego`: con la estructura fija, la modalidad que rige es la guardada. */
  modo_juego: string | null
  /** `tournaments.bracket_mode` (null sin la columna): con llave, el formato no deja de ser match play. */
  bracket_mode?: string | null
}

export type ResultadoDeGuardarEdicion =
  | { estado: 'ok'; teesSinEquivalente: number | null }
  | { estado: 'dato-invalido'; mensaje: string }
  /** `teesSinEquivalente` viaja si los tees ya se remapearon cuando falló un paso posterior (los equipos). */
  | { estado: 'rechazado'; teesSinEquivalente?: number | null }
  | { estado: 'cambio-de-estado' | 'con-golpes' | 'con-tarjetas' | 'tarjetas-sin-leer' | 'formato-invalido' | 'hcp-pct-fijo' | 'desempate-fijo' | 'salidas-armadas' }

/**
 * Lo mismo que valida la pantalla, del lado del servidor (la pantalla no es la autoridad): fecha contra la ronda 2,
 * hoyos entre las opciones del formato y nombres de equipo distintos. null si está todo bien.
 */
async function errorDeLaEdicion(
  supabase: Cliente, torneoId: string, e: Omit<EdicionDelTorneo, 'totalRounds'>, candados: CandadosDeLaEdicion,
  antes: TorneoAntesDeGuardar,
): Promise<string | null> {
  const fechaRonda2 = (antes.total_rounds ?? 1) > 1 ? await leerFechaDeLaRonda2(supabase, torneoId) : null
  const errFecha = errorDeLaFechaDeInicio(e.dateStart, { total_rounds: antes.total_rounds, fecha_ronda_2: fechaRonda2, date_end: antes.date_end })
  if (errFecha) return errFecha
  if (candados.estructuraBloqueada) return null
  // El hoyo de salida EFECTIVO, el mismo que se escribe (`filaDeLosHoyos`): un 10 guardado en 18 hoyos se juega por
  // el 1, y un borrador así no puede quedar sin poder guardarse el nombre.
  const hoyoInicio = hoyoDeSalidaEfectivo(e.hoyoInicio, e.holeCount, e.format)
  if (!opcionesDeHoyosDelTorneo(e.format).some((o) => o.holeCount === e.holeCount && o.hoyoInicio === hoyoInicio)) {
    return 'Esa cantidad de hoyos no se puede elegir para este formato.'
  }
  if (e.stablefordPoints != null) {
    if (!isStablefordFormat(e.format)) return 'Los puntos propios solo se eligen en Stableford.'
    if (!esTablaStablefordValida(e.stablefordPoints)) return MENSAJE_PUNTOS_STABLEFORD_INVALIDOS
  }
  if (e.equipos?.length) return errorDeLosNombresDeEquipos(e.equipos.map((q) => q.name))
  return null
}

/**
 * El hándicap de juego que viaja: una de las opciones, y solo en neto con un formato que lo admite (la modalidad y el
 * formato que quedan: los editados si la estructura está abierta, si no los guardados). En gross o en bola compartida
 * el motor juega al 100 (`hcpPctDelTorneo`): guardarlo ahí sería un dato que la pantalla nunca mostró. null si vale.
 */
export function errorDelHcpPct(
  hcpPct: number, e: Pick<EdicionDelTorneo, 'format' | 'modo'>, candados: CandadosDeLaEdicion,
  antes: Pick<TorneoAntesDeGuardar, 'format' | 'modo_juego'>,
): string | null {
  if (!esHcpPctValido(hcpPct)) return 'Ese porcentaje de hándicap no se puede elegir.'
  const formato = candados.estructuraBloqueada ? antes.format : e.format
  const modo = candados.estructuraBloqueada ? antes.modo_juego : e.modo
  if (modoDeJuego(modo) !== 'neto' || !formatoAdmiteHcpPct(formato)) {
    return 'El hándicap de juego solo se elige en neto y en formatos individuales o best ball.'
  }
  return null
}

/**
 * Guarda la edición. El UPDATE lleva el estado que admite lo que viaja (`estadosQuePermitenLaEdicion`) y `.select`:
 * 0 filas = el torneo cambió de estado en otra pestaña ('cambio-de-estado'), nunca un éxito mudo.
 *
 * Tees: con la cancha editable se remapean SIEMPRE, no solo si la cancha cambió en esta llamada. Si un paso posterior
 * fallaba, la cancha ya había cambiado y al reintentar `courseId === antes.course_id`: el remapeo no volvía a correr
 * y los inscritos quedaban con tees de la cancha anterior. Es idempotente (un tee que ya es de la cancha no se toca).
 * `teesSinEquivalente`: cuántos quedaron sin tee; null si no se pudo revisar (queda registrado).
 */
export async function guardarEdicionDelTorneo(
  supabase: Cliente,
  torneoId: string,
  e: Omit<EdicionDelTorneo, 'totalRounds'>,
  candados: CandadosDeLaEdicion,
  antes: TorneoAntesDeGuardar,
): Promise<ResultadoDeGuardarEdicion> {
  // Con llave el formato sigue en match play (`juegaConLlave`, la fuente que usan el inicio y colocar): antes que la
  // regla general, para decir por qué. Falla CERRADO a propósito: si un torneo con llave tuviera guardado un formato
  // que no es match play (hoy inalcanzable: `createTournament` solo escribe bracket_mode en match play), tampoco se
  // guarda dejándolo igual; hay que pasarlo a match play. Mejor trabar la edición que guardar un estado incoherente.
  if (!candados.estructuraBloqueada && juegaConLlave(antes.bracket_mode) && !isMatchPlayFormat(e.format)) {
    return { estado: 'dato-invalido', mensaje: MOTIVO_FORMATO_FIJO_POR_LLAVE }
  }
  // Solo entre formatos de la misma estructura (un torneo por equipos no pasa a individual desde acá). El mismo
  // formato siempre vale: uno fuera de FORMAT_META no tiene lista para elegir, y guardar el nombre no puede fallar.
  if (!candados.estructuraBloqueada && e.format !== antes.format
    && !formatosParaElegirAlEditar(antes.format).some((f) => f.value === e.format)) {
    return { estado: 'formato-invalido' }
  }
  const conHcpPct = e.hcpPct !== undefined
  // El torneo ya empezó: sus tarjetas heredaron el % al iniciar. Se rechaza antes de escribir nada (el UPDATE además
  // exige el torneo sin empezar, por si otra pestaña lo inicia entre medio).
  if (conHcpPct && !torneoSinEmpezar(antes.status)) return { estado: 'hcp-pct-fijo' }
  // Cerrado, el resultado ya se publicó: cambiar cómo se resuelven los empates lo movería.
  const conDesempate = e.desempate !== undefined
  if (conDesempate && !torneoSinCerrar(antes.status)) return { estado: 'desempate-fijo' }
  if (conDesempate && !formatoConOpcionDeDesempate(candados.estructuraBloqueada ? antes.format : e.format)) {
    return { estado: 'dato-invalido', mensaje: 'En Match Play los empates se resuelven en cada match.' }
  }
  const mensaje = (await errorDeLaEdicion(supabase, torneoId, e, candados, antes))
    ?? (conHcpPct ? errorDelHcpPct(e.hcpPct!, e, candados, antes) : null)
  if (mensaje) return { estado: 'dato-invalido', mensaje }
  // Lo que la tarjeta hereda (estructura, cancha, hándicap de juego). Los candados los manda el cliente: basta que UNO
  // venga abierto, o que viaje el %, para revisar.
  const tocaLoQueHereda = !candados.estructuraBloqueada || !candados.canchaBloqueada || conHcpPct
  // La primera salida (`primeraSalidaEditable`): sin golpes y sin salidas armadas (los grupos guardan su propia hora).
  const conPrimeraSalida = e.firstTeeTime !== undefined
  // Con golpes no se toca: cambia tarjetas ya anotadas.
  if ((tocaLoQueHereda || conPrimeraSalida) && await torneoTieneGolpes(supabase, torneoId)) return { estado: 'con-golpes' }
  // Tarjetas armadas por un inicio que falló a medias (el torneo sigue sin empezar, aun tras «Volver a borrador»):
  // nacieron con esta configuración y el inicio las salta al reintentar. Cambiarla deja tarjetas mezcladas o un inicio
  // que no termina. Una lectura fallida no se da por buena: 500 reintentable.
  if (tocaLoQueHereda || conPrimeraSalida) {
    const grupos = await leerEnlacesDeTarjetaDelTorneo(supabase, torneoId)
    if (grupos == null) return { estado: 'tarjetas-sin-leer' }
    if (tocaLoQueHereda && hayTarjetasArmadas(grupos)) return { estado: 'con-tarjetas' }
    // Una pestaña abierta antes de armar los grupos sigue ofreciendo la primera salida: no se pisa.
    if (conPrimeraSalida && grupos.length > 0) return { estado: 'salidas-armadas' }
  }

  const fila = filaDeLaEdicion({ ...e, totalRounds: antes.total_rounds }, candados)
  let q = supabase.from('tournaments').update(fila).eq('id', torneoId)
  // La primera salida, como el %, solo con el torneo sin empezar (si otra pestaña lo inició: 'cambio-de-estado').
  const estados = estadosQuePermitenLaEdicion(candados, conHcpPct || e.firstTeeTime !== undefined, conDesempate)
  if (estados) q = q.in('status', [...estados])
  const { data, error } = await q.select('id')
  if (error) {
    await captureError(error, { context: 'torneo.editar.guardar', meta: { torneoId } })
    // Tabla propia sin la columna en la base (solo viaja así con una propia): reintentar no lo arregla.
    if (esColumnaAusente(error, 'stableford_points')) return { estado: 'dato-invalido', mensaje: MENSAJE_PUNTOS_PROPIOS_NO_DISPONIBLES }
    return { estado: 'rechazado' }
  }
  if ((data ?? []).length === 0) return { estado: 'cambio-de-estado' }

  // Antes que los equipos: si renombrarlos falla, los tees ya quedaron en la cancha nueva.
  let teesSinEquivalente: number | null = 0
  if (!candados.canchaBloqueada) {
    try {
      teesSinEquivalente = await remapearTeesPorCambioDeCancha(supabase, torneoId, e.courseId)
    } catch (err) {
      await captureError(err, { context: 'torneo.editar.tees', meta: { torneoId } })
      teesSinEquivalente = null
    }
  }

  // Solo los dos lados de una copa: renombrar una categoría no mueve a nadie (`players.category_id`).
  if (!candados.estructuraBloqueada && e.equipos?.length && isMatchPlayFormat(antes.format)) {
    for (const eq of e.equipos) {
      const { error: eEq } = await supabase.from('categories').update({ name: eq.name }).eq('id', eq.id).eq('tournament_id', torneoId)
      if (eEq) {
        await captureError(eEq, { context: 'torneo.editar.equipos', meta: { torneoId } })
        // Los tees ya quedaron en la cancha: el aviso de cuántos quedaron sin tee no se puede perder (el reintento ya
        // no los cuenta).
        return { estado: 'rechazado', ...(candados.canchaBloqueada ? {} : { teesSinEquivalente }) }
      }
    }
  }
  return { estado: 'ok', teesSinEquivalente }
}
