// ─── Capa de datos — el organizador cambia quién anota la tarjeta de un grupo ───────────────────────────────────
//
// Única llamada del cliente a `cambiar_anotador_de_grupo(p_group_id, p_anotador, p_esperado)` (migración
// 20261201100000_tarjeta_de_torneo_un_anotador; contrato: scripts/ci/pruebas-sql/tarjeta-torneo-un-anotador.sql).
// La respuesta vuelve como resultado con el copy para el usuario: la pantalla no interpreta códigos SQL.
//   {estado:'ok', anotador, turno} · {estado:'cambio', anotador, turno}: `p_esperado` no era el anotador vigente.
//   P0001 grupo o tarjeta no existe · P0002 la tarjeta no está en curso · P0003 sin sesión, no es el organizador o
//   tarjeta demo · P0004 el anotador no tiene perfil.

import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js'
import { conTimeout } from '@/lib/red/con-timeout'
import { RONDA_ERRCODE } from '@/lib/data/ronda-libre-cierre'
import { captureError } from '@/lib/error-tracking'

/** Plazo de la RPC: el organizador puede estar en la cancha, con señal de cancha. */
const PLAZO_CAMBIAR_ANOTADOR_MS = 12_000

export type ResultadoCambioDeAnotador =
  | { estado: 'ok'; anotador: string }
  /** Otro cambio llegó antes: `anotador` es el vigente (null = nadie anota por todos). */
  | { estado: 'cambio'; anotador: string | null }
  | { estado: 'error'; motivo: 'cerrada' | 'demo' | 'sin_permiso' | 'sin_sesion' | 'no_existe' | 'invalido' | 'sin_respuesta'; mensaje: string }

const MENSAJES = {
  cerrada: 'Esta tarjeta ya se cerró.',
  demo: 'Es una tarjeta de demo: no cambia de anotador.',
  sin_permiso: 'Solo el organizador cambia el anotador.',
  sin_sesion: 'Tu sesión expiró. Vuelve a entrar.',
  no_existe: 'Ese grupo ya no está en el torneo.',
  invalido: 'Esa persona ya no tiene cuenta. Elige otra.',
  sin_respuesta: 'Sin señal. Prueba de nuevo.',
} as const

function errorDe(error: Pick<PostgrestError, 'code' | 'details'>): Extract<ResultadoCambioDeAnotador, { estado: 'error' }> {
  const motivo = error.code === RONDA_ERRCODE.FINALIZED ? 'cerrada'
    : error.code === RONDA_ERRCODE.NOT_FOUND ? 'no_existe'
    : error.code === RONDA_ERRCODE.INVALID_DELTA ? 'invalido'
    : error.code === RONDA_ERRCODE.FORBIDDEN
      ? (error.details === 'ronda demo' ? 'demo' : error.details === 'sin sesión' ? 'sin_sesion' : 'sin_permiso')
    : 'sin_respuesta'
  return { estado: 'error', motivo, mensaje: MENSAJES[motivo] }
}

/**
 * Pasa la tarjeta del grupo a `anotador` (el organizador mismo = «Tomar la tarjeta»). `esperado`: el anotador que el
 * panel tenía a la vista (null = nadie anotaba por todos). Nunca lanza; todo error va a `captureError`.
 */
export async function cambiarAnotadorDeGrupo(
  supabase: Pick<SupabaseClient, 'rpc'>,
  grupoId: string,
  anotador: string,
  esperado: string | null,
): Promise<ResultadoCambioDeAnotador> {
  const meta = { grupoId }
  let data: unknown
  let error: PostgrestError | null
  try {
    ;({ data, error } = await conTimeout(
      supabase.rpc('cambiar_anotador_de_grupo', { p_group_id: grupoId, p_anotador: anotador, p_esperado: esperado }),
      PLAZO_CAMBIAR_ANOTADOR_MS,
    ))
  } catch (err) {
    void captureError(err, { context: 'organizador.cambiar-anotador', level: 'warning', meta })
    return { estado: 'error', motivo: 'sin_respuesta', mensaje: MENSAJES.sin_respuesta }
  }
  if (error) {
    void captureError(new Error(`cambiar_anotador_de_grupo: ${error.code} ${error.details ?? ''}`.trim()), {
      context: 'organizador.cambiar-anotador', level: 'warning', meta,
    })
    return errorDe(error)
  }
  const d = (data ?? {}) as { estado?: string; anotador?: string | null }
  if (d.estado === 'ok') return { estado: 'ok', anotador: d.anotador ?? anotador }
  if (d.estado === 'cambio') {
    // Un reintento tras un plazo vencido cuyo cambio sí entró: el vigente ya es el pedido.
    if (d.anotador === anotador) return { estado: 'ok', anotador }
    return { estado: 'cambio', anotador: d.anotador ?? null }
  }
  void captureError(new Error('cambiar_anotador_de_grupo: respuesta desconocida'), {
    context: 'organizador.cambiar-anotador', meta: { ...meta, estado: d.estado ?? null },
  })
  return { estado: 'error', motivo: 'sin_respuesta', mensaje: MENSAJES.sin_respuesta }
}
