/**
 * Lo que la invitación pública (`/torneo/[slug]/unirse`, pantalla 5 del v4) muestra además de la ficha: si el torneo
 * es una copa por equipos, los dos equipos. El nombre del organizador NO se lee: ninguna otra página pública lo
 * muestra y la invitación no lo abre.
 *
 * Es información para decidir, no para inscribirse: si no se puede leer, el campo va en null (la fila se omite) y se
 * reporta. Nunca tumba la carga de la pantalla ni toca la inscripción (RUT, índice, cupo y rate limit siguen igual).
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'
import { formatoRealDelTorneo, isMatchPlayFormat } from '@/golf/formats'
import { esCopaPorEquipos } from '@/golf/torneo/copa-por-equipos'
import { ladosDeLaCopa } from './copa'
import type { DatosDeLaInvitacion } from './datos-de-la-invitacion-tipos'

export { SIN_DATOS_DE_LA_INVITACION, type DatosDeLaInvitacion } from './datos-de-la-invitacion-tipos'


type TorneoDeLaInvitacion = { id: string; format: string | null; formato_juego: string | null }

async function leerEquipos(admin: SupabaseClient, t: TorneoDeLaInvitacion): Promise<DatosDeLaInvitacion['equipos']> {
  const formato = formatoRealDelTorneo(t)
  // Solo un match play puede ser copa: sin esa condición no se consulta nada.
  if (!isMatchPlayFormat(formato)) return null
  const { data, error } = await admin.from('categories').select('id, name').eq('tournament_id', t.id)
  if (error) throw error
  const categorias = (data ?? []) as Array<{ id: string; name: string }>
  if (!esCopaPorEquipos(formato, categorias)) return null
  const lados = ladosDeLaCopa(categorias)
  return lados ? { A: lados.A.nombre, B: lados.B.nombre } : null
}

/** Un campo que no se pudo leer queda en null y se reporta. */
async function oNull<T>(lectura: Promise<T>, contexto: string, torneoId: string): Promise<T | null> {
  try {
    return await lectura
  } catch (err) {
    void captureError(err, { context: `join-info.invitacion.${contexto}`, level: 'warning', meta: { torneo: torneoId } })
    return null
  }
}

export async function leerDatosDeLaInvitacion(admin: SupabaseClient, t: TorneoDeLaInvitacion): Promise<DatosDeLaInvitacion> {
  return { equipos: await oNull(leerEquipos(admin, t), 'equipos', t.id) }
}
