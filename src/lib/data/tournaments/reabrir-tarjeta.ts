// ─── Capa de datos (cliente) — el organizador reabre UNA tarjeta finalizada con el torneo en juego ──────────────
//
// Única llamada del panel a `POST /api/game { action: 'reopen_tarjeta' }` (`reopenTarjetaAction`). La respuesta vuelve
// como resultado con el copy para el usuario: la pantalla no interpreta códigos HTTP.

import { conTimeout } from '@/lib/red/con-timeout'
import { CODIGO_TARJETA_EN_CURSO } from '@/lib/api/codigos-game'

/** Plazo del pedido: el organizador puede estar en la cancha, con señal de cancha. */
const PLAZO_REABRIR_TARJETA_MS = 12_000

export const MENSAJE_SIN_SENAL_AL_REABRIR = 'Sin señal. Prueba de nuevo.'
export const MENSAJE_NO_SE_REABRIO = 'No se pudo reabrir la tarjeta. Intenta de nuevo.'

/**
 * `ok`: la tarjeta quedó en curso (también si ya lo estaba: un doble toque o un reintento tras «Sin señal» que sí
 * entró). `error`: con el mensaje para la hoja; `sinRespuesta` = no se sabe si entró (la lista se relee igual).
 */
export type ResultadoReabrirTarjeta =
  | { estado: 'ok' }
  | { estado: 'error'; mensaje: string; sinRespuesta: boolean }

export async function pedirReabrirTarjeta(tournamentId: string, grupoId: string): Promise<ResultadoReabrirTarjeta> {
  let res: Response
  try {
    res = await conTimeout(fetch('/api/game', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reopen_tarjeta', tournament_id: tournamentId, grupo_id: grupoId }),
    }), PLAZO_REABRIR_TARJETA_MS)
  } catch {
    return { estado: 'error', mensaje: MENSAJE_SIN_SENAL_AL_REABRIR, sinRespuesta: true }
  }
  if (res.ok) return { estado: 'ok' }
  const data = await res.json().catch(() => ({})) as { error?: unknown; code?: unknown }
  if (res.status === 409 && data.code === CODIGO_TARJETA_EN_CURSO) return { estado: 'ok' }
  const mensaje = typeof data.error === 'string' && data.error ? data.error : MENSAJE_NO_SE_REABRIO
  return { estado: 'error', mensaje, sinRespuesta: false }
}
