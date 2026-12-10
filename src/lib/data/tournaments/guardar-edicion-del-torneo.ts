// src/lib/data/tournaments/guardar-edicion-del-torneo.ts
//
// Guardado de «Editar torneo», del lado del servidor (lo llama `PATCH /api/torneos/[slug]/edicion`). Separado de
// `editar-torneo.ts` porque ese módulo lo importan hooks de cliente, y el remapeo de tees lee la cancha con módulos
// `server-only`.

import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'
import { isMatchPlayFormat } from '@/golf/formats'
import { formatosParaElegirAlEditar } from '@/golf/torneo/edicion-del-torneo'
import { estadosQuePermitenLaEdicion, filaDeLaEdicion, torneoTieneGolpes, type CandadosDeLaEdicion, type EdicionDelTorneo } from './editar-torneo'
import { remapearTeesPorCambioDeCancha } from './remapear-tees-por-cancha'

type Cliente = Pick<SupabaseClient, 'from'>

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
