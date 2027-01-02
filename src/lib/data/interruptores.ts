import 'server-only'

import { captureError } from '@/lib/error-tracking'
import {
  CLAVE_PANTALLA_NUEVA_RONDA, pantallaHabilitada, pantallaOApagado,
  type ClaveDeInterruptor, type PantallaDeNuevaRonda, type ValorDeInterruptor,
} from '@/lib/interruptores'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { esTablaAusente, type ErrorPg } from './pg-errors'

// La tabla `interruptores` es privada (RLS sin políticas): se lee y se escribe solo con service role.

/** El valor guardado, sin interpretar; `null` si no hay fila. LANZA si la lectura falla. */
export async function leerInterruptor(clave: ClaveDeInterruptor): Promise<string | null> {
  const { data, error } = await createAdminClient().from('interruptores').select('valor').eq('clave', clave).maybeSingle()
  if (error) throw error
  return (data as { valor: string } | null)?.valor ?? null
}

/** Cambia un interruptor. LANZA si la base no lo guarda. */
export async function guardarInterruptor<C extends ClaveDeInterruptor>(clave: C, valor: ValorDeInterruptor<C>): Promise<void> {
  const { error } = await createAdminClient()
    .from('interruptores')
    .upsert({ clave, valor, actualizado_en: new Date().toISOString() }, { onConflict: 'clave' })
  if (error) throw error
}

/**
 * Qué pantalla de «Nueva ronda» está abierta. Nunca lanza: ante cualquier falla, `apagado` (la pantalla de siempre).
 * «todos» con la pantalla sin completar se abre como «a pedido»: nadie cae en una pantalla a medio hacer.
 * La tabla ausente (migración sin aprobar) es esperada y no se reporta.
 */
export async function pantallaDeNuevaRonda(): Promise<PantallaDeNuevaRonda> {
  try {
    const puesta = pantallaOApagado(await leerInterruptor(CLAVE_PANTALLA_NUEVA_RONDA))
    return pantallaHabilitada(puesta) ? puesta : 'a_pedido'
  } catch (err) {
    if (!esTablaAusente(err as ErrorPg)) void captureError(err, { context: 'interruptores.pantalla-nueva-ronda', level: 'warning' })
    return 'apagado'
  }
}
