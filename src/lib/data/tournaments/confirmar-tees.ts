// src/lib/data/tournaments/confirmar-tees.ts
//
// «Confirmar los N sugeridos» (crear torneo v4, pantalla 6) en UNA petición: guarda en `players.tee_id` el tee que la
// app le sugiere a cada inscrito (`teesPorConfirmar`, src/golf/courses/tee-sugerido.ts). Mismas reglas que el PATCH
// de un inscrito: cada tee tiene que ser de la cancha del torneo (`validarTeeDelTorneo`) y, guardado el tee, su
// tarjeta (si ya existe) se alinea y re-fija la tabla de SI. Un UPDATE por tee distinto (en un torneo son 2 a 4), solo
// a los que siguen sin tee propio: si el organizador le eligió uno a mano entre medio, no se pisa.
// Al final se relee el tee REAL de los pedidos y eso es lo que se devuelve: si otro organizador ya los confirmó, o si
// un UPDATE falló a mitad de camino, el panel queda con lo que hay en la base (si no, el botón quedaría ofreciendo
// confirmar para siempre y gastando el tope de cambios).

import type { SupabaseClient } from '@supabase/supabase-js'
import type { TeeAConfirmar } from '@/golf/courses/tee-sugerido'
import { captureError } from '@/lib/error-tracking'
import { alinearTeeYRefijarDelInscrito, type ResultadoRefijar } from './tabla-si-del-match'
import { validarTeeDelTorneo, type ValidacionDeTee } from './tee-del-inscrito'

export { MENSAJE_NO_SE_CONFIRMARON } from '@/lib/torneo/confirmar-tees'

/** `parcial`: falló un UPDATE a mitad de camino; `tees` es lo que sí quedó guardado (reintentar es idempotente). */
export type ResultadoConfirmarTees =
  | { estado: 'ok' | 'parcial'; tees: TeeAConfirmar[]; tablaDeSi: ResultadoRefijar }
  | { estado: 'tee_invalido'; motivo: Exclude<ValidacionDeTee, 'ok'> }
  | { estado: 'error' }

/** Cuántas tarjetas se re-fijan a la vez (antes de iniciar no hay tarjetas y cada una es una lectura vacía). */
const REFIJADOS_EN_PARALELO = 4

export async function confirmarTeesDelTorneo(
  svc: SupabaseClient,
  torneo: { id: string; course_id: string | null },
  lista: ReadonlyArray<TeeAConfirmar>,
): Promise<ResultadoConfirmarTees> {
  const porTee = new Map<string, string[]>()
  for (const t of lista) porTee.set(t.teeId, [...(porTee.get(t.teeId) ?? []), t.playerId])

  try {
    const validaciones = await Promise.all([...porTee.keys()].map((tee) => validarTeeDelTorneo(svc, torneo, tee)))
    const invalida = validaciones.find((v): v is Exclude<ValidacionDeTee, 'ok'> => v !== 'ok')
    if (invalida) return { estado: 'tee_invalido', motivo: invalida }
  } catch (err) {
    void captureError(err, { context: 'torneo.confirmar-tees.validar', meta: { torneoId: torneo.id } })
    return { estado: 'error' }
  }

  const escritos: TeeAConfirmar[] = []
  let completo = true
  for (const [teeId, ids] of porTee) {
    const { data, error } = await svc
      .from('players').update({ tee_id: teeId })
      .in('id', ids).eq('tournament_id', torneo.id).is('tee_id', null)
      .select('id')
    if (error) {
      void captureError(error, { context: 'torneo.confirmar-tees.escribir', meta: { torneoId: torneo.id, teeId } })
      completo = false
      break
    }
    for (const f of (data ?? []) as Array<{ id: string }>) escritos.push({ playerId: f.id, teeId })
  }

  const tablaDeSi = await refijarTarjetas(svc, escritos.map((e) => e.playerId))
  const tees = await teesReales(svc, torneo.id, lista.map((t) => t.playerId), escritos)
  return { estado: completo ? 'ok' : 'parcial', tees, tablaDeSi }
}

/** Alinea y re-fija la tarjeta de cada inscrito al que este lote le guardó tee. */
async function refijarTarjetas(svc: SupabaseClient, ids: string[]): Promise<ResultadoRefijar> {
  let tablaDeSi: ResultadoRefijar = 'ok'
  let siguiente = 0
  const trabajador = async () => {
    while (siguiente < ids.length) {
      if (await alinearTeeYRefijarDelInscrito(svc, ids[siguiente++]) === 'pendiente') tablaDeSi = 'pendiente'
    }
  }
  await Promise.all(Array.from({ length: Math.min(REFIJADOS_EN_PARALELO, ids.length) }, trabajador))
  return tablaDeSi
}

/**
 * El tee que quedó en la base para cada pedido (los que siguen sin tee no se devuelven). Si la relectura falla, lo que
 * este lote escribió (eso es seguro): solo se pierde enterarse de lo que guardó otro organizador.
 */
async function teesReales(
  svc: SupabaseClient, torneoId: string, ids: string[], escritos: TeeAConfirmar[],
): Promise<TeeAConfirmar[]> {
  const { data, error } = await svc.from('players').select('id, tee_id').in('id', ids).eq('tournament_id', torneoId)
  if (error || !data) {
    void captureError(error ?? new Error('sin filas'), { context: 'torneo.confirmar-tees.releer', meta: { torneoId } })
    return escritos
  }
  return (data as Array<{ id: string; tee_id: string | null }>)
    .filter((f) => f.tee_id !== null)
    .map((f) => ({ playerId: f.id, teeId: f.tee_id as string }))
}
